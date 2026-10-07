"""Who really bought what a post shares (COM-4, "achat vérifié").

A shared product's card says `verified_purchase` when the writer ordered that product on the Marché
and the order is finished: the parcel reached her (status `delivered`; a cancelled, declined,
refused or returned order is not a purchase). A store sharing its own product never has the mark
(it does not buy from itself), and nobody else's orders count. Only a yes or no is told: never the
order, its date or its store.
"""

import uuid
from collections.abc import Iterable

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.commerce import Order, OrderLine

FINISHED = "delivered"  # the order state of a parcel that reached the buyer

Pair = tuple[uuid.UUID, uuid.UUID]  # (user id, product id)


async def verified_buyers(session: AsyncSession, pairs: Iterable[Pair]) -> set[Pair]:
    """Of these (user, product) pairs, the ones where the user has a finished Marché order of the
    product. One query for a whole page of posts."""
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
