import uuid
from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field

from app.api.v1.community_schemas import CommunityRefOut, PostCardOut
from app.api.v1.market_card_schemas import MarketCardOut
from app.api.v1.my_store_schemas import Labels, ShopHours
from app.api.v1.review_schemas import ReviewCountsOut, ReviewShapeOut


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

    platform: str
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
    code: str
    fee: Decimal | None
    delay_days: int | None


class PageDeliveryOut(BaseModel):
    """What the store delivers, by governorate: the zones it serves, with fee and delay (a
    governorate that is not listed is not served). Pickup at the shop is a mode."""

    ships_from: str | None
    modes: list[str]
    governorates: list[DeliveryZoneOut]


class PageCountsOut(BaseModel):
    followers: int
    products: int
    posts: int
    reviews: int
    disputes: int


class OrdersMonthOut(BaseModel):
    month: str
    n: int


class PageRecordOrdersOut(BaseModel):
    """Finished orders: delivered, and the buyer said she received it (or the timer counted it)."""

    finished_total: int
    by_month: list[OrdersMonthOut]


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
    average: float | None
    count: int
    spread: dict[str, int]
    as_described: AsDescribedOut


class RecordDisputesOut(BaseModel):
    public: int
    answered: int
    resolved: int


class FactsRecordOut(BaseModel):
    """The store's facts record, kept by TrustLinkTN: the store can neither edit nor hide it.
    Built from facts (orders, answers, ratings, disputes), never from the trust score."""

    record_number: str
    evidence_state: str
    orders: PageRecordOrdersOut
    as_pictured: PageAsPicturedOut
    reply_hours: float | None
    ratings: RecordRatingsOut
    last_active_at: datetime | None
    delivery_days_median: float | None
    photos_elsewhere: int
    disputes: RecordDisputesOut
    since: datetime | None


class ReplyDayOut(BaseModel):
    """One day of "Quand elle répond" (Infos tab): how fast the store answered the buyers who
    wrote that day of the week (Tunis time), over the same window as `facts.reply_hours`."""

    day: Literal["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
    hours: float | None = Field(
        description="median reply time in hours of the buyers who wrote that day; null: nobody "
        "waited for an answer that day"
    )
    answers: int = Field(description="how many answers the median is over")


class ShowcaseOut(BaseModel):
    """The Vitrine. `blocks`: the blocks shown, in order (the store's choice, else the default
    order); the products of every block are given, so the page can show or hide them."""

    blocks: list[str]
    pinned: list[MarketCardOut]
    new: list[MarketCardOut]
    most_ordered: list[MarketCardOut]
    latest_posts: list[PostCardOut]


class PageMyOrderOut(BaseModel):
    id: uuid.UUID
    reference: str
    status: str
    status_name: Labels
    created_at: datetime


class MyOrdersOut(BaseModel):
    count: int
    items: list[PageMyOrderOut]


class MyDisputeOut(BaseModel):
    id: uuid.UUID
    title: str
    state: str
    case_number: str | None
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
    you_and_store: YouAndStoreOut | None
    preview: bool = False


class PublicStorePageOut(BaseModel):
    profile_id: uuid.UUID
    slug: str | None
    name: str
    handle: str | None
    platform: str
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
    reply_week: list[ReplyDayOut] | None = None


class StoreSlugOut(BaseModel):
    slug: str
    name: str | None = None
    linked: bool = False


class BusinessPhoneShownOut(BaseModel):
    phone: str


class MonthGroupOut(BaseModel):
    month: str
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


class HowItWentOut(BaseModel):
    good: int
    problem: int


class ReviewRatingsOut(BaseModel):
    average: float | None
    count: int
    spread: dict[str, int]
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
    nickname: str | None


class PageReviewOut(ReviewShapeOut):
    """A review of a verified purchase (an order of the store, or a receipt a moderator checked).
    Its shape (a review as drawn, or the older four marks), the checked photos and "utile" come
    from `ReviewShapeOut`."""

    id: uuid.UUID
    stars: int
    criteria: dict[str, int] | None
    text: str | None
    text_hidden: bool
    created_at: datetime
    verified_purchase: bool
    store_reply: str | None
    store_reply_hidden: bool
    author: ReviewAuthorOut


class ReviewsPageOut(BaseModel):
    summary: ReviewSummaryOut
    items: list[PageReviewOut]
    next_cursor: str | None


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
    limit_per_day: int
    items: list[PostTargetOut]


class PostOwnerNumbersOut(BaseModel):
    """What only the store's owner sees under each of its posts: the raw numbers (every reader,
    counted or not, which the public numbers leave out)."""

    views: int
    reactions: int
    reactions_by_kind: dict[str, int]
    comments: int
    saves: int
    shares: int


class StorePostCardOut(PostCardOut):
    """A post card of the store's posts; `owner_numbers` only for the store's owner."""

    owner_numbers: PostOwnerNumbersOut | None = Field(
        default=None, description="the store's owner only"
    )
