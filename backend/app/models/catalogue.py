import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import (
    ARRAY,
    Boolean,
    CheckConstraint,
    Computed,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    SmallInteger,
    String,
    Text,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, TSVECTOR
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.models.base import CreatedAt, Timestamps, UUIDPk
from app.models.community import CONTENT_STATUS
from app.models.stores import _Labelled


class ProductType(_Labelled, Base):
    __tablename__ = "product_types"

    category_code: Mapped[str] = mapped_column(ForeignKey("categories.code"), index=True)


class ProductCondition(_Labelled, Base):
    __tablename__ = "product_conditions"


class ParcelSize(_Labelled, Base):
    __tablename__ = "parcel_sizes"


class PreparationDelay(_Labelled, Base):
    __tablename__ = "preparation_delays"

    hours: Mapped[int | None] = mapped_column(SmallInteger)


class ProductStatus(_Labelled, Base):
    __tablename__ = "product_statuses"

    public: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))


class ProductOptionAxis(_Labelled, Base):
    __tablename__ = "product_option_axes"
    __table_args__ = (CheckConstraint("kind IN ('colour', 'size', 'list')", name="kind"),)

    kind: Mapped[str] = mapped_column(String(8), server_default="list")
    category_codes: Mapped[list[str]] = mapped_column(
        ARRAY(String(32)), server_default=text("'{}'::varchar[]")
    )


class ProductOptionValue(Base):
    __tablename__ = "product_option_values"

    axis_code: Mapped[str] = mapped_column(ForeignKey("product_option_axes.code"), primary_key=True)
    code: Mapped[str] = mapped_column(String(32), primary_key=True)
    sort: Mapped[int] = mapped_column(SmallInteger, server_default=text("0"))
    name_fr: Mapped[str] = mapped_column(String(64))
    name_ar: Mapped[str] = mapped_column(String(64))
    name_en: Mapped[str] = mapped_column(String(64))
    hex: Mapped[str | None] = mapped_column(String(7))
    active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))


class ProductField(_Labelled, Base):
    __tablename__ = "product_fields"
    __table_args__ = (CheckConstraint("kind IN ('text', 'number', 'date')", name="kind"),)

    kind: Mapped[str] = mapped_column(String(8), server_default="text")
    unit: Mapped[str | None] = mapped_column(String(16))
    category_codes: Mapped[list[str]] = mapped_column(
        ARRAY(String(32)), server_default=text("'{}'::varchar[]")
    )
    required_forms: Mapped[list[str]] = mapped_column(
        ARRAY(String(16)), server_default=text("'{}'::varchar[]")
    )


class Product(UUIDPk, Timestamps, Base):
    __tablename__ = "products"
    __table_args__ = (
        CheckConstraint("price IS NULL OR price > 0", name="price"),
        CheckConstraint(
            "promo_price IS NULL OR (promo_price > 0 AND price IS NOT NULL"
            " AND promo_price < price)",
            name="promo_price",
        ),
        CheckConstraint("warranty_by IS NULL OR warranty_by IN ('store', 'maker')", name="w_by"),
        CheckConstraint("warranty_months IS NULL OR warranty_months >= 0", name="w_months"),
        CheckConstraint("cardinality(hashtags) <= 20", name="hashtags_max"),
        CheckConstraint("completeness BETWEEN 0 AND 100", name="completeness"),
        Index("ix_products_profile_status", "profile_id", "status"),
        Index("ix_products_published_at", "published_at"),
        Index("ix_products_hashtags", "hashtags", postgresql_using="gin"),
        Index("ix_products_search", "search", postgresql_using="gin"),
    )

    profile_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("profiles.id"))
    owner_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    category_code: Mapped[str] = mapped_column(ForeignKey("categories.code"), index=True)
    type_code: Mapped[str | None] = mapped_column(ForeignKey("product_types.code"))
    name: Mapped[str] = mapped_column(String(120))
    description: Mapped[str] = mapped_column(Text, server_default="")
    price: Mapped[Decimal | None] = mapped_column(Numeric(10, 3))
    currency: Mapped[str] = mapped_column(String(3), server_default="TND")
    promo_price: Mapped[Decimal | None] = mapped_column(Numeric(10, 3))
    promo_ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    condition_code: Mapped[str] = mapped_column(
        ForeignKey("product_conditions.code"), server_default="new"
    )
    warranty_months: Mapped[int | None] = mapped_column(SmallInteger)
    warranty_by: Mapped[str | None] = mapped_column(String(8))
    parcel_size_code: Mapped[str] = mapped_column(
        ForeignKey("parcel_sizes.code"), server_default="small"
    )
    option_axes: Mapped[list[str]] = mapped_column(
        ARRAY(String(32)), server_default=text("'{}'::varchar[]")
    )
    free_option: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    facts: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, server_default=text("'[]'::jsonb"))
    extra_lines: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONB, server_default=text("'[]'::jsonb")
    )
    size_guide: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    excluded_governorates: Mapped[list[str]] = mapped_column(
        ARRAY(String(32)), server_default=text("'{}'::varchar[]")
    )
    hashtags: Mapped[list[str]] = mapped_column(
        ARRAY(String(40)), server_default=text("'{}'::varchar[]")
    )
    preparation_code: Mapped[str] = mapped_column(
        ForeignKey("preparation_delays.code"), server_default="h24"
    )
    free_delivery: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    exchange: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    own_delivery: Mapped[bool | None] = mapped_column(Boolean)
    shop_pickup: Mapped[bool | None] = mapped_column(Boolean)
    status: Mapped[str] = mapped_column(ForeignKey("product_statuses.code"), server_default="draft")
    release_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    review_note: Mapped[str | None] = mapped_column(Text)
    reviewed_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    completeness: Mapped[int] = mapped_column(SmallInteger, server_default=text("0"))
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    search: Mapped[Any] = mapped_column(
        TSVECTOR,
        Computed(
            "to_tsvector('simple', coalesce(name, '') || ' ' || coalesce(description, ''))",
            persisted=True,
        ),
    )


