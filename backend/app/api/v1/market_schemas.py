import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Any, Literal

from pydantic import BaseModel, Field

from app.api.v1.community_schemas import MediaFactsOut, MediaOut
from app.api.v1.market_card_schemas import (
    MarketAsPicturedOut,
    MarketCardOut,
    MarketCardViewerOut,
    MarketDeliveryOut,
    MarketPhotoOut,
    MarketStoreOut,
    MarketTermsOut,
)

__all__ = ["MarketAsPicturedOut"]
from app.api.v1.my_store_schemas import Labels


class MarketPageOut(BaseModel):
    """A page of cards. `next_cursor` goes back as `?cursor=` for "Voir plus"; null = the end."""

    items: list[MarketCardOut]
    next_cursor: str | None = None


class MarketRecentOut(BaseModel):
    """Arrivés récemment: the newest products, by date (never by rank)."""

    items: list[MarketCardOut]


class MarketSideStoreOut(BaseModel):
    name: str
    slug: str | None


class MarketSideProductOut(BaseModel):
    id: uuid.UUID
    name: str
    store: MarketSideStoreOut


class MarketSideQuestionOut(BaseModel):
    """One question I asked under a product."""

    product: MarketSideProductOut
    asked_at: datetime
    answered: bool


class MarketSideOut(BaseModel):
    """The Marché's right column, for me alone: my last questions and the products I opened."""

    questions: list[MarketSideQuestionOut]
    recent: list[MarketCardOut]


class MarketGovernorateIn(BaseModel):
    code: str = Field(min_length=2, max_length=32, description="a governorate code")


class MarketGovernorateOut(BaseModel):
    """The governorate the reader's totals are computed for (kept on the account); null = none."""

    code: str | None


class MarketUnderstoodOut(BaseModel):
    """What the search understood in the words (facts about the query, shown as removable chips)."""

    price_max: Decimal | None = None
    price_min: Decimal | None = None
    size: str | None = None
    colour: str | None = None
    category: str | None = None
    hashtags: list[str] = Field(default_factory=list)
    words: list[str] = Field(default_factory=list)


class MarketSearchStoreOut(BaseModel):
    """A store that carries the searched word as one of its own shop hashtags."""

    profile_id: uuid.UUID
    name: str
    slug: str | None


class MarketSearchOut(BaseModel):
    understood: MarketUnderstoodOut
    products: MarketPageOut
    stores: list[MarketSearchStoreOut]


class MarketFacetValueOut(BaseModel):
    code: str
    name: Labels


class MarketFacetOptionOut(BaseModel):
    """An option of the stock grid a category's products are sold in ("Stockage": 64 Go, 128 Go):
    the values some public product of the category has in stock. Filter with
    `option=<code>:<value>`."""

    code: str
    name: Labels
    values: list[MarketFacetValueOut]


class MarketFacetFactOut(BaseModel):
    """A line of the product sheet ("Marque", "Matière"): the values stores wrote on public products
    of the category (the most common ones, then in alphabetical order; any case). Filter with
    `fact=<code>:<value>`."""

    code: str
    name: Labels
    values: list[str]


class MarketFacetsOut(BaseModel):
    """The filter rows of one category, from what is on sale now (facts, nothing ranked)."""

    category: str | None
    options: list[MarketFacetOptionOut]
    facts: list[MarketFacetFactOut]


class MarketPhotoSearchIn(BaseModel):
    media_id: uuid.UUID = Field(
        description="a picture you uploaded (POST /media/uploads, complete)"
    )


class MarketPhotoMatchOut(BaseModel):
    match: str
    product: MarketCardOut


class MarketPhotoSearchOut(BaseModel):
    """The products whose photos match yours in the image index (best match first). A fact about
    photos: it says nothing about the store."""

    items: list[MarketPhotoMatchOut]


class MarketProductPhotoOut(MarketPhotoOut):
    facts: MediaFactsOut | None = None


class MarketAxisValueOut(BaseModel):
    code: str
    name: Labels
    hex: str | None
    in_stock: bool
    low_stock: bool


class MarketAxisOut(BaseModel):
    """One option of the product (colour, size, storage...) with the values the store sells."""

    code: str
    name: Labels
    kind: str
    values: list[MarketAxisValueOut]


class MarketFreeOptionOut(BaseModel):
    """The store's own option of a general product ("Parfum": Rose, Jasmin): values as written;
    the stock of each is in `variants`."""

    name: str
    values: list[str]


class MarketVariantOut(BaseModel):
    """One combination of the options and whether it is in stock (never the exact stock)."""

    options: dict[str, str]
    in_stock: bool
    low_stock: bool
    price: Decimal | None


class MarketFactOut(BaseModel):
    """One line of the product sheet: a ready field ("material") or the store's own line (null)."""

    field: str | None
    label: str
    value: str


class MarketExtraLineOut(BaseModel):
    label: str
    value: str


class MarketPriceHistoryOut(BaseModel):
    """A price the product had, and since when. Newest first; the last line is the first price."""

    price: Decimal
    at: datetime


class MarketBuyerPhotoOut(BaseModel):
    """ "Les acheteurs": a photo a buyer took of what she received (a photo of her review, shown
    only once a moderator checked its masking), next to what was announced."""

    url: str
    thumb_url: str | None
    author: str | None
    received_on: date | None
    as_described: bool | None


