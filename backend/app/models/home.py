import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Integer, String, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.models.base import CreatedAt, UUIDPk


class DisputeFeedMark(UUIDPk, CreatedAt, Base):
    __tablename__ = "dispute_feed_marks"
    __table_args__ = (
        CheckConstraint("kind IN ('not_interested')", name="kind"),
        Index(
            "uq_dispute_feed_marks_live",
            "user_id",
            "claim_id",
            "kind",
            unique=True,
            postgresql_where=text("removed_at IS NULL"),
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    claim_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("claims.id"), index=True)
    kind: Mapped[str] = mapped_column(String(24), server_default="not_interested")
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class UserTour(Base):
    __tablename__ = "user_tours"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), primary_key=True)
    key: Mapped[str] = mapped_column(String(48), primary_key=True)
    seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=text("now()"))


class UserGuide(Base):
    __tablename__ = "user_guides"
    __table_args__ = (
        CheckConstraint(
            "status IN ('new', 'active', 'later', 'dismissed', 'finished')", name="status"
        ),
        CheckConstraint("later_count >= 0", name="later_count"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), primary_key=True)
    guide: Mapped[str] = mapped_column(String(32), primary_key=True)
    status: Mapped[str] = mapped_column(String(16), server_default="new")
    track: Mapped[str | None] = mapped_column(String(16))
    chapter: Mapped[str | None] = mapped_column(String(32))
    step: Mapped[str | None] = mapped_column(String(48))
    chapters_done: Mapped[list[str]] = mapped_column(JSONB, server_default=text("'[]'::jsonb"))
    later_count: Mapped[int] = mapped_column(Integer, server_default="0")
    later_session_id: Mapped[str | None] = mapped_column(String(64))
    active_session_id: Mapped[str | None] = mapped_column(String(64))
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    dismissed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()")
    )
