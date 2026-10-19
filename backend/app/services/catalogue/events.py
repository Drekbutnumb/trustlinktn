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
