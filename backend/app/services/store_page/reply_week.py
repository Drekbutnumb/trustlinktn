"""The store page's "Quand elle répond" (Infos tab): the store's reply time, day by day of the week.

The same waits as the reply time of the facts record (`conversations/reply_time.py`, MSG-6): over
the last `reply_time_days` days, each time a buyer wrote and nobody from the store had answered yet,
the time until the store's next message. Each wait belongs to the day the buyer wrote (Tunis time);
a day's number is the median of its waits. Under `reply_time_min_samples` waits in all there is no
series (None), as there is no reply time: a few answers say nothing. A message a moderator removed
counts for nothing.

A fact of the store's answers, never a mark: the store can neither edit nor hide it.
"""

import uuid
from datetime import UTC, datetime, timedelta
from statistics import median

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.store_page_schemas import ReplyDayOut
from app.core.tz import TUNIS
from app.models.messaging import Conversation, ConversationMessage
from app.services.conversations.common import BUYER, STORE
from app.services.settings import get_setting
from app.services.store_details import DAYS


def dated_waits(rows: list[tuple[uuid.UUID, str, datetime]]) -> list[tuple[datetime, timedelta]]:
    """(when the buyer wrote, how long she waited) in messages ordered by (conversation, time): a
    run of buyer messages waits from its first message until the store's next one."""
    out: list[tuple[datetime, timedelta]] = []
    pending: dict[uuid.UUID, datetime] = {}
    for conversation_id, side, at in rows:
        if side == BUYER:
            pending.setdefault(conversation_id, at)
        elif side == STORE and conversation_id in pending:
            asked = pending.pop(conversation_id)
            out.append((asked, at - asked))
    return out


def week_of(waits: list[tuple[datetime, timedelta]]) -> list[ReplyDayOut]:
    """The seven days, Monday first: each day's median wait in hours (two decimals)."""
    by_day: dict[str, list[float]] = {d: [] for d in DAYS}
    for asked, wait in waits:
        by_day[DAYS[asked.astimezone(TUNIS).weekday()]].append(wait.total_seconds())
    return [
        ReplyDayOut(
            day=d,  # type: ignore[arg-type]
            hours=round(median(by_day[d]) / 3600, 2) if by_day[d] else None,
            answers=len(by_day[d]),
        )
        for d in DAYS
    ]


async def reply_week(
    session: AsyncSession, store_profile_id: uuid.UUID, now: datetime | None = None
) -> list[ReplyDayOut] | None:
    """The store's reply time day by day, or None under the minimum of answers."""
    since = (now or datetime.now(UTC)) - timedelta(
        days=int(await get_setting(session, "reply_time_days"))
    )
    rows = (
        await session.execute(
            select(
                ConversationMessage.conversation_id,
                ConversationMessage.side,
                ConversationMessage.created_at,
            )
            .join(Conversation, Conversation.id == ConversationMessage.conversation_id)
            .where(
                Conversation.store_profile_id == store_profile_id,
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
    waits = dated_waits([(c, side, at) for c, side, at in rows])
    if len(waits) < int(await get_setting(session, "reply_time_min_samples")):
        return None
    return week_of(waits)
