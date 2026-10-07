"""The catalogue and the Marché (build map section 6: CAT-1…10, COM-4).

A product belongs to a verified store's profile and to a category; the category decides the form
(`categories.form`: fashion, furniture, electronics or general). Every list is a lookup table with
labels in fr / ar / en (types, conditions, parcel sizes, option axes and their values, ready fields,
product statuses): adding one is one row. Prices are in TND with three decimals (millimes).

Stock lives on variants: one row per combination of the product's option axes (a colour and a size,
a finish and a format, or the free option); a product without options has one variant with empty
options. Photos are `media` rows (`media.product_id`), indexed in the image
registry like store-post photos. Comments on a product reuse the community's `reactions` and
`content_reports` (target types "product" and "pcomment").

History over overwrite: products and comments are soft-deleted (`removed_at`); what happens to a
product (added, price changed, sold out, back in stock, promotion…) is appended to `product_events`,
which also gives the price history.
"""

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

# ---------- lookups ----------


class ProductType(_Labelled, Base):
    """What the product is inside its category (Robe, Canapé, Téléphone…): a filter and a default
    for the ready fields."""

    __tablename__ = "product_types"

    category_code: Mapped[str] = mapped_column(ForeignKey("categories.code"), index=True)


class ProductCondition(_Labelled, Base):
    """État: neuf, occasion, reconditionné (a used item's photos must show the item itself)."""

    __tablename__ = "product_conditions"


class ParcelSize(_Labelled, Base):
    """Parcel size: petit, moyen, volumineux (a supplement on the fee, set by the store)."""

    __tablename__ = "parcel_sizes"


class PreparationDelay(_Labelled, Base):
    """How long a product takes before it leaves (the product window's "Délai de préparation"):
    24 h, 48 h, 72 h, sur commande. `hours` is null for made to order. Shown to buyers on the
    product ("préparé en 48 h", "fabriqué sur commande")."""

    __tablename__ = "preparation_delays"

    hours: Mapped[int | None] = mapped_column(SmallInteger)


class ProductStatus(_Labelled, Base):
    """draft, review (a sensitive category waits for a moderator), scheduled, published, paused,
    refused, removed."""

    __tablename__ = "product_statuses"

    public: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))


class ProductOptionAxis(_Labelled, Base):
    """An axis of the stock grid: colour, clothes size, shoe size, storage, finish, format…
    `kind`: colour (values have a hex), size (ordered), list. `category_codes`: the categories that
    offer it first (empty = every category)."""

    __tablename__ = "product_option_axes"
    __table_args__ = (CheckConstraint("kind IN ('colour', 'size', 'list')", name="kind"),)

    kind: Mapped[str] = mapped_column(String(8), server_default="list")
    category_codes: Mapped[list[str]] = mapped_column(
        ARRAY(String(32)), server_default=text("'{}'::varchar[]")
    )


class ProductOptionValue(Base):
    """One value of an axis (Beige, M, 128 Go…), the same words in every store so filters work."""

    __tablename__ = "product_option_values"

    axis_code: Mapped[str] = mapped_column(ForeignKey("product_option_axes.code"), primary_key=True)
    code: Mapped[str] = mapped_column(String(32), primary_key=True)
    sort: Mapped[int] = mapped_column(SmallInteger, server_default=text("0"))
    name_fr: Mapped[str] = mapped_column(String(64))
    name_ar: Mapped[str] = mapped_column(String(64))
    name_en: Mapped[str] = mapped_column(String(64))
    hex: Mapped[str | None] = mapped_column(String(7))  # colours only
    active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))


class ProductField(_Labelled, Base):
    """A ready line of the product sheet (Matière, Dimensions, Marque, État de la batterie…).
    `kind`: text, number or date; `unit` for numbers; `category_codes`: shown first for those
    categories; `required_forms`: forms where the field is fixed and needed (Marque for
    electronics)."""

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


# ---------- products ----------


