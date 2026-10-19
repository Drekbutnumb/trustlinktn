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
