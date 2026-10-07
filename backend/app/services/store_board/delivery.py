"""The delivery board of a store (DLV-4; drawing `dashboard-desktop`, tab Livraison).

One answer for the four sections: the companies the store works with, the parcels on their way,
the parcels that come back, and the money the companies hold. Two ticks, both the store's own:
"the carrier paid it back" and "the parcel came back" (its stock goes on sale again).

Rules that bite:
- no money passes through the site: the cash is paid to the carrier by the buyer at the door, and
  the store ticks what the carrier paid back (one tick per parcel, never undone);
- only the store's own orders; a buyer's phone and address never appear (a place is the
  governorate and the city, as on the store's order list);
- every tick is written to the audit log.
"""

import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import and_, case, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.store_board_schemas import (
    BoardCarrierOut,
    BoardCarrierRefOut,
    BoardCashOrderOut,
    BoardCashOut,
    BoardReturnOut,
    BoardTransitOut,
    CameBackOut,
    DeliveryBoardOut,
    RemittedOut,
)
from app.models.commerce import Carrier, Order, OrderLine
from app.models.stores import Governorate
from app.models.users import User
from app.services.audit import audit
from app.services.my_store import require_my_verified_store
from app.services.order_flow import give_stock_back
from app.services.settings import get_setting
from app.services.store_board.common import (
    BACK_STATUSES,
    CURRENCY,
    PAID_BACK_DAYS,
    AlreadyRemittedError,
    InvalidAmountError,
    NotRemittableError,
    NotReturnedError,
    cash_waiting_sql,
    since_delivered_sql,
    store_order,
    whole_days,
)
from app.services.store_page.common import code_name

THREE = Decimal("0.001")


def _money(value) -> Decimal:
    return Decimal(str(value or 0)).quantize(THREE)


