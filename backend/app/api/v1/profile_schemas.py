"""Response and request models of the buyer profile (build map ACC-1, ACC-2).

A profile is reached by its nickname only: there is no list, no search and no suggestion of people.
Public: a line about herself, a colour, since when, the confirmed facts (never the number), her
posts, her reviews (always a verified purchase), her communities, the "utile" she received. No
order, no parcel, no dispute. The record (facts over her orders) is private: she reads it, and a
store reads it only inside an order confirmed with her, watermarked and logged.
"""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field

from app.api.v1.my_store_schemas import Labels
from app.api.v1.review_schemas import ReviewShapeOut

# ---------- the public profile ----------


class ConfirmedOut(BaseModel):
    """The facts of the account that were confirmed: never the phone or the e-mail themselves."""

    phone: bool = Field(description="always true: an account exists only after the SMS code")
    email: bool


class ProfileCountsOut(BaseModel):
    posts: int
    reviews: int
    communities: int


class GovernorateOut(BaseModel):
    code: str
    name: Labels


class ShownOut(BaseModel):
    """What the owner chose to show (two switches, both off at the start)."""

    finished_orders: int | None = Field(
        description="how many orders she finished, that number only; null while the switch is off"
    )
    governorate: GovernorateOut | None = Field(
        description="null while the switch is off, or while she set none"
    )


class ProfileCoreOut(BaseModel):
    nickname: str
    bio: str | None
    tint_code: str | None = Field(
        description="a tint code (GET /reference/stores tints: the six colours)"
    )
    member_since: str = Field(description="YYYY-MM")
    confirmed: ConfirmedOut
    counts: ProfileCountsOut
    useful_received: int = Field(description='"utile" on her posts and comments, counted ones')
    shown: ShownOut


class ProfileViewerOut(BaseModel):
    signed_in: bool
    is_self: bool
    record_visible: bool = Field(
        description="`record` is in this response: a store inside an order confirmed with her"
    )


class ViewedOrderOut(BaseModel):
    id: uuid.UUID
    reference: str
    status: str


# ---------- the record (ACC-2) ----------


class RecordAccountOut(BaseModel):
    status: Literal["active", "suspended"]
    since: datetime = Field(description="when the account was made")
    phone_confirmed: bool
    email_confirmed: bool


class MonthCountOut(BaseModel):
    month: str = Field(description="YYYY-MM, Tunis time")
    n: int


class RecordOrdersOut(BaseModel):
    placed: int = Field(description="every order she placed, any state")
    confirmed: int = Field(description="the store accepted it")
    in_progress: int = Field(description="confirmed and still moving")
    finished: int = Field(description='she said "reçu" and "how it went" is shown')
    received: int = Field(description='she said "reçu" (or it became received by itself)')
    said_received_median_hours: float | None = Field(
        description='"DIT « REÇU » EN": the median time between "livré" and her own answer; the '
        "automatic answers do not count; null without any"
    )
    returned_or_refused: int
    not_picked_up: int
    contested: int = Field(description="of the three above, those she answered")
    by_month: list[MonthCountOut] = Field(
        description="confirmed orders per month, the last 12 months, oldest first"
    )


class RecordReportsOut(BaseModel):
    """Only what a moderator reviewed counts. Never who reported, never the evidence."""

    reviewed: int = Field(description="seller to buyer claims a moderator approved")
    stores: int = Field(description="different stores behind them")
    answered: int = Field(description="of those, the ones she answered")


class RecordHowOut(BaseModel):
    good: int = Field(description="orders whose how-it-went is shown and the store said yes")
    problem: int = Field(description="... and the store said no")


class RecordOut(BaseModel):
    """Facts over her orders in every store, never a score, a label or a rank."""

    record_number: str = Field(description='a stable short code, "TL-" + 6 characters')
    as_of: datetime
    account_state: RecordAccountOut
    orders: RecordOrdersOut
    reports: RecordReportsOut
    how_it_went: RecordHowOut


