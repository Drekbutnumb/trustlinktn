from collections.abc import Callable
from typing import Any

JOB_TYPE = "account.data_export"

OUTBOX: dict[str, tuple[str, Callable[[dict], dict[str, Any]]]] = {
    JOB_TYPE: ("build_data_export_job", lambda p: {"export_id": p["export_id"]}),
}
