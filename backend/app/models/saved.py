"""The saved page (build map section 8c: SAV-1…4).

What is saved stays where it already lives: a saved product or post is a `reactions` row (kind
"save"), a followed dispute a `dispute_follows` row, a followed store a `store_follows` row, a
"Me prévenir" a `product_alerts` row. These tables add what the page needs around them: the
member's lists, a private note and the price when saved (`saved_details`, one per member and
thing), and saved searches with their alert (`saved_searches`). Soft-deleted (`removed_at`).
"""

import uuid
from datetime import datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    SmallInteger,
    String,
    Text,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.models.base import CreatedAt, Timestamps, UUIDPk


class SavedList(UUIDPk, Timestamps, Base):
    """A member's own list ("Cadeaux", "Pour la maison")."""

    __tablename__ = "saved_lists"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    name: Mapped[str] = mapped_column(String(40))
    sort: Mapped[int] = mapped_column(SmallInteger, server_default=text("0"))
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class SavedDetail(UUIDPk, Timestamps, Base):
    """Around one saved thing (target_type product | post | dispute | store): its list, a private
    note, the price when it was saved (a product), and when the member last looked at it."""

    __tablename__ = "saved_details"
    __table_args__ = (
        Index(
            "uq_saved_details_target",
            "user_id",
            "target_type",
            "target_id",
            unique=True,
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    target_type: Mapped[str] = mapped_column(String(16))
    target_id: Mapped[uuid.UUID] = mapped_column()
    list_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("saved_lists.id"))
    note: Mapped[str | None] = mapped_column(String(200))
    price_at_save: Mapped[Decimal | None] = mapped_column(Numeric(12, 3))
    alert_price: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class SavedSearch(UUIDPk, CreatedAt, Base):
    """A saved Marché search (its words and filters), with "new results" as an alert."""

    __tablename__ = "saved_searches"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    name: Mapped[str | None] = mapped_column(String(60))
    query: Mapped[dict[str, Any]] = mapped_column(JSONB)
    alert_new: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_count: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    note: Mapped[str | None] = mapped_column(Text)
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
