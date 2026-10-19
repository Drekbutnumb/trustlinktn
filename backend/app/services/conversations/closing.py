from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.commerce import Order
from app.models.messaging import Conversation
from app.services.settings import get_setting


async def close_conversations(session: AsyncSession, now: datetime | None = None) -> int:
    now = now or datetime.now(UTC)
    days = int(await get_setting(session, "conversation_close_days"))
    touched = set()
    finished = func.coalesce(Order.closed_at, Order.buyer_received_at)
    stamping = await session.execute(
        select(Conversation, finished)
        .join(Order, Order.id == Conversation.order_id)
        .where(Conversation.closes_at.is_(None), finished.is_not(None))
        .with_for_update(of=Conversation, skip_locked=True)
    )
    for conv, done in stamping.all():
        conv.closes_at = done + timedelta(days=days)
        touched.add(conv.id)
    due = await session.scalars(
        select(Conversation)
        .where(Conversation.closed_at.is_(None), Conversation.closes_at <= now)
        .with_for_update(skip_locked=True)
    )
    for conv in due:
        conv.closed_at = now
        touched.add(conv.id)
    await session.flush()
    return len(touched)
