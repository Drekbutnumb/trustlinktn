"""The store's reviews (SPG-5): what buyers said after a purchase, and how it went.

Only verified purchases: a published rating always has its proof (an order of the store, or a
receipt photo a moderator checked), so every review here says `verified_purchase`. A pending or
refused rating is never shown. The store answers once and can never delete a review: nothing here
is written by the store except its single answer. A text or an answer that uses a label word stays
hidden (the marks stay), as in the public ratings list.

The summary says how it went, as counts of finished orders whose answers are shown (both sides
answered, or the 7-day timer): `good` = the buyer said "comme sur la photo"; `problem` = she said it
was not, or that she did not receive it. Never a mark on a person.

The list takes the Avis tab's filter and sort (`app/services/reviews/listing.py`), and the summary
counts what each filter holds.
"""

import uuid

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.store_page_schemas import (
    HowItWentOut,
    PageReviewOut,
    ReviewAuthorOut,
    ReviewRatingsOut,
    ReviewsPageOut,
    ReviewSummaryOut,
)
from app.models.commerce import Order, StoreRating
from app.models.users import User
from app.services.community.present import Presenter
from app.services.ratings import uses_label_words
from app.services.reviews import listing
from app.services.reviews.present import shape_extras
from app.services.reviews.shape import criteria_of, stars_of
from app.services.settings import get_setting
from app.services.store_page.facts import as_pictured_record, ratings_record


async def how_it_went(session: AsyncSession, profile_ids: list[uuid.UUID]) -> HowItWentOut:
    row = (
        await session.execute(
            select(
                func.count().filter(Order.as_pictured.is_(True)),
                func.count().filter(
                    (Order.as_pictured.is_(False)) | (Order.buyer_not_received_at.is_not(None))
                ),
            ).where(
                Order.store_profile_id.in_(profile_ids),
                Order.outcome_shown_at.is_not(None),
            )
        )
    ).one()
    return HowItWentOut(good=row[0], problem=row[1])


async def summary(session: AsyncSession, profile_ids: list[uuid.UUID]) -> ReviewSummaryOut:
    ratings = await ratings_record(session, profile_ids)
    return ReviewSummaryOut(
        as_pictured=await as_pictured_record(session, profile_ids),
        how_it_went=await how_it_went(session, profile_ids),
        ratings=ReviewRatingsOut(
            average=ratings.average,
            count=ratings.count,
            spread=ratings.spread,
            as_described=ratings.as_described,
        ),
        counts=await listing.counts(session, profile_ids),
    )


async def reviews_page(
    session: AsyncSession,
    profile_ids: list[uuid.UUID],
    *,
    cursor: str | None,
    limit: int | None,
    viewer: User | None = None,
    presenter: Presenter | None = None,
    filter_name: str = "all",
    sort: str = "newest",
) -> ReviewsPageOut:
    """A page of published reviews (keyset): newest first, or the most useful first, narrowed by a
    filter (`reviews.listing`), with the summary and the count of each filter. `viewer`: the
    signed-in reader (her own "utile" votes show). Photos are the checked ones only."""
    size = max(1, min(limit or int(await get_setting(session, "store_page_reviews_page_size")), 50))
    rows, next_cursor = await listing.page(
        session,
        select(StoreRating, User.nickname).join(User, User.id == StoreRating.rater_user_id),
        profile_ids,
        filter_name=filter_name,
        sort=sort,
        cursor=cursor,
        size=size,
    )
    page = [r[0] for r in rows]
    nicknames = {r[0].id: r[1] for r in rows}
    words = [str(w) for w in await get_setting(session, "label_words")]
    shapes = await shape_extras(session, page, viewer, presenter)
    items = []
    for r in page:
        hide_text = uses_label_words(r.comment, words)
        hide_reply = uses_label_words(r.store_reply, words)
        items.append(
            PageReviewOut(
                **shapes[r.id].model_dump(),
                id=r.id,
                stars=stars_of(r),
                criteria=criteria_of(r),
                text=None if hide_text else r.comment,
                text_hidden=hide_text,
                created_at=r.created_at,
                verified_purchase=True,
                store_reply=None if hide_reply else r.store_reply,
                store_reply_hidden=hide_reply,
                author=ReviewAuthorOut(nickname=nicknames.get(r.id)),
            )
        )
    return ReviewsPageOut(
        summary=await summary(session, profile_ids), items=items, next_cursor=next_cursor
    )
