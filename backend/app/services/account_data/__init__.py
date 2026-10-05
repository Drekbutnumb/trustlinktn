"""Hidden accounts, "Mes données" and account deletion (build map 8b-2, ACC-7).

- `settings`   tunables (merged into app.services.settings.DEFAULTS)
- `hides`      the query pieces the readers use to leave a hidden account out (light: models only)
- `hidden_accounts`  "Comptes que vous ne voulez plus voir": list, hide, show again
- `export`     "Mes données": the request, the zip a job builds, the link, the cleanup
- `export_*`   what goes in the zip (one module per family of files)
- `deletion`   "Supprimer mon compte": the request, the 14 days, the job that finishes it
- `pending`    a sign-in cancels a pending deletion (light: the sign-in code calls it)
- `events`, `jobs`   the outbox job type and the worker functions

Importing this package imports nothing else: `app.services.auth` and `app.services.inbox` call
`hides` and `pending`, so those two must stay free of the services that call them.
"""
