from typing import Any

DEFAULTS: dict[str, Any] = {
    "order_decline_reasons": [
        "out_of_stock",
        "price_error",
        "cannot_deliver",
        "buyer_unreachable",
        "other",
    ],
    "order_store_cancel_reasons": ["out_of_stock", "buyer_asked", "cannot_deliver", "other"],
    "store_orders_bulk_max": 50,
    "store_orders_packing_max": 500,
    "orders_board_column_max": 30,
    "orders_board_done_max": 5,
    "orders_board_done_days": 30,
}
