"""API shapes of the store's catalogue (build map section 6, part A: CAT-1…5, CAT-10): the lists
a product form needs, a product as its store sees it, the stock grid, photos, events and the
moderators' queue for sensitive categories. Routes: `my_products.py`, `catalogue_reference.py`,
`admin_products.py`. Logic: `app/services/catalogue/`. Names start with `Product` (the Marché's
shapes start with `Market`).

Money is `Decimal` with three decimals (TND). A product that has no price yet (a draft) answers
`price: null`.
"""

import uuid
from datetime import datetime
from decimal import Decimal
from typing import Any, Literal

from pydantic import BaseModel, Field

from app.api.v1.community_schemas import MediaOut
from app.api.v1.my_store_schemas import Labels

Money = Field(default=None, ge=0, max_digits=10, decimal_places=3)

# ---------- the lists of the form (GET /reference/catalogue) ----------


class ProductCategoryRef(BaseModel):
    code: str
    name: Labels
    form: Literal["fashion", "furniture", "electronics", "general"]  # decides the product form
    sensitive: bool  # a moderator checks a product before it goes online
    default_parcel_size: str | None  # parcel_sizes code
    default_warranty_months: int | None


class ProductForbiddenRef(BaseModel):
    """Never sold here (medicine, weapons, alcohol, tobacco, counterfeits, live animals)."""

    code: str
    name: Labels


class ProductTypeRef(BaseModel):
    code: str
    category_code: str
    name: Labels


class ProductLabelledRef(BaseModel):
    code: str
    name: Labels


class ProductPreparationRef(BaseModel):
    """How long a product takes before it leaves: 24 h, 48 h, 72 h, made to order."""

    code: str
    hours: int | None  # null: made to order
    name: Labels


class ProductStatusRef(BaseModel):
    code: str  # draft | review | scheduled | published | paused | refused | removed
    name: Labels
    public: bool  # shown on the Marché


class ProductOptionValueRef(BaseModel):
    code: str
    name: Labels
    hex: str | None  # colours only


class ProductOptionAxisRef(BaseModel):
    code: str
    name: Labels
    kind: Literal["colour", "size", "list"]
    category_codes: list[str]  # offered first for these categories (empty: every category)
    values: list[ProductOptionValueRef]


class ProductFieldRef(BaseModel):
    """A ready line of the product sheet."""

    code: str
    name: Labels
    kind: Literal["text", "number", "date"]
    unit: str | None
    category_codes: list[str]  # shown first for these categories
    required_forms: list[str]  # forms where it is needed (Marque for electronics)


class ProductReferenceOut(BaseModel):
    categories: list[ProductCategoryRef]
    forbidden: list[ProductForbiddenRef]
    types: list[ProductTypeRef]
    conditions: list[ProductLabelledRef]
    parcel_sizes: list[ProductLabelledRef]
    preparation_delays: list[ProductPreparationRef]  # the product window's "Délai de préparation"
    statuses: list[ProductStatusRef]
    option_axes: list[ProductOptionAxisRef]
    fields: list[ProductFieldRef]
    # photos_max, hashtags_max, name_max, description_max, facts_max, variants_max, low_stock,
    # price_min (settings and the catalogue's own limits)
    limits: dict[str, Any]


# ---------- writing a product ----------


class ProductFactIn(BaseModel):
    """One line of the sheet: a ready line (`field`: a code of `fields`, the label is the ready
    one) or the store's own line (`field` null, `label` typed). A number line takes a number, a
    date line an ISO date (YYYY-MM-DD)."""

    field: str | None = None
    label: str | None = Field(default=None, max_length=60)
    value: str = Field(min_length=1, max_length=200)


class ProductExtraLineIn(BaseModel):
    """A line the store adds under the sheet (its own words)."""

    label: str = Field(min_length=1, max_length=60)
    value: str = Field(min_length=1, max_length=200)


class ProductFreeOption(BaseModel):
    """The one free option of a general product: "Parfum" with "Rose", "Jasmin". Its values
    are the stock grid's values under the key `free`."""

    name: str = Field(min_length=1, max_length=40)
    values: list[str] = Field(max_length=30)