class PublicProfileOut(ProfileCoreOut):
    kind: Literal["buyer"] = "buyer"
    viewer: ProfileViewerOut
    # Only for a verified store with a confirmed order with this buyer (`?order_id=`), else null:
    record: RecordOut | None = None
    order: ViewedOrderOut | None = None
    watermark: str | None = Field(
        default=None,
        description='"VU PAR <store> · <reference> · <date>": print it over the record',
    )


class ProfileStoreAnswerOut(BaseModel):
    """A store's nickname answers with its page only: a store's profile is its page."""

    kind: Literal["store"] = "store"
    nickname: str
    slug: str | None = Field(description="/stores/<slug>; null while the store has no page yet")


PublicProfileResponse = Annotated[
    PublicProfileOut | ProfileStoreAnswerOut, Field(discriminator="kind")
]

# ---------- my profile ----------


class SwitchesOut(BaseModel):
    show_finished_orders: bool
    show_governorate: bool


class SwitchesIn(BaseModel):
    """Send only the switches to change."""

    show_finished_orders: bool | None = None
    show_governorate: bool | None = None


class MyProfileOut(ProfileCoreOut):
    kind: Literal["buyer"] = "buyer"
    switches: SwitchesOut
    governorate: GovernorateOut | None = Field(
        description="the governorate she set, shown only while `switches.show_governorate` is on"
    )
    public_kind: Literal["buyer", "store"] = Field(
        description="what a visitor opens at this nickname: `store` = the account's verified "
        "store page (this profile is then not shown)"
    )


class MyProfileIn(BaseModel):
    """Send only the fields to change; null (or an empty bio) clears a field."""

    bio: str | None = Field(
        default=None, max_length=120, description="one line about yourself, 120 characters"
    )
    tint_code: str | None = Field(default=None, max_length=16, description="one of the six tints")
    governorate_code: str | None = Field(
        default=None, max_length=32, description="a governorate code (GET /reference/stores)"
    )
    switches: SwitchesIn | None = None


# ---------- the lists of a profile ----------


class ReviewStoreOut(BaseModel):
    name: str
    slug: str | None


class ReviewCriteriaOut(BaseModel):
    matches_photos: int
    delivery_time: int
    communication: int
    packaging: int


class ProfileReviewOut(ReviewShapeOut):
    """A review she wrote: always a verified purchase (an order, or a checked receipt). Its shape (a
    review as drawn, or the older four marks), the checked photos and "utile" come from
    `ReviewShapeOut`."""

    id: uuid.UUID
    store: ReviewStoreOut
    stars: float = Field(
        description="a review's stars, or the average of the four criteria: one decimal"
    )
    criteria: ReviewCriteriaOut | None = Field(
        description="the older four marks; null for a review as drawn"
    )
    text: str | None = Field(description="null when it is empty or hidden")
    text_hidden: bool = Field(description="the text used a label word: not shown, the scores stay")
    created_at: datetime
    verified_purchase: Literal[True] = True
    as_pictured: bool | None = Field(
        description='her own "comme sur la photo ?", shown once both sides answered; else null'
    )
    store_reply: str | None
    store_reply_hidden: bool


class ProfileReviewPageOut(BaseModel):
    items: list[ProfileReviewOut]
    next_cursor: str | None


# ---------- who looked (ACC-2) ----------


class RecordViewStoreOut(BaseModel):
    name: str
    slug: str | None


class RecordViewOut(BaseModel):
    id: uuid.UUID
    store: RecordViewStoreOut
    at: datetime
    why: Literal["order", "conversation", "buyer_report"] = Field(
        description="`order`: inside an order with her (the order page, or its conversation: the "
        "log does not tell them apart); `buyer_report`: the store checked her number"
    )
    what: Literal["record", "phone", "address", "buyer_report"] = Field(
        description="what it looked at: the record, the phone, the address, a buyer report"
    )
    order_reference: str | None


class RecordViewPageOut(BaseModel):
    items: list[RecordViewOut]
    next_cursor: str | None
