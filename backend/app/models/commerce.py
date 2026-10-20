import uuid
from datetime import datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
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
from app.models.base import CreatedAt, Named, Timestamps, UUIDPk
from app.models.stores import _Labelled

ORDER_STATUSES = (
    "pending_confirmation",
    "confirmed",
    "shipped",
    "delivered",
    "refused",
    "returned",
    "cancelled",
)


class PaymentMethod(Named, Base):
    __tablename__ = "payment_methods"

    code: Mapped[str] = mapped_column(String(16), primary_key=True)
    label: Mapped[str] = mapped_column(Text)
    active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))


class Order(UUIDPk, Timestamps, Base):
    __tablename__ = "orders"
    __table_args__ = (
        CheckConstraint("source IN ('book', 'market')", name="source"),
        CheckConstraint("total >= 0", name="total"),
        Index("ix_orders_store_created", "store_profile_id", "created_at"),
        Index("ix_orders_buyer", "buyer_identifier_id"),
        Index("ix_orders_buyer_user_created", "buyer_user_id", text("created_at DESC")),
        Index(
            "ix_orders_store_received",
            "store_profile_id",
            "buyer_received_at",
            postgresql_where=text("status = 'delivered' AND buyer_received_at IS NOT NULL"),
        ),
        Index("ix_orders_seller_status", "seller_user_id", "status"),
    )

    reference: Mapped[str] = mapped_column(String(16), unique=True)
    store_profile_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("profiles.id"))
    seller_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    buyer_identifier_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("identifiers.id"))
    items: Mapped[list[dict[str, Any]]] = mapped_column(JSONB)
    total: Mapped[Decimal] = mapped_column(Numeric(12, 3))
    currency: Mapped[str] = mapped_column(String(3), server_default="TND")
    payment_method: Mapped[str] = mapped_column(
        ForeignKey("payment_methods.code"), server_default="cod"
    )
    delivery_company: Mapped[str | None] = mapped_column(String(64))
    tracking_number: Mapped[str | None] = mapped_column(String(64))
    city: Mapped[str | None] = mapped_column(String(64))
    note: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(
        ForeignKey("order_statuses.code"), server_default="pending_confirmation"
    )
    confirm_token: Mapped[str] = mapped_column(String(32), unique=True)
    buyer_user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    buyer_confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    delivered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    receipt_number: Mapped[str | None] = mapped_column(String(24), unique=True)
    receipt_key: Mapped[str | None] = mapped_column(String(256))
    receipt_issued_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    carrier_code: Mapped[str | None] = mapped_column(ForeignKey("carriers.code"))
    buyer_received_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    buyer_not_received_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    source: Mapped[str] = mapped_column(String(8), server_default="book")
    delivery_mode_code: Mapped[str | None] = mapped_column(ForeignKey("delivery_modes.code"))
    governorate_code: Mapped[str | None] = mapped_column(ForeignKey("governorates.code"))
    delivery_encrypted: Mapped[bytes | None] = mapped_column(LargeBinary)
    delivery_note: Mapped[str | None] = mapped_column(Text)
    subtotal: Mapped[Decimal | None] = mapped_column(Numeric(12, 3))
    fee: Mapped[Decimal | None] = mapped_column(Numeric(12, 3))
    expected_on: Mapped[Any | None] = mapped_column(Date)
    consent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    access_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    commitment_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    shipped_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    as_pictured: Mapped[bool | None] = mapped_column(Boolean)
    as_pictured_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    as_pictured_media_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("media.id"))
    store_went_well: Mapped[bool | None] = mapped_column(Boolean)
    store_answered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    went_well_auto: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    outcome_shown_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    remitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    remitted_amount: Mapped[Decimal | None] = mapped_column(Numeric(12, 3))
    return_received_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    parcel_photo_evidence_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("evidence.id"))
    channel_code: Mapped[str | None] = mapped_column(ForeignKey("order_channels.code"))


class OrderChannel(_Labelled, Base):
    __tablename__ = "order_channels"


