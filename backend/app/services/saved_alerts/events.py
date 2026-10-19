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
