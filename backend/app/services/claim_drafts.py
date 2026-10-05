"""Claim drafts kept on the account (CLM-2, build map section 5).

A draft is a claim being written: the window's fields as the page keeps them (free JSON, the
service does not read them) and the ids of the evidence already uploaded. It lives on the account,
so a claim started on the phone opens on the computer. A draft never publishes anything: no check
of the content, no case number, no notification. Filing a claim with `draft_id` closes the draft
(`removed_at`: soft delete, the history stays).

The fields can hold a phone number (a claim about a number or a buyer), and a phone number is never
kept in plain text, so `data` is stored encrypted (AES-GCM, key id in the ciphertext: services keep
rotating keys), wrapped as {"v": 1, "enc": "<base64>"}. The service gives it back decrypted.

Limits, all settings: how many drafts an account keeps (claim_drafts_max), how big one may be
(claim_draft_max_kb), and evidence per draft as in a claim entry.
"""

import base64
import json
import logging
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import CryptoError, IdentifierCrypto
from app.core.errors import AppError, NotFoundError, ValidationFailedError
from app.models.claims import ClaimDraft, Evidence
from app.models.users import User
from app.services.settings import get_setting

logger = logging.getLogger(__name__)

MAX_EVIDENCE_PER_DRAFT = 20  # like one claim entry (services/claims.py MAX_EVIDENCE_PER_ENTRY)
FORMAT_VERSION = 1


class DraftClosedError(AppError):
    status_code = 409
    code = "draft_closed"


@dataclass
class DraftView:
    id: uuid.UUID
    data: dict[str, Any]
    evidence_ids: list[uuid.UUID]
    evidence: list[Evidence]  # the ones still usable: the account's own, uploaded, unattached
    created_at: datetime
    updated_at: datetime


def _aad(user_id: uuid.UUID, draft_id: uuid.UUID) -> str:
    return f"claim_draft:{user_id}:{draft_id}"


async def count_live_drafts(session: AsyncSession, user_id: uuid.UUID) -> int:
    return int(
        await session.scalar(
            select(func.count())
            .select_from(ClaimDraft)
            .where(ClaimDraft.user_id == user_id, ClaimDraft.removed_at.is_(None))
        )
        or 0
    )


