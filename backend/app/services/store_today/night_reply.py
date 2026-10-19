from datetime import datetime, time, timedelta

from sqlalchemy import exists, select, tuple_
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.tz import TUNIS
from app.models.messaging import Conversation, ConversationAutoReply, ConversationMessage
from app.services.settings import get_setting
from app.services.store_today.rules import rules_of

NIGHT = "night"


def window_start(now: datetime, from_hour: int, until_hour: int) -> datetime | None:
    local = now.astimezone(TUNIS)
    hour = local.hour
    if from_hour == until_hour:
        return None
    if from_hour > until_hour:
        if hour >= from_hour:
            day = local.date()
        elif hour < until_hour:
            day = local.date() - timedelta(days=1)
        else:
            return None
    elif from_hour <= hour < until_hour:
        day = local.date()
    else:
        return None
    return datetime.combine(day, time(from_hour), tzinfo=TUNIS)


async def answer_at_night(
    session: AsyncSession, conv: Conversation, at: datetime
) -> ConversationAutoReply | None:
    if not (await rules_of(session, conv.store_profile_id)).night_reply:
        return None
    start = window_start(
        at,
        int(await get_setting(session, "store_night_reply_from_hour")),
        int(await get_setting(session, "store_night_reply_until_hour")),
    )
    if start is None:
        return None
    answered = await session.scalar(
        select(
            exists().where(
                ConversationAutoReply.conversation_id == conv.id,
                ConversationAutoReply.created_at >= start,
            )
        )
    )
    awake = await session.scalar(
        select(
            exists().where(
                ConversationMessage.conversation_id == conv.id,
                ConversationMessage.side == "store",
                ConversationMessage.removed_at.is_(None),
                ConversationMessage.created_at >= start,
            )
        )
    )
    if answered or awake:
        return None
    reply = ConversationAutoReply(
        conversation_id=conv.id,
        kind=NIGHT,
        body=str(await get_setting(session, "store_night_reply_text")),
        created_at=at + timedelta(microseconds=1),
    )
    session.add(reply)
    await session.flush()
    return reply


async def auto_replies_of(
    session: AsyncSession,
    conversation_id,
    *,
    before: tuple[datetime, object] | None,
    limit: int,
) -> list[ConversationAutoReply]:
    stmt = select(ConversationAutoReply).where(
        ConversationAutoReply.conversation_id == conversation_id
    )
    if before is not None:
        stmt = stmt.where(
            tuple_(ConversationAutoReply.created_at, ConversationAutoReply.id) < tuple_(*before)
        )
    return list(
        await session.scalars(
            stmt.order_by(
                ConversationAutoReply.created_at.desc(), ConversationAutoReply.id.desc()
            ).limit(limit)
        )
    )
