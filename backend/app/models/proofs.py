"""The proof locker "Mes preuves" and the in-app recorder (project-context 14, build step 4;
decisions "The holes' product decisions", 2026-10-16).

A buyer keeps the proofs of a purchase before any problem: the order confirmation, the payment
receipt, the store link and the date, an unboxing video. One rule for both kinds of store: a
purchase is a Marché order, an order-book order, or a purchase outside (a store link + a date).
A store keeps its packing video with its order the same way (`side` store). The files are
ordinary evidence rows of the account (private: the uploader and staff; the other party of a
claim once a moderator approved it), attached to a claim later in one tap (no re-upload).

The recorder: the server opens a capture session (server time + a one-time nonce), the browser
films and uploads, the server checks the session (fresh, same account, used once) and keeps the
file's sha256 with its server start / end time. Soft-deleted (`removed_at`), never erased.
"""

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
    """One purchase of the locker: an order (Marché or order book) of the account, or a purchase
    outside (the store link, the day, a few words). `side` store: a store's own order (its packing
    video, kept with the order)."""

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
    # The store when it is on record (an order's store, or a store link TrustLinkTN knows).
    store_profile_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("profiles.id"))
    store_url: Mapped[str | None] = mapped_column(Text)
    purchased_on: Mapped[date | None] = mapped_column(Date)
    label: Mapped[str | None] = mapped_column(String(120))
    note: Mapped[str | None] = mapped_column(Text)
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ProofFile(UUIDPk, CreatedAt, Base):
    """A file kept in a purchase: an evidence row of the account (the same file is attached to a
    claim later, never copied). `rating_id`: the Vérifier proof of purchase it backs."""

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
    """One in-app recording: opened by the server (its time, a one-time nonce), stopped when the
    browser asks for the upload, completed once the bytes are checked. Used once: its evidence is
    set once and never changes. `purpose`: a key of the setting `proof_recording_kinds`
    (unboxing, packing)."""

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