class ProductVariant(UUIDPk, Base):
    __tablename__ = "product_variants"
    __table_args__ = (
        CheckConstraint("stock >= 0", name="stock"),
        CheckConstraint("price IS NULL OR price > 0", name="price"),
        Index(
            "uq_product_variants_live",
            "product_id",
            "options",
            unique=True,
            postgresql_where=text("removed_at IS NULL"),
        ),
    )

    product_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("products.id"), index=True)
    options: Mapped[dict[str, str]] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    stock: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    price: Mapped[Decimal | None] = mapped_column(Numeric(10, 3))
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ProductEvent(UUIDPk, CreatedAt, Base):
    __tablename__ = "product_events"
    __table_args__ = (Index("ix_product_events_product_created", "product_id", "created_at"),)

    product_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("products.id"))
    kind: Mapped[str] = mapped_column(String(24))
    data: Mapped[dict[str, Any]] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))


class ProductAlert(UUIDPk, CreatedAt, Base):
    __tablename__ = "product_alerts"
    __table_args__ = (
        Index(
            "uq_product_alerts_live",
            "user_id",
            "product_id",
            text("COALESCE(options, '{}'::jsonb)"),
            unique=True,
            postgresql_where=text("removed_at IS NULL AND notified_at IS NULL"),
        ),
    )

    product_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("products.id"), index=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    options: Mapped[dict[str, str] | None] = mapped_column(JSONB)
    notified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ProductComment(UUIDPk, Base):
    __tablename__ = "product_comments"
    __table_args__ = (
        CheckConstraint(CONTENT_STATUS, name="status"),
        CheckConstraint("kind IN ('comment', 'question')", name="kind"),
        Index("ix_product_comments_product_created", "product_id", "created_at"),
    )

    product_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("products.id"))
    parent_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("product_comments.id"), index=True
    )
    author_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), index=True)
    store_profile_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("profiles.id"))
    kind: Mapped[str] = mapped_column(String(12), server_default="comment")
    body: Mapped[str] = mapped_column(Text)
    flags: Mapped[dict[str, Any]] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    upvote_count: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    reply_count: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    status: Mapped[str] = mapped_column(String(16), server_default="visible")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()")
    )
    edited_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ProductView(UUIDPk, CreatedAt, Base):
    __tablename__ = "product_views"
    __table_args__ = (
        Index("ix_product_views_store_time", "store_profile_id", "created_at"),
        Index("ix_product_views_product_time", "product_id", "created_at"),
    )

    product_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("products.id"))
    store_profile_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("profiles.id"))
    viewer_key: Mapped[str] = mapped_column(String(64))
    place: Mapped[str] = mapped_column(String(16))
    governorate_code: Mapped[str | None] = mapped_column(ForeignKey("governorates.code"))
    opened: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))


class ProductViewDay(UUIDPk, Base):
    __tablename__ = "product_view_days"
    __table_args__ = (
        Index(
            "uq_product_view_days_cell",
            "product_id",
            "day",
            "place",
            "governorate_code",
            unique=True,
            postgresql_nulls_not_distinct=True,
        ),
        Index("ix_product_view_days_store_day", "store_profile_id", "day"),
    )

    product_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("products.id"))
    store_profile_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("profiles.id"))
    day: Mapped[date] = mapped_column(Date)
    place: Mapped[str] = mapped_column(String(16))
    governorate_code: Mapped[str | None] = mapped_column(ForeignKey("governorates.code"))
    views: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    people: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    opened: Mapped[int] = mapped_column(Integer, server_default=text("0"))


class MarketSearch(UUIDPk, CreatedAt, Base):
    __tablename__ = "market_searches"
    __table_args__ = (Index("ix_market_searches_time", "created_at"),)

    q: Mapped[str] = mapped_column(String(120))
    results: Mapped[int] = mapped_column(Integer)
    category_code: Mapped[str | None] = mapped_column(String(32))
    governorate_code: Mapped[str | None] = mapped_column(ForeignKey("governorates.code"))
