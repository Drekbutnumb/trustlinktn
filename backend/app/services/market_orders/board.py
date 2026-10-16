"""The Commandes board of "Ma boutique" (section 9c, drawing `dashboard-desktop`, tab Commandes):
the store's orders in five columns, the way a parcel moves.

- `to_confirm`: Marché orders the store has not confirmed, and order-book orders waiting for the
  buyer's WhatsApp confirmation (both are `pending_confirmation`);
- `to_prepare`: confirmed, to pack and hand over;
- `with_carrier`: shipped;
- `awaiting_buyer`: delivered, the buyer has not said "reçu" yet;
- `done`: finished (closed, or received by the buyer): the newest `orders_board_done_max` cards; the
  count is every order finished in the last `orders_board_done_days`.

The first four show at most `orders_board_column_max` cards, the oldest first (what waits longest is
on top); `done` shows the newest first. A card is the store's order row (`hydrate`, with the last
message and the unread count) plus what the card needs. Facts only; the buyer's record is never on
the board (it is read inside one confirmed order, logged), and neither is the buyer's phone, except
the last 3 digits of a number the store itself typed in its order book.

Two filters, both optional: `source` (`market` or `book`) and `governorate`. The two facets count
what the other filter leaves: `sources` follows the governorate filter, `governorates` follows the
source filter (and counts the open orders only).
"""

import uuid
from datetime import UTC, date, datetime, timedelta

from sqlalchemy import ColumnElement, and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.store_order_schemas import (
    BoardKey,
    StoreBoardColumnOut,
    StoreBoardGovernorateOut,
    StoreBoardOut,
    StoreBoardRowOut,
    StoreBoardSourcesOut,
    StoreBoardWentWellOut,
)
from app.core.errors import ValidationFailedError
from app.core.tz import TUNIS
from app.models.claims import Claim
from app.models.commerce import Order, OrderChannel
from app.models.identity import Identifier
from app.models.stores import Governorate
from app.models.users import User
from app.services.market_orders.store import StoreOrderService
from app.services.my_store import require_my_verified_store
from app.services.order_flow import CLOSED
from app.services.settings import get_setting
from app.services.store_page.common import code_name

KEYS: tuple[BoardKey, ...] = ("to_confirm", "to_prepare", "with_carrier", "awaiting_buyer", "done")
OPEN_KEYS = KEYS[:4]

# What sits in each column, as SQL on `orders`.
TO_CONFIRM = Order.status == "pending_confirmation"
TO_PREPARE = Order.status == "confirmed"
WITH_CARRIER = Order.status == "shipped"
AWAITING_BUYER = and_(Order.status == "delivered", Order.buyer_received_at.is_(None))
FINISHED = or_(
    Order.status.in_(sorted(CLOSED)),
    and_(Order.status == "delivered", Order.buyer_received_at.is_not(None)),
)
PREDICATES: dict[str, ColumnElement[bool]] = {
    "to_confirm": TO_CONFIRM,
    "to_prepare": TO_PREPARE,
    "with_carrier": WITH_CARRIER,
    "awaiting_buyer": AWAITING_BUYER,
}
# When a finished order finished: it ended without the parcel (`closed_at`), or it was received.
FINISHED_AT = func.coalesce(Order.closed_at, Order.buyer_received_at)
OPEN_NOW = or_(TO_CONFIRM, TO_PREPARE, WITH_CARRIER, AWAITING_BUYER)


def phone_tail(e164: str) -> str:
    """The last 3 digits of a number."""
    digits = "".join(c for c in e164 if c.isdigit())
    return digits[-3:]


