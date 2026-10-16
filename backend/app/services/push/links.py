"""The page a notification opens, as a path of the website (the phone app routes the same paths).

The same rules, in the same order, as the website's bell (`notificationHref` in
frontend/src/features/shell/notifications.ts and mobile/src/features/home/notifications.ts): the
first id of the payload that names a page wins. Only an id goes into a path (a uuid, or the public
case number of a dispute), never a name or a text; a payload that names nothing opens the
notifications page. Adding a page is one line of `LINKS`.
"""

import re
import uuid
from typing import Any

NOTIFICATIONS_PATH = "/notifications"

# (payload field, the path; "{}" takes the id). A path without "{}" needs only the field.
LINKS: tuple[tuple[str, str], ...] = (
    ("profile_id", "/setup"),  # the store's verification: the new-store page
    ("conversation_id", "/messages?c={}"),
    ("search_id", "/saved"),
    ("claim_id", "/disputes/{}"),
    ("post_id", "/posts/{}"),
    ("case_number", "/disputes/{}"),  # a public dispute, by its case number
    ("order_id", "/orders/{}"),
    ("product_id", "/products/{}"),
)

_CASE_NUMBER = re.compile(r"^[A-Za-z0-9-]{1,24}$")


def _id(field: str, value: Any) -> str | None:
    if not isinstance(value, str) or not value:
        return None
    if field == "case_number":
        return value if _CASE_NUMBER.match(value) else None
    try:
        return str(uuid.UUID(value))
    except ValueError:
        return None


def notification_path(payload: dict[str, Any] | None) -> str:
    """The path a notification with this payload opens (the notifications page when no id of the
    payload names one)."""
    for field, path in LINKS:
        value = _id(field, (payload or {}).get(field))
        if value is not None:
            return path.format(value) if "{}" in path else path
    return NOTIFICATIONS_PATH
