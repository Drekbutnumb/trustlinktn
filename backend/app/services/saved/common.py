import uuid
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from typing import Any

from app.core.errors import ValidationFailedError
from app.models.saved import SavedDetail

TYPES = ("product", "post", "dispute", "store")
KINDS = (*TYPES, "search")
NOTE_MAX = 200
LIST_NAME_MAX = 40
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
    search: Any = None

    @property
    def key(self) -> str:
        return make_key(self.type, self.ident)

    @property
    def baseline(self) -> datetime:
        return self.seen_at or self.saved_at
