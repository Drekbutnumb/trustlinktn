"""The store's reply time (MSG-6): a fact on its page and in its conversations, never a mark.

Over the last `reply_time_days` days: each time a buyer wrote and nobody from the store had answered
yet, the time until the store's next message. The median of those waits, in hours, once there are at
least `reply_time_min_samples` of them; under that, nothing (None): three answers are the least that
say something. A message a moderator removed counts for nothing.
"""

import uuid
from datetime import UTC, datetime, timedelta
from statistics import median

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.messaging import Conversation, ConversationMessage
from app.services.conversations.common import BUYER, STORE
from app.services.settings import get_setting


def waits(rows: list[tuple[uuid.UUID, str, datetime]]) -> list[timedelta]:
    """The waits in messages ordered by (conversation, time): a run of buyer messages waits from
    its first message until the store's next one."""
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
    """`reply_hours` of many stores with one query (by profile id): the median reply time in hours
    (two decimals), None under the minimum."""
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
    for profile_id, conversation_id, side, at in rows:  # a conversation has one store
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
    """The median reply time of the store in hours (two decimals), None under the minimum."""
    return (await reply_hours_many(session, [store_profile_id], now))[store_profile_id]
