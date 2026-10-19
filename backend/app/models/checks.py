import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, String, func, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.models.base import CreatedAt, UUIDPk


class StoreCheck(UUIDPk, CreatedAt, Base):
    __tablename__ = "store_checks"
    __table_args__ = (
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
    __tablename__ = "store_share_codes"

    profile_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("profiles.id"), unique=True)
    code: Mapped[str] = mapped_column(String(16), unique=True)
