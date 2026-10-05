"""Outbox job type of "Mes données" (registered in services/outbox.py). Keep this file import-free
(no cycles).

- account.data_export {"export_id"}  a copy of her data was asked for: the worker builds the zip
  (`build_data_export_job`), written in the same transaction as the `data_exports` row.
"""

from collections.abc import Callable
from typing import Any

JOB_TYPE = "account.data_export"

OUTBOX: dict[str, tuple[str, Callable[[dict], dict[str, Any]]]] = {
    JOB_TYPE: ("build_data_export_job", lambda p: {"export_id": p["export_id"]}),
}
