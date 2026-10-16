"""A store's own notices: tunables (merged into app.services.settings.DEFAULTS; admins override).

The stock band is `product_low_stock` (the catalogue's "plus que 2") and the cash delay
`cash_waiting_days` (the delivery board's): one rule each, shared with the screens.
"""

from typing import Any

DEFAULTS: dict[str, Any] = {
    # The owner of a store verified by a page elsewhere is told this many days before the
    # verification ends (`ownership_valid_days`), once per end date.
    "ownership_ending_notice_days": 7,
    # ...and told it ended when it ended less than this many hours ago (an end older than that,
    # from before the notice existed, is not told out of the blue).
    "ownership_lapsed_notice_hours": 48,
}
