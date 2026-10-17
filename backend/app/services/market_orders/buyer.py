"""The buyer's side of an order (build map ORD-4, ORD-7, REV-2 buyer part): "Mes commandes" and one
order as the buyer sees it, and the moves only the buyer makes.

- The list: every order of the account (placed on the Marché or typed in a store's order book), in
  four groups: `to_do` (something waits for the buyer: say whether it arrived, say whether it is as
  pictured, confirm an order a store typed), `waiting` (the store's move: to confirm it, or to
  prepare it), `on_the_way` (shipped: the parcel is with the delivery company) and `done` (closed,
  or delivered with nothing left to answer).
- One order: its lines as they were when ordered, what the buyer gave (read in clear: it is their
  own data), the fee and the total, its steps, each time the store displayed the phone, the address
  or the buyer's record, and how it went (both answers show together, never one before the other).
- Cancel: only while the store has not confirmed it (stock goes back on sale).
- "Comme sur la photo ?": once received; "no" gives a pre-filled claim, nothing is counted and the
  store is not told (both answers show together after).
- Contest: a returned / refused / not picked up order the buyer says did not go as the store wrote
  (an event note; the missed-delivery rule ignores a contested miss).

Facts only: no label on the store or the buyer.
"""

import uuid
from collections import defaultdict
from collections.abc import Sequence
from datetime import UTC, date, datetime
from decimal import Decimal

from sqlalchemy import Text, and_, cast, func, or_, select
from sqlalchemy.dialects.postgresql import distinct_on
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.market_order_schemas import (
    MarketOrderContactViewOut,
    MarketOrderDeliveryOut,
    MarketOrderHowOut,
    MarketOrderLineOut,
    MarketOrderOut,
    MarketOrderStepOut,
    MyOrderEventOut,
    MyOrderOut,
    MyOrdersSummaryOut,
    MyOrderStoreOut,
    OrderLastEventOut,
    OrderLinesSummaryOut,
    OrderPhotoOut,
)
from app.api.v1.my_store_schemas import Labels
from app.api.v1.public import ClaimDraftOut
from app.core.crypto import IdentifierCrypto
from app.core.errors import AppError, NotFoundError, ValidationFailedError
from app.models.commerce import (
    Order,
    OrderContactView,
    OrderEvent,
    OrderLine,
    OrderStatus,
    StoreRating,
)
from app.models.community import Media
from app.models.identity import Profile
from app.models.messaging import ConversationMessage
from app.models.stores import StoreDetails
from app.models.users import User
from app.services.catalogue.cards import MarketCards
from app.services.claims import ConflictError
from app.services.community.filters import ensure_allowed
from app.services.conversations.common import BUYER
from app.services.conversations.order_rows import order_message_facts
from app.services.inbox import notify_user
from app.services.market_orders.common import (
    CONTEST_NOTE,
    MISSED,
    PARCEL_PHOTO_NOTE,
    mine,
    store_lines,
)
from app.services.market_orders.contact import decrypt_contact
from app.services.market_orders.day_proposal import pending_proposal
from app.services.market_orders.store_rules import confirm_deadline
from app.services.native_store import OPEN_ORDER_STATUSES
from app.services.order_flow import maybe_reveal, move
from app.services.orders import buyer_answer, money
from app.services.settings import get_setting

TABS = ("all", "to_do", "on_the_way", "done")
CENT = Decimal("0.001")


# ---------- where an order sits (shared by the list, the counts and the next action) ----------


