"""The Marché's product card (CAT-6): shared by the Marché routes (market.py), the product page and
the cards of community posts that share a product (community_schemas.py, COM-4).

No imports from other API modules: community_schemas imports this file, not the other way round.

Wording: facts only. A price is what the product costs, a total is price + delivery (what is given
to the delivery person: no money passes through the site), a tier describes the evidence state of
the store (never a verdict), "sold out" is a stock fact.
"""

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.api.v1.my_store_schemas import Labels


class MarketPhotoOut(BaseModel):
    id: uuid.UUID
    url: str  # short-lived link
    thumb_url: str | None
    width: int | None
    height: int | None


class MarketStoreOut(BaseModel):
    """The store that sells: a public entity (never its owner)."""

    profile_id: uuid.UUID
    name: str
    slug: str | None  # the store page: /stores/<slug>
    # How its ownership was verified: "social" (a code on its page elsewhere) or "native" (born on
    # TrustLinkTN). Always set on the Marché: only verified stores sell.
    verification_kind: Literal["social", "native"] | None
    # The public evidence-state tier (GET /reference): describes the evidence, never the store.
    tier: str


class MarketColourOut(BaseModel):
    code: str  # a colour option value (GET /reference/catalogue)
    hex: str | None


class MarketSizeOut(BaseModel):
    axis: str  # size_clothes | size_shoes | ...
    code: str
    in_stock: bool  # false = sold out in this size (struck on the card)


class MarketDeliveryOut(BaseModel):
    """What delivery to the reader's governorate costs for this product. `total` = price now + fee,
    the amount given to the delivery person (paid at delivery only)."""

    governorate: str
    delivered: bool  # false: the store does not deliver this product there (it can't be ordered)
    fee: Decimal | None
    total: Decimal | None
    delay_days: int | None


class MarketPreparationOut(BaseModel):
    """How long the product takes before it leaves ("préparé en 48 h", "fabriqué sur commande")."""

    code: str  # a code of `preparation_delays` (GET /reference/catalogue)
    hours: int | None  # null: made to order
    name: Labels


class MarketTermsOut(BaseModel):
    """A product's delivery terms, as the store set them. The two modes are resolved: true only
    when the store offers that mode and this product does not say no to it."""

    preparation: MarketPreparationOut
    free_delivery: bool  # the store pays the delivery fee
    exchange: bool  # the store takes an exchange...
    exchange_days: int  # ...within this many days (the setting `product_exchange_days`)
    own_delivery: bool  # the store brings it itself
    shop_pickup: bool  # it can be picked up at the shop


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
    yes: int | None = None  # answered "comme sur la photo: oui"
    answered: int | None = None  # every shown answer
    minimum: int = 3


class MarketFirstWordsOut(BaseModel):
    """The first words of someone who ordered this product and received it: the earliest visible
    comment under it by such a buyer (a fact, "a commandé", never a rating)."""

    comment_id: uuid.UUID
    author: str  # the member's public nickname (never a phone number)
    received_on: date | None  # "a commandé · reçue le 21/09" (Tunis day)
    text: str  # the comment's first characters, cut at a word


class MarketCardViewerOut(BaseModel):
    """The signed-in reader's own state (all false when signed out)."""

    saved: bool = False
    alert: bool = False  # waiting for it to come back ("me prévenir")
    is_owner: bool = False  # their own product: "Votre produit", "Modifier"


class MarketCardOut(BaseModel):
    id: uuid.UUID
    name: str
    price: Decimal
    promo_price: Decimal | None  # only while the promotion lasts
    currency: str
    photos: list[MarketPhotoOut]  # the first 4
    store: MarketStoreOut
    category_code: str
    condition_code: str
    colours: list[MarketColourOut]  # in stock
    sizes: list[MarketSizeOut]
    sold_out: bool
    # false while the store is paused (or closed): the product shows, nothing can be ordered
    orderable: bool
    delivery: MarketDeliveryOut | None  # null without a governorate (no totals then)
    comments: int  # visible comments and questions
    price_drop: MarketPriceDropOut | None
    published_at: datetime | None
    viewer: MarketCardViewerOut
    terms: MarketTermsOut  # preparation, free delivery, exchange, the store's own modes
    # The description's first `market_card_excerpt_chars` characters, cut at a word; "" when none.
    excerpt: str
    # Every photo on the card is the same file or the same photo as an original the store
    # registered ("Photos enregistrées comme originales par la boutique"): a fact about photos.
    # (a factory default: clients that build a card themselves may leave it out, it means false)
    originals: bool = Field(default_factory=bool)
    as_pictured: MarketAsPicturedOut = Field(default_factory=MarketAsPicturedOut)
    first_words: MarketFirstWordsOut | None = None  # null: no buyer wrote under it yet
