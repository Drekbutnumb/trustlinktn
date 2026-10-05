"""The buyer profile: tunables (merged into app.services.settings.DEFAULTS; admins override)."""

from typing import Any

DEFAULTS: dict[str, Any] = {
    # ACC-1: what a new profile shows the public. Both switches are off at the start (the buyer
    # turns them on): "6 commandes terminées" (that number only) and her governorate. "If the user
    # prefers that finished orders are always public, or never, it is one line to change": flip the
    # default here, or the switch of one account in `users.preferences["profile"]`.
    "profile_switch_defaults": {"show_finished_orders": False, "show_governorate": False},
    # ACC-2: a store that reads a buyer's record through her profile (inside a confirmed order) is
    # logged for the buyer; reading it again within these minutes is the same display (a page that
    # reloads writes no flood of lines); 0 = every read is logged.
    "profile_record_log_minutes": 10,
    # ACC-2: the months drawn in the record's "commandes confirmées" bars, this month included.
    "profile_record_months": 12,
}
