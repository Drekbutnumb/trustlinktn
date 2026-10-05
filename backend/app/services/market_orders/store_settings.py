"""The store's side of Marché orders: tunables (merged into app.services.settings.DEFAULTS; admins
override). The timers' settings (`order_confirm_hours`, `order_auto_received_days`,
`pickup_hold_days`, `order_outcome_days`, `order_contact_access_days`) belong to the order itself
and are declared with the ordering settings."""

from typing import Any

DEFAULTS: dict[str, Any] = {
    # ORD-5: the reasons a store gives when it declines an order (codes; the app words them). The
    # buyer is told the code, never a free text.
    "order_decline_reasons": [
        "out_of_stock",
        "price_error",
        "cannot_deliver",
        "buyer_unreachable",
        "other",
    ],
    # ORD-5: orders confirmed in one go, and the confirmed orders read for the packing list.
    "store_orders_bulk_max": 50,
    "store_orders_packing_max": 500,
}