def next_action(order: Order) -> str | None:
    """What waits for the buyer now: `answer_received` (delivered, no answer yet),
    `answer_as_pictured` (a Marché order received, "comme sur la photo ?" not answered),
    `confirm` (an order a store typed in its order book for her number, not confirmed by her yet:
    the same rule as the menu badge's orders_to_act), `cancel_possible` (a Marché order the store
    has not confirmed yet)."""
    answered = order.buyer_received_at is not None or order.buyer_not_received_at is not None
    if order.status == "delivered" and not answered:
        return "answer_received"
    if (
        order.source == "market"
        and order.status == "delivered"
        and order.buyer_received_at is not None
        and order.as_pictured is None
    ):
        return "answer_as_pictured"
    if (
        order.source == "book"
        and order.status == "pending_confirmation"
        and order.buyer_confirmed_at is None
    ):
        return "confirm"
    if order.source == "market" and order.status == "pending_confirmation":
        return "cancel_possible"
    return None


def waits_for_buyer(order: Order) -> bool:
    """In the "À vous" group: an answer is asked (cancelling is a choice, not something owed)."""
    return next_action(order) in ("answer_received", "answer_as_pictured", "confirm")


# Not shipped yet: the store's move (confirm, or prepare and hand over).
STORE_MOVE = ("pending_confirmation", "confirmed")


def _clauses():
    """SQL conditions of the groups: (to_do, waiting, done); on_the_way is the rest (shipped)."""
    answered = or_(Order.buyer_received_at.is_not(None), Order.buyer_not_received_at.is_not(None))
    asked = and_(
        Order.source == "market",
        Order.status == "delivered",
        Order.buyer_received_at.is_not(None),
        Order.as_pictured.is_(None),
    )
    to_confirm = and_(
        Order.source == "book",
        Order.status == "pending_confirmation",
        Order.buyer_confirmed_at.is_(None),
    )
    to_do = or_(and_(Order.status == "delivered", ~answered), asked, to_confirm)
    closed = select(OrderStatus.code).where(OrderStatus.open.is_(False))
    done = or_(Order.status.in_(closed), and_(Order.status == "delivered", ~to_do))
    waiting = and_(Order.status.in_(STORE_MOVE), ~to_do)
    return to_do, waiting, done


def _like(text: str) -> str:
    return "%" + text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"


