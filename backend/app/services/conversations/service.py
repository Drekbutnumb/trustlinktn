"""Conversations: open, write, read, list, one conversation with its stream (MSG-1, MSG-2, MSG-4).

A conversation exists only around a product (a question, one per buyer and product) or an order
(one per order). Its two sides are the buyer and the store (the store's account answers as the
store). Nobody else reads it: another account gets `404 not_found`, whatever it guesses.

Rules that bite:
- a store cannot open a question about its own product (`403 own_product`); a question needs a
  product the Marché shows now (a published product of a verified, open store);
- an order conversation is opened by the order's buyer or its store (an order-book order needs a
  buyer with an account: `409 buyer_without_account`);
- every message goes through `guards.guard_message`: label words refused, numbers masked, a store's
  "pay first" flagged (never blocked); a message is never edited or deleted by its author;
- writing needs the store side to be a verified store (`403 store_not_verified`, the one gate of
  every store action) and the conversation open (`409 conversation_closed`: an order conversation
  closes `conversation_close_days` after the order is finished, and stays readable);
- the other side is told (`message.new`) only when it had nothing unread before: no flood;
- a store reading an order conversation sees the buyer's record once the order is confirmed: facts
  over her other orders, logged for the buyer (`order_contact_views`, field `record`).
"""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from redis.asyncio import Redis
from sqlalchemy import func, select, tuple_, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.conversation_schemas import (
    ConversationCountsOut,
    ConversationOut,
    ConversationPageOut,
    ConversationStoreFactsOut,
    ConversationStreamOut,
    MessageItemOut,
    ReadyReplyOut,
)
from app.core.errors import NotFoundError, ValidationFailedError
from app.core.rate_limit import hit
from app.models.commerce import Order, OrderContactView, OrderEvent
from app.models.community import Media
from app.models.identity import Profile
from app.models.images import Notification
from app.models.messaging import Conversation, ConversationMessage
from app.models.users import User
from app.services.auth import ForbiddenError
from app.services.catalogue.visibility import get_public_product, owns_store
from app.services.claims import ConflictError
from app.services.commerce_facts import finished_orders
from app.services.conversations import queries
from app.services.conversations.common import (
    BUYER,
    ORDER,
    QUESTION,
    STORE,
    closing_time,
    effective_closes_at,
    is_closed,
    side_of,
    store_owner_user_id,
    user_id_of_phone,
)
from app.services.conversations.guards import check_body, check_photo, guard_message
from app.services.conversations.present import Presenter, step_events
from app.services.conversations.ready_replies import ReadyReplyService
from app.services.conversations.reply_time import reply_hours
from app.services.inbox import notify_user
from app.services.market_orders.store import StoreOrderService
from app.services.market_orders.store_rules import data_open
from app.services.my_store import StoreNotVerifiedError
from app.services.paging import decode_cursor, encode_cursor
from app.services.settings import get_setting
from app.services.store_page.common import profile_ids_of

PAGE = 20
STREAM_PAGE = 30


class Prepared:
    """A message that passed the guards, ready to be written."""

    def __init__(self, text: str | None, masked: bool, pay_first: bool, media: Media | None):
        self.text, self.masked, self.pay_first, self.media = text, masked, pay_first, media


