"""Outbox job types of a store's own notices: job_type -> (worker function, payload -> kwargs).
Merged into app.services.outbox.HANDLERS. Keep this file import-free (no cycles).

- product.low_stock_check {"product_id", "options", "old", "new"}  a cell of a published product
  lost stock and kept some (written by catalogue/common.log_stock_crossing, in the same transaction
  as the stock). The handler tells the owner when the cell crossed into the few-left band.
- store.cash_waiting {"user_id", "profile_id", "order_ids", "day"}  parcels whose cash waits too
  long, not told before (written by the hourly check, at most one row per store and Tunis day; the
  rows are the memory of what was told). The handler tells the owner what still waits of them.
- store.verification_notice {"user_id", "profile_id", "period_id", "valid_until", "stage"}  the
  verification of a store ends soon (`ending`) or ended (`lapsed`); one row per period, end date
  and stage (the memory). The handler tells the owner if it still holds.
"""

from collections.abc import Callable
from typing import Any

OUTBOX: dict[str, tuple[str, Callable[[dict], dict[str, Any]]]] = {
    "product.low_stock_check": (
        "product_low_stock_check_job",
        lambda p: {
            "product_id": p["product_id"],
            "options": p.get("options"),
            "old": p["old"],
            "new": p["new"],
        },
    ),
    "store.cash_waiting": (
        "store_cash_waiting_job",
        lambda p: {
            "user_id": p["user_id"],
            "profile_id": p["profile_id"],
            "order_ids": p["order_ids"],
        },
    ),
    "store.verification_notice": (
        "store_verification_notice_job",
        lambda p: {
            "period_id": p["period_id"],
            "stage": p["stage"],
            "valid_until": p["valid_until"],
        },
    ),
}
