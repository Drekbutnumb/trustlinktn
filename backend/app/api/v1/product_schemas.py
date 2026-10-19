import uuid
from datetime import datetime
from decimal import Decimal
from typing import Any, Literal

from pydantic import BaseModel, Field

from app.api.v1.community_schemas import MediaOut
from app.api.v1.my_store_schemas import Labels

Money = Field(default=None, ge=0, max_digits=10, decimal_places=3)


class ProductCategoryRef(BaseModel):
    code: str
    name: Labels
    form: Literal["fashion", "furniture", "electronics", "general"]
    sensitive: bool
    default_parcel_size: str | None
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
    hours: int | None
    name: Labels


class ProductStatusRef(BaseModel):
    code: str
    name: Labels
    public: bool


class ProductOptionValueRef(BaseModel):
    code: str
    name: Labels
    hex: str | None


class ProductOptionAxisRef(BaseModel):
    code: str
    name: Labels
    kind: Literal["colour", "size", "list"]
    category_codes: list[str]
    values: list[ProductOptionValueRef]


class ProductFieldRef(BaseModel):
    """A ready line of the product sheet."""

    code: str
    name: Labels
    kind: Literal["text", "number", "date"]
    unit: str | None
    category_codes: list[str]
    required_forms: list[str]


class ProductReferenceOut(BaseModel):
    categories: list[ProductCategoryRef]
    forbidden: list[ProductForbiddenRef]
    types: list[ProductTypeRef]
    conditions: list[ProductLabelledRef]
    parcel_sizes: list[ProductLabelledRef]
    preparation_delays: list[ProductPreparationRef]
    statuses: list[ProductStatusRef]
    option_axes: list[ProductOptionAxisRef]
    fields: list[ProductFieldRef]
    limits: dict[str, Any]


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

    category_code: str | None = None
    type_code: str | None = None
    name: str | None = Field(default=None, max_length=300)
    description: str | None = Field(default=None, max_length=20_000)
    price: Decimal | None = Money
    promo_price: Decimal | None = Money
    promo_ends_at: datetime | None = None
    condition_code: str | None = None
    warranty_months: int | None = Field(default=None, ge=0, le=120)
    warranty_by: Literal["store", "maker"] | None = None
    parcel_size_code: str | None = None
    option_axes: list[str] | None = None
    free_option: ProductFreeOption | None = None
    facts: list[ProductFactIn] | None = None
    extra_lines: list[ProductExtraLineIn] | None = None
    size_guide: ProductSizeGuide | None = None
    excluded_governorates: list[str] | None = None
    hashtags: list[str] | None = None
    preparation_code: str | None = None
    free_delivery: bool | None = None
    exchange: bool | None = None
    own_delivery: bool | None = None
    shop_pickup: bool | None = None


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
    release_at: datetime | None = None


class ProductVariantsIn(BaseModel):
    """The whole grid (PUT replaces it); an empty list clears it."""

    variants: list[ProductVariantIn]


class ProductPhotoIn(BaseModel):
    media_id: uuid.UUID


class ProductPhotoOrderIn(BaseModel):
    """Every photo of the product, in the new order."""

    media_ids: list[uuid.UUID]


class ProductVariantOut(BaseModel):
    id: uuid.UUID
    options: dict[str, str]
    stock: int
    price: Decimal | None
    low_stock: bool


class ProductFactOut(BaseModel):
    field: str | None
    label: str
    value: str


class ProductExtraLineOut(BaseModel):
    label: str
    value: str


class ProductEventOut(BaseModel):
    id: uuid.UUID
    kind: str
    data: dict[str, Any]
    created_at: datetime


class ProductOut(BaseModel):
    id: uuid.UUID
    profile_id: uuid.UUID
    category_code: str
    type_code: str | None
    name: str
    description: str
    price: Decimal | None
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
    hashtags: list[str]
    preparation_code: str
    free_delivery: bool
    exchange: bool
    own_delivery: bool | None
    shop_pickup: bool | None
    status: str
    release_at: datetime | None
    published_at: datetime | None
    review_note: str | None
    completeness: int
    missing: list[str]
    variants: list[ProductVariantOut]
    stock_total: int
    sold_out: bool
    photos: list[MediaOut]
    events: list[ProductEventOut]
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
    variants: int
    photo: ProductRowPhoto | None
    hashtags: list[str]
    completeness: int
    updated_at: datetime
    published_at: datetime | None
    release_at: datetime | None


class ProductPage(BaseModel):
    items: list[ProductRowOut]
    next_cursor: str | None = None
    counts: dict[str, int]


class ProductEventPage(BaseModel):
    items: list[ProductEventOut]
    next_cursor: str | None = None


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
    review_note: str | None
    submitted_at: datetime


class ProductReviewPage(BaseModel):
    items: list[ProductReviewItemOut]
    total: int


class ProductDecisionIn(BaseModel):
    decision: Literal["approve", "refuse"]
    reason: str | None = Field(default=None, max_length=1000)


class ProductRemoveIn(BaseModel):
    reason: str = Field(min_length=3, max_length=1000)


class ProductDecisionOut(BaseModel):
    id: uuid.UUID
    status: str
    published_at: datetime | None
    release_at: datetime | None
