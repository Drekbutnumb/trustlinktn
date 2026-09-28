"""Moderator redaction tool + who may see which version of an evidence file.

- Suggested boxes (faces, later OCR + AI) must each be confirmed or rejected.
- Moderators can draw extra boxes (confirmed immediately).
- Publishing renders a new image with solid boxes and no metadata, stored
  separately; the original is never modified.
- Viewing: uploader and staff can see the original (staff access is audited);
  parties to the claim only ever get the published redacted copy.
"""

import asyncio
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, NotFoundError, ValidationFailedError
from app.models.claims import Claim, ClaimEntry, Evidence, Redaction
from app.models.system import AuditLog
from app.models.users import User
from app.services import imaging
from app.services.parties import party_role
from app.services.permissions import is_staff

VIEW_URL_TTL = 300
SIMILAR_MAX_DISTANCE = 6  # of 64 bits


@dataclass
class EvidenceReview:
    evidence: Evidence
    redactions: list[Redaction]
    similar: list[tuple[uuid.UUID, int]]  # other evidence with a near-identical image


class RedactionService:
    def __init__(self, session: AsyncSession, s3, s3_public, bucket: str):
        self.s = session
        self.s3 = s3
        self.s3_public = s3_public
        self.bucket = bucket

    async def _evidence(self, evidence_id: uuid.UUID, lock: bool = False) -> Evidence:
        ev = await self.s.get(Evidence, evidence_id, with_for_update=lock)
        if ev is None or ev.status != "uploaded":
            raise NotFoundError("evidence not found")
        return ev

    # ---------- moderator ----------

    async def review(self, evidence_id: uuid.UUID) -> EvidenceReview:
        ev = await self._evidence(evidence_id)
        redactions = list(
            await self.s.scalars(
                select(Redaction)
                .where(Redaction.evidence_id == ev.id)
                .order_by(Redaction.created_at)
            )
        )
        similar: list[tuple[uuid.UUID, int]] = []
        if ev.phash is not None:
            rows = await self.s.execute(
                text(
                    "SELECT id, bit_count((phash # :p)::bit(64)) AS d FROM evidence "
                    "WHERE phash IS NOT NULL AND id <> :id "
                    "AND bit_count((phash # :p)::bit(64)) <= :max ORDER BY d LIMIT 20"
                ),
                {"p": ev.phash, "id": ev.id, "max": SIMILAR_MAX_DISTANCE},
            )
            similar = [(row.id, row.d) for row in rows]
        return EvidenceReview(ev, redactions, similar)

    async def add_box(
        self, moderator: User, evidence_id: uuid.UUID, kind: str, x: int, y: int, w: int, h: int
    ) -> Redaction:
        ev = await self._evidence(evidence_id)
        if ev.width is None or ev.height is None:
            raise AppError("evidence not processed yet", code="not_processed")
        if x + w > ev.width or y + h > ev.height:
            raise ValidationFailedError("box outside the image", code="invalid_box")
        now = datetime.now(UTC)
        box = Redaction(
            evidence_id=ev.id,
            source="moderator",
            kind=kind,
            x=x,
            y=y,
            w=w,
            h=h,
            status="confirmed",
            reviewed_by=moderator.id,
            reviewed_at=now,
        )
        self.s.add(box)
        await self.s.flush()
        return box

    async def decide(self, moderator: User, redaction_id: uuid.UUID, status: str) -> Redaction:
        box = await self.s.get(Redaction, redaction_id, with_for_update=True)
        if box is None:
            raise NotFoundError("redaction not found")
        box.status = status
        box.reviewed_by = moderator.id
        box.reviewed_at = datetime.now(UTC)
        await self.s.flush()
        return box

    async def publish(self, moderator: User, evidence_id: uuid.UUID) -> Evidence:
        ev = await self._evidence(evidence_id, lock=True)
        if not ev.mime.startswith("image/") or ev.processing_status != "done":
            raise AppError("only processed images can be published", code="not_publishable")
        boxes = list(await self.s.scalars(select(Redaction).where(Redaction.evidence_id == ev.id)))
        if any(b.status == "suggested" for b in boxes):
            raise AppError("review every suggested box first", code="unreviewed_redactions")
        confirmed = [imaging.Box(b.x, b.y, b.w, b.h) for b in boxes if b.status == "confirmed"]

        original = await asyncio.to_thread(self._get, ev.storage_key)
        img = await asyncio.to_thread(imaging.open_image, original)
        rendered = await asyncio.to_thread(imaging.render_redacted, img, confirmed)
        key = f"redacted/{ev.id}.jpg"
        await asyncio.to_thread(
            self.s3.put_object, Bucket=self.bucket, Key=key, Body=rendered, ContentType="image/jpeg"
        )
        ev.redacted_key = key
        ev.redaction_published_at = datetime.now(UTC)
        ev.redaction_published_by = moderator.id
        self._audit(moderator, "evidence.publish_redacted", ev.id, {"boxes": len(confirmed)})
        await self.s.flush()
        return ev

    # ---------- viewing ----------

    async def view_url(self, user: User, evidence_id: uuid.UUID, variant: str) -> str:
        ev = await self._evidence(evidence_id)
        is_uploader = ev.uploader_user_id == user.id
        if variant == "original":
            if not (is_uploader or is_staff(user)):
                raise NotFoundError("evidence not found")
            if not is_uploader:
                self._audit(user, "evidence.view_original", ev.id, None)
                await self.s.flush()
            key = ev.storage_key
        else:
            if not (is_uploader or is_staff(user) or await self._is_party(user, ev)):
                raise NotFoundError("evidence not found")
            if ev.redacted_key is None:
                raise AppError("no reviewed version yet", code="not_published")
            key = ev.redacted_key
        return await asyncio.to_thread(
            self.s3_public.generate_presigned_url,
            "get_object",
            Params={"Bucket": self.bucket, "Key": key},
            ExpiresIn=VIEW_URL_TTL,
        )

    async def _is_party(self, user: User, ev: Evidence) -> bool:
        if ev.entry_id is None:
            return False
        claim = await self.s.scalar(
            select(Claim)
            .join(ClaimEntry, ClaimEntry.claim_id == Claim.id)
            .where(ClaimEntry.id == ev.entry_id)
        )
        return claim is not None and await party_role(self.s, user, claim) is not None

    def _get(self, key: str) -> bytes:
        return self.s3.get_object(Bucket=self.bucket, Key=key)["Body"].read()

    def _audit(self, actor: User, action: str, evidence_id: uuid.UUID, detail: dict | None):
        self.s.add(
            AuditLog(
                actor_id=actor.id,
                action=action,
                target_type="evidence",
                target_id=str(evidence_id),
                detail=detail,
            )
        )
