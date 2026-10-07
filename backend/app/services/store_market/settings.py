"""A store's market tab, its watch and its stock: tunables (merged into
app.services.settings.DEFAULTS; admins override)."""

from typing import Any

DEFAULTS: dict[str, Any] = {
    # DSH-6: a close product is another open store's published product of the same category whose
    # name looks like mine (words in common, a small spelling slip allowed: 0..1), at most this
    # many per product of mine, read among the first `close_products_scan` candidates.
    "close_products_min_similarity": 0.5,
    "close_products_max": 8,
    "close_products_scan": 3000,
    # DSH-6: my price is "around" the median of the close ones within this many percent.
    "store_market_around_percent": 5,
    # DSH-6: products of mine on "Les prix" (published ones, by name).
    "store_market_products_max": 100,
    # DSH-6, the demand: Marché searches of the last N days; a search is shown only when typed at
    # least `demand_min_searches` times (one person's odd words never show); rows per list.
    "demand_days": 30,
    "demand_min_searches": 3,
    "demand_rows_max": 10,
    # DSH-6: saves per category (the last N days): shown for a category only when this many
    # different stores sell in it, so nobody's own count can be read out of it.
    "demand_saves_days": 7,
    "demand_min_stores": 3,
    # DSH-6, the hashtags: rows, and the distinct searches read to count them.
    "store_market_tags_max": 20,
    "store_market_tags_scan": 3000,
    # DSH-7: the watch lists the events of the last N days, at most this many.
    "store_watch_days": 30,
    "store_watch_events_max": 100,
    # DSH-8: units sold in the last N days give the pace of a cell (and the forecast of as many
    # days); a reception adds at most this many cells and units per cell at once.
    "store_stock_days": 14,
    "store_reception_cells_max": 60,
    "store_reception_quantity_max": 100000,
    # DSH-8: the releases calendar looks back N days; rows per list.
    "store_releases_days": 30,
    "store_releases_rows_max": 50,
    # B1, "Vous et votre catégorie": the stores of a category are read over the last N days; a row
    # is shown only when at least this many stores have data for it (else `under_five`); a store's
    # "comme sur la photo" counts only from this many shown answers; the category's numbers are
    # kept this many seconds (Redis, one entry per category).
    "bench_days": 90,
    "bench_min_stores": 5,
    "bench_min_answers": 2,
    "bench_cache_seconds": 600,
}