class ProductSizeGuide(BaseModel):
    """The size guide of a fashion product: a table of text cells (`rows` have `columns` cells)."""

    unit: str | None = Field(default=None, max_length=8)
    columns: list[str] = Field(max_length=8)
    rows: list[list[str]] = Field(max_length=20)


class ProductPatchIn(BaseModel):
    """Send only the fields to change (the product window saves as you go); `null` clears one.
    Texts follow the community rules (no phone number, no label word)."""

    category_code: str | None = None  # categories code (draft, refused or paused products only)
    type_code: str | None = None  # product_types code of the category
    name: str | None = Field(default=None, max_length=300)  # the setting `product_name_max`
    description: str | None = Field(default=None, max_length=20_000)
    price: Decimal | None = Money  # TND, without delivery
    promo_price: Decimal | None = Money  # with promo_ends_at; null clears the promotion
    promo_ends_at: datetime | None = None
    condition_code: str | None = None  # product_conditions code
    warranty_months: int | None = Field(default=None, ge=0, le=120)  # null or 0 = none
    warranty_by: Literal["store", "maker"] | None = None
    parcel_size_code: str | None = None  # parcel_sizes code
    option_axes: list[str] | None = None  # product_option_axes codes (the grid's axes, in order)
    free_option: ProductFreeOption | None = None
    facts: list[ProductFactIn] | None = None
    extra_lines: list[ProductExtraLineIn] | None = None
    size_guide: ProductSizeGuide | None = None
    excluded_governorates: list[str] | None = None  # governorates it is not delivered to
    hashtags: list[str] | None = None  # "#" optional; only the normalised keys are kept
    # Delivery terms (the window's "Livraison"). `null` goes back to the default: 24 h, no free
    # delivery, no exchange; for the two modes, `null` is "as the store" and `false` is "not for
    # this product". `true` only while the store has that delivery mode (`409 delivery_mode_off`).
    preparation_code: str | None = None  # preparation_delays code (GET /reference/catalogue)
    free_delivery: bool | None = None  # the store pays the delivery fee
    exchange: bool | None = None  # the store takes an exchange (`product_exchange_days`)
    own_delivery: bool | None = None  # the store's own delivery for this product
    shop_pickup: bool | None = None  # pick-up at the shop for this product


class ProductCreateIn(ProductPatchIn):
    """A new draft: the category comes first (it decides the form); every other field is the
    same as in PATCH and can wait."""

    category_code: str


class ProductVariantIn(BaseModel):
    """One cell of the stock grid. `options` has one value for each axis of the product
    (`{"colour": "beige", "size_clothes": "m"}`), plus `free` when the product has a free
    option; a product without options has one cell with `options: {}`."""

    options: dict[str, str] = Field(default_factory=dict, max_length=6)
    stock: int = Field(ge=0, le=1_000_000)
    price: Decimal | None = Field(default=None, gt=0, max_digits=10, decimal_places=3)


class ProductPublishIn(BaseModel):
    release_at: datetime | None = None  # in the future: scheduled; none: now


class ProductVariantsIn(BaseModel):
    """The whole grid (PUT replaces it); an empty list clears it."""

    variants: list[ProductVariantIn]


class ProductPhotoIn(BaseModel):
    media_id: uuid.UUID  # a finished upload of mine (POST /media/uploads, then complete)


class ProductPhotoOrderIn(BaseModel):
    """Every photo of the product, in the new order."""

    media_ids: list[uuid.UUID]


# ---------- reading a product (its store) ----------


class ProductVariantOut(BaseModel):
    id: uuid.UUID
    options: dict[str, str]
    stock: int
    price: Decimal | None
    low_stock: bool  # some left, but no more than the setting `product_low_stock`


class ProductFactOut(BaseModel):
    field: str | None  # a ready line's code; null for the store's own line
    label: str  # ready lines: the French name (the app words them by `field`)
    value: str


class ProductExtraLineOut(BaseModel):
    label: str
    value: str


class ProductEventOut(BaseModel):
    id: uuid.UUID
    # added, submitted, published, price_changed {old, new}, promo_started, promo_ended,
    # sold_out {options, total}, back_in_stock {options, total}, paused, resumed, removed,
    # approved, refused (a moderator's reason in `data.reason`)
    kind: str
    data: dict[str, Any]
    created_at: datetime


