"""A store's own details, its delivery and its set-up (build map section 1: STO-1…6, DLV-1, DLV-2).

A store is a profile (an outside page, or the internal "trustlinktn" page of a store born here)
with an active ownership period. What the store says about itself lives here, one row per store
profile; every change is also logged (`store_detail_changes`, append-only): history over
overwrite.

Every list is a lookup table (types, categories, governorates, return rules, delivery modes, fee
plans, tints, layouts, statuses), labels in fr / ar / en in the row: adding one is one row.
"""

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import (
    ARRAY,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Numeric,
    SmallInteger,
    String,
    Text,
    Uuid,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.models.base import CreatedAt, Timestamps, UUIDPk, Worded

# ---------- lookups ----------


class VerificationKind(Worded, Base):
    """How a store was verified: `social` (a code on its outside page, 90 days, renewable) or
    `native` (a store born here: number at sign-up + e-mail, never expires)."""

    __tablename__ = "verification_kinds"

    code: Mapped[str] = mapped_column(String(16), primary_key=True)
    description: Mapped[str] = mapped_column(Text)


class _Labelled:
    """Lookup rows the app shows: one label per language, an order, on or off."""

    code: Mapped[str] = mapped_column(String(32), primary_key=True)
    sort: Mapped[int] = mapped_column(SmallInteger, server_default=text("0"))
    name_fr: Mapped[str] = mapped_column(String(64))
    name_ar: Mapped[str] = mapped_column(String(64))
    name_en: Mapped[str] = mapped_column(String(64))
    active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))


class StoreType(_Labelled, Base):
    """The first chip of a store page: Je fabrique, Je revends, Une marque, Seconde main."""

    __tablename__ = "store_types"

    hint_fr: Mapped[str | None] = mapped_column(String(120))
    hint_ar: Mapped[str | None] = mapped_column(String(120))
    hint_en: Mapped[str | None] = mapped_column(String(120))


class Category(_Labelled, Base):
    """What a store sells. Top level today; the catalogue (CAT-1) adds children and their forms."""

    __tablename__ = "categories"
    __table_args__ = (
        CheckConstraint("form IN ('fashion', 'furniture', 'electronics', 'general')", name="form"),
    )

    parent_code: Mapped[str | None] = mapped_column(ForeignKey("categories.code"))
    # The product form this category opens (CAT-1); the three made-for forms or general.
    form: Mapped[str] = mapped_column(String(16), server_default="general")
    # A moderator checks a product before it goes online (Beauté, Alimentation: CAT-10).
    sensitive: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    # Never sold here (medicine, weapons, alcohol, tobacco, counterfeits, live animals).
    forbidden: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    default_parcel_size_code: Mapped[str | None] = mapped_column(ForeignKey("parcel_sizes.code"))
    default_warranty_months: Mapped[int | None] = mapped_column(SmallInteger)


class Governorate(_Labelled, Base):
    """The 24 governorates (DLV-1): region for the fee plans, a point for the small map."""

    __tablename__ = "governorates"
    __table_args__ = (CheckConstraint("region IN ('north', 'centre', 'south')", name="region"),)

    region: Mapped[str] = mapped_column(String(8))
    lat: Mapped[float] = mapped_column(Float)
    lng: Mapped[float] = mapped_column(Float)


class ReturnPolicyKind(_Labelled, Base):
    """The ready return rules a store can pick (or it writes its own)."""

    __tablename__ = "return_policy_kinds"

    text_fr: Mapped[str] = mapped_column(Text)
    text_ar: Mapped[str] = mapped_column(Text)
    text_en: Mapped[str] = mapped_column(Text)


class DeliveryMode(_Labelled, Base):
    """How a store delivers: a carrier, itself, pickup at the shop."""

    __tablename__ = "delivery_modes"


class DeliveryFeePlan(_Labelled, Base):
    """The fee plans of the set-up: one fee everywhere, one more for the South, per governorate."""

    __tablename__ = "delivery_fee_plans"


class StoreTint(Base):
    """The six tints of a store page (the colours themselves are design tokens of the web app)."""

    __tablename__ = "store_tints"

    code: Mapped[str] = mapped_column(String(16), primary_key=True)
    sort: Mapped[int] = mapped_column(SmallInteger, server_default=text("0"))
    active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))


