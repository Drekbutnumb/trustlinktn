"""The shapes a conversation is shown in (MSG-2, MSG-4): the rows of the list, the context column
(the order slip or the product), the stream items. Everything is built for a whole page at once (a
fixed number of queries), never one query per row.

Rules that bite here: a question stays anonymous for the store (no nickname until an order exists);
a conversation never shows the buyer's phone or address (they stay on the order); a message a
moderator removed shows no text and no photo; a photo link goes to the two sides and to staff only.
"""

import uuid
from collections import defaultdict
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy import and_, func, or_, select
from sqlalchemy.dialects.postgresql import distinct_on
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.conversation_schemas import (
    AboutLinesOut,
    AboutOrderOut,
    AboutOut,
    AboutProductOut,
    ConversationOrderOut,
    ConversationProductOut,
    ConversationRowOut,
    EventItemOut,
    LastMessageOut,
    MessageItemOut,
    OrderDeliveryOut,
    OrderLineOut,
    OtherOut,
    PhotoOut,
    StepOut,
)
from app.api.v1.my_store_schemas import Labels
from app.models.catalogue import Product
from app.models.commerce import Order, OrderEvent, OrderLine, OrderStatus
from app.models.community import Media
from app.models.messaging import Conversation, ConversationMessage
from app.models.users import User
from app.services.catalogue.cards import MarketCards
from app.services.catalogue.common import stock_of
from app.services.catalogue.visibility import public_clause
from app.services.conversations.common import (
    BUYER,
    PhotoLinks,
    effective_closes_at,
    is_closed,
)
from app.services.market_orders.common import StoreLine, price_now, store_lines
from app.services.settings import get_setting

PREVIEW = 120


def preview(text: str | None, limit: int = PREVIEW) -> str | None:
    """The first 120 characters on one line (the list's "last message"); `limit` for a shorter
    line (the order lists show 80)."""
    if text is None:
        return None
    line = " ".join(text.split())
    return line if len(line) <= limit else line[: limit - 1].rstrip() + "…"


def step_events(events: Sequence[OrderEvent]) -> list[OrderEvent]:
    """The events that changed the order's state (one that repeats the state, like a note, is not a
    step: it would only say the same thing twice in the stream)."""
    out: list[OrderEvent] = []
    previous = None
    for event in events:
        if event.status != previous:
            out.append(event)
        previous = event.status
    return out


@dataclass
class Context:
    """What the rows of one page need besides the conversations themselves."""

    products: dict[uuid.UUID, Product]
    orders: dict[uuid.UUID, Order]
    stores: dict[uuid.UUID, StoreLine]
    nicknames: dict[uuid.UUID, str | None]
    statuses: dict[str, Labels]
    lines: dict[uuid.UUID, list[OrderLine]]
    media: dict[uuid.UUID, list[Media]]  # product id -> its first photo
    ttl: int


