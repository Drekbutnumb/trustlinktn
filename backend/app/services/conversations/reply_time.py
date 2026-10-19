import uuid
from datetime import UTC, datetime, timedelta
from statistics import median

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.messaging import Conversation, ConversationMessage
from app.services.conversations.common import BUYER, STORE
from app.services.settings import get_setting


def waits(rows: list[tuple[uuid.UUID, str, datetime]]) -> list[timedelta]:
    out: list[timedelta] = []
    pending: dict[uuid.UUID, datetime] = {}
    for conversation_id, side, at in rows:
        if side == BUYER:
            pending.setdefault(conversation_id, at)
        elif side == STORE and conversation_id in pending:
            out.append(at - pending.pop(conversation_id))
    return out


async def reply_hours_many(
    session: AsyncSession, store_profile_ids: list[uuid.UUID], now: datetime | None = None
) -> dict[uuid.UUID, float | None]:
    if not store_profile_ids:
        return {}
    since = (now or datetime.now(UTC)) - timedelta(
        days=int(await get_setting(session, "reply_time_days"))
    )
    rows = (
        await session.execute(
            select(
                Conversation.store_profile_id,
                ConversationMessage.conversation_id,
                ConversationMessage.side,
                ConversationMessage.created_at,
            )
            .join(Conversation, Conversation.id == ConversationMessage.conversation_id)
            .where(
                Conversation.store_profile_id.in_(store_profile_ids),
                ConversationMessage.created_at >= since,
                ConversationMessage.removed_at.is_(None),
            )
            .order_by(
                ConversationMessage.conversation_id,
                ConversationMessage.created_at,
                ConversationMessage.id,
            )
        )
    ).all()
    by_store: dict[uuid.UUID, list[tuple[uuid.UUID, str, datetime]]] = {}
    for profile_id, conversation_id, side, at in rows:
        by_store.setdefault(profile_id, []).append((conversation_id, side, at))
    minimum = int(await get_setting(session, "reply_time_min_samples"))
    out: dict[uuid.UUID, float | None] = {}
    for profile_id in store_profile_ids:
        samples = waits(by_store.get(profile_id, []))
        out[profile_id] = (
            round(median(w.total_seconds() for w in samples) / 3600, 2)
            if len(samples) >= minimum
            else None
        )
    return out


async def reply_hours(
    session: AsyncSession, store_profile_id: uuid.UUID, now: datetime | None = None
) -> float | None:
    return (await reply_hours_many(session, [store_profile_id], now))[store_profile_id]