class ConversationService:
    def __init__(
        self,
        session: AsyncSession,
        redis: Redis | None = None,
        *,
        s3_public=None,
        bucket: str | None = None,
    ):
        self.s = session
        self.redis = redis  # None: no rate limit (a job, the demo seed)
        self.view = Presenter(session, s3_public, bucket)

    # ---------- finding ----------

    async def get(
        self, user: User, conversation_id: uuid.UUID, *, lock: bool = False
    ) -> tuple[Conversation, str]:
        """A conversation I am a side of, and which side (`404 not_found` for anyone else)."""
        stmt = select(Conversation).where(Conversation.id == conversation_id)
        conv = await self.s.scalar(stmt.with_for_update() if lock else stmt)
        side = side_of(conv, user.id) if conv is not None else None
        if conv is None or side is None:
            raise NotFoundError("conversation not found")
        return conv, side

    async def _order_of(self, conv: Conversation) -> Order | None:
        return await self.s.get(Order, conv.order_id) if conv.order_id else None

    # ---------- opening (MSG-1) ----------

    async def open(
        self,
        user: User,
        *,
        product_id: uuid.UUID | None = None,
        order_id: uuid.UUID | None = None,
        body: str | None = None,
        media_id: uuid.UUID | None = None,
        at: datetime | None = None,
    ) -> tuple[Conversation, bool]:
        """The conversation of a product question or of an order: the one that exists, or a new one
        (`created`). With a `body` and / or a `media_id` it also sends the first message (checked
        before anything is written). `at` is for the demo seed only (the routes never pass it)."""
        if (product_id is None) == (order_id is None):
            raise ValidationFailedError("give a product or an order, not both", "target_required")
        # One savepoint: a first message the guards refuse leaves no empty conversation behind.
        async with self.s.begin_nested():
            if product_id is not None:
                conv, created = await self._question(user, product_id)
            else:
                conv, created = await self._order(user, order_id)  # type: ignore[arg-type]
            side = side_of(conv, user.id)
            if side is None:
                raise NotFoundError("conversation not found")
            prepared = await self._prepare(user, side, body, media_id)
            if prepared is not None:
                await self._writable(user, conv, side)
                await self._append(user, conv, side, prepared, at)
        return conv, created

    async def _create(self, conv: Conversation, existing_stmt) -> tuple[Conversation, bool]:
        """Writes the new conversation; a double submit that raced the unique index gets the one
        that won."""
        try:
            async with self.s.begin_nested():
                self.s.add(conv)
                await self.s.flush()
        except IntegrityError:
            winner = await self.s.scalar(existing_stmt)
            if winner is None:
                raise
            return winner, False
        await self.s.refresh(conv)
        return conv, True

    async def _question(self, user: User, product_id: uuid.UUID) -> tuple[Conversation, bool]:
        product = await get_public_product(self.s, product_id)  # 404 product_not_found
        if product.owner_user_id == user.id or await owns_store(self.s, user, product.profile_id):
            raise ForbiddenError("this is your own product", "own_product")
        existing = select(Conversation).where(
            Conversation.buyer_user_id == user.id,
            Conversation.product_id == product.id,
            Conversation.order_id.is_(None),
        )
        found = await self.s.scalar(existing)
        if found is not None:
            return found, False
        store_user = await store_owner_user_id(self.s, product.profile_id, product.owner_user_id)
        return await self._create(
            Conversation(
                kind_code=QUESTION,
                buyer_user_id=user.id,
                store_profile_id=product.profile_id,
                store_user_id=store_user,
                product_id=product.id,
            ),
            existing,
        )

    async def _order(self, user: User, order_id: uuid.UUID) -> tuple[Conversation, bool]:
        order = await self.s.get(Order, order_id)
        is_buyer = order is not None and (
            order.buyer_user_id == user.id or order.buyer_identifier_id == user.phone_identifier_id
        )
        is_store = order is not None and order.seller_user_id == user.id
        if order is None or not (is_buyer or is_store):
            raise NotFoundError("order not found")
        existing = select(Conversation).where(Conversation.order_id == order.id)
        found = await self.s.scalar(existing)
        if found is not None:
            return found, False
        if is_buyer:
            buyer_id = user.id
        else:
            if not await owns_store(self.s, user, order.store_profile_id):
                raise StoreNotVerifiedError("verify the store first")
            buyer_id = order.buyer_user_id or await user_id_of_phone(
                self.s, order.buyer_identifier_id
            )
            if buyer_id is None:
                raise ConflictError(
                    "the buyer of this order has no account here", "buyer_without_account"
                )
        return await self._create(
            Conversation(
                kind_code=ORDER,
                buyer_user_id=buyer_id,
                store_profile_id=order.store_profile_id,
                store_user_id=order.seller_user_id,
                order_id=order.id,
                closes_at=await closing_time(self.s, order),
            ),
            existing,
        )

    # ---------- writing (MSG-1, MSG-3) ----------

    async def _prepare(
        self,
        user: User,
        side: str,
        body: str | None,
        media_id: uuid.UUID | None,
        *,
        required: bool = False,
    ) -> Prepared | None:
        """Checks a message before anything is written: its length, the guards, the photo, the rate
        limit. None when there is no message (and `422 empty_message` when one is `required`)."""
        text = await check_body(self.s, body)
        if text is None and media_id is None:
            if required:
                raise ValidationFailedError("write something or add a photo", "empty_message")
            return None
        if self.redis is not None:
            await hit(
                self.redis,
                f"messages:{user.id}",
                int(await get_setting(self.s, "messages_per_minute")),
                60,
            )
        saved, masked, pay_first = (
            await guard_message(self.s, text, side) if text is not None else (None, False, False)
        )
        media = await check_photo(self.s, user, media_id) if media_id is not None else None
        return Prepared(saved, masked, pay_first, media)

    async def _writable(self, user: User, conv: Conversation, side: str) -> None:
        """The store side needs its verified store; nobody writes in a closed conversation."""
        if side == STORE and not await owns_store(self.s, user, conv.store_profile_id):
            raise StoreNotVerifiedError("verify the store first")
        order = await self._order_of(conv)
        days = int(await get_setting(self.s, "conversation_close_days"))
        if is_closed(conv, effective_closes_at(conv, order, days)):
            raise ConflictError("this conversation is closed", "conversation_closed")

    async def _append(
        self,
        user: User,
        conv: Conversation,
        side: str,
        prepared: Prepared,
        at: datetime | None = None,
    ) -> ConversationMessage:
        now = at or datetime.now(UTC)
        other_read = conv.store_read_at if side == BUYER else conv.buyer_read_at
        had_unread = await queries.other_has_unread(self.s, conv.id, side, other_read)
        message = ConversationMessage(
            conversation_id=conv.id,
            author_user_id=user.id,
            side=side,
            body=prepared.text,
            media_id=prepared.media.id if prepared.media else None,
            masked=prepared.masked,
            pay_first=prepared.pay_first,
            created_at=now,
        )
        self.s.add(message)
        conv.last_message_at = now
        if side == BUYER:
            conv.buyer_read_at = now  # the sender has read everything up to here
        else:
            conv.store_read_at = now
        await self.s.flush()
        await self.s.refresh(message)
        if side == BUYER and at is None:
            # the store's night reply, when it asked for one (never the store's own answer)
            from app.services.store_today.night_reply import answer_at_night

            await answer_at_night(self.s, conv, now)
        if not had_unread:
            await self._tell(
                conv.store_user_id if side == BUYER else conv.buyer_user_id, conv.id, at
            )
        return message

    async def _tell(
        self, user_id: uuid.UUID, conversation_id: uuid.UUID, at: datetime | None
    ) -> None:
        payload = {"conversation_id": str(conversation_id)}
        if at is None:
            await notify_user(self.s, user_id, "message.new", payload)
        else:  # the demo seed writes in the past
            self.s.add(
                Notification(user_id=user_id, kind="message.new", payload=payload, created_at=at)
            )

    async def send(
        self,
        user: User,
        conversation_id: uuid.UUID,
        body: str | None = None,
        media_id: uuid.UUID | None = None,
        *,
        at: datetime | None = None,
    ) -> tuple[Conversation, str, ConversationMessage]:
        """A new message (text and / or one photo; numbers in the text are masked). `404
        not_found` for a stranger, `403 store_not_verified`, `409 conversation_closed`, `422
        empty_message` / `invalid_body` / `accusation_not_allowed` / `media_invalid` /
        `media_flagged`, `429 rate_limited`."""
        conv, side = await self.get(user, conversation_id, lock=True)
        await self._writable(user, conv, side)
        prepared = await self._prepare(user, side, body, media_id, required=True)
        assert prepared is not None
        return conv, side, await self._append(user, conv, side, prepared, at)

    async def message_out(
        self, conv: Conversation, side: str, message: ConversationMessage
    ) -> MessageItemOut:
        other_read = conv.store_read_at if side == BUYER else conv.buyer_read_at
        return (await self.view.message_items([message], my_side=side, other_read_at=other_read))[0]

    async def mark_read(
        self, user: User, conversation_id: uuid.UUID, *, at: datetime | None = None
    ) -> None:
        """My last read moves to now (opening a conversation does not do it: the page asks when
        the messages are on screen). The bell's `message.new` lines of it are read too."""
        conv, side = await self.get(user, conversation_id, lock=True)
        now = at or datetime.now(UTC)
        if side == BUYER:
            conv.buyer_read_at = now
        else:
            conv.store_read_at = now
        await self.s.execute(
            update(Notification)
            .where(
                Notification.user_id == user.id,
                Notification.kind == "message.new",
                Notification.read_at.is_(None),
                Notification.payload["conversation_id"].astext == str(conv.id),
            )
            .values(read_at=now)
        )
        await self.s.flush()

    # ---------- my conversations (MSG-2) ----------

    async def my_conversations(
        self,
        user: User,
        *,
        tab: str = "all",
        q: str | None = None,
        cursor: str | None = None,
        limit: int = PAGE,
    ) -> ConversationPageOut:
        """Newest activity first. A store sees the conversations of its store and the ones where it
        is a buyer. `counts` cover all of mine, whatever the tab or the search."""
        stmt = select(Conversation).where(queries.mine(user.id))
        condition = queries.tab(tab, user.id)
        if condition is not None:
            stmt = stmt.where(condition)
        if q and q.strip():
            stmt = stmt.where(queries.matching(user.id, q))
        after = decode_cursor(cursor)
        if after is not None:
            stmt = stmt.where(tuple_(queries.activity(), Conversation.id) < tuple_(*after))
        rows = list(
            await self.s.scalars(
                stmt.order_by(queries.activity().desc(), Conversation.id.desc()).limit(limit + 1)
            )
        )
        page = rows[:limit]
        next_cursor = None
        if len(rows) > limit and page:
            last = page[-1]
            next_cursor = encode_cursor(last.last_message_at or last.created_at, last.id)
        counts = (
            await self.s.execute(
                select(
                    func.count(),
                    func.count().filter(queries.of_kind(ORDER)),
                    func.count().filter(queries.of_kind(QUESTION)),
                    func.count().filter(queries.unread(user.id)),
                    func.count().filter(queries.to_answer(user.id)),
                ).where(queries.mine(user.id))
            )
        ).one()
        return ConversationPageOut(
            items=await self.view.rows(user.id, page),
            next_cursor=next_cursor,
            counts=ConversationCountsOut(
                all=counts[0],
                orders=counts[1],
                questions=counts[2],
                unread=counts[3],
                todo=counts[4],
            ),
        )

    # ---------- one conversation (MSG-4) ----------

    async def conversation_out(self, user: User, conv: Conversation, side: str) -> ConversationOut:
        """The head and the context column of a conversation as `side` reads it."""
        ctx = await self.view.context([conv])
        order = ctx.orders.get(conv.order_id) if conv.order_id else None
        product = ctx.products.get(conv.product_id) if conv.product_id else None
        days = int(await get_setting(self.s, "conversation_close_days"))
        closes_at = effective_closes_at(conv, order, days)
        closed = is_closed(conv, closes_at)
        verified = side == STORE and await owns_store(self.s, user, conv.store_profile_id)
        replies = None
        if verified:
            replies = [
                ReadyReplyOut(id=r.id, title=r.title, body=r.body)
                for r in await ReadyReplyService(self.s).listing(user, conv.store_profile_id)
            ]
        return ConversationOut(
            id=conv.id,
            kind=conv.kind_code,  # type: ignore[arg-type]
            side=side,  # type: ignore[arg-type]
            other=self.view.other(conv, side, ctx),
            about=self.view.about(conv, ctx),
            can_write=not closed and (side == BUYER or verified),
            closed=closed,
            closes_at=closes_at,
            order=await self.view.order_out(order, ctx) if order else None,
            product=await self.view.product_out(product, ctx) if product else None,
            store_facts=await self.store_facts(conv, ctx.stores) if side == BUYER else None,
            buyer_record=await self._buyer_record(user, order) if verified and order else None,
            ready_replies=replies,
        )

    async def store_facts(
        self, conv: Conversation, stores: dict[uuid.UUID, Any]
    ) -> ConversationStoreFactsOut:
        """What the buyer sees of the store: how it is verified, how fast it answers, how many
        orders were finished (the facts record's count: `commerce_facts.finished_orders` over the
        store's profiles). Facts, never a mark."""
        store = stores.get(conv.store_profile_id)
        profile = await self.s.get_one(Profile, conv.store_profile_id)
        finished, _ = await finished_orders(self.s, await profile_ids_of(self.s, profile))
        return ConversationStoreFactsOut(
            verification_kind=store.verification_kind if store else None,
            reply_hours=await reply_hours(self.s, conv.store_profile_id),
            orders_finished=finished,
        )

    async def _buyer_record(self, user: User, order: Order):
        """The buyer's record (counts over her other orders) once the order is confirmed and while
        the store may read the buyer's data. Each display is logged for the buyer; reading the
        conversation again within `conversation_record_log_minutes` is the same display."""
        access_days = int(await get_setting(self.s, "order_contact_access_days"))
        if not data_open(order, datetime.now(UTC), access_days):
            return None
        minutes = int(await get_setting(self.s, "conversation_record_log_minutes"))
        log = True
        if minutes > 0:
            recent = await self.s.scalar(
                select(OrderContactView.id)
                .where(
                    OrderContactView.order_id == order.id,
                    OrderContactView.viewer_user_id == user.id,
                    OrderContactView.field == "record",
                    OrderContactView.created_at >= func.now() - timedelta(minutes=minutes),
                )
                .limit(1)
            )
            log = recent is None
        return await StoreOrderService(self.s)._buyer_record(user, order, log=log)

    async def stream_page(
        self,
        conv: Conversation,
        *,
        my_side: str,
        before: str | None = None,
        limit: int = STREAM_PAGE,
    ) -> tuple[list[Any], str | None]:
        """The newest `limit` items older than `before`, oldest first, and the cursor of the page
        before them. The order's own state changes are merged in by time."""
        cursor = decode_cursor(before)
        stmt = select(ConversationMessage).where(ConversationMessage.conversation_id == conv.id)
        if cursor is not None:
            stmt = stmt.where(
                tuple_(ConversationMessage.created_at, ConversationMessage.id) < tuple_(*cursor)
            )
        messages = list(
            await self.s.scalars(
                stmt.order_by(
                    ConversationMessage.created_at.desc(), ConversationMessage.id.desc()
                ).limit(limit + 1)
            )
        )
        events: list[OrderEvent] = []
        if conv.order_id:
            history = await self.s.scalars(
                select(OrderEvent)
                .where(OrderEvent.order_id == conv.order_id)
                .order_by(OrderEvent.created_at, OrderEvent.id)
            )
            events = [
                e
                for e in step_events(list(history))
                if cursor is None or (e.created_at, e.id) < cursor
            ][-(limit + 1) :]
        # the store's automatic answers (night reply), shown as messages of the store's side
        from app.services.store_today.night_reply import auto_replies_of

        autos = await auto_replies_of(self.s, conv.id, before=cursor, limit=limit + 1)
        merged = sorted(
            [*messages, *events, *autos], key=lambda x: (x.created_at, x.id), reverse=True
        )
        page, more = merged[:limit], len(merged) > limit
        next_before = encode_cursor(page[-1].created_at, page[-1].id) if more and page else None
        page.reverse()
        other_read = conv.store_read_at if my_side == BUYER else conv.buyer_read_at
        shown = {
            m.id: item
            for m, item in zip(
                [x for x in page if isinstance(x, ConversationMessage)],
                await self.view.message_items(
                    [x for x in page if isinstance(x, ConversationMessage)],
                    my_side=my_side,
                    other_read_at=other_read,
                ),
                strict=True,
            )
        }
        shown.update(
            {
                e.id: item
                for e, item in zip(
                    [x for x in page if isinstance(x, OrderEvent)],
                    await self.view.event_items([x for x in page if isinstance(x, OrderEvent)]),
                    strict=True,
                )
            }
        )
        shown.update(
            {
                a.id: MessageItemOut(
                    id=a.id,
                    side=STORE,
                    mine=my_side == STORE,
                    body=a.body,
                    photo=None,
                    at=a.created_at,
                    masked=False,
                    pay_first=False,
                    seen=my_side == STORE and other_read is not None and other_read >= a.created_at,
                    removed=False,
                )
                for a in autos
                if a in page
            }
        )
        return [shown[x.id] for x in page], next_before

    async def stream(
        self,
        user: User,
        conversation_id: uuid.UUID,
        *,
        before: str | None = None,
        limit: int = STREAM_PAGE,
    ) -> ConversationStreamOut:
        """One conversation: its head and context, and a page of its stream. Opening does not mark
        it read (`mark_read`)."""
        conv, side = await self.get(user, conversation_id)
        items, next_before = await self.stream_page(conv, my_side=side, before=before, limit=limit)
        return ConversationStreamOut(
            conversation=await self.conversation_out(user, conv, side),
            items=items,
            next_before=next_before,
        )
