"""What every module of the saved page shares: the kinds of saved thing, the key of an item, and
`Ref`, one saved thing of a member with what the page keeps around it."""

import uuid
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from typing import Any

from app.core.errors import ValidationFailedError
from app.models.saved import SavedDetail

# What can be saved. A search is saved through its own routes (saved_alerts); a person never is.
TYPES = ("product", "post", "dispute", "store")
KINDS = (*TYPES, "search")
NOTE_MAX = 200
LIST_NAME_MAX = 40
# What counts as news on a saved product (the kinds of `product_events`): its price moved, a
# promotion started or ended, it sold out or came back, it was taken off sale.
PRODUCT_NEWS = (
    "price_changed",
    "promo_started",
    "promo_ended",
    "sold_out",
    "back_in_stock",
    "paused",
    "removed",
)


def make_key(type_: str, ident: str | uuid.UUID) -> str:
    return f"{type_}:{ident}"


def parse_key(raw: str) -> tuple[str, str]:
    """ "product:<id>" -> ("product", "<id>"); `422 invalid_key` otherwise."""
    type_, sep, ident = (raw or "").strip().partition(":")
    if not sep or type_ not in KINDS or not ident.strip():
        raise ValidationFailedError(f"invalid key: {raw[:60]}", code="invalid_key")
    return type_, ident.strip()


def as_uuid(value: str) -> uuid.UUID | None:
    try:
        return uuid.UUID(value)
    except ValueError:
        return None


@dataclass
class Ref:
    """One saved thing of a member. `ident` is what the API calls it (a uuid, or the case number
    of a dispute: a claim's uuid never leaves the server). `detail` is the live row around it
    (a row from an earlier save of the same thing is ignored: see refs.py)."""

    type: str
    target_id: uuid.UUID
    ident: str
    saved_at: datetime
    list_id: uuid.UUID | None = None
    note: str | None = None
    seen_at: datetime | None = None
    price_at_save: Decimal | None = None
    alert_price: bool = False
    detail: SavedDetail | None = None
    search: Any = None  # the `saved_searches` row of a search

    @property
    def key(self) -> str:
        return make_key(self.type, self.ident)

    @property
    def baseline(self) -> datetime:
        """What "changed since" is measured from: the last look, else the day it was saved."""
        return self.seen_at or self.saved_at
