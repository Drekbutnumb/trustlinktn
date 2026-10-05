"""A store's ready replies (MSG-5): short texts it sends in two clicks, with the variables
`{pseudo}` (the buyer's nickname), `{commande}` (the order reference) and `{jour}` (a day): they
stay as typed, the page fills them in when the store picks a reply.

A store that never had one starts with the defaults of `data/ready_replies.json` (French, Arabic and
English; the owner's language is the one written): they become its own rows the first time it lists
them, so it can change or remove each one. Removed replies are kept (`removed_at`); a store that
removed them all has none (it chose so).
"""

import json
import uuid
from datetime import UTC, datetime
from functools import lru_cache
from pathlib import Path
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError, ValidationFailedError
from app.models.identity import Profile
from app.models.messaging import ReadyReply
from app.models.users import User
from app.services.claims import ConflictError
from app.services.conversations.guards import refuse_labels
from app.services.settings import get_setting

DATA = Path(__file__).parent / "data" / "ready_replies.json"
LANGUAGES = ("fr", "ar", "en")
TITLE_MAX = 64


@lru_cache
def default_replies() -> list[dict[str, Any]]:
    """The replies a new store starts with: [{key, title: {fr, ar, en}, body: {fr, ar, en}}]."""
    return list(json.loads(DATA.read_text(encoding="utf-8"))["replies"])


class ReadyReplyService:
    def __init__(self, session: AsyncSession):
        self.s = session

    async def _live(self, profile_id: uuid.UUID) -> list[ReadyReply]:
        return list(
            await self.s.scalars(
                select(ReadyReply)
                .where(ReadyReply.profile_id == profile_id, ReadyReply.removed_at.is_(None))
                .order_by(ReadyReply.sort, ReadyReply.created_at, ReadyReply.id)
            )
        )

    async def listing(self, user: User, profile_id: uuid.UUID) -> list[ReadyReply]:
        """The store's replies, in its order. A store with none ever gets the defaults (kept as its
        own rows: the caller commits)."""
        if not await self._ever(profile_id):
            # One writer at a time per store, so two first reads do not both write the defaults.
            await self.s.scalar(
                select(Profile.id).where(Profile.id == profile_id).with_for_update()
            )
            if not await self._ever(profile_id):
                lang = user.language if user.language in LANGUAGES else "fr"
                for sort, item in enumerate(default_replies()):
                    self.s.add(
                        ReadyReply(
                            profile_id=profile_id,
                            title=item["title"][lang][:TITLE_MAX],
                            body=item["body"][lang],
                            sort=sort,
                        )
                    )
                await self.s.flush()
        return await self._live(profile_id)

    async def _ever(self, profile_id: uuid.UUID) -> bool:
        """The store has had at least one reply (removed ones count: it chose to have none)."""
        return (
            await self.s.scalar(
                select(func.count())
                .select_from(ReadyReply)
                .where(ReadyReply.profile_id == profile_id)
            )
            or 0
        ) > 0

    async def _get(self, profile_id: uuid.UUID, reply_id: uuid.UUID) -> ReadyReply:
        reply = await self.s.get(ReadyReply, reply_id, with_for_update=True)
        if reply is None or reply.profile_id != profile_id or reply.removed_at is not None:
            raise NotFoundError("ready reply not found")
        return reply

    async def _clean(self, title: str | None, body: str | None) -> tuple[str | None, str | None]:
        """Trimmed, and without a label word (it could never be sent). `422 invalid_ready_reply`
        for an empty or too long text."""
        limit = int(await get_setting(self.s, "message_max_chars"))
        out: list[str | None] = []
        for name, text, cap in (("title", title, TITLE_MAX), ("body", body, limit)):
            if text is None:
                out.append(None)
                continue
            text = text.strip()
            if not 1 <= len(text) <= cap:
                raise ValidationFailedError(
                    f"the {name} of a ready reply holds 1 to {cap} characters",
                    "invalid_ready_reply",
                )
            await refuse_labels(self.s, text, name)
            out.append(text)
        return out[0], out[1]

    async def create(self, profile_id: uuid.UUID, title: str, body: str) -> ReadyReply:
        title, body = await self._clean(title, body)
        live = await self._live(profile_id)
        if len(live) >= int(await get_setting(self.s, "ready_replies_max")):
            raise ConflictError(
                "a store keeps a limited number of ready replies", "ready_replies_full"
            )
        reply = ReadyReply(
            profile_id=profile_id,
            title=title,
            body=body,
            sort=(max((r.sort for r in live), default=-1) + 1),
        )
        self.s.add(reply)
        await self.s.flush()
        await self.s.refresh(reply)
        return reply

    async def update(
        self, profile_id: uuid.UUID, reply_id: uuid.UUID, title: str | None, body: str | None
    ) -> ReadyReply:
        reply = await self._get(profile_id, reply_id)
        title, body = await self._clean(title, body)
        if title is not None:
            reply.title = title
        if body is not None:
            reply.body = body
        await self.s.flush()
        await self.s.refresh(reply)
        return reply

    async def remove(self, profile_id: uuid.UUID, reply_id: uuid.UUID) -> None:
        reply = await self._get(profile_id, reply_id)
        reply.removed_at = datetime.now(UTC)
        await self.s.flush()
