"""J2, one thread: its messages oldest first, the context (the product, the order) and whether the
store can still answer it. The thread must be in this store's inbox (`404 thread_not_found`
otherwise, whatever the key: a stranger's conversation, a comment under another store's product).

- an **order conversation** or a **private question**: the messages as the Messages page shows them
  (a removed message keeps its place with no text, a photo is a short-lived link given to the two
  sides), the order slip (never the buyer's phone or address) or the product;
- a **public question or comment**: the comment, then its visible replies, the store's in its own
  colour;
- a **review**: what the buyer wrote, and the store's one answer when it gave it.

Opening a thread does not mark it read: a conversation is read with its own route
(`POST /me/conversations/{id}/read`, the `refs.conversation_id` of the thread).
"""

import uuid
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.store_inbox_schemas import (
    InboxItemOut,
    InboxMessageOut,
    InboxReviewOut,
    InboxThreadOut,
)
from app.models.catalogue import Product, ProductComment
from app.models.commerce import Order, StoreRating
from app.models.messaging import Conversation, ConversationMessage
from app.models.users import User
from app.services.account_data.hides import not_hidden
from app.services.community.present import Presenter as CommunityPresenter
from app.services.community.present import member_name
from app.services.conversations.common import effective_closes_at, is_closed
from app.services.conversations.present import Presenter
from app.services.ratings import uses_label_words
from app.services.reviews.present import shape_extras
from app.services.settings import get_setting
from app.services.store_inbox import keys
from app.services.store_inbox.items import ItemBuilder
from app.services.store_inbox.listing import (
    InboxListing,
    Row,
    comment_rows,
    conversation_rows,
    review_rows,
)


@dataclass
class Loaded:
    """A thread, and the last thing the buyer asked (what a draft answers)."""

    thread: InboxThreadOut
    question: str | None
    source: str


