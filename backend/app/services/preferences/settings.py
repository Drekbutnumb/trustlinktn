"""Notification choices: tunables (merged into app.services.settings.DEFAULTS; admins override)."""

from typing import Any

DEFAULTS: dict[str, Any] = {
    # ACC-4: a WhatsApp notice that WhatsApp cannot deliver (or that is not configured) goes by SMS.
    # False: it is simply not sent (the bell still shows it).
    "notification_sms_fallback": True,
}
