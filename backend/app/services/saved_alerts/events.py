"""Outbox job types of the saved page's alerts: job_type -> (worker function, payload -> kwargs).
Merged into app.services.outbox.HANDLERS. Keep this file import-free (no cycles).

Jobs the daily run WRITES (`services/saved_alerts/daily.py`; the row is also the memory of what
was already told, so nobody is told twice for the same drop or the same results):
- saved.price_drop {"user_id", "product_id", "price_now", "price_at_save", "drop"}  a saved product
  that she asked a price alert for costs less than when she saved it; `drop` names the price drop
  it is about (the history event, or the price level when there is no event). The handler tells her
  (`saved.price_drop`).
- saved.search_new {"user_id", "search_id", "new_results", "at"}  a saved search with its alert on
  has new results since her last look or the last alert; at most one per `saved_search_alert_hours`.
  The handler tells her (`saved.search_new`).
- saved.price_check {"product_id"}  a price went down or a promotion started on a product (written
  by the catalogue's history); the handler runs the price alerts of that one product now.
"""

from collections.abc import Callable
from typing import Any

OUTBOX: dict[str, tuple[str, Callable[[dict], dict[str, Any]]]] = {
    "saved.price_drop": (
        "saved_price_drop_job",
        lambda p: {"user_id": p["user_id"], "product_id": p["product_id"], "drop": p["drop"]},
    ),
    "saved.search_new": (
        "saved_search_new_job",
        lambda p: {
            "user_id": p["user_id"],
            "search_id": p["search_id"],
            "new_results": p["new_results"],
        },
    ),
    "saved.price_check": ("saved_price_check_job", lambda p: {"product_id": p["product_id"]}),
}
