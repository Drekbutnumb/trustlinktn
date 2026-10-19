import uuid
from collections.abc import Iterable

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.commerce import Order, OrderLine

FINISHED = "delivered"

Pair = tuple[uuid.UUID, uuid.UUID]


async def verified_buyers(session: AsyncSession, pairs: Iterable[Pair]) -> set[Pair]:
    wanted = set(pairs)
    if not wanted:
        return set()
    rows = await session.execute(
        select(Order.buyer_user_id, OrderLine.product_id)
        .join(OrderLine, OrderLine.order_id == Order.id)
        .where(
            Order.status == FINISHED,
            Order.buyer_user_id.in_({user for user, _ in wanted}),
            OrderLine.product_id.in_({product for _, product in wanted}),
        )
        .distinct()
    )
    return {(user, product) for user, product in rows if (user, product) in wanted}