class ThreadLoader:
    def __init__(
        self,
        session: AsyncSession,
        view: Presenter,
        community: CommunityPresenter | None = None,
    ):
        self.s = session
        self.view = view
        self.community = community
        self.listing = InboxListing(session)
        self.builder = ItemBuilder(session, view)

    async def row_of(self, user: User, owned_ids: list[uuid.UUID], key: str) -> Row:
        """The thread's row from the inbox, or `404 thread_not_found`."""
        source, ref_id = keys.parse(key)
        stmt = {
            "conversation": lambda: conversation_rows(user.id, ref_id),
            "comment": lambda: comment_rows(user, owned_ids, ref_id),
            "review": lambda: review_rows(owned_ids, ref_id),
        }[source]()
        row = await self.listing.one(stmt)
        if row is None:
            raise keys.not_found()
        return row

    async def load(self, user: User, owned_ids: list[uuid.UUID], key: str) -> Loaded:
        row = await self.row_of(user, owned_ids, key)
        found = await self.builder.items([row])
        if not found:
            raise keys.not_found()
        item = found[0]
        if row.source == "conversation":
            return await self._conversation(item, row)
        if row.source == "comment":
            return await self._comment(user, item, row)
        return await self._review(item, row)

    @staticmethod
    def _thread(item: InboxItemOut, **fields) -> InboxThreadOut:
        return InboxThreadOut(**item.model_dump(), **fields)

    # ---------- a conversation ----------

    async def _conversation(self, item: InboxItemOut, row: Row) -> Loaded:
        conv = await self.s.get_one(Conversation, row.ref_id)
        limit = int(await get_setting(self.s, "store_inbox_thread_messages"))
        newest = list(
            await self.s.scalars(
                select(ConversationMessage)
                .where(ConversationMessage.conversation_id == conv.id)
                .order_by(ConversationMessage.created_at.desc(), ConversationMessage.id.desc())
                .limit(limit + 1)
            )
        )
        messages = list(reversed(newest[:limit]))
        shown = await self.view.message_items(
            messages, my_side="store", other_read_at=conv.buyer_read_at
        )
        ctx = self.builder.contexts.get(conv.id) or await self.view.context([conv])
        order = ctx.orders.get(conv.order_id) if conv.order_id else None
        product = ctx.products.get(conv.product_id) if conv.product_id else None
        if product is None and item.refs.product_id is not None:
            product = await self.s.get(Product, item.refs.product_id)  # an order's first line
        days = int(await get_setting(self.s, "conversation_close_days"))
        closes_at = effective_closes_at(conv, order, days)
        closed = is_closed(conv, closes_at)
        out = [
            InboxMessageOut(
                id=m.id,
                side=m.side,
                mine=m.mine,
                # a buyer's name only inside an order: a question stays anonymous
                who=item.who if m.side == "buyer" else None,
                text=m.body,
                photo=m.photo,
                at=m.at,
                masked=m.masked,
                pay_first=m.pay_first,
                removed=m.removed,
                hidden=False,
            )
            for m in shown
        ]
        question = next(
            (m.text for m in reversed(out) if m.side == "buyer" and m.text and not m.removed), None
        )
        thread = self._thread(
            item,
            messages=out,
            truncated=len(newest) > limit,
            product=await self.view.product_out(product, ctx) if product else None,
            order=await self.view.order_out(order, ctx) if order else None,
            review=None,
            can_answer=not closed,
            blocked_code="conversation_closed" if closed else None,
            closes_at=closes_at,
        )
        return Loaded(thread, question, "conversation")

    # ---------- a public question or comment ----------

    async def _comment(self, user: User, item: InboxItemOut, row: Row) -> Loaded:
        root = await self.s.get_one(ProductComment, row.ref_id)
        replies = list(
            await self.s.scalars(
                select(ProductComment)
                .where(
                    ProductComment.parent_id == root.id,
                    ProductComment.status == "visible",
                    not_hidden(ProductComment.author_user_id, user),
                )
                .order_by(ProductComment.created_at, ProductComment.id)
            )
        )
        thread = [root, *replies]
        users = {
            u.id: u
            for u in await self.s.scalars(
                select(User).where(User.id.in_({c.author_user_id for c in thread}))
            )
        }
        words = [str(w) for w in await get_setting(self.s, "label_words")]
        out = []
        for c in thread:
            from_store = c.store_profile_id is not None
            out.append(
                InboxMessageOut(
                    id=c.id,
                    side="store" if from_store else "buyer",
                    mine=from_store,
                    who=None if from_store else member_name(users.get(c.author_user_id), words),
                    text=c.body,
                    at=c.created_at,
                    masked=False,
                    pay_first=bool((c.flags or {}).get("pay_first")),
                    removed=False,
                    hidden=False,
                )
            )
        asker = next(
            (c.body for c in reversed(thread) if c.author_user_id == root.author_user_id), None
        )
        product = await self.s.get_one(Product, root.product_id)
        product_out = await self.view.product_out(product)
        thread_out = self._thread(
            item,
            messages=out,
            truncated=False,
            product=product_out,
            order=None,
            review=None,
            can_answer=product_out.published,  # a reply needs a product the Marché shows
            blocked_code=None if product_out.published else "product_not_found",
            closes_at=None,
        )
        return Loaded(thread_out, asker, "comment")

    # ---------- a review ----------

    async def _review(self, item: InboxItemOut, row: Row) -> Loaded:
        rating = await self.s.get_one(StoreRating, row.ref_id)
        order = await self.s.get(Order, rating.order_id) if rating.order_id else None
        words = [str(w) for w in await get_setting(self.s, "label_words")]
        hid = uses_label_words(rating.comment, words)
        out = [
            InboxMessageOut(
                id=rating.id,
                side="buyer",
                mine=False,
                who=item.who,
                text=None if hid else rating.comment,
                at=rating.created_at,
                masked=False,
                pay_first=False,
                removed=False,
                hidden=hid,
            )
        ]
        if rating.store_reply:
            hid_reply = uses_label_words(rating.store_reply, words)
            out.append(
                InboxMessageOut(
                    id=uuid.uuid5(rating.id, "store_reply"),
                    side="store",
                    mine=True,
                    who=None,
                    text=None if hid_reply else rating.store_reply,
                    at=rating.replied_at or rating.created_at,
                    masked=False,
                    pay_first=False,
                    removed=False,
                    hidden=hid_reply,
                )
            )
        shape = (await shape_extras(self.s, [rating], presenter=self.community))[rating.id]
        product = await self.s.get(Product, item.refs.product_id) if item.refs.product_id else None
        replied = bool(rating.store_reply)
        thread = self._thread(
            item,
            messages=out,
            truncated=False,
            product=await self.view.product_out(product) if product else None,
            order=await self.view.order_out(order) if order else None,
            review=InboxReviewOut(
                stars=item.stars or 0,
                as_described=shape.as_described,
                photos=shape.photos,
                useful_count=shape.useful_count,
            ),
            can_answer=not replied,
            blocked_code="already_replied" if replied else None,
            closes_at=None,
        )
        return Loaded(thread, None if hid else rating.comment, "review")
