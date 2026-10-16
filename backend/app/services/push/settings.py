"""Push notifications of the phone app: tunables (merged into app.services.settings.DEFAULTS;
admins override)."""

from typing import Any

DEFAULTS: dict[str, Any] = {
    # Off: nothing is sent to phones and no push job is written (the bell, WhatsApp and e-mail go
    # on as before). Her own choices (Paramètres > Notifications, channel "push") still apply.
    "push_enabled": True,
    # How long Expo (and Google / Apple) keep trying to reach a phone that is off, in seconds.
    "push_ttl_seconds": 86_400,
    # Phones (live push tokens) per account at most: one more stops the one seen longest ago.
    "push_devices_per_user_max": 10,
}
