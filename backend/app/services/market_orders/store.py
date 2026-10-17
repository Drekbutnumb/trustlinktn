"""The store's side of its orders (build map ORD-5, ORD-6, ORD-7, REV-2 store side).

One list holds the order book and the Marché orders; the store sees them in tabs (`store_rules.py`
says where an order sits and which moves it may make). The gate is the account's verified store
(`require_my_verified_store`); an order of another store is a `404 not_found`.

Rules that bite:
- every state change goes through `order_flow.move()` (dates, event, a Marché order's stock back on
  sale); the moves below add only what is specific to the store (the buyer is told, the contact
  window opens, the tracking is typed);
- the buyer's phone and address are shown only here, only to the store of the order, once it is
  confirmed and until `access_until`: each display is a row of `order_contact_views`, which the
  buyer reads; the buyer's record (counts over her other orders) follows the same gate and is
  logged too;
- the store never sees how the buyer answered "comme sur la photo ?" before its own answer is in:
  both show together (`maybe_reveal`);
- the buyer is told of each move that concerns her (`order.confirmed`, `declined`, `shipped`,
  `delivered`, `returned`, `not_picked_up`); a book order's buyer has no account until she confirms,
  so she is told only if she has one.
"""

import json
import uuid
from collections import defaultdict
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any

from sqlalchemy import and_, column, exists, func, literal, or_, select
from sqlalchemy.dialects.postgresql import JSONB, distinct_on
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.store_order_schemas import (
    StoreOrderBulkOut,
    StoreOrderBuyerOut,
    StoreOrderBuyerRecordOut,
    StoreOrderContactOut,
    StoreOrderCountsOut,
    StoreOrderDeliveryOut,
    StoreOrderDetailOut,
    StoreOrderHowItWentOut,
    StoreOrderItemOut,
    StoreOrderLastEventOut,
    StoreOrderLineOut,
    StoreOrderLinesSummaryOut,
    StoreOrderPackingItemOut,
    StoreOrderPackingOut,
    StoreOrderPackingParcelOut,
    StoreOrderPageOut,
    StoreOrderParcelPhotoOut,
    StoreOrderPhotoOut,
    StoreOrderSkippedOut,
    StoreOrderStatusNameOut,
    StoreOrderStepOut,
    StoreOrderTrackingOut,
    StoreOrderWentWellOut,
)
from app.core.crypto import IdentifierCrypto, get_crypto
from app.core.errors import AppError, NotFoundError, ValidationFailedError
from app.models.claims import Evidence
from app.models.commerce import (
    Carrier,
    Order,
    OrderContactView,
    OrderEvent,
    OrderLine,
    OrderStatus,
)
from app.models.identity import Identifier
from app.models.users import User
from app.services.auth import ForbiddenError
from app.services.catalogue.cards import MarketCards
from app.services.conversations.common import STORE
from app.services.conversations.order_rows import order_message_facts
from app.services.identity.normalize import mask_phone
from app.services.identity.service import IdentityService
from app.services.inbox import notify_user
from app.services.market_orders.buyer_record import buyer_facts
from app.services.market_orders.common import PARCEL_PHOTO_NOTE, TRACKING_CHANGED_NOTE
from app.services.market_orders.contact import decrypt_contact
from app.services.market_orders.day_proposal import pending_proposal
from app.services.market_orders.store_rules import (
    CARRIER,
    ON_THE_WAY,
    PICKUP,
    TABS,
    TO_DO,
    access_deadline,
    actions,
    confirm_deadline,
    data_open,
    mode_of,
    next_action,
    pickup_hold_over,
)
from app.services.my_store import MyStoreRef, require_my_verified_store
from app.services.order_flow import maybe_reveal, move
from app.services.paging import cut, decode_cursor, older_than
from app.services.settings import get_setting
from app.services.store_today.rules import is_auto, rules_of

THREE = Decimal("0.001")


class StoreOrderConflictError(AppError):
    status_code = 409
    code = "conflict"


class OrderStateError(StoreOrderConflictError):
    """409 order_state_invalid: the order's state does not allow this move (`status`)."""

    code = "order_state_invalid"

    def __init__(self, message: str, order: Order):
        super().__init__(message)
        self.extra = {"status": order.status}