class Product(UUIDPk, Timestamps, Base):
    """A verified store's product (CAT-2). Owner-only writes; public once `status` is public."""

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
        # loose caps: the real limits are settings (`product_hashtags_max`…)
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
    price: Mapped[Decimal | None] = mapped_column(Numeric(10, 3))  # null: a draft without one
    currency: Mapped[str] = mapped_column(String(3), server_default="TND")
    # A promotion: a lower price until a date (a job ends it and logs the event).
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
    # Which axes make the stock grid, in order (["colour", "size_clothes"]); empty = no options.
    option_axes: Mapped[list[str]] = mapped_column(
        ARRAY(String(32)), server_default=text("'{}'::varchar[]")
    )
    # The free option of a general product: {"name": "Parfum", "values": ["Rose", "Jasmin"]}.
    free_option: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    # The sheet: [{"field": "material" | null, "label": "Matière", "value": "Lin"}], in order.
    facts: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, server_default=text("'[]'::jsonb"))
    # Extra lines the store adds under the sheet: [{"label": …, "value": …}].
    extra_lines: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONB, server_default=text("'[]'::jsonb")
    )
    # Size guide: {"unit": "cm", "columns": [...], "rows": [[...]]} (fashion).
    size_guide: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    # Governorates this product is not delivered to (on top of the store's zones).
    excluded_governorates: Mapped[list[str]] = mapped_column(
        ARRAY(String(32)), server_default=text("'{}'::varchar[]")
    )
    hashtags: Mapped[list[str]] = mapped_column(
        ARRAY(String(40)), server_default=text("'{}'::varchar[]")
    )  # normalised search keys, without "#" (CAT-4)
    # The product's delivery terms (section 9c, the product window's "Livraison"): its preparation
    # delay, free delivery (the store pays the fee), an exchange within the setting's days, and the
    # store's own delivery or pick-up for this product (only when the store has that mode).
    preparation_code: Mapped[str] = mapped_column(
        ForeignKey("preparation_delays.code"), server_default="h24"
    )
    free_delivery: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    exchange: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    # null = as the store (its delivery modes); false = not for this product.
    own_delivery: Mapped[bool | None] = mapped_column(Boolean)
    shop_pickup: Mapped[bool | None] = mapped_column(Boolean)
    status: Mapped[str] = mapped_column(ForeignKey("product_statuses.code"), server_default="draft")
    release_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))  # scheduled
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # A moderator's written reason (refused, removed) or note (sensitive category review).
    review_note: Mapped[str | None] = mapped_column(Text)
    reviewed_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    completeness: Mapped[int] = mapped_column(SmallInteger, server_default=text("0"))
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Words of the name and the description, for the Marché search (CAT-7).
    search: Mapped[Any] = mapped_column(
        TSVECTOR,
        Computed(
            "to_tsvector('simple', coalesce(name, '') || ' ' || coalesce(description, ''))",
            persisted=True,
        ),
    )


class ProductVariant(UUIDPk, Base):
    """One cell of the stock grid: {"colour": "beige", "size_clothes": "m"} and its stock."""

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
    price: Mapped[Decimal | None] = mapped_column(Numeric(10, 3))  # a different price, rare
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ProductEvent(UUIDPk, CreatedAt, Base):
    """Append-only: added, published, price_changed {old, new}, promo_started / promo_ended,
    sold_out, back_in_stock {options}, paused, removed (CAT-5)."""

    __tablename__ = "product_events"
    __table_args__ = (Index("ix_product_events_product_created", "product_id", "created_at"),)

    product_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("products.id"))
    kind: Mapped[str] = mapped_column(String(24))
    data: Mapped[dict[str, Any]] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))


class ProductAlert(UUIDPk, CreatedAt, Base):
    """ "Me prévenir quand il revient" (CAT-9): a reader waits for a product, or one size of it."""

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
    options: Mapped[dict[str, str] | None] = mapped_column(JSONB)  # one size, or any
    notified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ProductComment(UUIDPk, Base):
    """One message of a product's thread (CAT-8): a comment or a question, the store's answers in
    its colour (`store_profile_id`), replies (`parent_id`). Same text guard as communities; a
    message asking to pay first is flagged (`flags.pay_first`), never blocked."""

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
    """One person seeing a product somewhere (DSH-5, "Ma boutique", Audience): where (the
    Marché feed, a search, the store page, a community post, saved…), from which governorate, and
    whether the product window was opened. Never who: `viewer_key` is a keyed hash of the account or
    of the device, only to count people once; a cell under 5 people is shown as "moins de 5"."""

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
    """The totals of one day of product views, kept when the rows themselves are dropped (a nightly
    job folds `product_views` older than the setting `product_views_keep_days` into these). Per
    product, place and governorate: views, people (counted once that day), windows opened."""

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
    """A Marché search as typed (normalized words) and how many products it found (DSH-6,
    "Ma boutique", Marché, La demande: what buyers look for, and what finds nothing). No account,
    no device: only the words, the category asked and the buyer's governorate."""

    __tablename__ = "market_searches"
    __table_args__ = (Index("ix_market_searches_time", "created_at"),)

    q: Mapped[str] = mapped_column(String(120))
    results: Mapped[int] = mapped_column(Integer)
    category_code: Mapped[str | None] = mapped_column(String(32))
    governorate_code: Mapped[str | None] = mapped_column(ForeignKey("governorates.code"))
