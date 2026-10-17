"""Shapes of the public store page (build map section 8a, SPG-1…6), fixed before the services:
`store_page.py` (routes) and `app/services/store_page/*` build them.

Wording: facts only, never labels. The facts record is kept by TrustLinkTN: nothing here is written
by the store, and no field carries the trust score. A lookup's lists carry labels in the three
languages of the app (`Labels`): the web app shows its locale's.
"""

import uuid
from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field

from app.api.v1.community_schemas import CommunityRefOut, PostCardOut
from app.api.v1.market_card_schemas import MarketCardOut
from app.api.v1.my_store_schemas import Labels, ShopHours
from app.api.v1.review_schemas import ReviewCountsOut, ReviewShapeOut

# ---------- the page ----------


class CodeNameOut(BaseModel):
    code: str
    name: Labels


class PictureOut(BaseModel):
    """The logo or the cover: short-lived links (a picture of the community's media)."""

    id: uuid.UUID
    url: str
    thumb_url: str | None


class PageAccountOut(BaseModel):
    """A page elsewhere the owner proved they control (the confirmed accounts)."""

    platform: str  # instagram | facebook | tiktok | tayara
    handle: str | None
    url: str


class PageVerificationOut(BaseModel):
    """How the store was verified. `social`: "Vérifiée", by a code on its page elsewhere.
    `native`: "Vérifiée sur TrustLinkTN", a store born here, by its number and its e-mail: nothing
    was checked elsewhere. `accounts`: the pages elsewhere it proved (a native store may have some
    too). `verified_at`: its first verification."""

    kind: Literal["social", "native"]
    verified_at: datetime
    accounts: list[PageAccountOut]


class ShopGovernorateOut(BaseModel):
    code: str
    name: Labels


class ShopOut(BaseModel):
    """The real shop, as the store declared it (never verified by us). `open_now`: from the hours,
    at the Tunis time of the request; null for "sur rendez-vous" or without hours."""

    address: str | None
    governorate: ShopGovernorateOut | None
    hours: ShopHours | None
    maps_url: str | None
    open_now: bool | None


class ReturnsOut(BaseModel):
    """Returns and exchanges: a ready rule (`code`, `name`) or the store's own words (`own`; the
    same text in each language)."""

    code: str | None
    name: Labels | None
    text: Labels
    own: bool


class FaqLineOut(BaseModel):
    q: str
    a: str


class DeliveryZoneOut(BaseModel):
    code: str  # governorates code
    fee: Decimal | None
    delay_days: int | None


class PageDeliveryOut(BaseModel):
    """What the store delivers, by governorate: the zones it serves, with fee and delay (a
    governorate that is not listed is not served). Pickup at the shop is a mode."""

    ships_from: str | None
    modes: list[str]
    governorates: list[DeliveryZoneOut]


class PageCountsOut(BaseModel):
    followers: int  # the number only: followers' names are never listed
    products: int  # on the Marché now (none once the store is closed)
    posts: int  # visible posts of the store
    reviews: int  # published reviews of verified purchases
    disputes: int  # public disputes (masked): section 2's listed disputes


# ---------- the facts record (SPG-2) ----------


class OrdersMonthOut(BaseModel):
    month: str  # YYYY-MM (Tunis)
    n: int


class PageRecordOrdersOut(BaseModel):
    """Finished orders: delivered, and the buyer said she received it (or the timer counted it)."""

    finished_total: int
    by_month: list[OrdersMonthOut]  # the last 12 months, oldest first, zeros included


class PageAsPicturedOut(BaseModel):
    """ "Reçu comme sur la photo ?": answers shown (both sides answered, or the 7-day timer)."""

    yes: int
    answered: int
    min_answers: int = Field(
        description="setting store_facts_as_pictured_min_answers: with fewer `answered`, show the "
        "two counts ('1 sur 2'), never a score out of ten",
    )


class AsDescribedOut(BaseModel):
    """ "Comme annoncé ?": the answers of the reviews as drawn (an older rating has none)."""

    yes: int
    answered: int


class RecordRatingsOut(BaseModel):
    # of published ratings, one decimal: the stars of a review, the four criteria's mean of an
    # older rating (1-5)
    average: float | None
    count: int
    spread: dict[str, int]  # "1".."5": how many ratings round to each mark
    as_described: AsDescribedOut


class RecordDisputesOut(BaseModel):
    public: int  # public disputes about the store
    answered: int  # the store replied in the thread
    resolved: int  # settled by both sides


