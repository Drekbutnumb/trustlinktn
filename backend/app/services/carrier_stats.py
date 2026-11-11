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
    delivered_rate: float | None = None
    avg_days_to_deliver: float | None = None
    enough_data: bool = False


async def carrier_stats(session: AsyncSession, carrier_code: str) -> CarrierStats:
    return (await carriers_stats(session, [carrier_code]))[carrier_code]


async def carriers_stats(session: AsyncSession, codes: list[str]) -> dict[str, CarrierStats]:
    if not codes:
        return {}
    counted = (
        Order.carrier_code.in_(codes),
        Order.status.in_(HANDED_OVER),
        Order.buyer_confirmed_at.is_not(None),
    )
    by_status: dict[str, dict[str, int]] = {c: {} for c in codes}
    for code, status, n in await session.execute(
        select(Order.carrier_code, Order.status, func.count())
        .where(*counted)
        .group_by(Order.carrier_code, Order.status)
    ):
        by_status[code][status] = n
    stores = dict(
        (
            await session.execute(
                select(Order.carrier_code, func.count(func.distinct(Order.store_profile_id)))
                .where(*counted)
                .group_by(Order.carrier_code)
            )
        ).all()
    )
    min_orders = int(await get_setting(session, "carrier_stats_min_orders"))
    min_stores = int(await get_setting(session, "carrier_stats_min_stores"))
    out: dict[str, CarrierStats] = {}
    for code in codes:
        counts = by_status[code]
        stats = CarrierStats(
            orders=sum(counts.values()),
            delivered=counts.get("delivered", 0),
            refused=counts.get("refused", 0),
            returned=counts.get("returned", 0),
        )
        stats.enough_data = stats.orders >= min_orders and stores.get(code, 0) >= min_stores
        if not stats.enough_data:
            out[code] = CarrierStats(orders=stats.orders)
            continue
        finished = stats.delivered + stats.refused + stats.returned
        if finished:
            stats.delivered_rate = round(stats.delivered / finished, 3)
        out[code] = stats
    enough = [c for c, st in out.items() if st.enough_data]
    if enough:
        days = dict(
            (
                await session.execute(
                    select(
                        Order.carrier_code,
                        func.avg(
                            func.extract("epoch", Order.delivered_at - Order.created_at) / 86400
                        ),
                    )
                    .where(
                        Order.carrier_code.in_(enough),
                        Order.status.in_(HANDED_OVER),
                        Order.buyer_confirmed_at.is_not(None),
                        Order.delivered_at.is_not(None),
                    )
                    .group_by(Order.carrier_code)
                )
            ).all()
        )
        for code in enough:
            d = days.get(code)
            out[code].avg_days_to_deliver = round(float(d), 1) if d is not None else None
    return out
