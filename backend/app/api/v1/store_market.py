"""A store's market tab, its watch and its stock (build map DSH-6, DSH-7, DSH-8; drawing
`dashboard-desktop`, tabs Marché and Produits). Shapes: `store_market_schemas.py`. Logic:
`app/services/store_market/`.

- `GET /me/store/market`                              Les prix, La demande, Hashtags;
- `GET /me/store/market/bench`                        "Vous et votre catégorie";
- `GET /me/store/watch`                               Veille: the stores I follow and their events;
- `GET /me/store/stock`                               Stock: cells, pace, days left, the waiting;
- `POST /me/store/products/{product_id}/reception`    "j'ai reçu du stock": add quantities;
- `GET /me/store/releases`                            Sorties: scheduled and recent products.

Every route is the verified store owner's (`404 no_store`, `403 store_not_verified`): a store
account that is not verified yet has a buyer's rights only.

Hard rules: numbers only, never who searched, looked or waits; a store reads only its own data and
the public facts of other stores (their public products and prices); nothing here changes the
Marché's sorting; no field is the trust score.
"""

import uuid

from fastapi import APIRouter

from app.api.deps import CurrentUser, DbSession, RedisDep
from app.api.v1.store_market_schemas import (
    MarketBenchOut,
    MarketWatchOut,
    ReceptionIn,
    ReleasesOut,
    StockOut,
    StockProductOut,
    StoreMarketOut,
)
from app.services.my_store import require_my_verified_store
from app.services.store_market.bench import BenchService
from app.services.store_market.service import StoreMarketService
from app.services.store_market.stock import StockService
from app.services.store_market.watch import WatchService

router = APIRouter(prefix="/api/v1", tags=["my store"])


@router.get("/me/store/market", response_model=StoreMarketOut, summary="My store's market tab")
async def get_my_store_market(user: CurrentUser, session: DbSession) -> StoreMarketOut:
    """The verified store owner. `prices`: each published product of mine with what it costs now,
    its close products (another open store's published product of the same category with a similar
    name: name, store, price; at most `close_products_max` (8), the closest first), the `median` of
    their prices and my `position` against it (`below`, `around` within 5 %, `above`; none without
    a close product). `demand`: what buyers search the Marché for in the last 30 days (`searches`,
    and `empty` for those that found no product; each typed at least `demand_min_searches` (3)
    times, never who typed it), my sold-out cells that readers wait for (`sold_out`, a number),
    and saves per category in the last 7 days for the categories I sell in (`saves`, left out when
    fewer than 3 stores sell there). `tags`: my hashtags and the ones buyers search most, with my
    products and the market's products that carry each, and the searches of the last 7 days
    against the 7 before. When a close product goes under one of mine the owner is told
    (`market.close_cheaper`, once per pair and day).

    Errors: `404 no_store`, `403 store_not_verified`."""
    return await StoreMarketService(session).market(user)


@router.get(
    "/me/store/market/bench",
    response_model=MarketBenchOut,
    summary="My store against its category",
)
async def get_my_store_bench(
    user: CurrentUser, session: DbSession, redis: RedisDep
) -> MarketBenchOut:
    """The verified store owner. "Vous et votre catégorie": my `category` (where most of my
    published products are) and, for `reply_time` (minutes: the median of my first replies, the
    store page's own fact), `delivery_days` (the median days from the order being placed to the
    parcel delivered) and `as_pictured` (percent of the "comme sur la photo: oui" answers shown,
    from 2 answers): `mine`, and the category's `median`, `low` (10th percentile) and `high` (90th)
    across its stores (verified, open, at least one finished Marché order in the last 90 days).
    `better`: faster, shorter or higher than the median. A row with data from fewer than 5 stores
    has no median, low or high (`under_five`); `mine` is still shown. Never another store's name or
    number: only these aggregates, kept 10 minutes per category.

    Errors: `404 no_store`, `403 store_not_verified`."""
    ref = await require_my_verified_store(session, user)
    return await BenchService(session, redis).bench(ref)


@router.get("/me/store/watch", response_model=MarketWatchOut, summary="My store's watch")
async def get_my_store_watch(user: CurrentUser, session: DbSession) -> MarketWatchOut:
    """The verified store owner. `stores`: the stores the account follows (the follow of the store
    page). `events`: what happened to their products that the Marché shows, last 30 days, newest
    first, at most 100: `added` (put online), `price_changed` (`from` and `to`), `back_in_stock`,
    `sold_out`; `close_to` lists my published products it is close to. Public facts only.

    Errors: `404 no_store`, `403 store_not_verified`."""
    return await WatchService(session).watch(user)


@router.get("/me/store/stock", response_model=StockOut, summary="My store's stock")
async def get_my_store_stock(user: CurrentUser, session: DbSession) -> StockOut:
    """The verified store owner. Each product that is online, paused, scheduled or waiting for a
    moderator: its `total`, its cells (`options`, `stock`, `sold_14d`: units sold in the last 14
    days (orders that came back or were declined or cancelled are not sales), `days_left` at that
    pace (null when nothing sold), `waiting`: readers waiting for it to come back, a number) and
    `forecast_14d`: the units it sells in 14 days if the pace holds.

    Errors: `404 no_store`, `403 store_not_verified`."""
    return await StockService(session).stock(user)


@router.post(
    "/me/store/products/{product_id}/reception",
    response_model=StockProductOut,
    summary="Receive stock",
)
async def receive_my_product_stock(
    product_id: uuid.UUID, body: ReceptionIn, user: CurrentUser, session: DbSession
) -> StockProductOut:
    """The verified store owner. Adds `quantity` to each cell (`options` as in the stock grid;
    several cells at once; a cell named twice adds up). The history gets `stock_received`, and a
    cell that was at 0 on a product that has been online writes `back_in_stock` and tells the
    readers who waited for it, once each (the restock alert). Answers the product's stock row.

    Errors: `404 no_store`, `403 store_not_verified`, `404 not_found` (not a product of this
    store), `409 product_state_invalid` (removed), `422 invalid_options` (a cell that is not one of
    the product's grid, too many cells, too many units for a cell)."""
    out = await StockService(session).reception(user, product_id, body)
    await session.commit()
    return out


@router.get("/me/store/releases", response_model=ReleasesOut, summary="My store's releases")
async def get_my_store_releases(user: CurrentUser, session: DbSession) -> ReleasesOut:
    """The verified store owner. `upcoming`: scheduled products with their day (`publish_at`),
    soonest first. `recent`: products put online in the last 30 days, newest first, with their last
    7 days in numbers (`views_7d`, `orders_7d`, `saves_7d`; counts only).

    Errors: `404 no_store`, `403 store_not_verified`."""
    return await StockService(session).releases(user)
