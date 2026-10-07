"""A store's delivery board and reputation: tunables (merged into app.services.settings.DEFAULTS;
admins override)."""

from typing import Any

DEFAULTS: dict[str, Any] = {
    # DLV-4: cash a carrier has held longer than this many days is shown as late.
    "cash_waiting_days": 7,
    # DLV-4: the parcels whose cash is waiting that the board lists (oldest first).
    "cash_orders_max": 50,
    # DLV-4: parcels on the way / back that the board lists, and how long a parcel that came back
    # stays on the board.
    "store_board_rows_max": 100,
    "store_board_returns_days": 30,
    # DLV-4: a company the store shipped with in the last N days is listed even with nothing
    # on the way or owed.
    "store_board_carrier_days": 90,
    # DSH-9: months of the reputation ribbon, disputes and reviews listed.
    "store_reputation_months": 6,
    "store_reputation_rows_max": 50,
    # REV-1: reviews per page of the Avis tab (Réputation); at most 50.
    "store_reputation_reviews_page_size": 10,
}