class StoreLayout(Base):
    """The three layouts of a store page."""

    __tablename__ = "store_layouts"

    code: Mapped[str] = mapped_column(String(16), primary_key=True)
    sort: Mapped[int] = mapped_column(SmallInteger, server_default=text("0"))
    active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))


class StoreStatus(Worded, Base):
    """in_preparation (nobody can order) / open / paused / closed."""

    __tablename__ = "store_statuses"

    code: Mapped[str] = mapped_column(String(16), primary_key=True)
    description: Mapped[str] = mapped_column(Text)


# ---------- one store ----------


class StoreDetails(Timestamps, Base):
    """What the store says about itself (STO-5) and where its set-up stands (STO-6, set-up part).

    One row per store profile, made the first time the owner saves anything. Owner-only writes;
    the public store page (slice 7) reads it."""

    __tablename__ = "store_details"
    __table_args__ = (
        # a loose cap: the real limit is the setting `store_hashtags_max`
        CheckConstraint("cardinality(hashtags) <= 50", name="hashtags_max"),
        CheckConstraint(
            "return_policy_code IS NULL OR return_policy_text IS NULL", name="one_return_policy"
        ),
        # planned holidays: both days or none, the first one not after the last one
        CheckConstraint(
            "(holiday_from IS NULL AND holiday_until IS NULL) OR "
            "(holiday_from IS NOT NULL AND holiday_until IS NOT NULL "
            "AND holiday_from <= holiday_until)",
            name="holidays_range",
        ),
        Index("uq_store_details_slug", "slug", unique=True),
    )

    profile_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("profiles.id"), primary_key=True)
    owner_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    # The page's short name on TrustLinkTN (/stores/<slug>): set once (birth here, or opening),
    # never changed, so a shared link or a printed QR code keeps working.
    slug: Mapped[str | None] = mapped_column(String(80))
    # L'enseigne
    name: Mapped[str | None] = mapped_column(String(80))
    tagline: Mapped[str | None] = mapped_column(String(160))  # "en une phrase"
    description: Mapped[str | None] = mapped_column(Text)
    store_type_code: Mapped[str | None] = mapped_column(ForeignKey("store_types.code"))
    category_codes: Mapped[list[str]] = mapped_column(
        ARRAY(String(32)), server_default=text("'{}'::varchar[]")
    )
    hashtags: Mapped[list[str]] = mapped_column(
        ARRAY(String(40)), server_default=text("'{}'::varchar[]")
    )  # normalised search keys, without "#"
    # Le magasin (declared by the store, never verified)
    has_shop: Mapped[bool | None] = mapped_column(Boolean)
    shop_address: Mapped[str | None] = mapped_column(String(200))
    shop_governorate_code: Mapped[str | None] = mapped_column(ForeignKey("governorates.code"))
    # {"mon": [["09:00", "19:00"]], ..., "sun": []} or {"appointment": true}
    shop_hours: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    maps_url: Mapped[str | None] = mapped_column(Text)
    # The look
    logo_media_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("media.id"))
    cover_media_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("media.id"))
    tint_code: Mapped[str | None] = mapped_column(ForeignKey("store_tints.code"))
    layout_code: Mapped[str | None] = mapped_column(ForeignKey("store_layouts.code"))
    faq: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, server_default=text("'[]'::jsonb"))
    # Les retours: a ready rule, or the store's own words
    return_policy_code: Mapped[str | None] = mapped_column(ForeignKey("return_policy_kinds.code"))
    return_policy_text: Mapped[str | None] = mapped_column(Text)
    # Set-up and state
    status: Mapped[str] = mapped_column(
        ForeignKey("store_statuses.code"), server_default="in_preparation"
    )
    first_product_skipped_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    opened_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    paused_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # The store page (SPG): "À la une" (5 products at most, in order) and the showcase blocks'
    # order (codes; empty = the default order).
    pinned_product_ids: Mapped[list[uuid.UUID]] = mapped_column(
        ARRAY(Uuid), server_default=text("'{}'::uuid[]")
    )
    showcase_blocks: Mapped[list[str]] = mapped_column(JSONB, server_default=text("'[]'::jsonb"))
    # The store's own switches (ACC-8, "Paramètres": Boutique, Confidentialité, Notifications):
    # the business number shown without a click, public questions under its products, the
    # morning summary. Pick-up and own delivery are delivery modes (`store_delivery.mode_codes`).
    show_phone_without_click: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    public_questions: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    daily_summary: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    # "Ma boutique", tab Réglages (section 9a): its automatic rules, as data
    # ({"auto_confirm_in_stock": bool, "message_on_ship": bool, "call_before": [governorate codes],
    # "photo_before_ship": bool}; a missing key = off), and the Monday summary on WhatsApp.
    rules: Mapped[dict[str, Any]] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    weekly_summary: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    # Réglages > Ouverture, "Congés prévus" (2026-10-16): Tunis days, both included. The store
    # pauses itself on the first day and reopens after the last one (store_settings/holidays.py);
    # the orders already placed go on. `pause_source` says what paused it: `owner` (her switch) or
    # `holiday` (the planned holidays); null while it is not paused.
    holiday_from: Mapped[date | None] = mapped_column(Date)
    holiday_until: Mapped[date | None] = mapped_column(Date)
    pause_source: Mapped[str | None] = mapped_column(String(16))


