"""DSH-8, "Stock" and "Sorties": what is left, what sells, the reception of stock, the releases.

- **Stock** (`GET /me/store/stock`): for each product of the store that is online, paused,
  scheduled or waiting for a moderator, its total stock and each cell of the grid with its stock,
  the units sold in the last `store_stock_days` (14) days (an order that came back, was declined or
  cancelled is not a sale), the days the stock lasts at that pace (none when nothing sold) and how
  many readers wait for the cell to come back (a number, never who). `forecast_14d` is the units
  the product sells in 14 days if the pace of the last 14 days holds.
- **Reception** (`POST /me/store/products/{id}/reception`): "j'ai reçu du stock". The quantities
  are added to the cells (several at once), the history gets `stock_received {cells, total}`, and a
  cell that was at 0 on a product that has been online writes `back_in_stock` and the outbox job
  that tells the readers who waited, once each (CAT-9, `catalogue/alerts.py`).
- **Releases** (`GET /me/store/releases`): scheduled products (`upcoming`) and the products put
  online in the last `store_releases_days` (30) days with their first week in numbers: times seen,
  orders, saves (counts only; the store's own account does not count as a save).
"""

import uuid
from collections import defaultdict
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.store_market_schemas import (
    ReceptionIn,
    ReleaseRecentOut,
    ReleasesOut,
    ReleaseUpcomingOut,
    StockCellOut,
    StockOut,
    StockProductOut,
)
from app.models.catalogue import Product, ProductOptionValue, ProductVariant, ProductView
from app.models.commerce import Order, OrderLine
from app.models.community import Reaction
from app.models.users import User
from app.services.catalogue.alerts import matches
from app.services.catalogue.common import (
    FREE_KEY,
    ensure_editable,
    log_event,
    log_stock_crossing,
    owned_product,
    refresh_completeness,
    stock_of,
)
from app.services.my_store import MyStoreRef, require_my_verified_store
from app.services.order_flow import CLOSED
from app.services.store_market.common import InvalidOptionsError, int_setting, waiting_options

STOCK_STATUSES = ("published", "paused", "scheduled", "review")  # what has a stock to follow
WEEK = timedelta(days=7)


def canon(options: dict[str, str]) -> tuple[tuple[str, str], ...]:
    """A cell's options as a comparable key."""
    return tuple(sorted((str(k), str(v)) for k, v in options.items()))


