"""What the catalogue services share: the errors, the product of "my store", the events, the
stock of a product, what publishing needs and how complete a product is, going live.

A product always belongs to the verified store of the account asking (`my_store.py`). A draft
may have no price yet (`products.price` is null); publishing needs one.
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import any_, func, literal, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError, ValidationFailedError
from app.models.catalogue import Product, ProductEvent, ProductField, ProductVariant
from app.models.community import Media
from app.models.stores import Category
from app.models.system import OutboxJob
from app.services.claims import ConflictError
from app.services.settings import get_setting

CENT = Decimal("0.001")  # money has 3 decimals (the millime)
PRICE_MIN = Decimal("0.100")  # the lowest real price (TND)
PRICE_MAX = Decimal("1000000.000")
FREE_KEY = "free"  # the key of the free option's value in a cell's options
NAME_COLUMN_MAX = 120  # products.name is a String(120)
HASHTAGS_COLUMN_MAX = 20  # products.hashtags has a CHECK on its size
NAME_MIN = 3  # a name that can be read, to publish
LIVE_STATUSES = ("published", "scheduled", "review")  # what counts as "a product" (set-up step)
EVENTS_SHOWN = 10  # events carried by ProductOut


class ProductNotFoundError(NotFoundError):
    code = "not_found"


class ProductStateError(ConflictError):
    """409: the product's status does not allow this (a removed product, publishing a published
    one…). `status` is the current one."""

    code = "product_state_invalid"

    def __init__(self, message: str, status: str, code: str | None = None):
        super().__init__(message, code=code)
        self.extra = {"status": status}


class DeliveryModeOffError(ConflictError):
    """409 delivery_mode_off: a product cannot say yes to a delivery mode its store does not offer
    (turn the mode on in the store's delivery first). `field` is the product field, `mode` the
    delivery mode."""

    code = "delivery_mode_off"

    def __init__(self, field: str, mode: str):
        super().__init__(f"the store does not offer this way to get it ({mode})")
        self.extra = {"field": field, "mode": mode}


class ProductFieldError(ValidationFailedError):
    """422 {"error": {"code", "message", "field"}}: a value of one field is not acceptable
    (`<field>_invalid` unless a more precise code exists)."""

    def __init__(self, code: str, message: str, field: str):
        super().__init__(message, code=code)
        self.extra = {"field": field}


class ProductIncompleteError(ValidationFailedError):
    """422 product_incomplete: what publishing still needs."""

    code = "product_incomplete"

    def __init__(self, missing: list[str]):
        super().__init__(f"this product still needs: {', '.join(missing)}")
        self.extra = {"missing": missing}


class CategoryForbiddenError(ValidationFailedError):
    code = "category_forbidden"

    def __init__(self, category_code: str):
        super().__init__("this kind of product is never sold here")
        self.extra = {"field": "category_code", "category": category_code}


def money(value: Decimal | None) -> Decimal | None:
    return None if value is None else Decimal(value).quantize(CENT)


def money_str(value: Decimal) -> str:
    return f"{Decimal(value).quantize(CENT):.3f}"


def priced(product: Product) -> bool:
    """False for a draft that has no price yet."""
    return product.price is not None


def shown_price(product: Product) -> Decimal | None:
    return money(product.price) if priced(product) else None


def utc(value: datetime) -> datetime:
    """A time as stored: a time without a zone is read as UTC."""
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


# ---------- the product of my store ----------


async def owned_product(
    session: AsyncSession, profile_id: uuid.UUID, product_id: uuid.UUID, *, lock: bool = False
) -> Product:
    """The store's product (removed ones included), or `404 not_found`."""
    stmt = (
        select(Product)
        .where(Product.id == product_id, Product.profile_id == profile_id)
        .execution_options(populate_existing=True)
    )
    if lock:
        stmt = stmt.with_for_update()
    product = await session.scalar(stmt)
    if product is None:
        raise ProductNotFoundError("product not found")
    return product


def ensure_editable(product: Product) -> None:
    """A removed product is closed for good."""
    if product.status == "removed":
        raise ProductStateError("this product was removed", product.status)


def log_event(
    session: AsyncSession, product_id: uuid.UUID, kind: str, data: dict[str, Any] | None = None
) -> None:
    """Appends to the product's history (never edited, never deleted). A price that changed or a
    promotion that started also writes the outbox job `saved.price_check`: the readers who saved
    the product with a price alert are told at once if it dropped (services/saved_alerts); and the
    job `market.close_check` with the price it moved from: the owners of a close product that costs
    more now are told (services/store_market/close_alert.py)."""
    data = data or {}
    session.add(ProductEvent(product_id=product_id, kind=kind, data=data))
    if kind in ("price_changed", "promo_started"):
        session.add(
            OutboxJob(job_type="saved.price_check", payload={"product_id": str(product_id)})
        )
        before = data.get("old") if kind == "price_changed" else data.get("price")
        session.add(
            OutboxJob(
                job_type="market.close_check",
                payload={"product_id": str(product_id), "before": before},
            )
        )


# ---------- stock ----------


async def live_variants(session: AsyncSession, product_id: uuid.UUID) -> list[ProductVariant]:
    """The cells of the grid (not removed), in the order they were made."""
    return list(
        await session.scalars(
            select(ProductVariant)
            .where(ProductVariant.product_id == product_id, ProductVariant.removed_at.is_(None))
            .order_by(ProductVariant.id)
            .execution_options(populate_existing=True)
        )
    )


async def stock_of(session: AsyncSession, product_id: uuid.UUID) -> tuple[int, int]:
    """(cells, total stock) of a product."""
    row = (
        await session.execute(
            select(func.count(), func.coalesce(func.sum(ProductVariant.stock), 0)).where(
                ProductVariant.product_id == product_id, ProductVariant.removed_at.is_(None)
            )
        )
    ).one()
    return int(row[0]), int(row[1])


async def photo_count(session: AsyncSession, product_id: uuid.UUID) -> int:
    return (
        await session.scalar(
            select(func.count()).select_from(Media).where(Media.product_id == product_id)
        )
        or 0
    )


def log_stock_crossing(
    session: AsyncSession,
    product: Product,
    options: dict[str, str],
    old: int,
    new: int,
    total: int,
) -> bool:
    """A cell that crosses 0 writes `sold_out` or `back_in_stock` ({options, total}); the latter
    also adds the outbox job `product.back_in_stock` ({product_id, options}) that tells the
    readers who waited. Only for a product that has been public (a draft's grid is not news).
    Returns whether it was a return to stock. Whoever changes a cell's stock (the store's grid,
    an order) calls this.

    A drop that keeps some stock also writes `product.low_stock_check` ({product_id, options, old,
    new}): its handler tells the owner when the cell crossed into the few-left band
    (services/store_notices/low_stock.py, the band is a setting read there)."""
    if product.published_at is not None and 0 < new < old:
        session.add(
            OutboxJob(
                job_type="product.low_stock_check",
                payload={"product_id": str(product.id), "options": options, "old": old, "new": new},
            )
        )
    if product.published_at is None or (old > 0) == (new > 0):
        return False
    data = {"options": options, "total": total}
    if new > 0:
        log_event(session, product.id, "back_in_stock", data)
        session.add(
            OutboxJob(
                job_type="product.back_in_stock",
                payload={"product_id": str(product.id), "options": options},
            )
        )
        return True
    log_event(session, product.id, "sold_out", data)
    return False


# ---------- what publishing needs, and how complete a product is ----------


@dataclass
class Readiness:
    missing: list[str]  # what publishing needs (codes)
    completeness: int  # 0..100


async def required_field_codes(session: AsyncSession, form: str) -> list[str]:
    """The ready lines the form needs (Marque for electronics)."""
    return list(
        await session.scalars(
            select(ProductField.code)
            .where(
                ProductField.active.is_(True), literal(form) == any_(ProductField.required_forms)
            )
            .order_by(ProductField.sort, ProductField.code)
        )
    )


async def assess(session: AsyncSession, product: Product) -> Readiness:
    """What publishing still needs, and a share of how much of the product is filled in. A
    needed point weighs three, an optional one (description, hashtags, a few photos, the sheet)
    one; the size axis of a fashion product is never needed."""
    category = await session.get(Category, product.category_code)
    cells, stock = await stock_of(session, product.id)
    photos = await photo_count(session, product.id)
    needed: dict[str, bool] = {
        "name": len(product.name.strip()) >= NAME_MIN,
        "category": category is not None and category.active and not category.forbidden,
        "price": priced(product),
        "photo": photos >= 1,
        "stock": cells > 0 and stock > 0,
    }
    if category is not None:
        have = {f.get("field"): (f.get("value") or "").strip() for f in product.facts}
        for code in await required_field_codes(session, category.form):
            needed[code] = bool(have.get(code))
    optional = [
        len(product.description.strip()) >= 20,
        bool(product.hashtags),
        photos >= 3,
        bool(product.facts or product.extra_lines),
    ]
    total = 3 * len(needed) + len(optional)
    done = 3 * sum(needed.values()) + sum(optional)
    return Readiness(
        missing=[code for code, ok in needed.items() if not ok],
        completeness=round(100 * done / total),
    )


async def refresh_completeness(session: AsyncSession, product: Product) -> Readiness:
    """Writes the new completeness (after any change of the product, its grid or its photos)."""
    readiness = await assess(session, product)
    if product.completeness != readiness.completeness:
        product.completeness = readiness.completeness
    return readiness


# ---------- going live ----------


def log_promo_start(session: AsyncSession, product: Product) -> None:
    """A promotion starts being seen: the price it falls from and the one it falls to."""
    assert product.promo_price is not None
    log_event(
        session,
        product.id,
        "promo_started",
        {
            "price": money_str(product.price),
            "promo_price": money_str(product.promo_price),
            "ends_at": product.promo_ends_at.isoformat() if product.promo_ends_at else None,
        },
    )


def go_live(session: AsyncSession, product: Product, now: datetime) -> None:
    """The first publication (a store's, a moderator's approval, or the scheduled day): the
    product is `published`. A promotion that already ran out is dropped; one that runs starts
    its history."""
    product.status = "published"
    product.release_at = None
    if product.published_at is None:
        product.published_at = now
        # The first time online: the followers who asked to hear of new products (SPG-3, once).
        session.add(
            OutboxJob(
                job_type="store.new_product",
                payload={"profile_id": str(product.profile_id), "product_id": str(product.id)},
            )
        )
    if product.promo_ends_at is not None and product.promo_ends_at <= now:
        product.promo_price = product.promo_ends_at = None
    log_event(session, product.id, "published")
    if product.promo_price is not None:
        log_promo_start(session, product)


async def settings_limits(session: AsyncSession) -> dict[str, int]:
    """The limits one product keeps (settings, within the columns' own caps)."""
    return {
        "photos_max": int(await get_setting(session, "product_photos_max")),
        "hashtags_max": min(
            int(await get_setting(session, "product_hashtags_max")), HASHTAGS_COLUMN_MAX
        ),
        "name_max": min(int(await get_setting(session, "product_name_max")), NAME_COLUMN_MAX),
        "description_max": int(await get_setting(session, "product_description_max")),
        "facts_max": int(await get_setting(session, "product_facts_max")),
        "variants_max": int(await get_setting(session, "product_variants_max")),
        "low_stock": int(await get_setting(session, "product_low_stock")),
    }