class OrderStatus(_Labelled, Base):
    __tablename__ = "order_statuses"

    open: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))


class OrderLine(UUIDPk, Base):
    __tablename__ = "order_lines"
    __table_args__ = (
        CheckConstraint("quantity > 0", name="quantity"),
        CheckConstraint("unit_price > 0", name="unit_price"),
    )

    order_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("orders.id"), index=True)
    product_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("products.id"), index=True)
    variant_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("product_variants.id"))
    options: Mapped[dict[str, str]] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    name: Mapped[str] = mapped_column(String(120))
    unit_price: Mapped[Decimal] = mapped_column(Numeric(10, 3))
    quantity: Mapped[int] = mapped_column(SmallInteger)
    stock_returned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class BasketLine(UUIDPk, Timestamps, Base):
    __tablename__ = "basket_lines"
    __table_args__ = (
        CheckConstraint("quantity > 0", name="quantity"),
        Index(
            "uq_basket_lines_live",
            "user_id",
            "product_id",
            text("COALESCE(options, '{}'::jsonb)"),
            unique=True,
            postgresql_where=text("removed_at IS NULL"),
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    product_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("products.id"))
    options: Mapped[dict[str, str] | None] = mapped_column(JSONB)
    quantity: Mapped[int] = mapped_column(SmallInteger, server_default=text("1"))
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class OrderContactView(UUIDPk, CreatedAt, Base):
    __tablename__ = "order_contact_views"
    __table_args__ = (CheckConstraint("field IN ('phone', 'address', 'record')", name="field"),)

    order_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("orders.id"), index=True)
    viewer_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    field: Mapped[str] = mapped_column(String(8))


class OrderEvent(UUIDPk, CreatedAt, Base):
    __tablename__ = "order_events"

    order_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("orders.id"), index=True)
    status: Mapped[str] = mapped_column(String(24))
    actor_user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    note: Mapped[str | None] = mapped_column(Text)


class StoreRating(UUIDPk, CreatedAt, Base):
    __tablename__ = "store_ratings"
    __table_args__ = (
        CheckConstraint("status IN ('pending', 'published', 'rejected')", name="status"),
        CheckConstraint("proof_type IN ('order', 'receipt_photo')", name="proof_type"),
        *(
            CheckConstraint(f"{c} BETWEEN 1 AND 5", name=c)
            for c in ("matches_photos", "delivery_time", "communication", "packaging", "stars")
        ),
        CheckConstraint(
            "stars IS NOT NULL OR (matches_photos IS NOT NULL AND delivery_time IS NOT NULL"
            " AND communication IS NOT NULL AND packaging IS NOT NULL)",
            name="one_shape",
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
    matches_photos: Mapped[int | None] = mapped_column(SmallInteger)
    delivery_time: Mapped[int | None] = mapped_column(SmallInteger)
    communication: Mapped[int | None] = mapped_column(SmallInteger)
    packaging: Mapped[int | None] = mapped_column(SmallInteger)
    stars: Mapped[int | None] = mapped_column(SmallInteger)
    as_described: Mapped[bool | None] = mapped_column(Boolean)
    photos: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, server_default=text("'[]'::jsonb"))
    useful_count: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    comment: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(16), server_default="pending")
    reviewed_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    store_reply: Mapped[str | None] = mapped_column(Text)
    replied_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class StoreRatingVote(CreatedAt, Base):
    __tablename__ = "store_rating_votes"

    rating_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("store_ratings.id"), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), primary_key=True)


class TrustCard(UUIDPk, CreatedAt, Base):
    __tablename__ = "trust_cards"

    slug: Mapped[str] = mapped_column(String(16), unique=True)
    profile_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("profiles.id"), index=True)
    owner_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    views: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Carrier(Base):
    __tablename__ = "carriers"

    code: Mapped[str] = mapped_column(String(32), primary_key=True)
    name: Mapped[str] = mapped_column(String(64))
    website: Mapped[str | None] = mapped_column(Text)
    active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))


class CarrierRepresentative(UUIDPk, CreatedAt, Base):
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
