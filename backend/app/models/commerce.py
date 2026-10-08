"""E-commerce side: order book and Marché orders, the basket, receipts, ratings, trust cards.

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
    """How the buyer pays (a lookup table: admins add new ones)."""

    __tablename__ = "payment_methods"

    code: Mapped[str] = mapped_column(String(16), primary_key=True)
    label: Mapped[str] = mapped_column(Text)
    active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))


class Order(UUIDPk, Timestamps, Base):
    """A store's order record (the "order book")."""

    __tablename__ = "orders"
    __table_args__ = (
        CheckConstraint("source IN ('book', 'market')", name="source"),
        CheckConstraint("total >= 0", name="total"),
        Index("ix_orders_store_created", "store_profile_id", "created_at"),
        Index("ix_orders_buyer", "buyer_identifier_id"),
        # a buyer's own orders (`mine`: buyer_user_id = X OR buyer_identifier_id = Y), newest first
        Index("ix_orders_buyer_user_created", "buyer_user_id", text("created_at DESC")),
        # the bench and the finished-orders facts: delivered orders received in the last days
        Index(
            "ix_orders_store_received",
            "store_profile_id",
            "buyer_received_at",
            postgresql_where=text("status = 'delivered' AND buyer_received_at IS NOT NULL"),
        ),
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
    status: Mapped[str] = mapped_column(
        ForeignKey("order_statuses.code"), server_default="pending_confirmation"
    )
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

    # ---- Marché orders (section 7a): placed by the buyer on the Marché ----
    # "book": typed by the store in its order book (WhatsApp confirmation); "market": placed here.
    source: Mapped[str] = mapped_column(String(8), server_default="book")
    delivery_mode_code: Mapped[str | None] = mapped_column(ForeignKey("delivery_modes.code"))
    governorate_code: Mapped[str | None] = mapped_column(ForeignKey("governorates.code"))
    # Address, the name on the parcel, a second number for the courier: encrypted (JSON), seen by
    # the store of this order only, while `access_until` (each display logged: order_contact_views).
    delivery_encrypted: Mapped[bytes | None] = mapped_column(LargeBinary)
    delivery_note: Mapped[str | None] = mapped_column(Text)  # the buyer's word for the courier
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
    # "Est-ce comme sur la photo ?" (the buyer, once received) and an optional photo of the parcel.
    as_pictured: Mapped[bool | None] = mapped_column(Boolean)
    as_pictured_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    as_pictured_media_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("media.id"))
    # "Tout s'est bien passé avec cet acheteur ?" (the store); both answers show together (REV-2).
    store_went_well: Mapped[bool | None] = mapped_column(Boolean)
    store_answered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    went_well_auto: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    outcome_shown_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # The carrier's money and the parcels that came back (DLV-4, "Ma boutique", tab Livraison): the
    # cash the carrier paid back to the store for this parcel (cash on delivery), and the day a
    # returned parcel reached the shop again (its stock is given back then).
    remitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    remitted_amount: Mapped[Decimal | None] = mapped_column(Numeric(12, 3))
    return_received_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # The photo of the packed parcel and its label, taken before shipping (section 9c, the store's
    # rule `photo_before_ship`): private evidence of the store, attached to a dispute about this
    # order. Seen only by the store and staff (and by the buyer once a dispute is approved).
    parcel_photo_evidence_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("evidence.id"))
    # Where an order of the order book was taken ("Commande hors Marché": Facebook, Instagram,
    # TikTok, the phone...), a code of the lookup `order_channels`; null for a Marché order.
    channel_code: Mapped[str | None] = mapped_column(ForeignKey("order_channels.code"))


class OrderChannel(_Labelled, Base):
    """Where an order typed by the store was taken: facebook, instagram, tiktok, phone, whatsapp,
    shop, other (section 9c, "Commande hors Marché")."""

    __tablename__ = "order_channels"


class OrderStatus(_Labelled, Base):
    """An order's state (ORD-3): pending_confirmation, confirmed, shipped, delivered, refused,
    returned, cancelled, declined (the store said no), not_picked_up. `open`: still moving."""

    __tablename__ = "order_statuses"

    open: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))


class OrderLine(UUIDPk, Base):
    """One product of a Marché order, as it was when ordered (name, options, price): the stock of
    its variant is taken at ordering, given back if the order is cancelled, declined or returned."""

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
    """The buyer's basket on the server (ORD-1): a product, its options (may be empty: chosen when
    ordering), a quantity. Grouped by store when shown; one store = one order."""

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
    """Each time the store of an order displays the buyer's phone, address or record (ORD-6, the
    buyer's record rule): logged and shown to the buyer ("vos données, pour cette commande")."""

    __tablename__ = "order_contact_views"
    __table_args__ = (CheckConstraint("field IN ('phone', 'address', 'record')", name="field"),)

    order_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("orders.id"), index=True)
    viewer_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    field: Mapped[str] = mapped_column(String(8))


class OrderEvent(UUIDPk, CreatedAt, Base):
    """History of an order (append-only)."""

    __tablename__ = "order_events"

    order_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("orders.id"), index=True)
    status: Mapped[str] = mapped_column(String(24))
    actor_user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    note: Mapped[str | None] = mapped_column(Text)


class StoreRating(UUIDPk, CreatedAt, Base):
    """Buyer rating with proof of purchase. Separate from claims; never averaged with them.

    Two shapes (section 9c, REV-1): the older four criteria (1-5 each), and the review as
    drawn: stars (1-5), "comme annoncé" (yes / no), a text and the buyer's photos (each shown only
    once a moderator checked its masking). A row has one shape or the other; the store's rating
    fact reads both (the stars, or the mean of the four criteria)."""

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
    # the review as drawn (REV-1)
    stars: Mapped[int | None] = mapped_column(SmallInteger)
    as_described: Mapped[bool | None] = mapped_column(Boolean)
    # the buyer's photos: [{"media_id": ..., "checked": bool}] (shown only when checked)
    photos: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, server_default=text("'[]'::jsonb"))
    useful_count: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    comment: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(16), server_default="pending")
    reviewed_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    store_reply: Mapped[str | None] = mapped_column(Text)
    replied_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class StoreRatingVote(CreatedAt, Base):
    """A "utile" vote on a review, one per reader (REV-1); never touches tiers or facts."""

    __tablename__ = "store_rating_votes"

    rating_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("store_ratings.id"), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), primary_key=True)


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
