"""Hidden accounts, data export and account deletion: tunables (merged into
app.services.settings.DEFAULTS; admins override)."""

from typing import Any

DEFAULTS: dict[str, Any] = {
    # ACC-7: the accounts one member may hide ("Comptes que vous ne voulez plus voir").
    "hidden_accounts_max": 200,
    # ACC-7 "Mes données": one export per member every this many hours (`409 export_too_soon`),
    # the download link lives this many minutes (each `GET /me/data-export` makes a new one), the
    # file is kept this many hours (then a job deletes it), and no file of the zip holds more than
    # this many rows (the manifest says when one was cut).
    "data_export_every_hours": 24,
    "data_export_link_minutes": 15,
    "data_export_ttl_hours": 72,
    "data_export_rows_max": 5000,
    # The original files of the evidence she uploaded herself go in the zip under `files/`, up to
    # this many MB in all; above it the zip holds the list only and the manifest says so.
    "data_export_files_max_mb": 200,
    # ACC-7 "Supprimer mon compte": the days between the request and the deletion (a sign-in
    # before then cancels it).
    "account_deletion_days": 14,
}
