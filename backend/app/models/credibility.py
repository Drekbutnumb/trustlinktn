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
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.models.base import CreatedAt, UUIDPk


class ReporterCredibility(Base):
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
    __tablename__ = "credibility_events"
    __table_args__ = (UniqueConstraint("claim_id", "key"),)

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    claim_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("claims.id"))
    key: Mapped[str] = mapped_column(String(64))
    delta: Mapped[float] = mapped_column(Float)
    strike_delta: Mapped[int] = mapped_column(SmallInteger, server_default=text("0"))


class Appeal(UUIDPk, CreatedAt, Base):
    __tablename__ = "appeals"
    __table_args__ = (
        CheckConstraint(
            "target_type IN ('claim_outcome', 'ownership_rejection', 'sanction')",
            name="target_type",
        ),
        CheckConstraint("status IN ('open', 'upheld', 'overturned')", name="status"),
        UniqueConstraint(
            "target_type",
            "target_id",
            "appellant_id",
            "decision_at",
            postgresql_nulls_not_distinct=True,
        ),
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
    decision_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class TrustScore(Base):
    __tablename__ = "trust_scores"
    __table_args__ = (CheckConstraint("side IN ('seller', 'buyer', 'delivery')", name="side"),)

    cluster_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clusters.id"), primary_key=True)
    side: Mapped[str] = mapped_column(String(8), primary_key=True)
    score: Mapped[float] = mapped_column(Float)
    tier: Mapped[str] = mapped_column(String(24))
    proposed_tier: Mapped[str | None] = mapped_column(String(24))
    tier_confirmed_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    score_version: Mapped[str] = mapped_column(String(16))
    breakdown: Mapped[dict] = mapped_column(JSONB)
    computed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class TrustScoreHistory(UUIDPk, CreatedAt, Base):
    __tablename__ = "trust_score_history"
    __table_args__ = (Index("ix_trust_score_history_cluster", "cluster_id", "side", "created_at"),)

    cluster_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clusters.id"))
    side: Mapped[str] = mapped_column(String(8))
    score: Mapped[float] = mapped_column(Float)
    tier: Mapped[str] = mapped_column(String(24))
    proposed_tier: Mapped[str | None] = mapped_column(String(24))
    score_version: Mapped[str] = mapped_column(String(16))
    breakdown: Mapped[dict] = mapped_column(JSONB)
