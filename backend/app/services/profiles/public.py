"""The public profile (ACC-1) and what a store gets inside an order confirmed with her (ACC-2).

`GET /public/profiles/{nickname}` needs no sign-in. A store's nickname answers with its page (`kind:
"store"`, the slug); a buyer's answers with the profile. With a verified store's token and
`?order_id=` the answer carries her record too, but only when that store has a confirmed order with
this buyer (the same gate as the order page: `store_rules.data_open`: confirmed, not declined or
cancelled, inside the access window): then the display is logged for her (she sees who looked) and
the answer carries a watermark. In every other case, whatever the reason (another store's order, an
order that is not confirmed, no order, no sign-in), the answer is the public profile and nothing
says why: it never tells a store whether an order exists.

The lists (posts, reviews, communities) are hers only when she wrote or joined them as herself.
"""

import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.profile_schemas import (
    ProfileReviewOut,
    ProfileReviewPageOut,
    ProfileStoreAnswerOut,
    ProfileViewerOut,
    PublicProfileOut,
    ReviewCriteriaOut,
    ReviewStoreOut,
    ViewedOrderOut,
)
from app.core.crypto import IdentifierCrypto, get_crypto
from app.core.tz import TUNIS
from app.models.commerce import Order, StoreRating
from app.models.community import Community, Post
from app.models.users import User
from app.services.community.feed import SortKey, keyset_page
from app.services.community.present import Presenter
from app.services.market_orders.buyer_record import log_record_view, same_buyer
from app.services.market_orders.common import store_lines
from app.services.market_orders.store_rules import data_open
from app.services.my_store import resolve_my_store
from app.services.paging import cut, decode_cursor, older_than
from app.services.profiles.members import (
    ProfileNotFoundError,
    build_core,
    find_member,
    public_communities,
    public_posts,
    published_reviews,
)
from app.services.profiles.record import RecordService
from app.services.ratings import uses_label_words
from app.services.reviews.present import shape_extras
from app.services.reviews.shape import criteria_of, mean_of
from app.services.settings import get_setting