class FactsRecordOut(BaseModel):
    """The store's facts record, kept by TrustLinkTN: the store can neither edit nor hide it.
    Built from facts (orders, answers, ratings, disputes), never from the trust score."""

    record_number: str  # TL-XXXXXX, stable
    evidence_state: str  # the public tier code (GET /reference): describes the evidence only
    orders: PageRecordOrdersOut
    as_pictured: PageAsPicturedOut
    reply_hours: float | None  # median reply time in hours; null under the minimum of answers
    ratings: RecordRatingsOut
    last_active_at: datetime | None
    delivery_days_median: float | None  # days from the order taken to the parcel received
    photos_elsewhere: int  # its photos that another store had registered as its original
    disputes: RecordDisputesOut
    since: datetime | None  # first verification


class ReplyDayOut(BaseModel):
    """One day of "Quand elle répond" (Infos tab): how fast the store answered the buyers who
    wrote that day of the week (Tunis time), over the same window as `facts.reply_hours`."""

    day: Literal["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
    hours: float | None = Field(
        description="median reply time in hours of the buyers who wrote that day; null: nobody "
        "waited for an answer that day"
    )
    answers: int = Field(description="how many answers the median is over")


# ---------- the showcase ----------


class ShowcaseOut(BaseModel):
    """The Vitrine. `blocks`: the blocks shown, in order (the store's choice, else the default
    order); the products of every block are given, so the page can show or hide them."""

    blocks: list[str]
    pinned: list[MarketCardOut]  # "À la une", in the store's order
    new: list[MarketCardOut]  # newest first
    most_ordered: list[MarketCardOut]  # by the number of orders the store took
    latest_posts: list[PostCardOut]


# ---------- the reader: "Vous et cette boutique" (SPG-4) ----------


class PageMyOrderOut(BaseModel):
    id: uuid.UUID
    reference: str
    status: str
    status_name: Labels
    created_at: datetime


class MyOrdersOut(BaseModel):
    count: int
    items: list[PageMyOrderOut]  # the latest ones


class MyDisputeOut(BaseModel):
    id: uuid.UUID  # the reader's own claim (GET /claims/{id})
    title: str
    state: str  # the claim's status
    case_number: str | None  # once it is a public dispute: its page
    created_at: datetime


class MyDisputesOut(BaseModel):
    count: int
    items: list[MyDisputeOut]


class YouAndStoreOut(BaseModel):
    """The signed-in reader's own orders and disputes with this store. Private, and nothing about
    other people."""

    orders: MyOrdersOut
    disputes: MyDisputesOut


class PageViewerOut(BaseModel):
    signed_in: bool
    follows: bool
    notify_products: bool
    is_owner: bool
    you_and_store: YouAndStoreOut | None  # signed in and not the owner
    # true: the owner looks at her store while it is still in preparation (nobody else can: no
    # follow, no order, nothing recorded)
    preview: bool = False


class PublicStorePageOut(BaseModel):
    profile_id: uuid.UUID
    # null only in the owner's own answer to PATCH /me/store/page before the store opened
    slug: str | None
    name: str
    handle: str | None  # the store's own account name (a store born here: its short name)
    platform: str
    # open | paused (a public page, its products stay on the Marché: no new orders) | closed (the
    # page stays with its facts, reviews and disputes: no shop, no products) | in_preparation (only
    # in the owner's own answer to PATCH /me/store/page: that store has no page)
    status: Literal["open", "paused", "in_preparation", "closed"]
    tagline: str | None
    description: str | None
    type: CodeNameOut | None
    verification: PageVerificationOut
    logo: PictureOut | None
    cover: PictureOut | None
    tint_code: str | None
    layout_code: str | None
    hashtags: list[str]
    categories: list[CodeNameOut]
    shop: ShopOut | None
    returns: ReturnsOut | None
    faq: list[FaqLineOut]
    delivery: PageDeliveryOut
    # The store's SMS-confirmed business number ("+216 22 123 456"), only when the owner switched
    # "show the number without a click" on (null otherwise: the number then shows on a click, in
    # the store's lookup). Never the owner's own phone.
    business_phone: str | None
    has_business_phone: bool = Field(
        default=False,
        description='the store has a public business number: "Afficher le numéro" (POST '
        "/public/stores/{slug}/business-phone) shows it; false: no number, no button",
    )
    counts: PageCountsOut
    facts: FactsRecordOut
    showcase: ShowcaseOut
    viewer: PageViewerOut
    # "Quand elle répond": the reply time day by day, Monday first; null under the minimum of
    # answers (the same rule as `facts.reply_hours`). A fact of the store's answers, never a mark.
    reply_week: list[ReplyDayOut] | None = None


class StoreSlugOut(BaseModel):
    slug: str
    # the store's name, and whether the page asked for is one of its linked pages elsewhere (a
    # page its owner verified, e.g. the Instagram of a store born here) rather than its own page
    name: str | None = None
    linked: bool = False


class BusinessPhoneShownOut(BaseModel):
    phone: str  # the store's SMS-confirmed business number, "+216 22 123 456"


# ---------- products of the store (SPG-5) ----------


class MonthGroupOut(BaseModel):
    month: str  # YYYY-MM (Tunis), by the day the product went online
    count: int


class CategoryCountOut(BaseModel):
    code: str
    name: Labels
    count: int


class StoreProductsOut(BaseModel):
    """A page of the store's products as Marché cards. `groups`: with `group=month`, the timeline
    (months, newest first, over every product the search finds); `categories`: the categories of
    the products the search finds, with their counts."""

    items: list[MarketCardOut]
    next_cursor: str | None
    groups: list[MonthGroupOut] | None
    categories: list[CategoryCountOut]


# ---------- reviews (SPG-5) ----------


class HowItWentOut(BaseModel):
    good: int  # finished orders whose buyer said "comme sur la photo"
    problem: int  # finished orders whose buyer said not as pictured, or not received


class ReviewRatingsOut(BaseModel):
    average: float | None
    count: int
    spread: dict[str, int]  # "1".."5": how many ratings round to each mark
    as_described: AsDescribedOut


class ReviewSummaryOut(BaseModel):
    as_pictured: PageAsPicturedOut
    how_it_went: HowItWentOut
    ratings: ReviewRatingsOut
    counts: ReviewCountsOut = Field(
        description="how many reviews each filter holds (all, photos, not_as_described), "
        "whatever filter is on"
    )


class ReviewAuthorOut(BaseModel):
    nickname: str | None  # the reviewer's public nickname


class PageReviewOut(ReviewShapeOut):
    """A review of a verified purchase (an order of the store, or a receipt a moderator checked).
    Its shape (a review as drawn, or the older four marks), the checked photos and "utile" come
    from `ReviewShapeOut`."""

    id: uuid.UUID  # the store answers with it (POST /ratings/{id}/reply), once, never deletes
    stars: int  # a review's stars, or the four marks' mean rounded: 1-5
    criteria: dict[str, int] | None  # the older four marks; null for a review as drawn
    text: str | None
    text_hidden: bool  # the text used a label word: not shown, the marks stay
    created_at: datetime
    verified_purchase: bool
    store_reply: str | None
    store_reply_hidden: bool
    author: ReviewAuthorOut


class ReviewsPageOut(BaseModel):
    summary: ReviewSummaryOut
    items: list[PageReviewOut]
    next_cursor: str | None


# ---------- the owner (SPG-6) ----------


class StorePagePatchIn(BaseModel):
    """What the owner changes on the page. Send only the fields to change; `null` clears the layout,
    the tint, the cover or the logo (the page then uses its defaults). `pinned_product_ids`: up to
    `store_page_pins_max` of its own published products, in order. `showcase_blocks`: the blocks
    shown, in order (codes of the blocks list); an empty list goes back to the default order."""

    layout_code: str | None = None
    tint_code: str | None = None
    pinned_product_ids: list[uuid.UUID] | None = None
    showcase_blocks: list[str] | None = None
    cover_media_id: uuid.UUID | None = None
    logo_media_id: uuid.UUID | None = None


class PostTargetOut(BaseModel):
    """A community the store may share products in from its page: a category community of one of
    its categories (COM-4), with what is left of today's limit."""

    community: CommunityRefOut
    product_category_code: str
    category: Labels
    posted_today: int
    remaining_today: int


class PostTargetsOut(BaseModel):
    limit_per_day: int  # `store_product_posts_per_day` per community
    items: list[PostTargetOut]


class PostOwnerNumbersOut(BaseModel):
    """What only the store's owner sees under each of its posts: the raw numbers (every reader,
    counted or not, which the public numbers leave out)."""

    views: int  # readers who opened the post
    reactions: int  # every reaction, whatever its kind
    reactions_by_kind: dict[str, int]
    comments: int  # visible comments and replies
    saves: int
    shares: int


class StorePostCardOut(PostCardOut):
    """A post card of the store's posts; `owner_numbers` only for the store's owner."""

    owner_numbers: PostOwnerNumbersOut | None = Field(
        default=None, description="the store's owner only"
    )