class BuyerOrders:
    def __init__(self, session: AsyncSession, crypto: IdentifierCrypto, cards: MarketCards):
        self.s = session
        self.crypto = crypto
        self.cards = cards

    # ---------- finding ----------

    async def get(self, user: User, order_id: uuid.UUID, *, lock: bool = False) -> Order:
        """An order of mine as the buyer (`404 not_found`)."""
        stmt = select(Order).where(Order.id == order_id, mine(user))
        order = await self.s.scalar(stmt.with_for_update() if lock else stmt)
        if order is None:
            raise NotFoundError("order not found")
        return order

    async def page(
        self,
        user: User,
        *,
        tab: str = "all",
        q: str | None = None,
        limit: int = 50,
        before: datetime | None = None,
    ) -> list[Order]:
        """My orders, newest first: all, or one group; `q` finds a product, a store (its name) or an
        order reference."""
        stmt = select(Order).where(mine(user)).order_by(Order.created_at.desc(), Order.id.desc())
        to_do, waiting, done = _clauses()
        if tab == "to_do":
            stmt = stmt.where(to_do)
        elif tab == "waiting":
            stmt = stmt.where(waiting)
        elif tab == "done":
            stmt = stmt.where(done)
        elif tab == "on_the_way":
            stmt = stmt.where(~to_do, ~waiting, ~done)
        if q and q.strip():
            like = _like(q.strip())
            stmt = stmt.where(
                or_(
                    Order.reference.ilike(like, escape="\\"),
                    Order.id.in_(
                        select(OrderLine.order_id).where(OrderLine.name.ilike(like, escape="\\"))
                    ),
                    cast(Order.items, Text).ilike(like, escape="\\"),
                    Order.store_profile_id.in_(
                        select(StoreDetails.profile_id).where(
                            StoreDetails.name.ilike(like, escape="\\")
                        )
                    ),
                    Order.store_profile_id.in_(
                        select(Profile.id).where(Profile.current_handle.ilike(like, escape="\\"))
                    ),
                )
            )
        if before is not None:
            stmt = stmt.where(Order.created_at < before)
        return list(await self.s.scalars(stmt.limit(limit)))

    async def summary(self, user: User) -> MyOrdersSummaryOut:
        """The four facts above the list: the groups' counts, the cash to prepare for the delivery
        people (confirmed and shipped orders), the nearest expected day."""
        to_do, waiting, done = _clauses()
        row = (
            await self.s.execute(
                select(
                    func.count(),
                    func.count().filter(to_do),
                    func.count().filter(waiting),
                    func.count().filter(done),
                    func.coalesce(
                        func.sum(Order.total).filter(Order.status.in_(("confirmed", "shipped"))), 0
                    ),
                    func.min(Order.expected_on).filter(Order.status.in_(OPEN_ORDER_STATUSES)),
                ).where(mine(user))
            )
        ).one()
        total, n_to_do, n_waiting, n_done, cash, expected = row
        return MyOrdersSummaryOut(
            all=total,
            to_do=n_to_do,
            waiting=n_waiting,
            on_the_way=total - n_to_do - n_waiting - n_done,
            done=n_done,
            to_pay_on_delivery=Decimal(cash).quantize(CENT),
            next_expected_on=expected,
        )

    # ---------- showing ----------

    def _photo(self, media: Media | None, ttl: int) -> OrderPhotoOut | None:
        if media is None:
            return None
        return OrderPhotoOut(
            url=self.cards.url(media.storage_key, ttl) or "",
            thumb_url=self.cards.url(media.thumb_key, ttl),
        )

    async def items(self, orders: Sequence[Order]) -> list[MyOrderOut]:
        """The cards of the list, built for the whole page at once."""
        if not orders:
            return []
        ids = [o.id for o in orders]
        stores = await store_lines(self.s, [o.store_profile_id for o in orders])
        profiles = {
            p.id: p
            for p in await self.s.scalars(
                select(Profile).where(Profile.id.in_([o.store_profile_id for o in orders]))
            )
        }
        names = {
            s.code: Labels(fr=s.name_fr, ar=s.name_ar, en=s.name_en)
            for s in await self.s.scalars(select(OrderStatus))
        }
        lines: dict[uuid.UUID, list[OrderLine]] = defaultdict(list)
        for line in await self.s.scalars(
            select(OrderLine).where(OrderLine.order_id.in_(ids)).order_by(OrderLine.id)
        ):
            lines[line.order_id].append(line)
        first_products = [v[0].product_id for v in lines.values()]
        media = await self.cards.product_media(first_products, 1)
        ttl = await self.cards.url_ttl()
        rated = set(
            await self.s.scalars(select(StoreRating.order_id).where(StoreRating.order_id.in_(ids)))
        )
        last = {
            e.order_id: e
            for e in await self.s.scalars(
                select(OrderEvent)
                .where(
                    OrderEvent.order_id.in_(ids),
                    or_(OrderEvent.note.is_(None), ~OrderEvent.note.startswith(PARCEL_PHOTO_NOTE)),
                )
                .ext(distinct_on(OrderEvent.order_id))
                .order_by(OrderEvent.order_id, OrderEvent.created_at.desc(), OrderEvent.id.desc())
            )
        }
        talk = await order_message_facts(self.s, ids, BUYER)  # last message and unread, per order
        confirm_hours = int(await get_setting(self.s, "order_confirm_hours"))
        out = []
        for order in orders:
            store = stores[order.store_profile_id]
            profile = profiles[order.store_profile_id]
            own_lines = lines.get(order.id, [])
            if own_lines:
                summary = OrderLinesSummaryOut(
                    first_name=own_lines[0].name,
                    count=len(own_lines),
                    photo=self._photo((media.get(own_lines[0].product_id) or [None])[0], ttl),
                )
            else:  # typed in the order book
                summary = OrderLinesSummaryOut(
                    first_name=(order.items[0].get("name") if order.items else None),
                    count=len(order.items or []),
                    photo=None,
                )
            event = last.get(order.id)
            out.append(
                MyOrderOut(
                    id=order.id,
                    reference=order.reference,
                    source=order.source,  # type: ignore[arg-type]
                    store=MyOrderStoreOut(
                        platform=profile.platform_code,
                        handle=profile.current_handle,
                        url=profile.url,
                        profile_id=store.profile_id,
                        name=store.name,
                        slug=store.slug,
                    ),
                    status=order.status,
                    status_name=names[order.status],
                    buyer_confirmed=order.buyer_confirmed_at is not None,
                    buyer_answer=buyer_answer(order),
                    delivered=order.delivered_at is not None or order.buyer_received_at is not None,
                    rated=order.id in rated,
                    items=order.items,
                    lines_summary=summary,
                    total=order.total,
                    currency=order.currency,
                    payment_method=order.payment_method,
                    delivery_company=order.delivery_company,
                    tracking_number=order.tracking_number,
                    expected_on=order.expected_on,
                    next_action=next_action(order),  # type: ignore[arg-type]
                    confirm_by=confirm_deadline(order, confirm_hours),
                    receipt_number=order.receipt_number,
                    last_event=OrderLastEventOut(status=event.status, at=event.created_at)
                    if event
                    else None,
                    last_message=talk.get(order.id, (None, 0))[0],
                    unread=talk.get(order.id, (None, 0))[1],
                    created_at=order.created_at,
                )
            )
        return out

    async def detail(self, order: Order) -> MarketOrderOut:
        """One order as its buyer sees it (every action on it answers with this)."""
        await self.s.refresh(order)  # dates the database set
        card = (await self.items([order]))[0]
        events = list(
            await self.s.scalars(
                select(OrderEvent)
                .where(OrderEvent.order_id == order.id)
                .order_by(OrderEvent.created_at, OrderEvent.id)
            )
        )
        views = list(
            await self.s.scalars(
                select(OrderContactView)
                .where(OrderContactView.order_id == order.id)
                .order_by(OrderContactView.created_at, OrderContactView.id)
            )
        )
        shown = order.outcome_shown_at is not None
        return MarketOrderOut(
            **card.model_dump(),
            history=[
                MyOrderEventOut(status=e.status, note=None, at=e.created_at)
                for e in events
                if not (e.note or "").startswith(PARCEL_PHOTO_NOTE)  # the store's private photo
            ],
            another_day=await pending_proposal(self.s, order),
            lines=await self._lines(order),
            delivery=self._delivery(order),
            subtotal=order.subtotal,
            fee=order.fee,
            steps=self._steps(order, events),
            contact_views=[
                MarketOrderContactViewOut(field=v.field, at=v.created_at)  # type: ignore[arg-type]
                for v in views
            ],
            how_it_went=MarketOrderHowOut(
                mine=order.as_pictured,
                theirs=order.store_went_well if shown else None,
                shown=shown,
            ),
            can_cancel=order.source == "market" and order.status == "pending_confirmation",
            can_contest=order.status in MISSED and not await self._contested(order.id),
        )

    async def _lines(self, order: Order) -> list[MarketOrderLineOut]:
        rows = list(
            await self.s.scalars(
                select(OrderLine).where(OrderLine.order_id == order.id).order_by(OrderLine.id)
            )
        )
        if not rows:  # typed in the order book
            return [
                MarketOrderLineOut(
                    id=None,
                    product_id=None,
                    name=str(item.get("name", "")),
                    options={
                        k: str(v)
                        for k, v in (("size", item.get("size")), ("color", item.get("color")))
                        if v
                    },
                    unit_price=Decimal(str(item["unit_price"])),
                    quantity=int(item.get("qty", 1)),
                    line_total=(
                        Decimal(str(item["unit_price"])) * int(item.get("qty", 1))
                    ).quantize(CENT),
                    photo=None,
                )
                for item in order.items or []
            ]
        media = await self.cards.product_media([r.product_id for r in rows], 1)
        ttl = await self.cards.url_ttl()
        return [
            MarketOrderLineOut(
                id=r.id,
                product_id=r.product_id,
                name=r.name,
                options=dict(r.options or {}),
                unit_price=r.unit_price,
                quantity=r.quantity,
                line_total=(r.unit_price * r.quantity).quantize(CENT),
                photo=self._photo((media.get(r.product_id) or [None])[0], ttl),
            )
            for r in rows
        ]

    def _delivery(self, order: Order) -> MarketOrderDeliveryOut:
        data = decrypt_contact(self.crypto, order.delivery_encrypted)
        return MarketOrderDeliveryOut(
            mode=order.delivery_mode_code,
            governorate=order.governorate_code,
            city=order.city,
            address=data["address"],
            recipient=data["recipient"],
            phone2=data["phone2"],
            note=order.delivery_note,
        )

    @staticmethod
    def _steps(order: Order, events: list[OrderEvent]) -> list[MarketOrderStepOut]:
        """The states the order went through, each with the day it reached it (an event that only
        repeats the state, like a note, is not a step)."""
        steps: list[MarketOrderStepOut] = []
        for e in events:
            if not steps or steps[-1].status != e.status:
                steps.append(MarketOrderStepOut(status=e.status, at=e.created_at))
        if not steps:
            steps.append(MarketOrderStepOut(status=order.status, at=order.created_at))
        return steps

    async def _contested(self, order_id: uuid.UUID) -> bool:
        return (
            await self.s.scalar(
                select(OrderEvent.id)
                .where(OrderEvent.order_id == order_id, OrderEvent.note.like(f"{CONTEST_NOTE}%"))
                .limit(1)
            )
            is not None
        )

    # ---------- the buyer's moves ----------

    async def cancel(self, user: User, order_id: uuid.UUID) -> Order:
        """Cancels a Marché order the store has not confirmed yet: the stock goes back on sale and
        the store is told. `400 invalid_transition` once confirmed (or for an order book order)."""
        order = await self.get(user, order_id, lock=True)
        if order.source != "market" or order.status != "pending_confirmation":
            raise AppError("cancelling is free until the store confirms", code="invalid_transition")
        await move(self.s, order, "cancelled", actor_user_id=user.id, note="cancelled by the buyer")
        await notify_user(
            self.s, order.seller_user_id, "order.cancelled", {"order_id": str(order.id)}
        )
        return order

    async def answer_as_pictured(
        self, user: User, order_id: uuid.UUID, yes: bool, media_id: uuid.UUID | None
    ) -> tuple[Order, ClaimDraftOut | None]:
        """ "Est-ce comme sur la photo ?", once received (REV-2 buyer side). The answer stays
        hidden from the store until the store has answered too (or 7 days passed): then both show.
        "No" gives a pre-filled claim about the store. `400 not_a_market_order`, `409
        not_received_yet`, `409 already_answered`, `422 media_invalid`."""
        order = await self.get(user, order_id, lock=True)
        if order.source != "market":
            raise AppError("this question is for orders placed on the Marché", "not_a_market_order")
        if order.buyer_received_at is None:
            raise ConflictError("say that you received it first", code="not_received_yet")
        if order.as_pictured is not None:
            raise ConflictError("you already answered", code="already_answered")
        media = await self._parcel_photo(user, media_id)
        now = datetime.now(UTC)
        order.as_pictured, order.as_pictured_at = yes, now
        order.as_pictured_media_id = media.id if media else None
        maybe_reveal(order, now)
        await self.s.flush()
        return order, (None if yes else await self.not_as_pictured_draft(order))

    async def _parcel_photo(self, user: User, media_id: uuid.UUID | None) -> Media | None:
        if media_id is None:
            return None
        media = await self.s.get(Media, media_id)
        taken = await self.s.scalar(select(Order.id).where(Order.as_pictured_media_id == media_id))
        if taken is None:  # a photo sent in a conversation stays in that conversation
            taken = await self.s.scalar(
                select(ConversationMessage.id).where(ConversationMessage.media_id == media_id)
            )
        if (
            media is None
            or media.uploader_user_id != user.id
            or media.status != "ready"
            or not media.mime.startswith("image/")
            or media.post_id is not None
            or media.comment_id is not None
            or media.product_id is not None
            or media.product_comment_id is not None
            or taken is not None
        ):
            raise ValidationFailedError(
                "upload the photo first (POST /media/uploads, then complete)", code="media_invalid"
            )
        return media

    async def contest(self, user: User, order_id: uuid.UUID, reason: str) -> Order:
        """A returned / refused / not picked up order the buyer says did not go as the store wrote:
        an event note, so the next-order rule ignores it and the store can read it. `400
        invalid_transition` for another state, `409 already_contested`."""
        order = await self.get(user, order_id, lock=True)
        if order.status not in MISSED:
            raise AppError(
                "only a returned, refused or not picked up order can be contested",
                code="invalid_transition",
            )
        if await self._contested(order.id):
            raise ConflictError("you already contested this order", code="already_contested")
        text = " ".join(reason.split())
        await ensure_allowed(self.s, reason=text)  # the usual guard: no number, no label
        self.s.add(
            OrderEvent(
                order_id=order.id,
                status=order.status,
                actor_user_id=user.id,
                note=f"{CONTEST_NOTE}: {text}",
            )
        )
        await notify_user(
            self.s, order.seller_user_id, "order.contested", {"order_id": str(order.id)}
        )
        await self.s.flush()
        return order

    # ---------- the receipt ----------

    async def receipt(self, user: User, order_id: uuid.UUID) -> Order:
        """ "Mon reçu": an order of mine whose store issued its receipt (`POST
        /orders/{id}/receipt`). The order carries the number and, once the PDF was rendered, its
        storage key. `404 not_found` (not mine), `404 no_receipt` (the store has not issued it)."""
        order = await self.get(user, order_id)
        if order.receipt_number is None:
            raise NotFoundError("the store has not issued a receipt yet", code="no_receipt")
        return order

    # ---------- the claim draft ----------

    async def not_as_pictured_draft(self, order: Order) -> ClaimDraftOut:
        """Buyer -> store claim, pre-filled from the order: the product is not as pictured on the
        Marché (facts only; add the photos, then POST /claims)."""
        await self.s.refresh(order)
        store = await self.s.get_one(Profile, order.store_profile_id)
        names = [
            f"{line.name} x{line.quantity}"
            for line in await self.s.scalars(
                select(OrderLine).where(OrderLine.order_id == order.id).order_by(OrderLine.id)
            )
        ]
        received: date = (order.buyer_received_at or datetime.now(UTC)).date()
        return {
            "title": f"Commande {order.reference} : pas comme sur la photo",
            "type": None,  # classified later
            "direction": "buyer_to_seller",
            "target": {"type": "profile", "value": store.url},
            "target_display": f"@{store.current_handle}" if store.current_handle else store.url,
            "platform": store.platform_code,
            "incident_date": received.isoformat(),
            "amount": f"{order.total:.3f}",
            "order_id": str(order.id),
            "order_reference": order.reference,
            "buyer_confirmed": order.buyer_confirmed_at is not None,
            "required_evidence": [["item_photo", "unboxing_video"]],
            "text": (
                f"Commande {order.reference} ({money(order.total)}, paiement à la livraison) "
                f"passée sur TrustLinkTN le {order.created_at:%d/%m/%Y}, reçue le "
                f"{received:%d/%m/%Y}. Produits : {', '.join(names) or '-'}. "
                "Le produit reçu n'est pas comme sur les photos de l'annonce."
            ),
        }
