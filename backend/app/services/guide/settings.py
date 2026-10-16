"""The guide "Premiers pas": tunables (merged into app.services.settings.DEFAULTS; admins override
with a row)."""

from typing import Any

DEFAULTS: dict[str, Any] = {
    # The guide opens by itself (`GET /me/guide` `auto_open`): a new account's first visit, the
    # next sign-in after "Plus tard", a guide left halfway, a store just verified. Off, it opens
    # only from the account menu, Paramètres (Aide) and "Ma boutique" (the demo's switch).
    "guide_auto_start": True,
    # "Plus tard" brings the guide back at the next sign-in while the account chose it fewer times
    # than this; then it opens only when asked.
    "guide_later_max": 3,
}
