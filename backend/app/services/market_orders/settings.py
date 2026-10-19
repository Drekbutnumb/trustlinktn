from typing import Any

DEFAULTS: dict[str, Any] = {
    "order_confirm_hours": 24,
    "order_auto_received_days": 3,
    "pickup_hold_days": 3,
    "order_contact_access_days": 14,
    "order_outcome_days": 7,
    "missed_deliveries_limit": 2,
    "basket_max_lines": 30,
    "basket_line_quantity_max": 20,
    "order_another_day_max_days": 7,
    "order_another_day_note_max_chars": 200,
    "order_expected_max_days": 14,
}
