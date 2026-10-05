"""The account and its security (build map 8b, ACC-3 and ACC-6): what the settings page changes
about the account itself.

- `settings`   tunables (merged into app.services.settings.DEFAULTS)
- `profile`    the settings view and the nickname / full name / language changes
- `email_change`, `phone_change`, `password`   the three sensitive changes
- `sessions`   the signed-in devices (list, revoke one, revoke the others)
- `devices`    the browser / system read from a user agent
- `alerts`     the "alert on a new sign-in" switch and the alert itself

Importing this package imports nothing else: `app.services.auth` calls `alerts` while it signs
someone in, so `alerts` must stay free of the auth service.
"""
