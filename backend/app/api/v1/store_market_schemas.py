"""Shapes of a store's market tab, its watch and its stock (build map DSH-6, DSH-7, DSH-8, section
9b; drawing `dashboard-desktop`, tabs Marché and Produits).

Wording: facts only, never labels. Numbers only: nobody who searched, looked or waits is here;
other stores appear only through their public products and prices. No field is the trust score.
Money is TND with three decimals (the millime).
"""

import uuid
from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field

from app.api.v1.store_page_schemas import CodeNameOut

# ---------- Marché: Les prix, La demande, Hashtags ----------


class MarketStoreRefOut(BaseModel):
    """A store, as the public sees it: its name and the short name of its page."""

    name: str
    slug: str | None


class ClosePriceOut(BaseModel):
    """A close product of another open store: what it is called and what it costs now."""

    product_id: uuid.UUID
    name: str
    store: MarketStoreRefOut
    price: Decimal = Field(description="what it costs now (a promotion price while it lasts)")


class MarketPriceOut(BaseModel):
    """One of my published products against its close products."""

    product_id: uuid.UUID
    name: str
    price: Decimal = Field(description="what it costs now (a promotion price while it lasts)")
    close: list[ClosePriceOut] = Field(
        description="its close products, the closest first (at most `close_products_max`)"
    )
    median: Decimal | None = Field(description="the median price of `close`; null when none")
    position: Literal["below", "around", "above"] | None = Field(
        description="my price against the median: below, around (within `store_market_around_"
        "percent`, 5 %) or above; null when there is no close product"
    )
    n: int = Field(description="how many close products")


class SearchCountOut(BaseModel):
    q: str = Field(description="the words, normalised (no accents, lowercase)")
    n: int = Field(description="how many times it was searched")


class SoldOutWaitingOut(BaseModel):
    """A sold-out cell of mine that readers wait for: how many, never who."""

    product_id: uuid.UUID
    name: str
    options: dict[str, str]
    waiting: int


class CategorySavesOut(BaseModel):
    category: CodeNameOut
    n: int = Field(description="saves of the category's products in the last 7 days")


class DemandOut(BaseModel):
    searches: list[SearchCountOut] = Field(
        description="what buyers search the Marché for, the most typed first (last 30 days; each "
        "typed at least `demand_min_searches` times)"
    )
    empty: list[SearchCountOut] = Field(
        description="searches that found no product (same window and minimum)"
    )
    sold_out: list[SoldOutWaitingOut] = Field(
        description="my sold-out cells that readers wait for, the most waited first"
    )
    saves: list[CategorySavesOut] = Field(
        description="saves per category in the last 7 days, for the categories I sell in; a "
        "category with fewer than `demand_min_stores` stores is left out"
    )


class TagTrendOut(BaseModel):
    searches: int = Field(description="searches with the hashtag, the last 7 days")
    previous: int = Field(description="the 7 days before")
    percent: int | None = Field(description="the change in percent; null when none before")


class MarketTagOut(BaseModel):
    tag: str = Field(description="the hashtag key, without #")
    mine: int = Field(description="my published products that carry it")
    market: int = Field(description="every product the Marché shows that carries it")
    trend: TagTrendOut


class StoreMarketOut(BaseModel):
    prices: list[MarketPriceOut]
    demand: DemandOut
    tags: list[MarketTagOut] = Field(
        description="my hashtags and the ones buyers search most, the most searched first"
    )


# ---------- Vous et votre catégorie ----------


class MarketBenchRowOut(BaseModel):
    """One number of the store against the stores of its category."""

    key: Literal["reply_time", "delivery_days", "as_pictured"]
    mine: float | None = Field(
        description="my own number; null when I have no data for it (never hidden from me)"
    )
    median: float | None = Field(
        description="the category's median; null when under five stores have data"
    )
    low: float | None = Field(description="the category's 10th percentile; same rule as `median`")
    high: float | None = Field(description="the category's 90th percentile; same rule as `median`")
    unit: Literal["minutes", "days", "percent"]
    better: bool | None = Field(
        description="true: faster (reply time), shorter (delivery) or higher (as pictured) than "
        "the median; false: equal or the other way; null: nothing to compare"
    )
    under_five: bool = Field(
        description="fewer than `bench_min_stores` (5) stores have data: no median, low or high"
    )


class MarketBenchOut(BaseModel):
    category: CodeNameOut | None = Field(
        description="my main category (where most of my published products are); null when the "
        "store has no published product and declared no category"
    )
    stores: int = Field(
        description="how many stores of the category count (verified, open, at least one finished "
        "Marché order in the last 90 days); a number only, never which"
    )
    rows: list[MarketBenchRowOut] = Field(description="reply_time, delivery_days, as_pictured")


# ---------- Veille ----------


class MarketWatchedStoreOut(BaseModel):
    profile_id: uuid.UUID
    name: str
    slug: str | None
    since: datetime = Field(description="when I followed it")


class MarketWatchProductOut(BaseModel):
    id: uuid.UUID
    name: str


class MarketWatchEventOut(BaseModel):
    """Something that happened to a product of a store I follow (last 30 days)."""

    store: MarketStoreRefOut
    product: MarketWatchProductOut
    kind: Literal["added", "price_changed", "back_in_stock", "sold_out"]
    from_price: Decimal | None = Field(
        serialization_alias="from", description="the price before (price_changed only)"
    )
    to_price: Decimal | None = Field(
        serialization_alias="to", description="the price after (price_changed only)"
    )
    at: datetime
    close_to: list[uuid.UUID] = Field(description="my products it is close to")


class MarketWatchOut(BaseModel):
    stores: list[MarketWatchedStoreOut] = Field(description="the stores I follow")
    events: list[MarketWatchEventOut] = Field(description="newest first")


# ---------- Stock and Sorties ----------


class StockCellOut(BaseModel):
    options: dict[str, str]
    stock: int
    sold_14d: int = Field(description="units sold in the last 14 days")
    days_left: float | None = Field(
        description="days the stock lasts at the pace of the last 14 days; null: nothing sold"
    )
    waiting: int = Field(description="readers waiting for it to come back (a number, never who)")


class StockProductOut(BaseModel):
    product_id: uuid.UUID
    name: str
    total: int = Field(description="units in stock, every cell")
    cells: list[StockCellOut]
    forecast_14d: int = Field(
        description="units it sells in 14 days if the pace of the last 14 days holds"
    )


class StockOut(BaseModel):
    products: list[StockProductOut]


class ReceptionCellIn(BaseModel):
    options: dict[str, str] = Field(
        default_factory=dict,
        max_length=6,
        description="the cell, as in the stock grid (`{}` for a product without options)",
    )
    quantity: int = Field(gt=0, le=1_000_000, description="units received")


class ReceptionIn(BaseModel):
    cells: list[ReceptionCellIn] = Field(min_length=1, max_length=200)


class ReleaseUpcomingOut(BaseModel):
    product_id: uuid.UUID
    name: str
    publish_at: datetime


class ReleaseRecentOut(BaseModel):
    product_id: uuid.UUID
    name: str
    published_at: datetime
    views_7d: int = Field(description="times it was seen in the last 7 days")
    orders_7d: int = Field(description="orders with it in the last 7 days (cancelled ones out)")
    saves_7d: int = Field(description="times it was saved in the last 7 days")


class ReleasesOut(BaseModel):
    upcoming: list[ReleaseUpcomingOut] = Field(description="scheduled products, soonest first")
    recent: list[ReleaseRecentOut] = Field(
        description="products put online in the last 30 days, newest first"
    )
