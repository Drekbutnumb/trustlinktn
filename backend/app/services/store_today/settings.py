"""A store's "Aujourd'hui", search and Monday summary: tunables (merged into
app.services.settings.DEFAULTS; admins override)."""

from typing import Any

DEFAULTS: dict[str, Any] = {
    # DSH-1: a live variant is "low" when its stock lasts less than this many days at the pace it
    # sold during the last `store_low_stock_sales_days` days; a variant that sold nothing in that
    # time is low only when its stock is `product_low_stock` or less (and not 0).
    "store_low_stock_days": 3,
    "store_low_stock_sales_days": 14,
    # DSH-1: tasks of one kind the queue lists at most (the tiles count them all).
    "store_today_tasks_per_kind": 30,
    # DSH-2: results of each kind the search bar answers, and the shortest query.
    "store_search_results": 5,
    "store_search_min_chars": 2,
    # ACC-8: the Monday summary goes out at this hour (Tunis time) to the stores that kept it on.
    "store_weekly_summary_hour": 9,
}
