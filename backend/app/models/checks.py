"""Vérifier's own rows (build map section 4, VER-3 / VER-4): what a signed-in reader last saw of a
store, and the short code that shares a store's neutral report.

Nothing here is about a phone number: a number is never kept in "recent checks" and never shared.
"""

import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, String, func, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.models.base import CreatedAt, UUIDPk


class StoreCheck(UUIDPk, CreatedAt, Base):
    """The last result a reader saw when checking a store (VER-3): a snapshot of the public facts
    (tier and counts, services/checks.py `Snapshot`) and when. A new check moves the old snapshot
    to `previous_*` (history kept: the last one plus the one before it; every check is also
    logged in `lookups`). "Forget" sets `removed_at`; the next check starts a new row."""

    __tablename__ = "store_checks"
    __table_args__ = (
        # One live row per reader and store.
        Index(
            "uq_store_checks_live",
            "user_id",
            "profile_id",
            unique=True,
            postgresql_where=text("removed_at IS NULL"),
        ),
        Index("ix_store_checks_user_checked", "user_id", "checked_at"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    profile_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("profiles.id"), index=True)
    snapshot: Mapped[dict] = mapped_column(JSONB)
    checked_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    previous_snapshot: Mapped[dict | None] = mapped_column(JSONB)
    previous_checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class StoreShareCode(UUIDPk, CreatedAt, Base):
    """The short code of a store's shareable report (VER-4): one per store, reused. The page
    behind it (`/check/s/<code>`) is the neutral preview, never evidence or a person."""

    __tablename__ = "store_share_codes"

    profile_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("profiles.id"), unique=True)
    code: Mapped[str] = mapped_column(String(16), unique=True)