PARCEL_PHOTO_STATES = ("confirmed", "shipped")  # the parcel is packed, or on its way


def _escape_like(text: str) -> str:
    return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def phone_tail(e164: str) -> str:
    """The last 3 digits of a number."""
    digits = "".join(c for c in e164 if c.isdigit())
    return digits[-3:]


def _money(value: Any) -> Decimal:
    return Decimal(str(value)).quantize(THREE)


class StoreOrderService:
    def __init__(
        self,
        session: AsyncSession,
        crypto: IdentifierCrypto | None = None,
        s3_public=None,
        bucket: str | None = None,
    ):
        self.s = session
        self.crypto = crypto or get_crypto()
        self.s3_public = s3_public  # None: no picture URLs (a job, a test without storage)
        self.bucket = bucket

    # ---------- the gate and small reads ----------

    async def _store(self, user: User) -> MyStoreRef:
        return await require_my_verified_store(self.s, user)

    async def _order(self, user: User, order_id: uuid.UUID, *, lock: bool = False) -> Order:
        """An order of the account's store, or `404 not_found`."""
        ref = await self._store(user)
        stmt = select(Order).where(Order.id == order_id, Order.store_profile_id == ref.profile.id)
        order = await self.s.scalar(stmt.with_for_update() if lock else stmt)
        if order is None:
            raise NotFoundError("order not found")
        return order

    async def _int(self, key: str) -> int:
        return int(await get_setting(self.s, key))

    @staticmethod
    def _market_only(order: Order) -> None:
        if order.source != "market":
            raise ValidationFailedError(
                "this move is for orders placed on the Marché", code="not_a_market_order"
            )

    # ---------- the list ----------

    async def list_orders(
        self,
        user: User,
        *,
        tab: str = "all",
        q: str | None = None,
        cursor: str | None = None,
        limit: int = 20,
    ) -> StoreOrderPageOut:
        ref = await self._store(user)
        pid = ref.profile.id
        if tab not in TABS:
            raise ValidationFailedError(f"unknown tab: {tab}", code="tab_invalid")
        stmt = select(Order).where(Order.store_profile_id == pid)
        if TABS[tab] is not None:
            stmt = stmt.where(TABS[tab])
        if q and q.strip():
            stmt = stmt.where(self._matches(q.strip()))
        after = decode_cursor(cursor)
        if after is not None:
            stmt = stmt.where(older_than(Order.created_at, Order.id, after))
        rows = list(
            await self.s.scalars(
                stmt.order_by(Order.created_at.desc(), Order.id.desc()).limit(limit + 1)
            )
        )
        page, next_cursor = cut(rows, limit)
        counts = (
            await self.s.execute(
                select(
                    func.count(),
                    func.count().filter(TO_DO),
                    func.count().filter(ON_THE_WAY),
                    func.count().filter(TABS["done"]),
                    func.coalesce(func.sum(Order.total).filter(ON_THE_WAY), 0),
                ).where(Order.store_profile_id == pid)
            )
        ).one()
        return StoreOrderPageOut(
            items=await self.hydrate(page),
            next_cursor=next_cursor,
            counts=StoreOrderCountsOut(
                all=counts[0], to_do=counts[1], on_the_way=counts[2], done=counts[3]
            ),
            to_collect=_money(counts[4]),
        )

    @staticmethod
    def _matches(q: str):
        """The search: an order number, a product, or a buyer's nickname (the order book's items
        are searched by name too)."""
        pat = f"%{_escape_like(q)}%"
        item = func.jsonb_array_elements(Order.items).table_valued(column("value", JSONB))
        book_item = (
            select(literal(1))
            .select_from(item)
            .where(item.c.value["name"].astext.ilike(pat, escape="\\"))
            .exists()
        )
        return or_(
            Order.reference.ilike(pat, escape="\\"),
            exists().where(OrderLine.order_id == Order.id, OrderLine.name.ilike(pat, escape="\\")),
            Order.buyer_user_id.in_(select(User.id).where(User.nickname.ilike(pat, escape="\\"))),
            and_(Order.source == "book", book_item),
        )

    # ---------- reading one page of orders into shapes ----------

    async def _photos(self, product_ids: list[uuid.UUID]) -> dict[uuid.UUID, StoreOrderPhotoOut]:
        if not product_ids or self.s3_public is None:
            return {}
        cards = MarketCards(self.s, None, s3_public=self.s3_public, bucket=self.bucket)
        media = await cards.product_media(product_ids, 1)
        ttl = await cards.url_ttl()
        out = {}
        for product_id, rows in media.items():
            if rows:
                photo = cards.photo(rows[0], ttl)
                out[product_id] = StoreOrderPhotoOut(url=photo.url, thumb_url=photo.thumb_url)
        return out

    async def _lines(self, orders: list[Order]) -> dict[uuid.UUID, list[StoreOrderLineOut]]:
        """Each order's lines as placed; a book order's `items` are read as lines."""
        market_ids = [o.id for o in orders if o.source == "market"]
        rows: dict[uuid.UUID, list[OrderLine]] = defaultdict(list)
        if market_ids:
            for line in await self.s.scalars(
                select(OrderLine).where(OrderLine.order_id.in_(market_ids)).order_by(OrderLine.id)
            ):
                rows[line.order_id].append(line)
        photos = await self._photos(list({line.product_id for ls in rows.values() for line in ls}))
        out: dict[uuid.UUID, list[StoreOrderLineOut]] = {}
        for o in orders:
            if o.source == "market":
                out[o.id] = [
                    StoreOrderLineOut(
                        id=line.id,
                        product_id=line.product_id,
                        name=line.name,
                        options=dict(line.options or {}),
                        unit_price=_money(line.unit_price),
                        quantity=line.quantity,
                        line_total=_money(line.unit_price * line.quantity),
                        photo=photos.get(line.product_id),
                    )
                    for line in rows[o.id]
                ]
            else:
                out[o.id] = [self._book_line(item) for item in (o.items or [])]
        return out

    @staticmethod
    def _book_line(item: dict[str, Any]) -> StoreOrderLineOut:
        qty = int(item.get("qty") or 1)
        price = _money(item.get("unit_price") or 0)
        options = {k: str(item[k]) for k in ("size", "color") if item.get(k)}
        return StoreOrderLineOut(
            id=None,
            product_id=None,
            name=str(item.get("name", "")),
            options=options,
            unit_price=price,
            quantity=qty,
            line_total=_money(price * qty),
            photo=None,
        )

    async def hydrate(self, orders: list[Order]) -> list[StoreOrderItemOut]:
        """List items for a page of orders: a fixed number of queries whatever the page."""
        if not orders:
            return []
        ids = [o.id for o in orders]
        lines = await self._lines(orders)
        nicknames = dict(
            (
                await self.s.execute(
                    select(User.id, User.nickname).where(
                        User.id.in_({o.buyer_user_id for o in orders if o.buyer_user_id})
                    )
                )
            ).all()
        )
        names = {r.code: r for r in await self.s.scalars(select(OrderStatus))}
        last = {
            e.order_id: e
            for e in await self.s.scalars(
                select(OrderEvent)
                .ext(distinct_on(OrderEvent.order_id))
                .where(OrderEvent.order_id.in_(ids))
                .order_by(OrderEvent.order_id, OrderEvent.created_at.desc(), OrderEvent.id.desc())
            )
        }
        confirm_hours = await self._int("order_confirm_hours")
        hold_days = await self._int("pickup_hold_days")
        talk = await order_message_facts(self.s, ids, STORE)  # last message and unread, per order
        tails = await self._tails([o for o in orders if o.source == "book"])
        now = datetime.now(UTC)
        out = []
        for o in orders:
            status = names.get(o.status)
            order_lines = lines[o.id]
            nick = nicknames.get(o.buyer_user_id) if o.source == "market" else None
            event = last.get(o.id)
            out.append(
                StoreOrderItemOut(
                    id=o.id,
                    reference=o.reference,
                    source=o.source,  # type: ignore[arg-type]
                    status=o.status,
                    status_name=StoreOrderStatusNameOut(
                        fr=status.name_fr, ar=status.name_ar, en=status.name_en
                    )
                    if status
                    else None,
                    created_at=o.created_at,
                    buyer=StoreOrderBuyerOut(nickname=nick) if nick else None,
                    buyer_phone_tail=tails.get(o.id),
                    lines_summary=StoreOrderLinesSummaryOut(
                        first_name=order_lines[0].name if order_lines else None,
                        count=len(order_lines),
                        photo=order_lines[0].photo if order_lines else None,
                    ),
                    total=_money(o.total),
                    fee=_money(o.fee) if o.fee is not None else None,
                    expected_on=o.expected_on,
                    next_action=next_action(o),  # type: ignore[arg-type]
                    actions=actions(o, now, hold_days),
                    confirm_by=confirm_deadline(o, confirm_hours),
                    tracking_number=o.tracking_number,
                    last_event=StoreOrderLastEventOut(status=event.status, at=event.created_at)
                    if event
                    else None,
                    last_message=talk.get(o.id, (None, 0))[0],
                    unread=talk.get(o.id, (None, 0))[1],
                )
            )
        return out

    async def _tails(self, book_orders: list[Order]) -> dict[uuid.UUID, str]:
        """The last 3 digits of the number the store typed, for its order-book orders only (a
        Marché order names its buyer by her nickname; her phone opens only inside the order,
        logged)."""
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
        return {
            o.id: phone_tail(
                self.crypto.decrypt(
                    idents[o.buyer_identifier_id].value_encrypted,
                    aad=idents[o.buyer_identifier_id].type_code,
                )
            )
            for o in book_orders
            if o.buyer_identifier_id in idents
        }

    async def _one(self, order: Order) -> StoreOrderItemOut:
        await self.s.flush()
        return (await self.hydrate([order]))[0]

    # ---------- one order ----------

    async def detail(
        self, user: User, order_id: uuid.UUID, *, with_record: bool = True
    ) -> StoreOrderDetailOut:
        """The order as its store sees it. Reading the buyer's record is logged (`record`): the
        buyer sees who looked and when. `with_record=False` (the answer of a move that is not a
        reading, like the parcel photo) leaves the record out, so nothing is read or logged."""
        order = await self._order(user, order_id)
        return await self._detail(user, order, with_record=with_record)

    async def _detail(
        self, user: User, order: Order, *, with_record: bool = True
    ) -> StoreOrderDetailOut:
        item = await self._one(order)
        now = datetime.now(UTC)
        days = await self._int("order_contact_access_days")
        steps = [
            StoreOrderStepOut(status=e.status, at=e.created_at, note=e.note, auto=is_auto(e.note))
            for e in await self.s.scalars(
                select(OrderEvent)
                .where(OrderEvent.order_id == order.id)
                .order_by(OrderEvent.created_at, OrderEvent.id)
            )
        ]
        carrier = await self.s.get(Carrier, order.carrier_code) if order.carrier_code else None
        tracking = (
            StoreOrderTrackingOut(
                tracking_number=order.tracking_number,
                carrier_code=order.carrier_code,
                carrier_name=carrier.name if carrier else order.delivery_company,
            )
            if order.tracking_number or order.carrier_code
            else None
        )
        shown = order.outcome_shown_at is not None
        record = None
        if with_record and data_open(order, now, days):
            record = await self._buyer_record(user, order)
        end = access_deadline(order, days) if order.source == "market" else None
        return StoreOrderDetailOut(
            **item.model_dump(),
            lines=(await self._lines([order]))[order.id],
            delivery=StoreOrderDeliveryOut(
                mode=order.delivery_mode_code,
                governorate=order.governorate_code,
                city=order.city,
                note=order.delivery_note,
                expected_on=order.expected_on,
            ),
            steps=steps,
            note=order.note,
            receipt_number=order.receipt_number,
            tracking=tracking,
            parcel_photo=(await self._parcel_photos([order])).get(order.id),
            how_it_went=StoreOrderHowItWentOut(
                mine=order.store_went_well,
                theirs=order.as_pictured if shown else None,
                shown=shown,
                auto=order.went_well_auto,
            ),
            another_day=await pending_proposal(self.s, order),
            contact_open=order.source == "market" and data_open(order, now, days),
            contact_until=end,
            buyer_record=record,
        )

    async def _buyer_record(
        self, user: User, order: Order, *, log: bool = True
    ) -> StoreOrderBuyerRecordOut:
        """Counts over the buyer's other orders (every store): received, returned, not picked up,
        went well, and how many of the misses she contested (her words are written next to the
        fact). Never a mark: the store reads facts, inside a confirmed order, and the read is
        logged for the buyer (`log=False`: the conversation of the order shows the record again
        within a few minutes of the last logged display, see `conversation_record_log_minutes`)."""
        # The counting lives in `buyer_record.buyer_facts`, shared with the buyer's own record and
        # her profile (ACC-2): one function, so the three never disagree.
        facts = await buyer_facts(
            self.s,
            identifier_id=order.buyer_identifier_id,
            user_id=order.buyer_user_id,
            exclude_order_id=order.id,
            months=0,
        )
        if log:
            self.s.add(OrderContactView(order_id=order.id, viewer_user_id=user.id, field="record"))
            await self.s.flush()
        return StoreOrderBuyerRecordOut(
            orders_received=facts.received,
            orders_returned=facts.returned_or_refused,
            not_picked_up=facts.not_picked_up,
            went_well=facts.good,
            contested=facts.contested,
        )

    # ---------- the buyer's contact (ORD-6) ----------

    async def contact(self, user: User, order_id: uuid.UUID, field: str) -> StoreOrderContactOut:
        """The buyer's confirmed number (and the second one for the courier), or her address (and
        the name on the parcel). Marché orders, once confirmed, until `access_until`; each display
        is logged and the buyer sees it. `403 contact_closed` otherwise."""
        order = await self._order(user, order_id)
        self._market_only(order)
        days = await self._int("order_contact_access_days")
        if not data_open(order, datetime.now(UTC), days):
            raise ForbiddenError(
                "the buyer's contact is closed for this order", code="contact_closed"
            )
        data = decrypt_contact(self.crypto, order.delivery_encrypted)
        if field == "phone":
            value = await self._buyer_phone(order)
            out = StoreOrderContactOut(
                field="phone", value=value, recipient=None, phone2=data["phone2"]
            )
        else:
            out = StoreOrderContactOut(
                field="address", value=data["address"], recipient=data["recipient"], phone2=None
            )
        if out.value is not None:  # nothing shown (a pickup has no address): nothing to log
            self.s.add(OrderContactView(order_id=order.id, viewer_user_id=user.id, field=field))
            await self.s.flush()
        return out

    async def _buyer_phone(self, order: Order) -> str:
        ident = await self.s.get_one(Identifier, order.buyer_identifier_id)
        return IdentityService(self.s, self.crypto).reveal(ident)

    # ---------- the moves ----------

    async def confirm(self, user: User, order_id: uuid.UUID) -> StoreOrderItemOut:
        order = await self._order(user, order_id, lock=True)
        self._market_only(order)
        await self._confirm(user, order)
        return await self._one(order)

    async def _confirm(self, user: User, order: Order) -> None:
        await move(self.s, order, "confirmed", actor_user_id=user.id)
        await self._tell_buyer(order, "order.confirmed")

    async def confirm_many(self, user: User, ids: list[uuid.UUID]) -> StoreOrderBulkOut:
        """Several orders in one go: each is confirmed or skipped with its code (the others still
        go through)."""
        ref = await self._store(user)
        unique = list(dict.fromkeys(ids))
        if len(unique) > await self._int("store_orders_bulk_max"):
            raise ValidationFailedError("too many orders at once", code="too_many_orders")
        rows = {
            o.id: o
            for o in await self.s.scalars(
                select(Order)
                .where(Order.id.in_(unique), Order.store_profile_id == ref.profile.id)
                .order_by(Order.id)
                .with_for_update()
            )
        }
        confirmed, skipped = [], []
        for order_id in unique:
            order = rows.get(order_id)
            if order is None:
                skipped.append(StoreOrderSkippedOut(id=order_id, code="not_found"))
            elif order.source != "market":
                skipped.append(StoreOrderSkippedOut(id=order_id, code="not_a_market_order"))
            elif order.status != "pending_confirmation":
                skipped.append(StoreOrderSkippedOut(id=order_id, code="invalid_transition"))
            else:
                await self._confirm(user, order)
                confirmed.append(order_id)
        return StoreOrderBulkOut(confirmed=confirmed, skipped=skipped)

    async def decline(self, user: User, order_id: uuid.UUID, reason: str) -> StoreOrderItemOut:
        order = await self._order(user, order_id, lock=True)
        self._market_only(order)
        reason = reason.strip().lower()
        if reason not in [str(r) for r in await get_setting(self.s, "order_decline_reasons")]:
            raise ValidationFailedError("unknown reason", code="reason_invalid")
        await move(self.s, order, "declined", actor_user_id=user.id, note=f"declined: {reason}")
        await self._tell_buyer(order, "order.declined", reason=reason)
        return await self._one(order)

    async def ship(
        self,
        user: User,
        order_id: uuid.UUID,
        tracking_number: str | None,
        carrier_code: str | None,
    ) -> StoreOrderItemOut:
        """Handed to the courier (or on its way, for the store's own delivery). The tracking is
        typed here (no carrier connection): a number and, if the store wants, the company."""
        order = await self._order(user, order_id, lock=True)
        if mode_of(order) == PICKUP:
            raise StoreOrderConflictError("a pickup order is not shipped", code="pickup_order")
        carrier = None
        if carrier_code and carrier_code.strip():
            carrier = await self.s.get(Carrier, carrier_code.strip().lower())
            if carrier is None or not carrier.active:
                raise ValidationFailedError("unknown delivery company", code="invalid_carrier")
        await move(self.s, order, "shipped", actor_user_id=user.id)
        number = (tracking_number or "").strip()
        if number:
            order.tracking_number = number
        if carrier is not None:
            order.carrier_code, order.delivery_company = carrier.code, carrier.name
        await self._tell_buyer(order, "order.shipped", carrier_code=order.carrier_code)
        # The store's rule `message_on_ship` (imported here: the conversations import this module).
        from app.services.store_today.ship_message import tell_parcel_left

        await tell_parcel_left(self.s, user, order)
        return await self._one(order)

    async def delivered(self, user: User, order_id: uuid.UUID) -> StoreOrderItemOut:
        """The parcel reached the buyer (the store's own delivery, a pickup handed over, or the
        carrier's word). The buyer is asked "reçue ?"; the contact window opens for its days."""
        order = await self._order(user, order_id, lock=True)
        if order.source == "market" and order.status == "confirmed" and mode_of(order) == CARRIER:
            raise AppError("hand the parcel to the courier first", code="invalid_transition")
        now = datetime.now(UTC)
        await move(self.s, order, "delivered", actor_user_id=user.id, now=now)
        await self._open_window(order, now)
        await self._tell_buyer(order, "order.delivered")
        return await self._one(order)

    async def returned(
        self, user: User, order_id: uuid.UUID, note: str | None
    ) -> StoreOrderItemOut:
        """The parcel came back to the store: a fact kept on the account (the buyer may contest)."""
        order = await self._order(user, order_id, lock=True)
        now = datetime.now(UTC)
        await move(
            self.s,
            order,
            "returned",
            actor_user_id=user.id,
            note=(note or "").strip() or None,
            now=now,
        )
        await self._open_window(order, now)
        await self._tell_buyer(order, "order.returned")
        return await self._one(order)

    async def not_picked_up(self, user: User, order_id: uuid.UUID) -> StoreOrderItemOut:
        """A pickup order nobody came for, after `pickup_hold_days` (the timer does it too)."""
        order = await self._order(user, order_id, lock=True)
        self._market_only(order)
        if mode_of(order) != PICKUP:
            raise StoreOrderConflictError("this is not a pickup order", code="not_a_pickup_order")
        now = datetime.now(UTC)
        if order.status == "confirmed" and not pickup_hold_over(
            order, now, await self._int("pickup_hold_days")
        ):
            raise StoreOrderConflictError(
                "the order is kept for its days before it can close", code="pickup_hold_not_over"
            )
        await move(self.s, order, "not_picked_up", actor_user_id=user.id, now=now)
        await self._open_window(order, now)
        await self._tell_buyer(order, "order.not_picked_up")
        return await self._one(order)

    async def set_note(self, user: User, order_id: uuid.UUID, text: str) -> StoreOrderItemOut:
        order = await self._order(user, order_id, lock=True)
        order.note = text.strip() or None
        await self.s.flush()
        return await self._one(order)

    # ---------- the parcel photo and the tracking number (section 9c) ----------

    async def _parcel_photos(
        self, orders: list[Order]
    ) -> dict[uuid.UUID, StoreOrderParcelPhotoOut]:
        """The photo of each packed parcel that has one (an evidence of the store: its id and the
        day it was uploaded)."""
        wanted = {o.id: o.parcel_photo_evidence_id for o in orders if o.parcel_photo_evidence_id}
        if not wanted:
            return {}
        found = {
            e.id: e
            for e in await self.s.scalars(
                select(Evidence).where(Evidence.id.in_(set(wanted.values())))
            )
        }
        return {
            order_id: StoreOrderParcelPhotoOut(
                evidence_id=evidence_id, taken_at=found[evidence_id].uploaded_at
            )
            for order_id, evidence_id in wanted.items()
            if evidence_id in found
        }

    async def set_parcel_photo(
        self, user: User, order_id: uuid.UUID, evidence_id: uuid.UUID
    ) -> StoreOrderDetailOut:
        """The store's photo of the packed parcel, taken before it leaves (`photo_before_ship`): an
        image the store's owner uploaded (`POST /evidence/uploads`), kept with the order as private
        evidence. A new photo replaces the last one (the old file stays as evidence). Written as an
        order event `parcel_photo` (no file name, no link) that the buyer's history leaves out.
        `409 order_state_invalid` unless the order is confirmed or shipped; `404 evidence_not_found`
        (not an upload of this account), `409 evidence_not_uploaded`, `409 evidence_in_use` (already
        attached to a claim), `422 evidence_not_an_image`."""
        order = await self._order(user, order_id, lock=True)
        if order.status not in PARCEL_PHOTO_STATES:
            raise OrderStateError("a parcel photo is taken for a confirmed or shipped order", order)
        evidence = await self.s.get(Evidence, evidence_id)
        if evidence is None or evidence.uploader_user_id != user.id:
            raise NotFoundError("evidence not found", code="evidence_not_found")
        if evidence.status != "uploaded":
            raise StoreOrderConflictError("finish the upload first", code="evidence_not_uploaded")
        if evidence.entry_id is not None:
            raise StoreOrderConflictError(
                "this file is already part of a claim", code="evidence_in_use"
            )
        if not evidence.mime.startswith("image/"):
            raise ValidationFailedError(
                "the parcel photo is an image", code="evidence_not_an_image"
            )
        order.parcel_photo_evidence_id = evidence.id
        self.s.add(
            OrderEvent(
                order_id=order.id,
                status=order.status,
                actor_user_id=user.id,
                note=PARCEL_PHOTO_NOTE,
            )
        )
        await self.s.flush()
        return await self._detail(user, order, with_record=False)

    async def set_tracking(
        self, user: User, order_id: uuid.UUID, tracking: str
    ) -> StoreOrderDetailOut:
        """Corrects the tracking number of a shipped order (a typo is common). Written as an order
        event `tracking_changed` whose note holds the old and the new value as JSON. The same number
        again changes nothing. `409 order_state_invalid` unless the order is shipped, `422
        tracking_invalid` (empty)."""
        order = await self._order(user, order_id, lock=True)
        if order.status != "shipped":
            raise OrderStateError(
                "the tracking number is corrected while the order is shipped", order
            )
        number = " ".join(tracking.split())
        if not number:
            raise ValidationFailedError("type the tracking number", code="tracking_invalid")
        if number != order.tracking_number:
            change = {"old": order.tracking_number, "new": number}
            order.tracking_number = number
            self.s.add(
                OrderEvent(
                    order_id=order.id,
                    status=order.status,
                    actor_user_id=user.id,
                    note=f"{TRACKING_CHANGED_NOTE}: {json.dumps(change, ensure_ascii=False)}",
                )
            )
            await self.s.flush()
        return await self._detail(user, order, with_record=False)

    async def _open_window(self, order: Order, now: datetime) -> None:
        """The buyer's data stay open `order_contact_access_days` from now (Marché orders)."""
        if order.source == "market" and order.access_until is None:
            order.access_until = now + timedelta(days=await self._int("order_contact_access_days"))

    async def _tell_buyer(self, order: Order, kind: str, **payload: Any) -> None:
        payload = {k: v for k, v in payload.items() if v is not None}
        await notify_user(self.s, order.buyer_user_id, kind, {"order_id": str(order.id), **payload})

    # ---------- how it went (REV-2, the store's side) ----------

    async def went_well(self, user: User, order_id: uuid.UUID, yes: bool) -> StoreOrderWentWellOut:
        """ "Tout s'est bien passé avec cet acheteur ?", once, after the buyer received the parcel.
        Both answers show at the same time (the buyer's is hidden from the store until then). "No"
        is not a mark: it answers with the claim draft of the existing seller-to-buyer path, which
        still needs the store's proof."""
        order = await self._order(user, order_id, lock=True)
        self._market_only(order)
        if order.status != "delivered" or order.buyer_received_at is None:
            raise StoreOrderConflictError(
                "the buyer has not received this order yet", code="not_received_yet"
            )
        if order.store_went_well is not None:
            raise StoreOrderConflictError("you already answered", code="already_answered")
        now = datetime.now(UTC)
        order.store_went_well, order.store_answered_at = yes, now
        shown = maybe_reveal(order, now)
        if shown:
            await self._tell_buyer(order, "order.outcome_shown")
        draft = None
        if not yes and data_open(order, now, await self._int("order_contact_access_days")):
            draft = await self._claim_draft(user, order)
        await self.s.flush()
        return StoreOrderWentWellOut(order=await self._one(order), shown=shown, claim_draft=draft)

    async def _claim_draft(self, user: User, order: Order) -> dict[str, Any]:
        """The seller-to-buyer claim, pre-filled from the order (facts only). The buyer's number is
        in it, so building it is a logged display of the phone."""
        phone = await self._buyer_phone(order)
        self.s.add(OrderContactView(order_id=order.id, viewer_user_id=user.id, field="phone"))
        happened = order.delivered_at or order.created_at
        return {
            "title": f"Commande {order.reference} : un problème signalé par la boutique",
            "type": None,  # classified later
            "direction": "seller_to_buyer",
            "target": {"type": "phone", "value": phone},
            "target_display": mask_phone(phone),
            "incident_date": happened.date().isoformat(),
            "amount": f"{_money(order.total)}",
            "order_id": str(order.id),
            "order_reference": order.reference,
            "buyer_confirmed": True,
            "required_evidence": [],
            "text": (
                f"Commande {order.reference} ({_money(order.total)} DT) passée sur le Marché, "
                f"livrée le {happened:%d/%m/%Y}. La boutique signale un problème après la "
                "livraison."
            ),
        }

    # ---------- what to prepare ----------

    async def packing(self, user: User) -> StoreOrderPackingOut:
        """The confirmed orders to prepare, as one list: each product with its options, the
        quantity to pack and the order references it serves."""
        ref = await self._store(user)
        cap = await self._int("store_orders_packing_max")
        rows = list(
            await self.s.scalars(
                select(Order)
                .where(Order.store_profile_id == ref.profile.id, Order.status == "confirmed")
                .order_by(Order.created_at, Order.id)
                .limit(cap + 1)
            )
        )
        truncated = len(rows) > cap
        orders = rows[:cap]
        lines = await self._lines(orders)
        photo_asked = (await rules_of(self.s, ref.profile.id)).photo_before_ship  # store's rule
        groups: dict[tuple, dict[str, Any]] = {}
        for order in orders:
            for line in lines[order.id]:
                key = (line.product_id, line.name, tuple(sorted(line.options.items())))
                group = groups.setdefault(
                    key,
                    {
                        "product_id": line.product_id,
                        "name": line.name,
                        "options": line.options,
                        "quantity": 0,
                        "orders": [],
                        "photo": line.photo,
                        "photo_asked": photo_asked,
                    },
                )
                group["quantity"] += line.quantity
                if order.reference not in group["orders"]:
                    group["orders"].append(order.reference)
        items = sorted(
            (StoreOrderPackingItemOut(**g) for g in groups.values()),
            key=lambda i: (i.name.lower(), sorted(i.options.items())),
        )
        photos = await self._parcel_photos(orders)
        return StoreOrderPackingOut(
            items=items,
            parcels=[
                StoreOrderPackingParcelOut(
                    order_id=o.id, reference=o.reference, parcel_photo=photos.get(o.id)
                )
                for o in orders
            ],
            orders_count=len(orders),
            units=sum(i.quantity for i in items),
            truncated=truncated,
            photo_asked=photo_asked,
        )