class StoreBoardService:
    def __init__(self, orders: StoreOrderService):
        self.orders = orders
        self.s: AsyncSession = orders.s

    async def board(
        self, user: User, *, source: str | None = None, governorate: str | None = None
    ) -> StoreBoardOut:
        """`404 no_store`, `403 store_not_verified`, `422 unknown_governorate`."""
        ref = await require_my_verified_store(self.s, user)
        pid = ref.profile.id
        gov = (governorate or "").strip().lower() or None
        if gov is not None and await self.s.get(Governorate, gov) is None:
            raise ValidationFailedError(
                f"unknown governorate: {governorate}", "unknown_governorate"
            )
        column_max = int(await get_setting(self.s, "orders_board_column_max"))
        done_max = int(await get_setting(self.s, "orders_board_done_max"))
        done_days = int(await get_setting(self.s, "orders_board_done_days"))
        since = datetime.now(UTC) - timedelta(days=done_days)

        # the universe of the board: the open orders, and the ones finished lately
        mine = and_(
            Order.store_profile_id == pid, or_(OPEN_NOW, and_(FINISHED, since <= FINISHED_AT))
        )
        by_source = [Order.source == source] if source else []
        by_place = [Order.governorate_code == gov] if gov else []
        where = [mine, *by_source, *by_place]

        counts = (
            await self.s.execute(
                select(
                    *(func.count().filter(PREDICATES[k]) for k in OPEN_KEYS),
                    func.count().filter(and_(FINISHED, since <= FINISHED_AT)),
                ).where(*where)
            )
        ).one()
        found: dict[str, list[Order]] = {}
        for key in OPEN_KEYS:
            found[key] = list(
                await self.s.scalars(
                    select(Order)
                    .where(*where, PREDICATES[key])
                    .order_by(Order.created_at, Order.id)
                    .limit(column_max)
                )
            )
        found["done"] = list(
            await self.s.scalars(
                select(Order)
                .where(*where, FINISHED, since <= FINISHED_AT)
                .order_by(FINISHED_AT.desc(), Order.id.desc())
                .limit(done_max)
            )
        )
        rows = await self._rows([o for key in KEYS for o in found[key]])
        return StoreBoardOut(
            columns=[
                StoreBoardColumnOut(
                    key=key,
                    count=int(counts[i]),
                    items=[rows[o.id] for o in found[key]],
                )
                for i, key in enumerate(KEYS)
            ],
            sources=await self._sources(mine, by_place),
            governorates=await self._governorates(pid, by_source),
        )

    # ---------- the facets ----------

    async def _sources(self, mine, by_place: list) -> StoreBoardSourcesOut:
        market, book = (
            await self.s.execute(
                select(
                    func.count().filter(Order.source == "market"),
                    func.count().filter(Order.source == "book"),
                ).where(mine, *by_place)
            )
        ).one()
        return StoreBoardSourcesOut(all=int(market) + int(book), market=int(market), book=int(book))

    async def _governorates(
        self, pid: uuid.UUID, by_source: list
    ) -> list[StoreBoardGovernorateOut]:
        """The governorates of the open orders, the most orders first (then by code)."""
        n = func.count()
        found = (
            await self.s.execute(
                select(Governorate, n)
                .join(Order, Order.governorate_code == Governorate.code)
                .where(Order.store_profile_id == pid, OPEN_NOW, *by_source)
                .group_by(Governorate.code)
                .order_by(n.desc(), Governorate.code)
            )
        ).all()
        return [
            StoreBoardGovernorateOut(code=g.code, name=code_name(g).name, n=int(count))
            for g, count in found
        ]

    # ---------- the cards ----------

    async def _rows(self, orders: list[Order]) -> dict[uuid.UUID, StoreBoardRowOut]:
        """The cards of a set of orders: the order's row, and the card's own facts (a fixed number
        of queries whatever the number of orders)."""
        if not orders:
            return {}
        base = {item.id: item for item in await self.orders.hydrate(orders)}
        places = {
            g.code: g
            for g in await self.s.scalars(
                select(Governorate).where(
                    Governorate.code.in_({o.governorate_code for o in orders if o.governorate_code})
                )
            )
        }
        channels = {
            c.code: c
            for c in await self.s.scalars(
                select(OrderChannel).where(
                    OrderChannel.code.in_({o.channel_code for o in orders if o.channel_code})
                )
            )
        }
        tails = await self._tails([o for o in orders if o.source == "book"])
        days = timedelta(days=int(await get_setting(self.s, "order_outcome_days")))
        disputed = set(
            await self.s.scalars(
                select(Claim.order_id).where(Claim.order_id.in_([o.id for o in orders]))
            )
        )
        out: dict[uuid.UUID, StoreBoardRowOut] = {}
        for o in orders:
            place = places.get(o.governorate_code or "")
            channel = channels.get(o.channel_code or "")
            out[o.id] = StoreBoardRowOut(
                **base[o.id].model_dump(),
                governorate=code_name(place) if place else None,
                city=o.city,
                channel=code_name(channel) if channel else None,
                parcel_photo=o.parcel_photo_evidence_id is not None,
                has_note=bool(o.note),
                went_well=self._went_well(o, days, o.id in disputed),
                buyer_phone_tail=tails.get(o.id),
            )
        return out

    @staticmethod
    def _went_well(order: Order, days: timedelta, disputed: bool) -> StoreBoardWentWellOut | None:
        """A Marché order the buyer received: both answers (the buyer's only once both show) and the
        day the missing side is filled in as "went well" (never for an order with a dispute)."""
        if order.source != "market" or order.buyer_received_at is None:
            return None
        shown = order.outcome_shown_at is not None
        auto_on: date | None = None
        if not shown and not disputed:
            auto_on = (order.buyer_received_at + days).astimezone(TUNIS).date()
        return StoreBoardWentWellOut(
            buyer=order.as_pictured if shown else None,
            store=order.store_went_well,
            auto_on=auto_on,
        )

    async def _tails(self, book_orders: list[Order]) -> dict[uuid.UUID, str]:
        """The last 3 digits of the number the store typed, for its order-book orders only."""
        if not book_orders:
            return {}
        idents = {
            i.id: i
            for i in await self.s.scalars(
                select(Identifier).where(
                    Identifier.id.in_({o.buyer_identifier_id for o in book_orders})
                )
            )
        }
        crypto = self.orders.crypto
        return {
            o.id: phone_tail(
                crypto.decrypt(
                    idents[o.buyer_identifier_id].value_encrypted,
                    aad=idents[o.buyer_identifier_id].type_code,
                )
            )
            for o in book_orders
            if o.buyer_identifier_id in idents
        }
