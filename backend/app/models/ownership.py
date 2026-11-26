import uuid
from datetime import UTC, datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    SmallInteger,
    String,
    Text,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.models.base import CreatedAt, UUIDPk

OPEN_CHALLENGE_STATUSES = ("pending", "checking", "pending_review")
NATIVE_VALID_UNTIL = datetime(9999, 12, 31, tzinfo=UTC)


class OwnershipChallenge(UUIDPk, CreatedAt, Base):
    __tablename__ = "ownership_challenges"
    __table_args__ = (
        CheckConstraint(
            "status IN ('pending', 'checking', 'pending_review', 'verified', 'failed', "
            "'expired', 'rejected', 'withdrawn')",
            name="status",
        ),
        Index(
            "uq_ownership_challenges_open",
            "user_id",
            "profile_id",
            unique=True,
            postgresql_where=text("status IN ('pending', 'checking', 'pending_review')"),
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    profile_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("profiles.id"), index=True)
    code: Mapped[str] = mapped_column(String(16), unique=True)
    status: Mapped[str] = mapped_column(String(16), server_default="pending")
    method: Mapped[str | None] = mapped_column(String(16))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    attempts: Mapped[int] = mapped_column(SmallInteger, server_default=text("0"))
    last_checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_check_result: Mapped[str | None] = mapped_column(String(32))
    evidence_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("evidence.id"))
    snapshot_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("snapshots.id"))
    decided_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    decision_reason: Mapped[str | None] = mapped_column(Text)


class OwnershipPeriod(UUIDPk, CreatedAt, Base):
    __tablename__ = "ownership_periods"
    __table_args__ = (
        Index(
            "uq_ownership_periods_active",
            "profile_id",
            unique=True,
            postgresql_where=text("ended_at IS NULL"),
        ),
    )

    profile_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("profiles.id"), index=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    challenge_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("ownership_challenges.id"))
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    valid_until: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    ended_reason: Mapped[str | None] = mapped_column(String(32))
    verification_kind: Mapped[str] = mapped_column(
        ForeignKey("verification_kinds.code"), server_default="social"
    )
