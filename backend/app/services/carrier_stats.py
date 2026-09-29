"""Delivery company facts from the order book (objective numbers, not complaints).

Orders recorded by verified stores, confirmed by the buyer (OTP), that reached the
carrier (shipped or later). Shown only with enough orders from enough different
stores to mean something (settings carrier_stats_min_orders / carrier_stats_min_stores),
so one store can't make up a carrier's numbers.
"""

from dataclasses import dataclass

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.commerce import Order
from app.services.settings import get_setting

HANDED_OVER = ("shipped", "delivered", "refused", "returned")


@dataclass
class CarrierStats:
    orders: int = 0
    delivered: int = 0
    refused: int = 0
    returned: int = 0
    delivered_rate: float | None = None  # of finished orders
    avg_days_to_deliver: float | None = None
    enough_data: bool = False


async def carrier_stats(session: AsyncSession, carrier_code: str) -> CarrierStats:
    counted = (
        Order.carrier_code == carrier_code,
        Order.status.in_(HANDED_OVER),
        Order.buyer_confirmed_at.is_not(None),
    )
    by_status = dict(
        (
            await session.execute(
                select(Order.status, func.count()).where(*counted).group_by(Order.status)
            )
        ).all()
    )
    stores = await session.scalar(
        select(func.count(func.distinct(Order.store_profile_id))).where(*counted)
    )
    stats = CarrierStats(
        orders=sum(by_status.values()),
        delivered=by_status.get("delivered", 0),
        refused=by_status.get("refused", 0),
        returned=by_status.get("returned", 0),
    )
    stats.enough_data = stats.orders >= int(
        await get_setting(session, "carrier_stats_min_orders")
    ) and (stores or 0) >= int(await get_setting(session, "carrier_stats_min_stores"))
    if not stats.enough_data:
        return CarrierStats(orders=stats.orders)  # too few orders: no rates
    finished = stats.delivered + stats.refused + stats.returned
    if finished:
        stats.delivered_rate = round(stats.delivered / finished, 3)
    days = await session.scalar(
        select(
            func.avg(func.extract("epoch", Order.delivered_at - Order.created_at) / 86400)
        ).where(*counted, Order.delivered_at.is_not(None))
    )
    stats.avg_days_to_deliver = round(float(days), 1) if days is not None else None
    return stats
