"""A store's settings: tunables (merged into app.services.settings.DEFAULTS; admins override)."""

from typing import Any

DEFAULTS: dict[str, Any] = {
    # ACC-8: a closed store can be reopened by its owner for this many days after it closed.
    "store_reopen_days": 30,
    # ACC-8: the morning summary goes out at this hour (Tunis time) to the stores that kept it on.
    "store_daily_summary_hour": 8,
}
