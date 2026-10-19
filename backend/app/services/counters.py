from dataclasses import dataclass

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.commerce import Order
from app.models.users import User
from app.services.conversations.queries import messages_unread
from app.services.dispute_moves import dispute_moves
from app.services.inbox import unread_count
from app.services.my_store import NoStoreError, StoreNotVerifiedError
from app.services.permissions import has_verified_store
from app.services.saved.unseen import count as saved_unseen
from app.services.store_today.today import TodayService

_TO_RECEIVE = ("shipped", "delivered")


@dataclass(frozen=True)
class Counters:
    notifications_unread: int
    disputes_to_answer: int
    orders_to_act: int
    store_to_do: int | None
    messages_unread: int | None = None
    saved_unseen: int = 0


async def disputes_to_answer(session: AsyncSession, user: User) -> int:
    return len(await dispute_moves(session, user))


async def buyer_orders_to_act(session: AsyncSession, user: User) -> int:
    mine = or_(
        Order.buyer_user_id == user.id, Order.buyer_identifier_id == user.phone_identifier_id
    )
    to_confirm = (Order.buyer_confirmed_at.is_(None)) & (Order.status == "pending_confirmation")
    to_receive = (
        Order.status.in_(_TO_RECEIVE)
        & ((Order.source == "book") | (Order.status == "delivered"))
        & Order.buyer_received_at.is_(None)
        & Order.buyer_not_received_at.is_(None)
    )
    return int(
        await session.scalar(
            select(func.count()).select_from(Order).where(mine, or_(to_confirm, to_receive))
        )
        or 0
    )


async def store_to_do(session: AsyncSession, user: User) -> int | None:
    verified = await has_verified_store(session, user)
    if user.account_type != "store" and not verified:
        return None
    if not verified:
        return 1
    try:
        return await TodayService(session).task_count(user)
    except (NoStoreError, StoreNotVerifiedError):
        return 1


async def my_counters(session: AsyncSession, user: User) -> Counters:
    return Counters(
        notifications_unread=await unread_count(session, user.id),
        disputes_to_answer=await disputes_to_answer(session, user),
        orders_to_act=await buyer_orders_to_act(session, user),
        store_to_do=await store_to_do(session, user),
        messages_unread=await messages_unread(session, user.id),
        saved_unseen=await saved_unseen(session, user.id),
    )
