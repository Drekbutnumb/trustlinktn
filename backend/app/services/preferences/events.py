"""Outbox job of the notifications sent outside the app (registered in services/outbox.py).

"notification.deliver" {user_id, kind, group, audience, channel: whatsapp | email | push, numbers?,
url?, run_after?}: one message on one channel, written in the same transaction as the bell row it
follows. `numbers` fill the kind's own sentence (the morning summary). `url` (push only) is the page
the notification opens, a path of the website. `run_after` (an ISO time) holds the job in the table
until then: the dispatcher leaves it alone (quiet hours).
"""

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
