"""The saved page: tunables (merged into app.services.settings.DEFAULTS; admins override)."""

from typing import Any

DEFAULTS: dict[str, Any] = {
    # SAV-1: lists a member can keep ("Cadeaux", "Pour la maison"...).
    "saved_lists_max": 12,
}
