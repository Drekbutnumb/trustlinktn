"""Tunable numbers of the leaked-report tools (merged into app.services.settings.DEFAULTS; a
`settings` row overrides one)."""

from typing import Any

DEFAULTS: dict[str, Any] = {
    # The nightly scan (services/buyer_reports/flags.py): a store account whose buyer checks of
    # the last `buyer_check_flag_days` reach `buyer_check_flag_min_checks` and are more than
    # `buyer_check_flag_ratio` times its orders of the same days (at least 1) waits for a
    # moderator. A flag a moderator cleared is not raised again for `cooldown` days.
    "buyer_check_flag_days": 30,
    "buyer_check_flag_min_checks": 20,
    "buyer_check_flag_ratio": 5,
    "buyer_check_flag_cooldown_days": 14,
    # The trace box: how far back "checks of this account" counts (the same window by default).
    "buyer_report_trace_days": 30,
}
