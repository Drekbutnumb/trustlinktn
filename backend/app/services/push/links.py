import re
import uuid
from typing import Any

NOTIFICATIONS_PATH = "/notifications"

DASHBOARD = "/dashboard"
COMMUNITY_FEED = "/home?feed=community"
RESTRICTIONS = "/settings/restrictions"
REVIEWS = "/dashboard/reputation?sub=reviews"

KIND_LINKS: dict[str, tuple[tuple[str, str], ...]] = {
    "store.daily_summary": (("", DASHBOARD),),
    "store.weekly_summary": (("", DASHBOARD),),
    "rating.new": (("", REVIEWS),),
    "rating.replied": (("order_id", "/orders/{}"), ("", "/orders")),
    "rating.decided": (("order_id", "/orders/{}"), ("", "/orders")),
    "review.photo_hidden": (("order_id", "/orders/{}"), ("", "/orders")),
    "account.data_export_ready": (("", "/settings/privacy"),),
    "product.low_stock": (("", "/dashboard/stock"),),
    "store.cash_waiting": (("", "/dashboard/delivery"),),
    "store.verification_ending": (("", "/setup"),),
    "store.verification_lapsed": (("", "/setup"),),
    "store.lookalike_checked": (("", "/dashboard/reputation"),),
    "community.proposal_decided": (
        ("slug", COMMUNITY_FEED + "&community={}"),
        ("", COMMUNITY_FEED),
    ),
    "community.animateur_named": (("slug", COMMUNITY_FEED + "&community={}"), ("", COMMUNITY_FEED)),
    "community.animateur_removed": (("", COMMUNITY_FEED),),
}

LINKS: tuple[tuple[str, str], ...] = (
    ("conversation_id", "/messages?c={}"),
    ("search_id", "/saved"),
    ("claim_id", "/disputes/{}"),
    ("post_id", "/posts/{}"),
    ("case_number", "/disputes/{}"),
    ("order_id", "/orders/{}"),
    ("product_id", "/products/{}"),
    ("profile_id", "/setup"),
    ("ticket_id", "/settings/tickets"),
    ("sanction_id", RESTRICTIONS),
    ("appeal_id", RESTRICTIONS),
    ("original_image_id", "/dashboard/products"),
    ("export_id", "/settings/privacy"),
    ("proposal_id", COMMUNITY_FEED),
)

_CASE_NUMBER = re.compile(r"^[A-Za-z0-9-]{1,24}$")
_SLUG = re.compile(r"^[a-z0-9][a-z0-9-]{0,63}$")


def _id(field: str, value: Any) -> str | None:
    if not isinstance(value, str) or not value:
        return None
    if field == "case_number":
        return value if _CASE_NUMBER.match(value) else None
    if field == "slug":
        return value if _SLUG.match(value) else None
    try:
        return str(uuid.UUID(value))
    except ValueError:
        return None


def _first(lines: tuple[tuple[str, str], ...], payload: dict[str, Any]) -> str | None:
    for field, path in lines:
        if not field:
            return path
        value = _id(field, payload.get(field))
        if value is not None:
            return path.format(value) if "{}" in path else path
    return None


def notification_path(payload: dict[str, Any] | None, kind: str | None = None) -> str:
    data = payload or {}
    own = KIND_LINKS.get(kind or "")
    if own is not None:
        return _first(own, data) or NOTIFICATIONS_PATH
    return _first(LINKS, data) or NOTIFICATIONS_PATH
