"""Reporter credibility, strikes, appeals."""

import uuid
from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Index,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.models.base import CreatedAt, UUIDPk


class ReporterCredibility(Base):
    """How much a user's claims have held up. Weighs their claims in the trust
    score and decides whether their pending claims show as "under review"."""

    __tablename__ = "reporter_credibility"
    __table_args__ = (CheckConstraint("score BETWEEN 0 AND 1", name="score"),)

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), primary_key=True)
    score: Mapped[float] = mapped_column(Float)
    closed_claims: Mapped[int] = mapped_column(SmallInteger, server_default=text("0"))
    dismissed: Mapped[int] = mapped_column(SmallInteger, server_default=text("0"))
    strikes: Mapped[int] = mapped_column(SmallInteger, server_default=text("0"))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class CredibilityEvent(UUIDPk, CreatedAt, Base):
    """Every change to a credibility score, with the claim that caused it.
    One event per (claim, outcome): re-delivered jobs can't apply it twice."""

    __tablename__ = "credibility_events"
    __table_args__ = (UniqueConstraint("claim_id", "key"),)

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    claim_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("claims.id"))
    key: Mapped[str] = mapped_column(String(64))  # outcome code, or "reversal:<code>"
    delta: Mapped[float] = mapped_column(Float)
    strike_delta: Mapped[int] = mapped_column(SmallInteger, server_default=text("0"))


class Appeal(UUIDPk, CreatedAt, Base):
    """One appeal per person per decision, decided by a different moderator."""

    __tablename__ = "appeals"
    __table_args__ = (
        CheckConstraint(
            "target_type IN ('claim_outcome', 'ownership_rejection', 'sanction')",
            name="target_type",
        ),
        CheckConstraint("status IN ('open', 'upheld', 'overturned')", name="status"),
        UniqueConstraint("target_type", "target_id", "appellant_id"),
        Index("ix_appeals_open", "created_at", postgresql_where=text("status = 'open'")),
    )

    target_type: Mapped[str] = mapped_column(String(24))
    target_id: Mapped[uuid.UUID] = mapped_column()
    appellant_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    text: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(16), server_default="open")
    original_decider_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    decided_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    decision_reason: Mapped[str | None] = mapped_column(Text)