class MarketStoreNumbersOut(BaseModel):
    """The store's public numbers, from the orders buyers received and ratings (never who)."""

    orders_confirmed: int = Field(
        description="finished orders: delivered and received by the buyer (the facts "
        "record's count, commerce_facts.finished_sql)"
    )
    buyers: int
    ratings_count: int


class MarketProductStoreOut(MarketStoreOut):
    numbers: MarketStoreNumbersOut


class MarketProductOut(BaseModel):
    id: uuid.UUID
    name: str
    description: str
    price: Decimal
    promo_price: Decimal | None
    promo_ends_at: datetime | None
    currency: str
    category_code: str
    type_code: str | None
    condition_code: str
    warranty_months: int | None
    warranty_by: str | None
    parcel_size_code: str
    photos: list[MarketProductPhotoOut]
    axes: list[MarketAxisOut]
    free_option: MarketFreeOptionOut | None
    variants: list[MarketVariantOut]
    sold_out: bool
    orderable: bool
    public_questions: bool
    facts: list[MarketFactOut]
    extra_lines: list[MarketExtraLineOut]
    size_guide: dict[str, Any] | None
    hashtags: list[str]
    price_history: list[MarketPriceHistoryOut]
    delivery: MarketDeliveryOut | None
    terms: MarketTermsOut
    store: MarketProductStoreOut
    as_pictured: MarketAsPicturedOut
    buyer_photos: list[MarketBuyerPhotoOut] = Field(default_factory=list)
    originals: bool = False
    comments: int
    others: list[MarketCardOut]
    viewer: MarketCardViewerOut
    published_at: datetime | None


class MarketSaveOut(BaseModel):
    product_id: uuid.UUID
    saved: bool


class MarketCommentAuthorOut(BaseModel):
    """Who wrote it: a member's public nickname, or the store (it answers as the store, in its
    colour). Never a phone number."""

    kind: Literal["user", "store"]
    display_name: str
    user_id: uuid.UUID | None = None
    nickname: str | None = None
    store_profile_id: uuid.UUID | None = None
    store_slug: str | None = None


class MarketOrderedOut(BaseModel):
    """ "A commandé · reçue le 21/09": a fact next to the comment of someone who ordered this
    product and received it (a finished order); null on everyone else's."""

    received_at: date | None = None


class MarketCommentCountsOut(BaseModel):
    upvotes: int
    replies: int


class MarketCommentViewerOut(BaseModel):
    upvoted: bool = False
    is_author: bool = False
    reported: bool = False


class MarketCommentFlagsOut(BaseModel):
    pay_first: bool = False


class MarketCommentOut(BaseModel):
    """A comment or a question under a product and, in the thread, its replies (one level). A
    removed or hidden comment that still has replies stays as a placeholder (no author, no body)."""

    id: uuid.UUID
    product_id: uuid.UUID
    parent_id: uuid.UUID | None
    kind: Literal["comment", "question"]
    body: str
    author: MarketCommentAuthorOut | None
    media: list[MediaOut] = Field(default_factory=list)
    flags: MarketCommentFlagsOut = Field(default_factory=MarketCommentFlagsOut)
    warning: Literal["pay_first"] | None = None
    ordered: MarketOrderedOut | None = None
    counts: MarketCommentCountsOut
    viewer: MarketCommentViewerOut
    status: str
    created_at: datetime
    edited_at: datetime | None
    replies: list["MarketCommentOut"] = Field(default_factory=list)


class MarketCommentTabsOut(BaseModel):
    all: int
    questions: int
    buyers: int


class MarketCommentsOut(BaseModel):
    items: list[MarketCommentOut]
    next_cursor: str | None = None
    counts: MarketCommentTabsOut


class MarketCommentIn(BaseModel):
    body: str = Field(max_length=5000, description="1 to `product_comment_max` characters")
    kind: Literal["comment", "question"] = "comment"
    parent_id: uuid.UUID | None = Field(
        default=None,
        description="a top-level comment of this product (a reply is always a comment)",
    )
    media_ids: list[uuid.UUID] = Field(default_factory=list, max_length=20)


class MarketCommentPatchIn(BaseModel):
    body: str = Field(max_length=5000)


class MarketCommentReactionOut(BaseModel):
    comment_id: uuid.UUID
    counts: MarketCommentCountsOut
    viewer: MarketCommentViewerOut
    counted: bool


class MarketAlertIn(BaseModel):
    options: dict[str, str] | None = Field(
        default=None,
        description='one size or colour: {"size_clothes": "xl"}; null = any option of the product',
    )


class MarketAlertOut(BaseModel):
    options: dict[str, str] | None
    created_at: datetime


class MarketAlertsOut(BaseModel):
    """The reader's live alerts on this product."""

    product_id: uuid.UUID
    alerts: list[MarketAlertOut]


class MarketAlertCountOut(BaseModel):
    options: dict[str, str] | None
    count: int


class MarketAlertCountsOut(BaseModel):
    """For the store: how many readers wait for each option. Counts only, never who."""

    product_id: uuid.UUID
    total: int
    by_options: list[MarketAlertCountOut]
