"""Leaked buyer reports: staff tools (Modération > Rapports acheteurs).

Every buyer report a verified store reads carries a watermark code, logged in
`lookups.watermark_code` (services/lookup.py). A screenshot of a report that turns up somewhere
else leads back to the account that read it.

- `trace.py`    a code -> the lookup: which account / store checked, when, which number (masked,
                its group for the identity view), how many checks that account made.
- `revoke.py`   staff revoke an account's buyer reports (sanction `buyer_checks_revoked`: the
                store is told and can appeal; its other lookups stay) and give them back.
- `flags.py`    the nightly scan: accounts whose buyer checks of the last days far exceed their
                orders (ratio, minimum, window: settings) wait in a staff queue; a moderator clears
                a flag or revokes.
- `jobs.py`, `events.py`  the nightly cron writes one outbox row a day, its handler scans.
- `settings.py` the numbers.
"""