class StockService:
    def __init__(self, session: AsyncSession):
        self.s = session

    # ---------- stock ----------

    async def stock(self, user: User) -> StockOut:
        ref = await require_my_verified_store(self.s, user)
        products = list(
            await self.s.scalars(
                select(Product)
                .where(
                    Product.profile_id == ref.profile.id,
                    Product.status.in_(STOCK_STATUSES),
                    Product.removed_at.is_(None),
                )
                .order_by(Product.name, Product.id)
            )
        )
        return StockOut(products=await self._rows(ref, products))

    async def _sold(self, ref: MyStoreRef, product_ids: list[uuid.UUID]) -> dict[uuid.UUID, int]:
        """Units sold per cell (variant id) over the stock window: orders that are not closed."""
        days = await int_setting(self.s, "store_stock_days")
        rows = await self.s.execute(
            select(OrderLine.variant_id, func.sum(OrderLine.quantity))
            .join(Order, Order.id == OrderLine.order_id)
            .where(
                Order.store_profile_id == ref.profile.id,
                OrderLine.product_id.in_(product_ids),
                OrderLine.variant_id.is_not(None),
                ~Order.status.in_(sorted(CLOSED)),
                Order.created_at >= datetime.now(UTC) - timedelta(days=days),
            )
            .group_by(OrderLine.variant_id)
        )
        return {variant_id: int(qty) for variant_id, qty in rows}

    async def _option_order(self, products: list[Product]) -> dict[tuple[str, str], int]:
        """(axis, value) -> its place in the lookup table, to list the cells in a natural order."""
        axes = {axis for p in products for axis in p.option_axes}
        if not axes:
            return {}
        rows = await self.s.execute(
            select(
                ProductOptionValue.axis_code, ProductOptionValue.code, ProductOptionValue.sort
            ).where(ProductOptionValue.axis_code.in_(axes))
        )
        return {(axis, code): int(sort) for axis, code, sort in rows}

    @staticmethod
    def _cell_key(product: Product, options: dict[str, str], order: dict[tuple[str, str], int]):
        key: list[tuple[int, str]] = []
        for axis in product.option_axes:
            value = options.get(axis, "")
            key.append((order.get((axis, value), 9999), value))
        if FREE_KEY in options:
            values = list((product.free_option or {}).get("values", []))
            value = options[FREE_KEY]
            key.append((values.index(value) if value in values else 9999, value))
        return key

    async def _rows(self, ref: MyStoreRef, products: list[Product]) -> list[StockProductOut]:
        if not products:
            return []
        ids = [p.id for p in products]
        window = await int_setting(self.s, "store_stock_days")
        variants: dict[uuid.UUID, list[ProductVariant]] = defaultdict(list)
        for v in await self.s.scalars(
            select(ProductVariant)
            .where(ProductVariant.product_id.in_(ids), ProductVariant.removed_at.is_(None))
            .execution_options(populate_existing=True)
        ):
            variants[v.product_id].append(v)
        sold = await self._sold(ref, ids)
        waiting = await waiting_options(self.s, set(ids))
        order = await self._option_order(products)
        rows = []
        for product in products:
            cells = sorted(
                variants[product.id],
                key=lambda v, p=product: self._cell_key(p, v.options, order),
            )
            out_cells = []
            for v in cells:
                units = sold.get(v.id, 0)
                out_cells.append(
                    StockCellOut(
                        options=dict(v.options),
                        stock=v.stock,
                        sold_14d=units,
                        days_left=round(v.stock * window / units, 1) if units else None,
                        waiting=sum(
                            1
                            for wanted in waiting.get(product.id, [])
                            if matches(wanted, v.options)
                        ),
                    )
                )
            rows.append(
                StockProductOut(
                    product_id=product.id,
                    name=product.name,
                    total=sum(c.stock for c in out_cells),
                    cells=out_cells,
                    forecast_14d=sum(c.sold_14d for c in out_cells),
                )
            )
        return rows

    # ---------- reception ----------

    async def reception(
        self, user: User, product_id: uuid.UUID, body: ReceptionIn
    ) -> StockProductOut:
        """Adds the quantities to the product's cells. `422 invalid_options` when a cell is not
        one of the product's grid (or there are too many cells, or too many units for a cell)."""
        ref = await require_my_verified_store(self.s, user)
        product = await owned_product(self.s, ref.profile.id, product_id, lock=True)
        ensure_editable(product)
        if len(body.cells) > await int_setting(self.s, "store_reception_cells_max"):
            raise InvalidOptionsError("too many cells in one reception")
        wanted: dict[tuple[tuple[str, str], ...], int] = {}
        for cell in body.cells:
            key = canon(cell.options)
            wanted[key] = wanted.get(key, 0) + cell.quantity
        cells = {
            canon(v.options): v
            for v in await self.s.scalars(
                select(ProductVariant)
                .where(ProductVariant.product_id == product.id, ProductVariant.removed_at.is_(None))
                .with_for_update()
                .execution_options(populate_existing=True)
            )
        }
        unknown = [dict(key) for key in wanted if key not in cells]
        if unknown:
            raise InvalidOptionsError(f"not a cell of this product: {unknown[0]}")
        most = await int_setting(self.s, "store_reception_quantity_max")
        if any(units > most or cells[key].stock + units > most for key, units in wanted.items()):
            raise InvalidOptionsError(f"at most {most} units for a cell")
        crossings: list[tuple[dict[str, str], int, int]] = []
        received = []
        for key, units in wanted.items():
            cell = cells[key]
            old = cell.stock
            cell.stock = old + units
            received.append({"options": dict(cell.options), "quantity": units, "stock": cell.stock})
            crossings.append((dict(cell.options), old, cell.stock))
        await self.s.flush()
        _, total = await stock_of(self.s, product.id)
        log_event(self.s, product.id, "stock_received", {"cells": received, "total": total})
        for options, old, new in crossings:
            log_stock_crossing(self.s, product, options, old, new, total)
        product.updated_at = datetime.now(UTC)
        await refresh_completeness(self.s, product)
        await self.s.flush()
        return (await self._rows(ref, [product]))[0]

    # ---------- releases ----------

    async def releases(self, user: User) -> ReleasesOut:
        ref = await require_my_verified_store(self.s, user)
        cap = await int_setting(self.s, "store_releases_rows_max")
        upcoming = await self.s.scalars(
            select(Product)
            .where(
                Product.profile_id == ref.profile.id,
                Product.status == "scheduled",
                Product.release_at.is_not(None),
                Product.removed_at.is_(None),
            )
            .order_by(Product.release_at, Product.id)
            .limit(cap)
        )
        since = datetime.now(UTC) - timedelta(days=await int_setting(self.s, "store_releases_days"))
        recent = list(
            await self.s.scalars(
                select(Product)
                .where(
                    Product.profile_id == ref.profile.id,
                    Product.published_at >= since,
                    Product.status.in_(("published", "paused")),
                    Product.removed_at.is_(None),
                )
                .order_by(Product.published_at.desc(), Product.id)
                .limit(cap)
            )
        )
        views, orders, saves = await self._first_week([p.id for p in recent], user)
        return ReleasesOut(
            upcoming=[
                ReleaseUpcomingOut(product_id=p.id, name=p.name, publish_at=p.release_at)
                for p in upcoming
            ],
            recent=[
                ReleaseRecentOut(
                    product_id=p.id,
                    name=p.name,
                    published_at=p.published_at,
                    views_7d=views.get(p.id, 0),
                    orders_7d=orders.get(p.id, 0),
                    saves_7d=saves.get(p.id, 0),
                )
                for p in recent
            ],
        )

    async def _first_week(
        self, ids: list[uuid.UUID], user: User
    ) -> tuple[dict[uuid.UUID, int], dict[uuid.UUID, int], dict[uuid.UUID, int]]:
        """Per product, over the last 7 days: times seen, orders (closed ones out), saves (the
        store's own account out)."""
        if not ids:
            return {}, {}, {}
        since = datetime.now(UTC) - WEEK
        views = dict(
            (
                await self.s.execute(
                    select(ProductView.product_id, func.count())
                    .where(ProductView.product_id.in_(ids), ProductView.created_at >= since)
                    .group_by(ProductView.product_id)
                )
            ).all()
        )
        orders = dict(
            (
                await self.s.execute(
                    select(OrderLine.product_id, func.count(func.distinct(Order.id)))
                    .join(Order, Order.id == OrderLine.order_id)
                    .where(
                        OrderLine.product_id.in_(ids),
                        ~Order.status.in_(sorted(CLOSED)),
                        Order.created_at >= since,
                    )
                    .group_by(OrderLine.product_id)
                )
            ).all()
        )
        saves = dict(
            (
                await self.s.execute(
                    select(Reaction.target_id, func.count())
                    .where(
                        Reaction.target_type == "product",
                        Reaction.kind == "save",
                        Reaction.target_id.in_(ids),
                        Reaction.created_at >= since,
                        Reaction.user_id != user.id,
                    )
                    .group_by(Reaction.target_id)
                )
            ).all()
        )
        return views, orders, saves
