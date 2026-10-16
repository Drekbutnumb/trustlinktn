"""Models of the saved page's alerts and the store's extras (saved_alerts.py).

Saved searches (the words and filters of a Marché search, with "new results" as an alert), "Prix
à suivre" (the products of other stores a store saved) and "Chez vous" (how many people saved a
store's own products this week). Names start with `MySavedSearch` / `StoreWatch` /
`StoreSavesWeek` so they never clash with the saved items' models.

Wording: facts only ("new results", a price and its history), never "a good deal". Private to the
member; a store sees counts of saves, never who.
"""

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field

from app.api.v1.market_card_schemas import MarketCardOut

SearchSort = Literal["newest", "price_asc", "price_desc"]


class MySavedSearchQueryIn(BaseModel):
    """What was searched on the Marché. At least the words, a category or a price must be given."""

    q: str | None = Field(
        default=None,
        max_length=300,
        description="the words, as typed in the Marché search (prices, a size, a colour and plain "
        "words are read as there); never a phone number",
    )
    category: str | None = Field(default=None, max_length=32, description="a category code")
    governorate: str | None = Field(
        default=None,
        max_length=32,
        description="a governorate code: only the delivery totals of the cards, never a filter",
    )
    price_min: Decimal | None = Field(default=None, ge=0, max_digits=10, decimal_places=3)
    price_max: Decimal | None = Field(default=None, ge=0, max_digits=10, decimal_places=3)
    sort: SearchSort = "newest"
    # The Marché's other filters, as on `GET /market/search` (kept only when given).
    condition: str | None = Field(default=None, max_length=32, description="a condition code")
    type: str | None = Field(default=None, max_length=32, description="a product type code")
    size: str | None = Field(default=None, max_length=32, description="a size code, in stock")
    colour: str | None = Field(default=None, max_length=32, description="a colour code, in stock")
    store_type: str | None = Field(default=None, max_length=32, description="a store type code")
    in_stock: bool = False
    option: list[str] = Field(
        default_factory=list, max_length=6, description="`axis:value`, as on the search"
    )
    fact: list[str] = Field(
        default_factory=list, max_length=6, description="`field:value`, as on the search"
    )


class MySavedSearchQueryOut(BaseModel):
    q: str | None
    category: str | None
    governorate: str | None
    price_min: Decimal | None
    price_max: Decimal | None
    sort: SearchSort
    condition: str | None = None
    type: str | None = None
    size: str | None = None
    colour: str | None = None
    store_type: str | None = None
    in_stock: bool = False
    option: list[str] = Field(default_factory=list)
    fact: list[str] = Field(default_factory=list)


class MySavedSearchIn(BaseModel):
    name: str | None = Field(
        default=None,
        max_length=60,
        description="a name of her own; left out, the words of the search (or its category) are",
    )
    query: MySavedSearchQueryIn
    alert_new: bool = Field(default=True, description="tell me when there are new results")


class MySavedSearchPatchIn(BaseModel):
    """Only what is sent changes; `name: null` takes the name from the words again, `note: null`
    clears the note."""

    name: str | None = Field(default=None, max_length=60)
    alert_new: bool | None = None
    note: str | None = Field(default=None, max_length=200)


class MySavedSearchOut(BaseModel):
    id: uuid.UUID
    name: str | None
    query: MySavedSearchQueryOut
    alert_new: bool
    note: str | None
    last_count: int = Field(description="results now (public products that match the query)")
    new_results: int = Field(
        description="of those, published since her last look at the search (a count, never a "
        "ranking)"
    )
    last_seen_at: datetime | None = Field(description="her last look at the results")
    created_at: datetime


class MySavedSearchesOut(BaseModel):
    """Newest first. `limit`: how many searches one account keeps (setting `saved_searches_max`)."""

    items: list[MySavedSearchOut]
    limit: int


class StoreWatchPricePointOut(BaseModel):
    at: datetime
    price: Decimal


class StoreWatchNearestOut(BaseModel):
    """The store's own published product of the same category with the closest price."""

    id: uuid.UUID
    name: str
    price: Decimal = Field(description="its price now (the promotion price while it lasts)")


class StoreWatchItemOut(BaseModel):
    product: MarketCardOut
    price_history: list[StoreWatchPricePointOut] = Field(
        description="oldest first: the first price, each change, today's price (at most "
        "`saved_watch_history_max` points)"
    )
    nearest_own: StoreWatchNearestOut | None


class StoreWatchOut(BaseModel):
    """Prix à suivre: the products of other stores this store saved, as a buyer sees them
    (nothing a buyer could not see). Newest saved first."""

    items: list[StoreWatchItemOut]


class StoreSavesWeekProductOut(BaseModel):
    product_id: uuid.UUID
    name: str
    saves: int


class StoreSavesWeekOut(BaseModel):
    """Chez vous: how many times the store's own products were saved in the last 7 days (Tunis
    days, today included). Counts only, never who."""

    week_start: date
    saves: int
    saves_previous_week: int = Field(
        default=0,
        description="the same count over the 7 days before `week_start` (the band's change)",
    )
    by_product: list[StoreSavesWeekProductOut] = Field(description="most saved first")