class StoreDetailChange(UUIDPk, CreatedAt, Base):
    """Append-only log of every change to a store's details and delivery (who, what, before)."""

    __tablename__ = "store_detail_changes"

    profile_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("profiles.id"), index=True)
    changed_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    field: Mapped[str] = mapped_column(String(48))
    old_value: Mapped[Any | None] = mapped_column(JSONB)
    new_value: Mapped[Any | None] = mapped_column(JSONB)


class StoreTaskSnooze(UUIDPk, CreatedAt, Base):
    """A task of the store's "Aujourd'hui" its owner put off ("Rappeler demain"): it leaves her
    queue until `until`, or until she puts it back ("Les remettre": `cleared_at`). Only her own
    to-do list changes: no fact, dispute, review or count of the store does. Never deleted
    (history over overwrite)."""

    __tablename__ = "store_task_snoozes"
    __table_args__ = (Index("ix_store_task_snoozes_live", "profile_id", "until"),)

    profile_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("profiles.id"))
    task_key: Mapped[str] = mapped_column(String(120))  # a task's stable key: `<kind>:<id>`
    until: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    created_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    cleared_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class StoreDelivery(Timestamps, Base):
    """How a store delivers (DLV-2): from where, which modes, which fee plan."""

    __tablename__ = "store_delivery"
    __table_args__ = (
        CheckConstraint("flat_fee IS NULL OR flat_fee >= 0", name="flat_fee"),
        CheckConstraint("south_fee IS NULL OR south_fee >= 0", name="south_fee"),
    )

    profile_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("profiles.id"), primary_key=True)
    ships_from_code: Mapped[str | None] = mapped_column(ForeignKey("governorates.code"))
    mode_codes: Mapped[list[str]] = mapped_column(
        ARRAY(String(32)), server_default=text("'{}'::varchar[]")
    )
    fee_plan_code: Mapped[str | None] = mapped_column(ForeignKey("delivery_fee_plans.code"))
    flat_fee: Mapped[Decimal | None] = mapped_column(Numeric(8, 3))
    south_fee: Mapped[Decimal | None] = mapped_column(Numeric(8, 3))
    default_delay_days: Mapped[int | None] = mapped_column(SmallInteger)
    # The supplement by parcel size on top of the fee: {"medium": "2.000", "large": "5.000"}.
    parcel_supplements: Mapped[dict[str, Any]] = mapped_column(
        JSONB, server_default=text("'{}'::jsonb")
    )


class StoreDeliveryZone(Base):
    """Per governorate, for the "per governorate" plan: served or not, fee, delay."""

    __tablename__ = "store_delivery_zones"
    __table_args__ = (
        CheckConstraint("fee IS NULL OR fee >= 0", name="fee"),
        CheckConstraint("delay_days IS NULL OR delay_days >= 0", name="delay_days"),
    )

    profile_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("profiles.id"), primary_key=True)
    governorate_code: Mapped[str] = mapped_column(ForeignKey("governorates.code"), primary_key=True)
    served: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    fee: Mapped[Decimal | None] = mapped_column(Numeric(8, 3))
    delay_days: Mapped[int | None] = mapped_column(SmallInteger)
