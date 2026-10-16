"""The page a notification opens, as a path of the website (the phone app routes the same paths).

The same rules, in the same order, as the website's bell (`notificationHref` in
frontend/src/features/shell/notifications.ts and mobile/src/features/home/notifications.ts):

1. a few kinds open one page of their own, whatever ids they carry (`KIND_LINKS`: a store's
   summaries open "Ma boutique", a review of the store its reviews, a buyer's review her order);
2. otherwise the first id of the payload that names a page wins (`LINKS`).

Only an id goes into a path (a uuid, the public case number of a dispute, a community's slug),
never a name or a text; a payload that names nothing opens the notifications page. Adding a page
is one line of `KIND_LINKS` or `LINKS`.
"""

import re
import uuid
from typing import Any

NOTIFICATIONS_PATH = "/notifications"

# The pages the paths below use (the website's routes: frontend/src/lib/routes.ts).
DASHBOARD = "/dashboard"
COMMUNITY_FEED = "/home?feed=community"
RESTRICTIONS = "/settings/restrictions"  # her restrictions and appeals (Paramètres)
REVIEWS = "/dashboard/reputation?sub=reviews"

# kind -> ((payload field or "", the path), ...): the first line whose field holds an id wins; a
# line with "" needs no id. A kind of this table never falls through to `LINKS`.
KIND_LINKS: dict[str, tuple[tuple[str, str], ...]] = {
    # the store's own summaries: "Ma boutique" (they carry the store's profile_id)
    "store.daily_summary": (("", DASHBOARD),),
    "store.weekly_summary": (("", DASHBOARD),),
    # a review of the store (to the store): its reviews; the buyer's own review: her order
    "rating.new": (("", REVIEWS),),
    "rating.replied": (("order_id", "/orders/{}"), ("", "/orders")),
    "rating.decided": (("order_id", "/orders/{}"), ("", "/orders")),
    "review.photo_hidden": (("order_id", "/orders/{}"), ("", "/orders")),
    # "Mes données": the copy is downloaded from the privacy section
    "account.data_export_ready": (("", "/settings/privacy"),),
    # a store's stock and the money its carriers hold: the tabs of "Ma boutique"
    "product.low_stock": (("", "/dashboard/stock"),),
    "store.cash_waiting": (("", "/dashboard/delivery"),),
    # a store's verification that ends or ended: the new-store page, to verify it again
    "store.verification_ending": (("", "/setup"),),
    "store.verification_lapsed": (("", "/setup"),),
    # communities: the community view of the home (the community itself when named)
    "community.proposal_decided": (
        ("slug", COMMUNITY_FEED + "&community={}"),
        ("", COMMUNITY_FEED),
    ),
    "community.animateur_named": (("slug", COMMUNITY_FEED + "&community={}"), ("", COMMUNITY_FEED)),
    "community.animateur_removed": (("", COMMUNITY_FEED),),
}

# (payload field, the path; "{}" takes the id). A path without "{}" needs only the field.
LINKS: tuple[tuple[str, str], ...] = (
    ("conversation_id", "/messages?c={}"),
    ("search_id", "/saved"),
    ("claim_id", "/disputes/{}"),
    ("post_id", "/posts/{}"),
    ("case_number", "/disputes/{}"),  # a public dispute, by its case number
    ("order_id", "/orders/{}"),
    ("product_id", "/products/{}"),  # wins over profile_id (a followed store's new product)
    ("profile_id", "/setup"),  # the store's verification: the new-store page
    ("ticket_id", "/settings/tickets"),
    ("sanction_id", RESTRICTIONS),
    ("appeal_id", RESTRICTIONS),
    ("original_image_id", "/dashboard/products"),  # a registered photo seen on another store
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
    """The path a notification of this kind with this payload opens (the notifications page when
    nothing of it names one)."""
    data = payload or {}
    own = KIND_LINKS.get(kind or "")
    if own is not None:
        return _first(own, data) or NOTIFICATIONS_PATH
    return _first(LINKS, data) or NOTIFICATIONS_PATH
