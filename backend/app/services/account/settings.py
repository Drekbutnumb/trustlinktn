"""The account and its security: tunables (merged into app.services.settings.DEFAULTS)."""

from typing import Any

DEFAULTS: dict[str, Any] = {
    # ACC-3: a nickname changes once every this many days (`409 nickname_too_soon {next_at}`).
    "nickname_change_days": 30,
    # ACC-6: "Me prévenir à chaque nouvelle connexion" when the account never chose
    # (`users.preferences["security"]["alert_new_sign_in"]` wins once it is set).
    "security_alert_new_sign_in_default": True,
    # ACC-3: e-mail changes asked per account per hour, phone changes (codes sent) per account per
    # day, tries at the current password per account per hour (a stolen session can't guess it).
    "email_change_per_user_hour": 3,
    "phone_change_per_user_day": 5,
    "password_change_tries_per_hour": 10,
}
