"""Outbox job types of a store's market tab: job_type -> (worker function, payload -> kwargs).
Merged into app.services.outbox.HANDLERS. Keep this file import-free (no cycles).

- market.close_check {"product_id", "before"}  a price moved on a product (written by the
  catalogue's history, next to `saved.price_check`): `before` is the price it moved from, as
  three-decimal text, or null. The handler writes the rows below for the pairs that now hold.
- market.close_cheaper {"user_id", "product_id", "close_product_id", "price", "day"}  a close
  product went under one of mine (written by the check, once per pair and Tunis day; the row is the
  memory of what was told). The handler tells the owner (`market.close_cheaper`).
"""

from collections.abc import Callable
from typing import Any

OUTBOX: dict[str, tuple[str, Callable[[dict], dict[str, Any]]]] = {
    "market.close_check": (
        "market_close_check_job",
        lambda p: {"product_id": p["product_id"], "before": p.get("before")},
    ),
    "market.close_cheaper": (
        "market_close_cheaper_job",
        lambda p: {
            "user_id": p["user_id"],
            "product_id": p["product_id"],
            "close_product_id": p["close_product_id"],
        },
    ),
}
