"""What every list of ratings adds to a row (REV-1): its shape, the checked photos, "utile", and the
reviewer's own view of a review.

A photo of a review is in a public list only once a moderator checked its masking (`checked`) and
did not hide it (`hidden`): the moderator's hide is final and its reason is written down. A reader
who is signed in also learns whether she found the row useful."""

import uuid
from collections.abc import Sequence

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import distinct_on
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.review_schemas import (
    MyReviewOut,
    MyReviewPhotoOut,
    ReviewPhotoOut,
    ReviewProductOut,
    ReviewShapeOut,
    ReviewStoreRefOut,
)
from app.models.catalogue import Product
from app.models.commerce import Order, OrderLine, StoreRating, StoreRatingVote
from app.models.community import Media
from app.models.users import User
from app.services.catalogue.visibility import public_clause
from app.services.community.present import Presenter
from app.services.market_orders.common import store_lines
from app.services.reviews.shape import photo_ids, photo_state, shape_of


async def _links(
    session: AsyncSession,
    media_ids: Sequence[uuid.UUID],
    presenter: Presenter,
) -> dict[uuid.UUID, ReviewPhotoOut]:
    """Short-lived links to ready pictures (the clean copy and its thumbnail)."""
    if not media_ids:
        return {}
    rows = list(
        await session.scalars(
            select(Media).where(Media.id.in_(list(set(media_ids))), Media.status == "ready")
        )
    )
    return {
        m.id: ReviewPhotoOut(url=m.url, thumb_url=m.thumb_url)
        for m in await presenter.media_public(rows)
        if m.url
    }


async def product_refs(
    session: AsyncSession, ratings: Sequence[StoreRating]
) -> dict[uuid.UUID, ReviewProductOut]:
    """For each rating with an order: the first line of the order, by the product's public name.
    A product the Marché no longer shows (removed, paused, its store closed) has no entry, so a
    name that is not public never shows here; an older rating without an order has none either.
    Two queries at most for the whole list."""
    order_ids = list({r.order_id for r in ratings if r.order_id is not None})
    if not order_ids:
        return {}
    first = dict(
        (
            await session.execute(
                select(OrderLine.order_id, OrderLine.product_id)
                .where(OrderLine.order_id.in_(order_ids))
                .ext(distinct_on(OrderLine.order_id))
                .order_by(OrderLine.order_id, OrderLine.id)
            )
        ).all()
    )
    named = dict(
        (
            await session.execute(
                select(Product.id, Product.name).where(
                    Product.id.in_(set(first.values())), public_clause()
                )
            )
        ).all()
    )
    return {
        r.id: ReviewProductOut(id=first[r.order_id], name=named[first[r.order_id]])
        for r in ratings
        if r.order_id in first and first[r.order_id] in named
    }


async def shape_extras(
    session: AsyncSession,
    ratings: Sequence[StoreRating],
    viewer: User | None = None,
    presenter: Presenter | None = None,
) -> dict[uuid.UUID, ReviewShapeOut]:
    """For each rating: its shape, as_described, the checked photos, "utile" (the count and whether
    `viewer` voted), when the store answered, and the reviewed product. A few queries for the
    whole list."""
    if not ratings:
        return {}
    if viewer is None and presenter is not None:
        viewer = presenter.viewer
    links = await _links(
        session,
        [m for r in ratings for m in photo_ids(r, "shown")],
        presenter or Presenter(session, viewer),
    )
    voted: set[uuid.UUID] = set()
    if viewer is not None:
        voted = set(
            await session.scalars(
                select(StoreRatingVote.rating_id).where(
                    StoreRatingVote.user_id == viewer.id,
                    StoreRatingVote.rating_id.in_([r.id for r in ratings]),
                )
            )
        )
    products = await product_refs(session, ratings)
    return {
        r.id: ReviewShapeOut(
            shape=shape_of(r),
            as_described=r.as_described,
            photos=[links[m] for m in photo_ids(r, "shown") if m in links],
            useful_count=r.useful_count or 0,
            viewer_useful=r.id in voted,
            replied_at=r.replied_at,
            product=products.get(r.id),
        )
        for r in ratings
    }


async def my_review(
    session: AsyncSession,
    rating: StoreRating,
    user: User,
    presenter: Presenter | None = None,
) -> MyReviewOut:
    """A review as its writer sees it: every photo with where it stands (hers are not public
    before a moderator checked them, but she sees them)."""
    reference = None
    if rating.order_id is not None:
        reference = await session.scalar(select(Order.reference).where(Order.id == rating.order_id))
    store = (await store_lines(session, [rating.profile_id])).get(rating.profile_id)
    links = await _links(
        session, photo_ids(rating, "waiting", "shown"), presenter or Presenter(session, user)
    )
    photos = []
    for p in rating.photos or []:
        media_id = uuid.UUID(str(p["media_id"]))
        state = photo_state(p)
        link = links.get(media_id)
        photos.append(
            MyReviewPhotoOut(
                media_id=media_id,
                url=link.url if link else None,
                thumb_url=link.thumb_url if link else None,
                state=state,
                reason=p.get("reason") if state == "hidden" else None,
            )
        )
    return MyReviewOut(
        id=rating.id,
        order_id=rating.order_id,
        order_reference=reference,
        store=ReviewStoreRefOut(
            name=store.name if store else "", slug=store.slug if store else None
        ),
        stars=int(rating.stars or 0),
        as_described=bool(rating.as_described),
        text=rating.comment,
        photos=photos,
        useful_count=rating.useful_count or 0,
        store_reply=rating.store_reply,
        replied_at=rating.replied_at,
        created_at=rating.created_at,
    )
