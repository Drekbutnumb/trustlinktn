"""Outbox job types of the catalogue: job_type -> (worker function, payload -> kwargs).
Merged into app.services.outbox.HANDLERS. Keep this file import-free (no cycles).

Jobs the catalogue WRITES (same transaction as the stock they are about):
- product.back_in_stock {"product_id", "options"}  a cell of the stock grid went from 0 to something
  (services/catalogue/products.py); the handler tells the readers who wait for it (alerts.py).
- store.new_product {"profile_id", "product_id"}  a product went online for the first time
  (common.go_live); the handler tells the followers who asked to hear of new products, once each
  (store_page/notify.py).
"""

from collections.abc import Callable
from typing import Any

OUTBOX: dict[str, tuple[str, Callable[[dict], dict[str, Any]]]] = {
    "product.back_in_stock": (
        "product_back_in_stock_job",
        lambda p: {"product_id": p["product_id"], "options": p.get("options")},
    ),
    "store.new_product": (
        "store_new_product_job",
        lambda p: {"profile_id": p["profile_id"], "product_id": p["product_id"]},
    ),
}
