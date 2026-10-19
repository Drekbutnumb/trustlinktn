from collections.abc import Callable
from typing import Any

OUTBOX: dict[str, tuple[str, Callable[[dict], dict[str, Any]]]] = {
    "buyer_checks.scan": ("buyer_checks_scan_job", lambda p: {"day": p["day"]}),
}
