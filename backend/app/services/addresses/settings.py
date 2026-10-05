"""Saved delivery addresses: tunables (merged into app.services.settings.DEFAULTS)."""

from typing import Any

DEFAULTS: dict[str, Any] = {
    # ACC-5: addresses one account keeps (the 6th is refused: `409 addresses_full`).
    "addresses_max": 5,
}
