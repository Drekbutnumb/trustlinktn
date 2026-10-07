"""Shapes of the reviews as drawn (build map REV-1, section 9c).

A published rating has one of two shapes: the older four criteria (`shape: criteria`), or the review
as drawn (`shape: review`): stars, "comme annoncé" (yes / no), a text and the buyer's photos. Every
list of ratings carries `ReviewShapeOut` next to its own fields, so a reader says which shape a row
has and shows it as drawn. The photos in these lists are the checked ones only: a photo of a review
is public once a moderator checked its masking, never before.

Hard rules: facts only, never a label; "utile" never touches tiers, facts or ratings; the buyer's
photos never appear in a public list before a moderator checked them.
"""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from fastapi import Query
from pydantic import BaseModel, Field

from app.api.v1.community_schemas import MediaCheckOut

PhotoState = Literal["waiting", "shown", "hidden"]

# The Avis tab's two controls (the store page and the store's Réputation tab read the same ones).
ReviewFilter = Literal["all", "photos", "not_as_described"]
ReviewSort = Literal["newest", "useful"]
_FILTER_HELP = (
    "all (default), photos (with a photo a moderator checked), or "
    'not_as_described ("pas comme annoncé")'
)
ReviewFilterQ = Annotated[ReviewFilter, Query(alias="filter", description=_FILTER_HELP)]
ReviewsFilterQ = Annotated[ReviewFilter, Query(description=_FILTER_HELP)]  # a param named for it
ReviewSortQ = Annotated[
    ReviewSort,
    Query(
        description="newest (default), or useful: most 'utile' votes first, then newest "
        '("Les plus utiles")'
    ),
]


class ReviewStoreRefOut(BaseModel):
    name: str
    slug: str | None


class ReviewPhotoOut(BaseModel):
    """A photo of a review, as the public sees it: a checked one."""

    url: str = Field(description="short-lived link")
    thumb_url: str | None = Field(description="max 480 px")


class ReviewProductOut(BaseModel):
    """The product a review is about: the first line of its order, by its public name."""

    id: uuid.UUID
    name: str


class ReviewCountsOut(BaseModel):
    """How many published reviews each filter of the Avis tab holds (whatever filter is on)."""

    all: int = Field(description="every published review")
    photos: int = Field(description="reviews with at least one photo a moderator checked")
    not_as_described: int = Field(description='reviews where the buyer said "pas comme annoncé"')


class ReviewShapeOut(BaseModel):
    """What every list of ratings says about a row's shape (see the module's words)."""

    shape: Literal["review", "criteria"] = Field(
        description="review: stars + comme annoncé + text + photos; criteria: the older four marks"
    )
    as_described: bool | None = Field(
        description="the reviewer's own 'comme annoncé ?'; null for the criteria shape"
    )
    photos: list[ReviewPhotoOut] = Field(description="checked photos only, in the order sent")
    useful_count: int = Field(description='how many readers found it useful ("Utile")')
    viewer_useful: bool = Field(description="the signed-in reader found it useful; else false")
    replied_at: datetime | None = Field(description="when the store answered")
    product: ReviewProductOut | None = Field(
        description="the reviewed product (the first line of the order) when the Marché still "
        "shows it; null for an older rating without an order, or a product no longer public"
    )


class WriteReviewIn(BaseModel):
    """A review of a finished Marché order."""

    stars: int = Field(ge=1, le=5, description="1-5")
    as_described: bool = Field(description='"comme annoncé ?": yes or no')
    text: str = Field(
        default="",
        description="facts about the order, at most `review_text_max` characters; no phone "
        "number, no label word (the text rules of comments)",
    )
    photo_media_ids: list[uuid.UUID] = Field(
        default_factory=list,
        description="pictures you uploaded (`POST /media/uploads`, then complete), at most "
        "`review_photos_max`; each shows once a moderator checked its masking",
    )


class MyReviewPhotoOut(BaseModel):
    """Her own photo of a review, with where it stands."""

    media_id: uuid.UUID
    url: str | None
    thumb_url: str | None
    state: PhotoState = Field(
        description="waiting (a moderator has not checked it: only she sees it), shown (public), "
        "hidden (never shown)"
    )
    reason: str | None = Field(description="the moderator's written reason when hidden")


class MyReviewOut(BaseModel):
    """A review she wrote, as she sees it."""

    id: uuid.UUID
    order_id: uuid.UUID | None
    order_reference: str | None
    store: ReviewStoreRefOut
    stars: int
    as_described: bool
    text: str | None
    photos: list[MyReviewPhotoOut]
    useful_count: int
    store_reply: str | None
    replied_at: datetime | None
    created_at: datetime


class ReviewUsefulOut(BaseModel):
    useful_count: int
    viewer_useful: bool


class ReviewPhotoItemOut(BaseModel):
    """A review photo waiting for a moderator, with what the automatic check found."""

    rating_id: uuid.UUID
    media_id: uuid.UUID
    rater_user_id: uuid.UUID
    store: ReviewStoreRefOut
    order_reference: str | None
    stars: int | None
    text: str | None = Field(description="the review's text, for context")
    written_at: datetime
    waiting_since: datetime = Field(
        description="when the photo was sent for checking (the queue's age): a photo joins its "
        "review when the buyer sends the review"
    )
    url: str | None = Field(description="short-lived link to the photo")
    thumb_url: str | None
    width: int | None
    height: int | None
    check: MediaCheckOut | None = Field(
        description="the masking proposals of the media check: phone numbers and faces found "
        "(boxes as fractions of the picture)"
    )


class ReviewPhotoDecisionIn(BaseModel):
    decision: Literal["show", "hide"]
    reason: str | None = Field(
        default=None, max_length=500, description="required to hide (a written reason)"
    )


class ReviewPhotoDecidedOut(BaseModel):
    rating_id: uuid.UUID
    media_id: uuid.UUID
    state: PhotoState
    reason: str | None
