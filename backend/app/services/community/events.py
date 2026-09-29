"""Outbox job types of the community module: job_type -> (worker function, payload -> kwargs).
Merged into app.services.outbox.HANDLERS. Keep this file import-free (no cycles)."""

from collections.abc import Callable
from typing import Any

OUTBOX: dict[str, tuple[str, Callable[[dict], dict[str, Any]]]] = {}