class DeliveryBoardService:
    def __init__(self, session: AsyncSession):
        self.s = session

    async def _int(self, key: str) -> int:
        return int(await get_setting(self.s, key))

    # ---------- the board ----------

    async def board(self, user: User) -> DeliveryBoardOut:
        ref = await require_my_verified_store(self.s, user)
        pid = ref.profile.id
        now = datetime.now(UTC)
        over_days = await self._int("cash_waiting_days")
        rows_max = await self._int("store_board_rows_max")
        carriers = {c.code: c for c in await self.s.scalars(select(Carrier))}
        places = {g.code: g for g in await self.s.scalars(select(Governorate))}

        def carrier_ref(code: str | None) -> BoardCarrierRefOut | None:
            row = carriers.get(code or "")
            return BoardCarrierRefOut(code=row.code, name=row.name) if row else None

        def place(code: str | None):
            return code_name(places[code]) if code in places else None

        return DeliveryBoardOut(
            carriers=await self._carriers(pid, now, over_days, carriers),
            transit=await self._transit(pid, now, rows_max, carrier_ref, place),
            returns=await self._returns(pid, now, rows_max, place),
            cash=await self._cash(pid, now, over_days, carrier_ref),
        )

    async def _carriers(
        self, pid: uuid.UUID, now: datetime, over_days: int, carriers: dict[str, Carrier]
    ) -> list[BoardCarrierOut]:
        """The companies the store works with: one with a parcel on its way, cash waiting, or a
        parcel shipped with it in the last `store_board_carrier_days` days."""
        over = since_delivered_sql() < now - timedelta(days=over_days)
        seen_since = now - timedelta(days=await self._int("store_board_carrier_days"))
        rows = (
            await self.s.execute(
                select(
                    Order.carrier_code,
                    func.count().filter(Order.status == "shipped"),
                    func.count().filter(cash_waiting_sql()),
                    func.coalesce(func.sum(Order.total).filter(cash_waiting_sql()), 0),
                    func.coalesce(func.sum(Order.total).filter(and_(cash_waiting_sql(), over)), 0),
                    func.count().filter(Order.shipped_at >= seen_since),
                )
                .where(Order.store_profile_id == pid, Order.carrier_code.is_not(None))
                .group_by(Order.carrier_code)
            )
        ).all()
        out = [
            BoardCarrierOut(
                code=code,
                name=carriers[code].name if code in carriers else code,
                in_transit=in_transit,
                delivered_unpaid=unpaid,
                cash_waiting=_money(waiting),
                cash_waiting_over=_money(late),
            )
            for code, in_transit, unpaid, waiting, late, recent in rows
            if in_transit or unpaid or recent
        ]
        return sorted(out, key=lambda c: c.name.lower())

    async def _transit(self, pid, now, limit, carrier_ref, place) -> list[BoardTransitOut]:
        """The parcels shipped and not delivered yet, the oldest first."""
        shipped = func.coalesce(Order.shipped_at, Order.updated_at)
        rows = await self.s.scalars(
            select(Order)
            .where(Order.store_profile_id == pid, Order.status == "shipped")
            .order_by(shipped, Order.id)
            .limit(limit)
        )
        return [
            BoardTransitOut(
                order_id=o.id,
                reference=o.reference,
                carrier=carrier_ref(o.carrier_code),
                governorate=place(o.governorate_code),
                city=o.city,
                shipped_at=o.shipped_at or o.updated_at,
                days=whole_days(o.shipped_at or o.updated_at, now),
            )
            for o in rows
        ]

    async def _returns(self, pid, now, limit, place) -> list[BoardReturnOut]:
        """The parcels on their way back first (oldest first), then the ones that came back in
        the last `store_board_returns_days` days (newest first)."""
        since = now - timedelta(days=await self._int("store_board_returns_days"))
        marked = func.coalesce(Order.closed_at, Order.updated_at)
        back = Order.return_received_at.is_not(None)
        rows = await self.s.scalars(
            select(Order)
            .where(
                Order.store_profile_id == pid,
                Order.status.in_(BACK_STATUSES),
                or_(~back, Order.return_received_at >= since),
            )
            .order_by(
                back,
                case((back, None), else_=marked),
                Order.return_received_at.desc().nulls_last(),
                Order.id,
            )
            .limit(limit)
        )
        return [
            BoardReturnOut(
                order_id=o.id,
                reference=o.reference,
                status=o.status,  # type: ignore[arg-type]
                governorate=place(o.governorate_code),
                returned_at=o.closed_at or o.updated_at,
                return_received_at=o.return_received_at,
                came_back=o.return_received_at is not None,
            )
            for o in rows
        ]

    async def _cash(self, pid, now, over_days, carrier_ref) -> BoardCashOut:
        """The money the companies hold for the store: totals, and the parcels waiting."""
        since = since_delivered_sql()
        waiting, late = (
            await self.s.execute(
                select(
                    func.coalesce(func.sum(Order.total), 0),
                    func.coalesce(
                        func.sum(Order.total).filter(since < now - timedelta(days=over_days)), 0
                    ),
                ).where(Order.store_profile_id == pid, cash_waiting_sql())
            )
        ).one()
        paid = await self.s.scalar(
            select(func.coalesce(func.sum(Order.remitted_amount), 0)).where(
                Order.store_profile_id == pid,
                Order.remitted_at >= now - timedelta(days=PAID_BACK_DAYS),
            )
        )
        limit = await self._int("cash_orders_max")
        orders = await self.s.scalars(
            select(Order)
            .where(Order.store_profile_id == pid, cash_waiting_sql())
            .order_by(since, Order.id)
            .limit(limit)
        )
        return BoardCashOut(
            waiting=_money(waiting),
            waiting_over=_money(late),
            paid_back_30_days=_money(paid),
            currency=CURRENCY,
            orders=[
                BoardCashOrderOut(
                    order_id=o.id,
                    reference=o.reference,
                    carrier=carrier_ref(o.carrier_code),
                    amount=_money(o.total),
                    delivered_at=o.delivered_at or o.created_at,
                    days=whole_days(o.delivered_at or o.created_at, now),
                )
                for o in orders
            ],
        )

    # ---------- "the carrier paid it back" ----------

    async def remitted(
        self, user: User, order_id: uuid.UUID, amount: Decimal | None
    ) -> RemittedOut:
        """The carrier paid this parcel's cash back to the store. `409 already_remitted` the second
        time, `409 not_remittable` unless the order is delivered, paid at delivery and carried by a
        company, `422 invalid_amount` for more than the buyer paid."""
        _, order = await store_order(self.s, user, order_id, lock=True)
        if order.remitted_at is not None:
            raise AlreadyRemittedError("this parcel was already marked as paid back")
        if not await self._waiting(order):
            raise NotRemittableError(
                "only a delivered parcel paid at delivery and carried by a company can be paid back"
            )
        value = _money(order.total if amount is None else amount)
        if value > _money(order.total):
            raise InvalidAmountError("a carrier cannot pay back more than the buyer paid")
        order.remitted_at, order.remitted_amount = datetime.now(UTC), value
        audit(
            self.s,
            user.id,
            "store.order_remitted",
            "order",
            order.id,
            {"amount": str(value), "carrier": order.carrier_code},
        )
        await self.s.flush()
        return RemittedOut(
            order_id=order.id,
            reference=order.reference,
            remitted_at=order.remitted_at,
            remitted_amount=value,
            currency=CURRENCY,
        )

    async def _waiting(self, order: Order) -> bool:
        """The order is one whose cash a company holds (the same condition as the board)."""
        stmt = select(Order.id).where(Order.id == order.id, cash_waiting_sql())
        found = await self.s.scalar(stmt)
        return found is not None

    # ---------- "the parcel came back" ----------

    async def came_back(self, user: User, order_id: uuid.UUID) -> CameBackOut:
        """A returned (or refused) parcel reached the shop: its date is kept and the quantities of
        its lines are on sale again if they were not yet. Twice is fine (the first date stays).
        `409 not_returned` for an order that is not on its way back."""
        _, order = await store_order(self.s, user, order_id, lock=True)
        if order.status not in BACK_STATUSES:
            raise NotReturnedError("this order is not a parcel on its way back")
        now = datetime.now(UTC)
        if order.return_received_at is None:
            order.return_received_at = now
            if order.source == "market":
                await give_stock_back(self.s, order, now)  # once: a line already given back stays
            audit(
                self.s,
                user.id,
                "store.order_came_back",
                "order",
                order.id,
                {"status": order.status},
            )
        await self.s.flush()
        restocked = await self.s.scalar(
            select(func.count()).where(
                OrderLine.order_id == order.id, OrderLine.stock_returned_at.is_not(None)
            )
        )
        return CameBackOut(
            order_id=order.id,
            reference=order.reference,
            status=order.status,  # type: ignore[arg-type]
            return_received_at=order.return_received_at,
            stock_back=bool(restocked),
        )
