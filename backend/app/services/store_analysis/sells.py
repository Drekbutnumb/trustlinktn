"""Answers 2 and 3 of "Quatre réponses": what sells, and is it as pictured.

- Sells: for each product of the store seen, saved or ordered in the period: the people who saw it
  and who opened its window (a reader counts once per product, from `product_views`), the saves of
  the period, the orders of the period (cancelled and declined ones are not orders), and the orders
  per 100 people who saw it. Under `audience_min_people` people, the views, the opens and the rate
  are hidden (`under_five`).
- Pictured: "Est-ce comme sur la photo ?" as the buyer answered at reception, counted only once the
  answer is shown (both sides answered, or the 7-day timer: `outcome_shown_at`), by the day it was
  shown. The store cannot edit the answers; no one is named.
"""

import uuid

from sqlalchemy import distinct, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.store_analysis_schemas import (
    AnalysisPicturedOut,
    AnalysisPicturedProductOut,
    AnalysisSellsRowOut,
)
from app.models.catalogue import Product, ProductView
from app.models.commerce import Order, OrderLine
from app.models.community import Reaction
from app.services.settings import get_setting
from app.services.store_analysis.common import Period, hidden, min_people

NOT_ORDERS = ("cancelled", "declined")  # an order that never happened


def counted_sql():
    """SQL condition: a real order (not cancelled by the buyer's silence, not declined)."""
    return Order.status.notin_(NOT_ORDERS)


class SellsService:
    def __init__(self, session: AsyncSession):
        self.s = session

    async def sells(self, profile_id: uuid.UUID, period: Period) -> list[AnalysisSellsRowOut]:
        minimum = await min_people(self.s)
        rows_max = int(await get_setting(self.s, "analysis_rows_max"))
        products = {
            pid: name
            for pid, name in (
                await self.s.execute(
                    select(Product.id, Product.name).where(
                        Product.profile_id == profile_id, Product.removed_at.is_(None)
                    )
                )
            ).all()
        }
        if not products:
            return []
        people = {
            pid: (seen, opened)
            for pid, seen, opened in (
                await self.s.execute(
                    select(
                        ProductView.product_id,
                        func.count(distinct(ProductView.viewer_key)),
                        func.count(distinct(ProductView.viewer_key)).filter(ProductView.opened),
                    )
                    .where(
                        ProductView.store_profile_id == profile_id,
                        ProductView.created_at >= period.start,
                        ProductView.created_at < period.end,
                    )
                    .group_by(ProductView.product_id)
                )
            ).all()
        }
        saves = dict(
            (
                await self.s.execute(
                    select(Reaction.target_id, func.count())
                    .where(
                        Reaction.target_type == "product",
                        Reaction.kind == "save",
                        Reaction.target_id.in_(list(products)),
                        Reaction.created_at >= period.start,
                        Reaction.created_at < period.end,
                    )
                    .group_by(Reaction.target_id)
                )
            ).all()
        )
        orders = dict(
            (
                await self.s.execute(
                    select(OrderLine.product_id, func.count(distinct(Order.id)))
                    .join(Order, Order.id == OrderLine.order_id)
                    .where(
                        Order.store_profile_id == profile_id,
                        counted_sql(),
                        Order.created_at >= period.start,
                        Order.created_at < period.end,
                    )
                    .group_by(OrderLine.product_id)
                )
            ).all()
        )
        out = []
        for pid, name in products.items():
            seen, opened = people.get(pid, (0, 0))
            n_saves, n_orders = saves.get(pid, 0), orders.get(pid, 0)
            if not (seen or n_saves or n_orders):
                continue
            under = seen > 0 and hidden(seen, minimum)
            out.append(
                AnalysisSellsRowOut(
                    product_id=pid,
                    name=name,
                    views=None if under else seen,
                    opens=None if under else opened,
                    saves=n_saves,
                    orders=n_orders,
                    rate=None if (seen == 0 or under) else round(n_orders * 100.0 / seen, 1),
                    under_five=under,
                )
            )
        out.sort(key=lambda r: (-r.orders, -(r.views or 0), r.name))
        return out[:rows_max]

    async def pictured(self, profile_id: uuid.UUID, period: Period) -> AnalysisPicturedOut:
        shown = (
            Order.store_profile_id == profile_id,
            Order.outcome_shown_at.is_not(None),
            Order.as_pictured.is_not(None),
            Order.outcome_shown_at >= period.start,
            Order.outcome_shown_at < period.end,
        )
        yes, no = (
            await self.s.execute(
                select(
                    func.count().filter(Order.as_pictured.is_(True)),
                    func.count().filter(Order.as_pictured.is_(False)),
                ).where(*shown)
            )
        ).one()
        names = dict(
            (
                await self.s.execute(
                    select(Product.id, Product.name).where(Product.profile_id == profile_id)
                )
            ).all()
        )
        per_product = (
            await self.s.execute(
                select(
                    OrderLine.product_id,
                    func.count(distinct(Order.id)).filter(Order.as_pictured.is_(True)),
                    func.count(distinct(Order.id)).filter(Order.as_pictured.is_(False)),
                )
                .join(Order, Order.id == OrderLine.order_id)
                .where(*shown)
                .group_by(OrderLine.product_id)
            )
        ).all()
        rows = [
            AnalysisPicturedProductOut(product_id=pid, name=names.get(pid, ""), yes=y, no=n)
            for pid, y, n in per_product
            if pid in names
        ]
        rows.sort(key=lambda r: (-(r.yes + r.no), r.name))
        return AnalysisPicturedOut(yes=yes, no=no, products=rows)
