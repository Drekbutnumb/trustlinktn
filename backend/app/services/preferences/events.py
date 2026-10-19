from collections.abc import Callable
from typing import Any

JOB_TYPE = "notification.deliver"

OUTBOX: dict[str, tuple[str, Callable[[dict], dict[str, Any]]]] = {
    JOB_TYPE: (
        "deliver_notification_job",
        lambda p: {
            "user_id": p["user_id"],
            "kind": p["kind"],
            "group": p.get("group"),
            "audience": p.get("audience"),
            "channel": p["channel"],
            "numbers": p.get("numbers"),
            "url": p.get("url"),
        },
    ),
}
