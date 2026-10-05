"""Saved page extras: tunables (merged into app.services.settings.DEFAULTS; admins override)."""

from typing import Any

DEFAULTS: dict[str, Any] = {
    # SAV-3: the saved searches one account keeps (0 = none can be saved), and the least time
    # between two "new results" alerts of one saved search.
    "saved_searches_max": 10,
    "saved_search_alert_hours": 24,
    # SAV-4: "Prix à suivre" of a store: the products of other stores it saved that are listed, and
    # the prices of the history sent with each one (the first price, each change, today's).
    "saved_watch_max_items": 50,
    "saved_watch_history_max": 8,
    # SAV-4: "Chez vous": the products named in the week's saves.
    "saved_saves_week_products_max": 50,
}