class PublicProfileService:
    def __init__(self, session: AsyncSession, crypto: IdentifierCrypto | None = None):
        self.s = session
        self.crypto = crypto or get_crypto()

    async def _buyer(self, nickname: str) -> User:
        """The member behind a nickname, for the lists: a store has no profile lists (its posts,
        reviews and followers are on its page)."""
        found = await find_member(self.s, nickname)
        if found.is_store:
            raise ProfileNotFoundError("profile not found")
        return found.user

    # ---------- the profile ----------

    async def view(
        self, nickname: str, viewer: User | None, order_id: uuid.UUID | None = None
    ) -> PublicProfileOut | ProfileStoreAnswerOut:
        found = await find_member(self.s, nickname)
        user = found.user
        if found.is_store:
            return ProfileStoreAnswerOut(nickname=user.nickname or "", slug=found.store_slug)
        core = await build_core(self.s, user)
        extra = await self._record_for_store(user, viewer, order_id)
        return PublicProfileOut(
            **core.model_dump(),
            viewer=ProfileViewerOut(
                signed_in=viewer is not None,
                is_self=viewer is not None and viewer.id == user.id,
                record_visible=extra is not None,
            ),
            record=extra[0] if extra else None,
            order=extra[1] if extra else None,
            watermark=extra[2] if extra else None,
        )

    async def _record_for_store(self, buyer: User, viewer: User | None, order_id):
        """(record, order, watermark) for a verified store with a confirmed order with this buyer,
        and the display logged; None for everyone else."""
        if viewer is None or order_id is None or viewer.id == buyer.id or viewer.status != "active":
            return None
        ref = await resolve_my_store(self.s, viewer)
        if ref is None or not ref.verified:
            return None
        order = await self.s.scalar(
            select(Order).where(
                Order.id == order_id,
                Order.store_profile_id == ref.profile.id,  # an order of THIS store, never another
                same_buyer(buyer.phone_identifier_id, buyer.id),
            )
        )
        now = datetime.now(UTC)
        days = int(await get_setting(self.s, "order_contact_access_days"))
        if order is None or not data_open(order, now, days):
            return None
        record = await RecordService(self.s, self.crypto).record(buyer, now)
        await log_record_view(
            self.s,
            order_id=order.id,
            viewer_user_id=viewer.id,
            within_minutes=int(await get_setting(self.s, "profile_record_log_minutes")),
        )
        name = (await store_lines(self.s, [ref.profile.id])).get(ref.profile.id)
        store_name = (name.name if name else ref.profile.current_handle or "").upper()
        watermark = (
            f"VU PAR {store_name} · {order.reference} · {now.astimezone(TUNIS):%d/%m/%Y %H:%M}"
        )
        return (
            record,
            ViewedOrderOut(id=order.id, reference=order.reference, status=order.status),
            watermark,
        )

    # ---------- her posts, reviews and communities ----------

    async def posts(
        self, nickname: str, cursor: str | None, limit: int
    ) -> tuple[list[Post], str | None]:
        """Her public posts, newest first (the route presents them like any post list)."""
        user = await self._buyer(nickname)
        return await keyset_page(
            self.s,
            public_posts(user.id),
            [SortKey(Post.created_at, True, "dt"), SortKey(Post.id, True, "uuid")],
            limit=limit,
            scope=f"profile_posts:{user.id}",
            cursor=cursor,
        )

    async def communities(
        self, nickname: str, cursor: str | None, limit: int
    ) -> tuple[list[Community], str | None]:
        """The communities she joined (live ones), by name."""
        user = await self._buyer(nickname)
        return await keyset_page(
            self.s,
            public_communities(user.id),
            [SortKey(Community.name, False, "str"), SortKey(Community.id, False, "uuid")],
            limit=limit,
            scope=f"profile_communities:{user.id}",
            cursor=cursor,
        )

    async def reviews(
        self, nickname: str, cursor: str | None, limit: int, presenter: Presenter | None = None
    ) -> ProfileReviewPageOut:
        """The ratings she wrote, newest first. Each one is a verified purchase (an order, or a
        receipt a moderator checked). A text that uses a label word is hidden, the scores stay.
        `presenter`: the reader (her own "utile" votes show) and the picture links."""
        user = await self._buyer(nickname)
        stmt = published_reviews(user.id)
        after = decode_cursor(cursor)
        if after is not None:
            stmt = stmt.where(older_than(StoreRating.created_at, StoreRating.id, after))
        rows = list(
            await self.s.scalars(
                stmt.order_by(StoreRating.created_at.desc(), StoreRating.id.desc()).limit(limit + 1)
            )
        )
        page, next_cursor = cut(rows, limit)
        stores = await store_lines(self.s, [r.profile_id for r in page])
        orders = {
            o.id: o
            for o in await self.s.scalars(
                select(Order).where(Order.id.in_([r.order_id for r in page if r.order_id]))
            )
        }
        words = [str(w) for w in await get_setting(self.s, "label_words")]
        shapes = await shape_extras(self.s, page, None, presenter)
        items = []
        for r in page:
            store = stores.get(r.profile_id)
            hide_text = uses_label_words(r.comment, words)
            hide_reply = uses_label_words(r.store_reply, words)
            order = orders.get(r.order_id) if r.order_id else None
            marks = criteria_of(r)
            items.append(
                ProfileReviewOut(
                    **shapes[r.id].model_dump(),
                    id=r.id,
                    store=ReviewStoreOut(
                        name=store.name if store else "", slug=store.slug if store else None
                    ),
                    stars=round(mean_of(r), 1),
                    criteria=ReviewCriteriaOut(**marks) if marks else None,
                    text=None if hide_text else r.comment,
                    text_hidden=hide_text,
                    created_at=r.created_at,
                    as_pictured=order.as_pictured
                    if order is not None and order.outcome_shown_at is not None
                    else None,
                    store_reply=None if hide_reply else r.store_reply,
                    store_reply_hidden=hide_reply,
                )
            )
        return ProfileReviewPageOut(items=items, next_cursor=next_cursor)
