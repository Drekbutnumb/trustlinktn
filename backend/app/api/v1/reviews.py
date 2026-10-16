"""Reviews as drawn (build map REV-1, section 9c): stars, "comme annoncé", a text and photos.

- `POST /me/orders/{order_id}/review`  write a review after a finished Marché order;
- `GET /me/orders/{order_id}/review`   my review of an order, my photos with where they stand;
- `PUT|DELETE /reviews/{rating_id}/useful`  "Utile": one vote per reader;
- `GET /moderation/review-photos`      the photos of reviews waiting for a moderator;
- `POST /moderation/review-photos/{rating_id}/{media_id}`  show a photo, or hide it with a reason.

The older four-criteria ratings keep their routes (`POST /ratings`, `POST /ratings/{id}/reply`,
`GET /stores/ratings`...) in commerce.py; a review of either shape is answered by the store with the
same reply route. Every list of ratings (the store page, the dashboard, a profile) carries the shape
fields of `review_schemas.py`. Logic: app/services/reviews/.

Hard rules: facts only; the text goes through the guard of comments; a buyer's photo is public only
once a moderator checked its masking; "utile" never touches tiers, facts or ratings.
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, status

from app.api.deps import CurrentUser, DbSession, require_role
from app.api.v1.community import MediaSvc
from app.api.v1.community_schemas import get_presenter
from app.api.v1.review_schemas import (
    MyReviewOut,
    ReviewPhotoDecidedOut,
    ReviewPhotoDecisionIn,
    ReviewPhotoItemOut,
    ReviewUsefulOut,
    WriteReviewIn,
)
from app.core.crypto import get_crypto
from app.models.users import User
from app.services.community.present import Presenter
from app.services.reviews.photos import ReviewPhotoChecks
from app.services.reviews.present import my_review
from app.services.reviews.useful import ReviewVotes
from app.services.reviews.write import ReviewWriter

router = APIRouter(prefix="/api/v1", tags=["reviews"])
Staff = Annotated[User, Depends(require_role("moderator", "admin"))]
Pres = Annotated[Presenter, Depends(get_presenter)]


@router.post(
    "/me/orders/{order_id}/review",
    response_model=MyReviewOut,
    status_code=status.HTTP_201_CREATED,
    summary="Write a review of an order",
)
async def write_review(
    order_id: uuid.UUID,
    body: WriteReviewIn,
    user: CurrentUser,
    session: DbSession,
    media: MediaSvc,
    pres: Pres,
) -> MyReviewOut:
    """Signed-in buyer, on an order of hers she received (placed on the Marché, or typed by the
    store in its order book), within `review_window_days` (30) of receiving. Stars (1-5), "comme
    annoncé" (yes / no), a text of facts (at most `review_text_max` characters, the text rules of
    comments) and up to `review_photos_max` pictures she uploaded. The stars and the text are
    published at once (the store is told); each photo is `waiting` until a moderator checked its
    masking, and only she sees it before. One review per order. The store answers once and can
    never edit or hide it.

    Errors: `404 not_found`, `409 not_received_yet`, `409 review_window_closed`, `409
    already_reviewed`, `403 own_store`, `422 invalid_text`, `422 phone_number_not_allowed` /
    `accusation_not_allowed` (the text; with the spans), `422 too_many_media`, `422
    media_invalid`, `422 media_flagged` (a phone number visible on a picture: mask it, or send
    another)."""
    writer = ReviewWriter(session, get_crypto(), media)
    rating = await writer.write(
        user,
        order_id,
        stars=body.stars,
        as_described=body.as_described,
        text=body.text,
        photo_media_ids=body.photo_media_ids,
    )
    out = await my_review(session, rating, user, pres)
    await session.commit()
    return out


@router.get(
    "/me/orders/{order_id}/review",
    response_model=MyReviewOut,
    summary="My review of an order",
)
async def get_my_review(
    order_id: uuid.UUID, user: CurrentUser, session: DbSession, media: MediaSvc, pres: Pres
) -> MyReviewOut:
    """Signed-in buyer. The review she wrote of this order, with each of her photos and where it
    stands: `waiting` (only she sees it), `shown`, or `hidden` (with the moderator's reason).

    Errors: `404 not_found` (not her order, or no review yet)."""
    rating = await ReviewWriter(session, get_crypto(), media).mine(user, order_id)
    return await my_review(session, rating, user, pres)


@router.put(
    "/reviews/{rating_id}/useful",
    response_model=ReviewUsefulOut,
    summary="Mark a review useful",
)
async def mark_review_useful(
    rating_id: uuid.UUID, user: CurrentUser, session: DbSession
) -> ReviewUsefulOut:
    """Signed-in reader, not the review's author, not the store's owner. One vote per reader
    (idempotent). It never touches a store's level, facts or ratings.

    Errors: `404 review_not_found`, `403 own_review`, `403 own_store`."""
    count, mine = await ReviewVotes(session, get_crypto()).vote(user, rating_id, True)
    await session.commit()
    return ReviewUsefulOut(useful_count=count, viewer_useful=mine)


@router.delete(
    "/reviews/{rating_id}/useful",
    response_model=ReviewUsefulOut,
    summary="Take back a useful mark",
)
async def unmark_review_useful(
    rating_id: uuid.UUID, user: CurrentUser, session: DbSession
) -> ReviewUsefulOut:
    """Signed-in reader. Takes back her vote (idempotent).

    Errors: `404 review_not_found`, `403 own_review`, `403 own_store`."""
    count, mine = await ReviewVotes(session, get_crypto()).vote(user, rating_id, False)
    await session.commit()
    return ReviewUsefulOut(useful_count=count, viewer_useful=mine)


@router.get(
    "/moderation/review-photos",
    response_model=list[ReviewPhotoItemOut],
    summary="Review photos to check",
)
async def list_review_photos_to_check(
    _: Staff,
    session: DbSession,
    pres: Pres,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
) -> list[ReviewPhotoItemOut]:
    """Moderator or admin. The photos of reviews no moderator checked yet, the oldest review first,
    one row per photo, with the masking proposals of the automatic check (`check`: the phone numbers
    and faces it found, as boxes). Nothing a public list shows is unchecked.

    Errors: `403 forbidden`."""
    return await ReviewPhotoChecks(session, pres).queue(limit)


@router.post(
    "/moderation/review-photos/{rating_id}/{media_id}",
    response_model=ReviewPhotoDecidedOut,
    summary="Show or hide a review photo",
)
async def decide_review_photo(
    rating_id: uuid.UUID,
    media_id: uuid.UUID,
    body: ReviewPhotoDecisionIn,
    mod: Staff,
    session: DbSession,
    pres: Pres,
) -> ReviewPhotoDecidedOut:
    """Moderator or admin (not their own review). `show`: the masking is right, the photo is
    public from now on. `hide`: it never shows (a written `reason` is required) and the buyer is
    told. The decision is final and audited.

    Errors: `403 forbidden`, `403 conflict_of_interest`, `404 review_photo_not_found`, `409
    already_decided`, `422 reason_required`."""
    out = await ReviewPhotoChecks(session, pres).decide(
        mod, rating_id, media_id, body.decision, body.reason
    )
    await session.commit()
    return ReviewPhotoDecidedOut(**out)