class ClaimDraftService:
    def __init__(self, session: AsyncSession, crypto: IdentifierCrypto):
        self.s = session
        self.crypto = crypto

    # ---------- storage ----------

    def _seal(self, user_id: uuid.UUID, draft_id: uuid.UUID, data: dict[str, Any]) -> dict:
        raw = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
        blob = self.crypto.encrypt(raw, aad=_aad(user_id, draft_id))
        return {"v": FORMAT_VERSION, "enc": base64.b64encode(blob).decode()}

    def _open(self, draft: ClaimDraft) -> dict[str, Any]:
        stored = draft.data or {}
        if stored.get("v") != FORMAT_VERSION or "enc" not in stored:
            return {}
        try:
            blob = base64.b64decode(stored["enc"])
            return json.loads(self.crypto.decrypt(blob, aad=_aad(draft.user_id, draft.id)))
        except (CryptoError, ValueError):
            # A key that is gone must not break the list: the draft shows empty.
            logger.warning("claim draft %s could not be decrypted", draft.id)
            return {}

    # ---------- reading ----------

    async def _live(self, user_id: uuid.UUID) -> list[ClaimDraft]:
        return list(
            await self.s.scalars(
                select(ClaimDraft)
                .where(ClaimDraft.user_id == user_id, ClaimDraft.removed_at.is_(None))
                .order_by(ClaimDraft.updated_at.desc(), ClaimDraft.id.desc())
            )
        )

    async def count(self, user_id: uuid.UUID) -> int:
        return await count_live_drafts(self.s, user_id)

    async def mine(self, user: User) -> list[DraftView]:
        drafts = await self._live(user.id)
        wanted = {uuid.UUID(str(i)) for d in drafts for i in d.evidence_ids}
        usable: dict[uuid.UUID, Evidence] = {}
        if wanted:
            rows = await self.s.scalars(
                select(Evidence).where(
                    Evidence.id.in_(wanted),
                    Evidence.uploader_user_id == user.id,
                    Evidence.entry_id.is_(None),
                    Evidence.status != "rejected",
                )
            )
            usable = {e.id: e for e in rows}
        return [self._view(d, usable) for d in drafts]

    def _view(self, draft: ClaimDraft, usable: dict[uuid.UUID, Evidence]) -> DraftView:
        ids = [uuid.UUID(str(i)) for i in draft.evidence_ids]
        return DraftView(
            id=draft.id,
            data=self._open(draft),
            evidence_ids=ids,
            evidence=[usable[i] for i in ids if i in usable],
            created_at=draft.created_at,
            updated_at=draft.updated_at,
        )

    # ---------- writing ----------

    async def put(
        self,
        user: User,
        draft_id: uuid.UUID,
        data: dict[str, Any],
        evidence_ids: list[uuid.UUID],
    ) -> DraftView:
        """Create the draft with this id (the page makes the id) or replace its content."""
        limit_kb = int(await get_setting(self.s, "claim_draft_max_kb"))
        size = len(json.dumps(data, ensure_ascii=False).encode())
        if size > limit_kb * 1024:
            raise ValidationFailedError(
                f"a draft holds {limit_kb} KB at most", code="draft_too_large"
            )
        ids = list(dict.fromkeys(evidence_ids))
        if len(ids) > MAX_EVIDENCE_PER_DRAFT:
            raise ValidationFailedError("too many evidence files", code="too_much_evidence")
        usable = await self._usable_evidence(user.id, ids)

        draft = await self.s.get(ClaimDraft, draft_id, with_for_update=True)
        if draft is not None and draft.user_id != user.id:
            raise NotFoundError("draft not found", code="draft_not_found")  # not yours: unknown
        if draft is not None and draft.removed_at is not None:
            raise DraftClosedError(
                "this draft was sent or deleted: start a new one", code="draft_closed"
            )
        if draft is None:
            if await self.count(user.id) >= int(await get_setting(self.s, "claim_drafts_max")):
                raise ValidationFailedError(
                    "too many drafts: send or delete one first", code="too_many_drafts"
                )
            draft = ClaimDraft(id=draft_id, user_id=user.id)
            self.s.add(draft)
        draft.data = self._seal(user.id, draft_id, data)
        draft.evidence_ids = [str(i) for i in ids]
        await self.s.flush()
        await self.s.refresh(draft)
        return self._view(draft, {e.id: e for e in usable})

    async def _usable_evidence(self, user_id: uuid.UUID, ids: list[uuid.UUID]) -> list[Evidence]:
        if not ids:
            return []
        rows = list(await self.s.scalars(select(Evidence).where(Evidence.id.in_(ids))))
        usable = [
            e
            for e in rows
            if e.uploader_user_id == user_id and e.entry_id is None and e.status != "rejected"
        ]
        if len(usable) != len(ids):
            raise ValidationFailedError(
                "some evidence is not yours, or already used", code="evidence_invalid"
            )
        return usable

    async def delete(self, user: User, draft_id: uuid.UUID) -> None:
        """The account's own draft; deleting twice is fine (nothing left to delete)."""
        draft = await self.s.get(ClaimDraft, draft_id, with_for_update=True)
        if draft is None or draft.user_id != user.id:
            raise NotFoundError("draft not found", code="draft_not_found")
        if draft.removed_at is None:
            draft.removed_at = datetime.now(UTC)
            await self.s.flush()

    async def close_after_filing(self, user_id: uuid.UUID, draft_id: uuid.UUID | None) -> None:
        """The claim built from this draft was filed: the draft is gone. A draft that is not the
        account's, or already gone, is ignored (a stale id must never stop a claim)."""
        if draft_id is None:
            return
        draft = await self.s.get(ClaimDraft, draft_id, with_for_update=True)
        if draft is not None and draft.user_id == user_id and draft.removed_at is None:
            draft.removed_at = datetime.now(UTC)
            await self.s.flush()
