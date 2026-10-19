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