class Presenter:
    def __init__(self, session: AsyncSession, s3_public, bucket: str | None):
        self.s = session
        self.links = PhotoLinks(session, s3_public, bucket)
        self.cards = MarketCards(session, None, s3_public=s3_public, bucket=bucket)

    # ---------- small pieces ----------

    def photo(self, media: Media | None, ttl: int) -> PhotoOut | None:
        pair = self.links.pair(media, ttl) if media is not None else None
        return None if pair is None else PhotoOut(url=pair[0], thumb_url=pair[1])

    async def status_names(self) -> dict[str, Labels]:
        return {
            s.code: Labels(fr=s.name_fr, ar=s.name_ar, en=s.name_en)
            for s in await self.s.scalars(select(OrderStatus))
        }

    # ---------- the context of a page ----------

    async def context(self, convs: Sequence[Conversation]) -> Context:
        product_ids = {c.product_id for c in convs if c.product_id}
        order_ids = {c.order_id for c in convs if c.order_id}
        # a question has no order and an order's conversation no product: nothing is asked for an
        # empty set (a query that finds nothing is still a round trip)
        products = (
            {
                p.id: p
                for p in await self.s.scalars(select(Product).where(Product.id.in_(product_ids)))
            }
            if product_ids
            else {}
        )
        orders = (
            {o.id: o for o in await self.s.scalars(select(Order).where(Order.id.in_(order_ids)))}
            if order_ids
            else {}
        )
        lines: dict[uuid.UUID, list[OrderLine]] = defaultdict(list)
        if order_ids:
            for line in await self.s.scalars(
                select(OrderLine).where(OrderLine.order_id.in_(order_ids)).order_by(OrderLine.id)
            ):
                lines[line.order_id].append(line)
        buyers = {c.buyer_user_id for c in convs if c.order_id}
        nicknames = (
            dict(
                (
                    await self.s.execute(select(User.id, User.nickname).where(User.id.in_(buyers)))
                ).all()
            )
            if buyers
            else {}
        )
        photo_of = list(product_ids | {ls[0].product_id for ls in lines.values() if ls})
        return Context(
            products=products,
            orders=orders,
            stores=await store_lines(self.s, [c.store_profile_id for c in convs]),
            nicknames=nicknames,
            statuses=await self.status_names(),
            lines=lines,
            media=await self.cards.product_media(photo_of, 1),
            ttl=await self.links.ttl(),
        )

    def other(self, conv: Conversation, side: str, ctx: Context) -> OtherOut:
        """The other side: the store's public line, or the buyer's nickname on an order (a question
        stays anonymous for the store)."""
        if side == BUYER:
            store = ctx.stores.get(conv.store_profile_id)
            return OtherOut(
                kind="store",
                name=store.name if store else None,
                profile_id=conv.store_profile_id,
                slug=store.slug if store else None,
                verification_kind=store.verification_kind if store else None,  # type: ignore[arg-type]
            )
        return OtherOut(
            kind="buyer", name=ctx.nicknames.get(conv.buyer_user_id) if conv.order_id else None
        )

    def about(self, conv: Conversation, ctx: Context) -> AboutOut:
        product = ctx.products.get(conv.product_id) if conv.product_id else None
        order = ctx.orders.get(conv.order_id) if conv.order_id else None
        return AboutOut(
            product=AboutProductOut(
                id=product.id,
                name=product.name,
                photo=self.photo((ctx.media.get(product.id) or [None])[0], ctx.ttl),
                price=None if product.price is None else price_now(product),
            )
            if product
            else None,
            order=self._about_order(order, ctx) if order else None,
        )

    def _about_order(self, order: Order, ctx: Context) -> AboutOrderOut:
        lines = ctx.lines.get(order.id, [])
        if lines:
            summary = AboutLinesOut(
                first_name=lines[0].name,
                count=len(lines),
                photo=self.photo((ctx.media.get(lines[0].product_id) or [None])[0], ctx.ttl),
            )
        else:  # typed in the order book
            summary = AboutLinesOut(
                first_name=(order.items[0].get("name") if order.items else None),
                count=len(order.items or []),
                photo=None,
            )
        return AboutOrderOut(
            id=order.id,
            reference=order.reference,
            status=order.status,
            status_name=ctx.statuses[order.status],
            lines_summary=summary,
        )

    # ---------- the list ----------

    async def _unread(self, user_id: uuid.UUID, ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, int]:
        """The other side's messages after my last read, per conversation of the page."""
        rows = await self.s.execute(
            select(ConversationMessage.conversation_id, func.count())
            .join(Conversation, Conversation.id == ConversationMessage.conversation_id)
            .where(
                ConversationMessage.conversation_id.in_(ids),
                ConversationMessage.removed_at.is_(None),
                or_(
                    and_(
                        Conversation.buyer_user_id == user_id,
                        ConversationMessage.side == "store",
                        or_(
                            Conversation.buyer_read_at.is_(None),
                            ConversationMessage.created_at > Conversation.buyer_read_at,
                        ),
                    ),
                    and_(
                        Conversation.store_user_id == user_id,
                        ConversationMessage.side == "buyer",
                        or_(
                            Conversation.store_read_at.is_(None),
                            ConversationMessage.created_at > Conversation.store_read_at,
                        ),
                    ),
                ),
            )
            .group_by(ConversationMessage.conversation_id)
        )
        return dict(rows.all())

    async def _last(self, ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, ConversationMessage]:
        return {
            m.conversation_id: m
            for m in await self.s.scalars(
                select(ConversationMessage)
                .ext(distinct_on(ConversationMessage.conversation_id))
                .where(
                    ConversationMessage.conversation_id.in_(ids),
                    ConversationMessage.removed_at.is_(None),
                )
                .order_by(
                    ConversationMessage.conversation_id,
                    ConversationMessage.created_at.desc(),
                    ConversationMessage.id.desc(),
                )
            )
        }

    async def rows(
        self, user_id: uuid.UUID, convs: Sequence[Conversation]
    ) -> list[ConversationRowOut]:
        """The rows of one page of "my conversations"."""
        if not convs:
            return []
        ids = [c.id for c in convs]
        ctx = await self.context(convs)
        unread = await self._unread(user_id, ids)
        last = await self._last(ids)
        days = int(await get_setting(self.s, "conversation_close_days"))
        now = datetime.now(UTC)
        out = []
        for conv in convs:
            side = BUYER if conv.buyer_user_id == user_id else "store"
            order = ctx.orders.get(conv.order_id) if conv.order_id else None
            closes_at = effective_closes_at(conv, order, days)
            message = last.get(conv.id)
            out.append(
                ConversationRowOut(
                    id=conv.id,
                    kind=conv.kind_code,  # type: ignore[arg-type]
                    side=side,  # type: ignore[arg-type]
                    other=self.other(conv, side, ctx),
                    about=self.about(conv, ctx),
                    last=LastMessageOut(
                        text=preview(message.body),
                        at=message.created_at,
                        side=message.side,  # type: ignore[arg-type]
                        photo=message.media_id is not None,
                    )
                    if message
                    else None,
                    unread=unread.get(conv.id, 0),
                    to_answer=side == "store" and message is not None and message.side == BUYER,
                    closed=is_closed(conv, closes_at, now),
                    closes_at=closes_at,
                )
            )
        return out

    # ---------- the context column of one conversation ----------

    async def order_out(self, order: Order, ctx: Context | None = None) -> ConversationOrderOut:
        """The order slip: lines, steps, totals and how it is delivered (never the buyer's phone or
        address: those stay on the order, logged)."""
        events = list(
            await self.s.scalars(
                select(OrderEvent)
                .where(OrderEvent.order_id == order.id)
                .order_by(OrderEvent.created_at, OrderEvent.id)
            )
        )
        steps = [StepOut(status=e.status, at=e.created_at) for e in step_events(events)] or [
            StepOut(status=order.status, at=order.created_at)
        ]
        lines = list(
            await self.s.scalars(
                select(OrderLine).where(OrderLine.order_id == order.id).order_by(OrderLine.id)
            )
        )
        if lines:
            slip = [
                OrderLineOut(
                    name=line.name,
                    options=dict(line.options or {}),
                    quantity=line.quantity,
                    unit_price=line.unit_price,
                )
                for line in lines
            ]
        else:  # typed in the order book
            slip = [
                OrderLineOut(
                    name=str(item.get("name", "")),
                    options={k: str(item[k]) for k in ("size", "color") if item.get(k)},
                    quantity=int(item.get("qty", 1)),
                    unit_price=item.get("unit_price") or 0,
                )
                for item in order.items or []
            ]
        names = ctx.statuses if ctx else await self.status_names()
        return ConversationOrderOut(
            id=order.id,
            reference=order.reference,
            status=order.status,
            status_name=names[order.status],
            steps=steps,
            lines=slip,
            subtotal=order.subtotal,
            fee=order.fee,
            total=order.total,
            expected_on=order.expected_on,
            delivery=OrderDeliveryOut(
                mode=order.delivery_mode_code,
                governorate=order.governorate_code,
                city=order.city,
            ),
        )

    async def product_out(
        self, product: Product, ctx: Context | None = None
    ) -> ConversationProductOut:
        _, stock = await stock_of(self.s, product.id)
        published = (
            await self.s.scalar(select(Product.id).where(Product.id == product.id, public_clause()))
            is not None
        )
        media = ctx.media if ctx else await self.cards.product_media([product.id], 1)
        ttl = ctx.ttl if ctx else await self.links.ttl()
        return ConversationProductOut(
            id=product.id,
            name=product.name,
            price=None if product.price is None else price_now(product),
            photo=self.photo((media.get(product.id) or [None])[0], ttl),
            in_stock=stock > 0,
            published=published,
        )

    # ---------- the stream ----------

    async def message_items(
        self,
        messages: Sequence[ConversationMessage],
        *,
        my_side: str,
        other_read_at: datetime | None,
    ) -> list[MessageItemOut]:
        """Messages as the stream shows them to `my_side` (the other side's read time says which
        of mine are seen). A removed message keeps its place, with no text and no photo."""
        media_ids = [m.media_id for m in messages if m.media_id]
        media = {
            m.id: m for m in await self.s.scalars(select(Media).where(Media.id.in_(media_ids)))
        }
        ttl = await self.links.ttl() if media else 0
        out = []
        for m in messages:
            removed = m.removed_at is not None
            mine = m.side == my_side
            out.append(
                MessageItemOut(
                    id=m.id,
                    side=m.side,  # type: ignore[arg-type]
                    mine=mine,
                    body=None if removed else m.body,
                    photo=None
                    if removed or m.media_id is None
                    else self.photo(media.get(m.media_id), ttl),
                    at=m.created_at,
                    masked=m.masked,
                    pay_first=m.pay_first,
                    seen=mine and other_read_at is not None and other_read_at >= m.created_at,
                    removed=removed,
                )
            )
        return out

    async def event_items(self, events: Sequence[OrderEvent]) -> list[EventItemOut]:
        names = await self.status_names()
        return [
            EventItemOut(status=e.status, status_name=names[e.status], at=e.created_at)
            for e in events
        ]
