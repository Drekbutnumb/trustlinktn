"""J1, the rows of one page of the list: who wrote, the last word, what the thread is about. Each
source is read in a fixed number of queries for the whole page (never one per row).

Texts are shown as the sources' own screens show them: a conversation's message as saved (its
numbers were masked when it was written), a comment as written, a review's text or answer withheld
when it holds a label word. Every excerpt also goes through the number mask once more, so a
number written before the rules existed never shows. A buyer's phone and address are never read
here.
"""

import uuid
from collections.abc import Sequence

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import distinct_on
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.store_inbox_schemas import InboxItemOut, InboxRefsOut
from app.models.catalogue import Product, ProductComment
from app.models.commerce import Order, OrderLine, StoreRating
from app.models.messaging import Conversation
from app.models.users import User
from app.services.community.present import member_name
from app.services.conversations.guards import mask_numbers
from app.services.conversations.present import Context, Presenter, preview
from app.services.ratings import uses_label_words
from app.services.reviews.shape import stars_of
from app.services.settings import get_setting
from app.services.store_inbox.listing import Row


def excerpt_of(text: str | None, limit: int) -> str:
    """One line of the text, numbers masked, cut at `limit` characters ("" when there is none)."""
    if not text:
        return ""
    return preview(mask_numbers(text)[0], limit) or ""


async def first_lines(
    session: AsyncSession, order_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, tuple[uuid.UUID | None, str]]:
    """For each order the product and name of its first line (a Marché order)."""
    if not order_ids:
        return {}
    rows = await session.execute(
        select(OrderLine.order_id, OrderLine.product_id, OrderLine.name)
        .ext(distinct_on(OrderLine.order_id))
        .where(OrderLine.order_id.in_(list(order_ids)))
        .order_by(OrderLine.order_id, OrderLine.id)
    )
    return {order_id: (product_id, name) for order_id, product_id, name in rows}


