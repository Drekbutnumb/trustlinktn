"""E-commerce side: order book, receipts, ratings, trust cards.

Everything here feeds trust as *facts* (delivered orders, verified receipts, ratings
with proof), kept separate from claims and from the trust score.
"""

import uuid
from datetime import datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.models.base import CreatedAt, Timestamps, UUIDPk

ORDER_STATUSES = (
    "pending_confirmation",
    "confirmed",
    "shipped",
    "delivered",
    "refused",
    "returned",
    "cancelled",
)


class PaymentMethod(Base):
    """How the buyer pays (a lookup table: admins add new ones)."""

    __tablename__ = "payment_methods"

    code: Mapped[str] = mapped_column(String(16), primary_key=True)
    label: Mapped[str] = mapped_column(Text)
    active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))


class Order(UUIDPk, Timestamps, Base):
    """A store's order record (the "order book")."""

    __tablename__ = "orders"
    __table_args__ = (
        CheckConstraint(f"status IN {ORDER_STATUSES}", name="status"),
        CheckConstraint("total >= 0", name="total"),
        Index("ix_orders_store_created", "store_profile_id", "created_at"),
        Index("ix_orders_buyer", "buyer_identifier_id"),
    )

    reference: Mapped[str] = mapped_column(String(16), unique=True)  # e.g. ORD-7F3K9Q
    store_profile_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("profiles.id"))
    seller_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    buyer_identifier_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("identifiers.id"))
    # [{"name": "...", "size": "42", "color": "noir", "qty": 1, "unit_price": "89.500"}]
    items: Mapped[list[dict[str, Any]]] = mapped_column(JSONB)
    total: Mapped[Decimal] = mapped_column(Numeric(12, 3))
    currency: Mapped[str] = mapped_column(String(3), server_default="TND")
    payment_method: Mapped[str] = mapped_column(
        ForeignKey("payment_methods.code"), server_default="cod"
    )
    delivery_company: Mapped[str | None] = mapped_column(String(64))
    tracking_number: Mapped[str | None] = mapped_column(String(64))
    city: Mapped[str | None] = mapped_column(String(64))
    note: Mapped[str | None] = mapped_column(Text)  # seller's private note
    status: Mapped[str] = mapped_column(String(24), server_default="pending_confirmation")
    # Public token for the buyer's confirmation link (WhatsApp message).
    confirm_token: Mapped[str] = mapped_column(String(32), unique=True)
    buyer_user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    buyer_confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    delivered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    receipt_number: Mapped[str | None] = mapped_column(String(24), unique=True)
    receipt_key: Mapped[str | None] = mapped_column(String(256))
    receipt_issued_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    carrier_code: Mapped[str | None] = mapped_column(ForeignKey("carriers.code"))
    # The buyer's own answer (from the order link / "My orders").
    buyer_received_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    buyer_not_received_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class OrderEvent(UUIDPk, CreatedAt, Base):
    """History of an order (append-only)."""

    __tablename__ = "order_events"

    order_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("orders.id"), index=True)
    status: Mapped[str] = mapped_column(String(24))
    actor_user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    note: Mapped[str | None] = mapped_column(Text)


class StoreRating(UUIDPk, CreatedAt, Base):
    """Buyer rating with proof of purchase. Separate from claims; never averaged with them."""

    __tablename__ = "store_ratings"
    __table_args__ = (
        CheckConstraint("status IN ('pending', 'published', 'rejected')", name="status"),
        CheckConstraint("proof_type IN ('order', 'receipt_photo')", name="proof_type"),
        *(
            CheckConstraint(f"{c} BETWEEN 1 AND 5", name=c)
            for c in ("matches_photos", "delivery_time", "communication", "packaging")
        ),
        UniqueConstraint("order_id"),
        UniqueConstraint("proof_evidence_id"),
        Index("ix_store_ratings_profile", "profile_id", "status"),
    )

    profile_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("profiles.id"))
    rater_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    proof_type: Mapped[str] = mapped_column(String(16))
    order_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("orders.id"))
    proof_evidence_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("evidence.id"))
    matches_photos: Mapped[int] = mapped_column(SmallInteger)
    delivery_time: Mapped[int] = mapped_column(SmallInteger)
    communication: Mapped[int] = mapped_column(SmallInteger)
    packaging: Mapped[int] = mapped_column(SmallInteger)
    comment: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(16), server_default="pending")
    reviewed_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    store_reply: Mapped[str | None] = mapped_column(Text)
    replied_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class TrustCard(UUIDPk, CreatedAt, Base):
    """Public, shareable page of a verified store (link + QR). Opt-in by the owner."""

    __tablename__ = "trust_cards"

    slug: Mapped[str] = mapped_column(String(16), unique=True)
    profile_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("profiles.id"), index=True)
    owner_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    views: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Carrier(Base):
    """Delivery companies (a lookup table: admins add new ones)."""

    __tablename__ = "carriers"

    code: Mapped[str] = mapped_column(String(32), primary_key=True)
    name: Mapped[str] = mapped_column(String(64))
    website: Mapped[str | None] = mapped_column(Text)
    active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))


class CarrierRepresentative(UUIDPk, CreatedAt, Base):
    """A company's official account (set by an admin): replies to claims against it."""

    __tablename__ = "carrier_representatives"
    __table_args__ = (
        Index(
            "uq_carrier_reps_active",
            "user_id",
            "carrier_code",
            unique=True,
            postgresql_where=text("revoked_at IS NULL"),
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    carrier_code: Mapped[str] = mapped_column(ForeignKey("carriers.code"))
    granted_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
