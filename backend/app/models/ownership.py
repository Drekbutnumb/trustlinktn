"""Store ownership: proving you control a store profile, for a limited time.

Phone OTP proves control of a number, not of a store. A store owner proves it by
putting a one-time code in the store's bio (checked automatically, step 8c) or,
if the platform blocks automated checks, by a screenshot a moderator confirms.
Ownership is time-bound and tied to the platform profile, not the handle.
"""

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
# A native store's period never ends by itself (decisions.md: a store born here never re-verifies).
NATIVE_VALID_UNTIL = datetime(9999, 12, 31, tzinfo=UTC)


class OwnershipChallenge(UUIDPk, CreatedAt, Base):
    __tablename__ = "ownership_challenges"
    __table_args__ = (
        CheckConstraint(
            "status IN ('pending', 'checking', 'pending_review', 'verified', 'failed', "
            "'expired', 'rejected')",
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
    method: Mapped[str | None] = mapped_column(String(16))  # bio_code | screenshot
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
    """Who owned a store, when. A new owner starts a new period; claims stay with
    the period they were filed in ("under previous owner")."""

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
    # social: a code on the outside page (90 days, renewable); native: a store born here (number
    # at sign-up + e-mail), never expires (valid_until = NATIVE_VALID_UNTIL).
    verification_kind: Mapped[str] = mapped_column(
        ForeignKey("verification_kinds.code"), server_default="social"
    )
