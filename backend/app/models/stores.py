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


class VerificationKind(Worded, Base):
    __tablename__ = "verification_kinds"

    code: Mapped[str] = mapped_column(String(16), primary_key=True)
    description: Mapped[str] = mapped_column(Text)


class _Labelled:
    code: Mapped[str] = mapped_column(String(32), primary_key=True)
    sort: Mapped[int] = mapped_column(SmallInteger, server_default=text("0"))
    name_fr: Mapped[str] = mapped_column(String(64))
    name_ar: Mapped[str] = mapped_column(String(64))
    name_en: Mapped[str] = mapped_column(String(64))
    active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))


class StoreType(_Labelled, Base):
    __tablename__ = "store_types"

    hint_fr: Mapped[str | None] = mapped_column(String(120))
    hint_ar: Mapped[str | None] = mapped_column(String(120))
    hint_en: Mapped[str | None] = mapped_column(String(120))


class Category(_Labelled, Base):
    __tablename__ = "categories"
    __table_args__ = (
        CheckConstraint("form IN ('fashion', 'furniture', 'electronics', 'general')", name="form"),
    )

    parent_code: Mapped[str | None] = mapped_column(ForeignKey("categories.code"))
    form: Mapped[str] = mapped_column(String(16), server_default="general")
    sensitive: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    forbidden: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    default_parcel_size_code: Mapped[str | None] = mapped_column(ForeignKey("parcel_sizes.code"))
    default_warranty_months: Mapped[int | None] = mapped_column(SmallInteger)


class Governorate(_Labelled, Base):
    __tablename__ = "governorates"
    __table_args__ = (CheckConstraint("region IN ('north', 'centre', 'south')", name="region"),)

    region: Mapped[str] = mapped_column(String(8))
    lat: Mapped[float] = mapped_column(Float)
    lng: Mapped[float] = mapped_column(Float)


class ReturnPolicyKind(_Labelled, Base):
    __tablename__ = "return_policy_kinds"

    text_fr: Mapped[str] = mapped_column(Text)
    text_ar: Mapped[str] = mapped_column(Text)
    text_en: Mapped[str] = mapped_column(Text)


class DeliveryMode(_Labelled, Base):
    __tablename__ = "delivery_modes"


class DeliveryFeePlan(_Labelled, Base):
    __tablename__ = "delivery_fee_plans"


class StoreTint(Base):
    __tablename__ = "store_tints"

    code: Mapped[str] = mapped_column(String(16), primary_key=True)
    sort: Mapped[int] = mapped_column(SmallInteger, server_default=text("0"))
    active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))


class StoreLayout(Base):
    __tablename__ = "store_layouts"

    code: Mapped[str] = mapped_column(String(16), primary_key=True)
    sort: Mapped[int] = mapped_column(SmallInteger, server_default=text("0"))
    active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))


class StoreStatus(Worded, Base):
    __tablename__ = "store_statuses"

    code: Mapped[str] = mapped_column(String(16), primary_key=True)
    description: Mapped[str] = mapped_column(Text)


class StoreDetails(Timestamps, Base):
    __tablename__ = "store_details"
    __table_args__ = (
        CheckConstraint("cardinality(hashtags) <= 50", name="hashtags_max"),
        CheckConstraint(
            "return_policy_code IS NULL OR return_policy_text IS NULL", name="one_return_policy"
        ),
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
    slug: Mapped[str | None] = mapped_column(String(80))
    name: Mapped[str | None] = mapped_column(String(80))
    tagline: Mapped[str | None] = mapped_column(String(160))
    description: Mapped[str | None] = mapped_column(Text)
    store_type_code: Mapped[str | None] = mapped_column(ForeignKey("store_types.code"))
    category_codes: Mapped[list[str]] = mapped_column(
        ARRAY(String(32)), server_default=text("'{}'::varchar[]")
    )
    hashtags: Mapped[list[str]] = mapped_column(
        ARRAY(String(40)), server_default=text("'{}'::varchar[]")
    )
    has_shop: Mapped[bool | None] = mapped_column(Boolean)
    shop_address: Mapped[str | None] = mapped_column(String(200))
    shop_governorate_code: Mapped[str | None] = mapped_column(ForeignKey("governorates.code"))
    shop_hours: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    maps_url: Mapped[str | None] = mapped_column(Text)
    logo_media_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("media.id"))
    cover_media_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("media.id"))
    tint_code: Mapped[str | None] = mapped_column(ForeignKey("store_tints.code"))
    layout_code: Mapped[str | None] = mapped_column(ForeignKey("store_layouts.code"))
    faq: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, server_default=text("'[]'::jsonb"))
    return_policy_code: Mapped[str | None] = mapped_column(ForeignKey("return_policy_kinds.code"))
    return_policy_text: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(
        ForeignKey("store_statuses.code"), server_default="in_preparation"
    )
    first_product_skipped_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    opened_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    paused_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    pinned_product_ids: Mapped[list[uuid.UUID]] = mapped_column(
        ARRAY(Uuid), server_default=text("'{}'::uuid[]")
    )
    showcase_blocks: Mapped[list[str]] = mapped_column(JSONB, server_default=text("'[]'::jsonb"))
    show_phone_without_click: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    public_questions: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    daily_summary: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    rules: Mapped[dict[str, Any]] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    weekly_summary: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    holiday_from: Mapped[date | None] = mapped_column(Date)
    holiday_until: Mapped[date | None] = mapped_column(Date)
    pause_source: Mapped[str | None] = mapped_column(String(16))


class StoreDetailChange(UUIDPk, CreatedAt, Base):
    __tablename__ = "store_detail_changes"

    profile_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("profiles.id"), index=True)
    changed_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    field: Mapped[str] = mapped_column(String(48))
    old_value: Mapped[Any | None] = mapped_column(JSONB)
    new_value: Mapped[Any | None] = mapped_column(JSONB)


class StoreTaskSnooze(UUIDPk, CreatedAt, Base):
    __tablename__ = "store_task_snoozes"
    __table_args__ = (Index("ix_store_task_snoozes_live", "profile_id", "until"),)

    profile_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("profiles.id"))
    task_key: Mapped[str] = mapped_column(String(120))
    until: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    created_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    cleared_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class StoreDelivery(Timestamps, Base):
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
    parcel_supplements: Mapped[dict[str, Any]] = mapped_column(
        JSONB, server_default=text("'{}'::jsonb")
    )


class StoreDeliveryZone(Base):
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
