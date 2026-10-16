"""Outbox job types of the leaked-report tools: job_type -> (worker function, payload -> kwargs).
Merged into app.services.outbox.HANDLERS. Keep this file import-free (no cycles).

- buyer_checks.scan {"day"}  the nightly scan of buyer checks against orders (one row per Tunis
  day, written by the nightly cron; the row is the memory that the day was scanned).
"""

from collections.abc import Callable
from typing import Any

OUTBOX: dict[str, tuple[str, Callable[[dict], dict[str, Any]]]] = {
    "buyer_checks.scan": ("buyer_checks_scan_job", lambda p: {"day": p["day"]}),
}
