import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.api.v1.my_store_schemas import Labels


class MarketPhotoOut(BaseModel):
    id: uuid.UUID
    url: str
    thumb_url: str | None
    width: int | None
    height: int | None


class MarketStoreOut(BaseModel):
    """The store that sells: a public entity (never its owner)."""

    profile_id: uuid.UUID
    name: str
    slug: str | None
    verification_kind: Literal["social", "native"] | None
    tier: str


class MarketColourOut(BaseModel):
    code: str
    hex: str | None


class MarketSizeOut(BaseModel):
    axis: str
    code: str
    in_stock: bool


class MarketDeliveryOut(BaseModel):
    """What delivery to the reader's governorate costs for this product. `total` = price now + fee,
    the amount given to the delivery person (paid at delivery only)."""

    governorate: str
    delivered: bool
    fee: Decimal | None
    total: Decimal | None
    delay_days: int | None


class MarketPreparationOut(BaseModel):
    """How long the product takes before it leaves ("préparé en 48 h", "fabriqué sur commande")."""

    code: str
    hours: int | None
    name: Labels


class MarketTermsOut(BaseModel):
    """A product's delivery terms, as the store set them. The two modes are resolved: true only
    when the store offers that mode and this product does not say no to it."""

    preparation: MarketPreparationOut
    free_delivery: bool
    exchange: bool
    exchange_days: int
    own_delivery: bool
    shop_pickup: bool


class MarketPriceDropOut(BaseModel):
    """The price was lowered: "99 → 89 DT le 28/09" (the mark stays `market_price_drop_days`)."""

    model_config = ConfigDict(populate_by_name=True)

    from_: Decimal = Field(alias="from")
    to: Decimal
    at: datetime


class MarketAsPicturedOut(BaseModel):
    """ "Reçu comme sur la photo": the answers of the buyers who received this product (shown
    answers only: both sides answered, or the 7-day timer). The numbers show from `minimum`
    answers (setting `market_as_pictured_min_answers`); below it `available` is false and the
    numbers are null ("pas encore assez de commandes"). The store can neither change it nor take
    an answer back."""

    available: bool = False
    yes: int | None = None
    answered: int | None = None
    minimum: int = 3


class MarketFirstWordsOut(BaseModel):
    """The first words of someone who ordered this product and received it: the earliest visible
    comment under it by such a buyer (a fact, "a commandé", never a rating)."""

    comment_id: uuid.UUID
    author: str
    received_on: date | None
    text: str


class MarketCardViewerOut(BaseModel):
    """The signed-in reader's own state (all false when signed out)."""

    saved: bool = False
    alert: bool = False
    is_owner: bool = False


class MarketCardOut(BaseModel):
    id: uuid.UUID
    name: str
    price: Decimal
    promo_price: Decimal | None
    currency: str
    photos: list[MarketPhotoOut]
    store: MarketStoreOut
    category_code: str
    condition_code: str
    colours: list[MarketColourOut]
    sizes: list[MarketSizeOut]
    sold_out: bool
    orderable: bool
    delivery: MarketDeliveryOut | None
    comments: int
    price_drop: MarketPriceDropOut | None
    published_at: datetime | None
    viewer: MarketCardViewerOut
    terms: MarketTermsOut
    excerpt: str
    originals: bool = Field(default_factory=bool)
    as_pictured: MarketAsPicturedOut = Field(default_factory=MarketAsPicturedOut)
    first_words: MarketFirstWordsOut | None = None
