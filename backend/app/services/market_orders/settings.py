"""Orders on the Marché: tunables (merged into app.services.settings.DEFAULTS; admins override)."""

from typing import Any

DEFAULTS: dict[str, Any] = {
    # ORD-3: hours the store has to confirm a placed order (then it is cancelled, "not confirmed in
    # time"), days after "delivered" without the buyer's answer before it counts as received, days
    # a pickup order waits at the store before it becomes "not picked up".
    "order_confirm_hours": 24,
    "order_auto_received_days": 3,
    "pickup_hold_days": 3,
    # ORD-6: days after delivery the store of an order can still display the buyer's phone and
    # address (each display logged, shown to the buyer).
    "order_contact_access_days": 14,
    # REV-2: days after "received" before an unanswered side counts as "went well" and both show.
    "order_outcome_days": 7,
    # ORD-2: returned / refused / not picked up orders, not contested, since the last received one,
    # that put the account back to one open order at a time.
    "missed_deliveries_limit": 2,
    # ORD-1: lines one basket keeps; one line holds at most `basket_line_quantity_max` of a product.
    "basket_max_lines": 30,
    "basket_line_quantity_max": 20,
    # Section 9c, D4 ("Je ne serai pas là"): how many days ahead the buyer may give another day, and
    # the length of her note.
    "order_another_day_max_days": 7,
    "order_another_day_note_max_chars": 200,
    # Section 9c, K2: how many days ahead the store may set the expected day of a confirmed or
    # shipped order (it answers the buyer's "Je ne serai pas là").
    "order_expected_max_days": 14,
}