class ProductOut(BaseModel):
    id: uuid.UUID
    profile_id: uuid.UUID
    category_code: str
    type_code: str | None
    name: str  # empty while the draft has none
    description: str
    price: Decimal | None  # null while the draft has none
    currency: str
    promo_price: Decimal | None
    promo_ends_at: datetime | None
    condition_code: str
    warranty_months: int | None
    warranty_by: str | None
    parcel_size_code: str
    option_axes: list[str]
    free_option: ProductFreeOption | None
    facts: list[ProductFactOut]
    extra_lines: list[ProductExtraLineOut]
    size_guide: ProductSizeGuide | None
    excluded_governorates: list[str]
    hashtags: list[str]  # normalised keys
    preparation_code: str  # a code of `preparation_delays`
    free_delivery: bool
    exchange: bool
    own_delivery: bool | None  # null = as the store's delivery modes; false = not this product
    shop_pickup: bool | None
    status: str  # draft | review | scheduled | published | paused | refused | removed
    release_at: datetime | None
    published_at: datetime | None
    review_note: str | None  # a moderator's words (refused, removed, or a review note)
    completeness: int  # 0..100
    missing: list[str]  # what publishing still needs: name, price, category, photo, stock, brand…
    variants: list[ProductVariantOut]
    stock_total: int
    sold_out: bool  # it has cells and none is left
    photos: list[MediaOut]  # in order
    events: list[ProductEventOut]  # the latest, newest first (all of them: GET …/events)
    created_at: datetime
    updated_at: datetime


class ProductRowPhoto(BaseModel):
    """Short-lived links to the first photo."""

    url: str | None
    thumb_url: str | None


class ProductRowOut(BaseModel):
    """One line of the store's list of products."""

    id: uuid.UUID
    name: str
    status: str
    category_code: str
    type_code: str | None
    price: Decimal | None
    promo_price: Decimal | None
    stock_total: int
    sold_out: bool
    variants: int  # cells of the grid
    photo: ProductRowPhoto | None  # the first photo
    hashtags: list[str]
    completeness: int
    updated_at: datetime
    published_at: datetime | None
    release_at: datetime | None


class ProductPage(BaseModel):
    items: list[ProductRowOut]
    next_cursor: str | None = None
    # products of the store (removed ones left out): `all`, `published`, `draft`, `review` (always
    # there), `sold_out` (every cell at 0), and the other statuses when there are some
    counts: dict[str, int]


class ProductEventPage(BaseModel):
    items: list[ProductEventOut]
    next_cursor: str | None = None


# ---------- the moderators' queue (sensitive categories) ----------


class ProductReviewStoreOut(BaseModel):
    profile_id: uuid.UUID
    platform: str
    handle: str | None
    url: str
    name: str | None


class ProductReviewItemOut(BaseModel):
    """What a moderator checks: the sheet and the photos of a product waiting for its first
    publication (or for a new one after a refusal)."""

    id: uuid.UUID
    store: ProductReviewStoreOut
    category_code: str
    type_code: str | None
    name: str
    description: str
    price: Decimal | None
    condition_code: str
    warranty_months: int | None
    warranty_by: str | None
    facts: list[ProductFactOut]
    extra_lines: list[ProductExtraLineOut]
    hashtags: list[str]
    stock_total: int
    photos: list[MediaOut]
    release_at: datetime | None
    review_note: str | None  # the last decision's words, if the store sent it again
    submitted_at: datetime


class ProductReviewPage(BaseModel):
    items: list[ProductReviewItemOut]  # oldest first
    total: int


class ProductDecisionIn(BaseModel):
    decision: Literal["approve", "refuse"]
    reason: str | None = Field(default=None, max_length=1000)  # required to refuse


class ProductRemoveIn(BaseModel):
    reason: str = Field(min_length=3, max_length=1000)


class ProductDecisionOut(BaseModel):
    id: uuid.UUID
    status: str  # published | scheduled | refused | removed
    published_at: datetime | None
    release_at: datetime | None
