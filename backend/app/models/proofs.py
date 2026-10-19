import uuid
from datetime import date, datetime

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    LargeBinary,
    SmallInteger,
    String,
    Text,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.models.base import CreatedAt, Timestamps, UUIDPk


class ProofPurchase(UUIDPk, Timestamps, Base):
    __tablename__ = "proof_purchases"
    __table_args__ = (
        CheckConstraint("side IN ('buyer', 'store')", name="side"),
        CheckConstraint("side = 'buyer' OR order_id IS NOT NULL", name="store_side_order"),
        Index(
            "uq_proof_purchases_order",
            "user_id",
            "side",
            "order_id",
            unique=True,
            postgresql_where=text("order_id IS NOT NULL AND removed_at IS NULL"),
        ),
        Index("ix_proof_purchases_user_created", "user_id", text("created_at DESC")),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    side: Mapped[str] = mapped_column(String(8), server_default="buyer")
    order_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("orders.id"), index=True)
    store_profile_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("profiles.id"))
    store_url: Mapped[str | None] = mapped_column(Text)
    purchased_on: Mapped[date | None] = mapped_column(Date)
    label: Mapped[str | None] = mapped_column(String(120))
    note: Mapped[str | None] = mapped_column(Text)
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ProofFile(UUIDPk, CreatedAt, Base):
    __tablename__ = "proof_files"
    __table_args__ = (
        Index(
            "uq_proof_files_evidence",
            "evidence_id",
            unique=True,
            postgresql_where=text("removed_at IS NULL"),
        ),
    )

    purchase_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("proof_purchases.id"), index=True)
    evidence_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("evidence.id"))
    rating_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("store_ratings.id"))
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class CaptureSession(UUIDPk, CreatedAt, Base):
    __tablename__ = "capture_sessions"
    __table_args__ = (
        CheckConstraint("max_seconds > 0", name="max_seconds"),
        Index(
            "uq_capture_sessions_evidence",
            "evidence_id",
            unique=True,
            postgresql_where=text("evidence_id IS NOT NULL"),
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    purpose: Mapped[str] = mapped_column(String(16))
    order_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("orders.id"))
    purchase_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("proof_purchases.id"))
    nonce: Mapped[str] = mapped_column(String(64), unique=True)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    max_seconds: Mapped[int] = mapped_column(SmallInteger)
    stopped_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    evidence_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("evidence.id"))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    sha256: Mapped[bytes | None] = mapped_column(LargeBinary(32))