class ItemBuilder:
    def __init__(self, session: AsyncSession, view: Presenter):
        self.s = session
        self.view = view
        # the context each conversation's item was built with (a thread reads it again)
        self.contexts: dict[uuid.UUID, Context] = {}

    async def items(self, rows: Sequence[Row]) -> list[InboxItemOut]:
        """The rows of a page as items, in the page's order (a row whose thread vanished since the
        list was read is left out)."""
        limit = int(await get_setting(self.s, "store_inbox_excerpt_chars"))
        by_source: dict[str, list[Row]] = {"conversation": [], "comment": [], "review": []}
        for row in rows:
            by_source[row.source].append(row)
        built: dict[str, InboxItemOut] = {}
        built.update(await self._conversations(by_source["conversation"], limit))
        built.update(await self._comments(by_source["comment"], limit))
        built.update(await self._reviews(by_source["review"], limit))
        return [built[r.key] for r in rows if r.key in built]

    # ---------- conversations ----------

    async def _conversations(self, rows: list[Row], limit: int) -> dict[str, InboxItemOut]:
        if not rows:
            return {}
        by_id = {r.ref_id: r for r in rows}
        convs = list(
            await self.s.scalars(select(Conversation).where(Conversation.id.in_(list(by_id))))
        )
        ctx = await self.view.context(convs)
        self.contexts.update({c.id: ctx for c in convs})
        last = await self.view._last(list(by_id))
        out: dict[str, InboxItemOut] = {}
        for conv in convs:
            row = by_id[conv.id]
            order = ctx.orders.get(conv.order_id) if conv.order_id else None
            product_id, product_name = self._product_of(conv, order, ctx)
            message = last.get(conv.id)
            out[row.key] = InboxItemOut(
                key=row.key,
                kind=conv.kind_code,  # type: ignore[arg-type]
                # a question stays anonymous for the store until an order exists
                who=ctx.nicknames.get(conv.buyer_user_id) if order else None,
                at=row.at,
                excerpt=excerpt_of(message.body if message else None, limit),
                last_side=message.side if message else None,  # type: ignore[arg-type]
                photo=bool(message and message.media_id is not None),
                waiting=row.waiting,
                title=order.reference if order else product_name,
                public=False,
                refs=InboxRefsOut(
                    conversation_id=conv.id,
                    order_id=order.id if order else None,
                    order_reference=order.reference if order else None,
                    product_id=product_id,
                    product_name=product_name,
                ),
            )
        return out

    @staticmethod
    def _product_of(
        conv: Conversation, order: Order | None, ctx
    ) -> tuple[uuid.UUID | None, str | None]:
        """The product a conversation is about: asked about, or the first line of its order."""
        if order is not None:
            lines = ctx.lines.get(order.id, [])
            if lines:
                return lines[0].product_id, lines[0].name
            typed = (order.items or [{}])[0]  # an order-book order has typed lines
            return None, typed.get("name")
        product = ctx.products.get(conv.product_id) if conv.product_id else None
        return (product.id, product.name) if product else (None, None)

    # ---------- comments ----------

    async def _comments(self, rows: list[Row], limit: int) -> dict[str, InboxItemOut]:
        if not rows:
            return {}
        by_id = {r.ref_id: r for r in rows}
        roots = (
            await self.s.execute(
                select(ProductComment, Product.name)
                .join(Product, Product.id == ProductComment.product_id)
                .where(ProductComment.id.in_(list(by_id)))
            )
        ).all()
        last = {
            c.parent_id: c
            for c in await self.s.scalars(
                select(ProductComment)
                .ext(distinct_on(ProductComment.parent_id))
                .where(
                    ProductComment.parent_id.in_(list(by_id)), ProductComment.status == "visible"
                )
                .order_by(
                    ProductComment.parent_id,
                    ProductComment.created_at.desc(),
                    ProductComment.id.desc(),
                )
            )
        }
        users = {
            u.id: u
            for u in await self.s.scalars(
                select(User).where(User.id.in_({c.author_user_id for c, _ in roots}))
            )
        }
        words = [str(w) for w in await get_setting(self.s, "label_words")]
        out: dict[str, InboxItemOut] = {}
        for comment, product_name in roots:
            row = by_id[comment.id]
            shown = last.get(comment.id) or comment  # the last word: the latest reply, else it
            out[row.key] = InboxItemOut(
                key=row.key,
                kind=comment.kind,  # type: ignore[arg-type]
                who=member_name(users.get(comment.author_user_id), words),
                at=row.at,
                excerpt=excerpt_of(shown.body, limit),
                last_side="store" if shown.store_profile_id is not None else "buyer",
                photo=False,
                waiting=row.waiting,
                title=product_name,
                public=True,
                refs=InboxRefsOut(
                    comment_id=comment.id,
                    product_id=comment.product_id,
                    product_name=product_name,
                ),
            )
        return out

    # ---------- reviews ----------

    async def _reviews(self, rows: list[Row], limit: int) -> dict[str, InboxItemOut]:
        if not rows:
            return {}
        by_id = {r.ref_id: r for r in rows}
        found = (
            await self.s.execute(
                select(StoreRating, Order.reference, User.nickname)
                .outerjoin(Order, Order.id == StoreRating.order_id)
                .outerjoin(User, User.id == Order.buyer_user_id)
                .where(StoreRating.id.in_(list(by_id)))
            )
        ).all()
        lines = await first_lines(self.s, [r.order_id for r, _, _ in found if r.order_id])
        words = [str(w) for w in await get_setting(self.s, "label_words")]
        show_author = bool(await get_setting(self.s, "store_inbox_review_author"))
        out: dict[str, InboxItemOut] = {}
        for rating, reference, nickname in found:
            row = by_id[rating.id]
            product_id, product_name = lines.get(rating.order_id, (None, None))
            replied = bool(rating.store_reply)
            text = rating.store_reply if replied else rating.comment
            out[row.key] = InboxItemOut(
                key=row.key,
                kind="review",
                who=nickname if show_author else None,
                at=row.at,
                excerpt="" if uses_label_words(text, words) else excerpt_of(text, limit),
                last_side="store" if replied else "buyer",
                photo=False,
                waiting=row.waiting,
                title=product_name,
                public=True,
                stars=stars_of(rating),
                refs=InboxRefsOut(
                    order_id=rating.order_id,
                    order_reference=reference,
                    product_id=product_id,
                    product_name=product_name,
                    rating_id=rating.id,
                ),
            )
        return out
