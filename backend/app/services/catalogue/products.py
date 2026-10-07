"""The store's products (build map CAT-2, CAT-4, CAT-5; drawings `dashboard-desktop` Produits and
the product window).

A verified store keeps its catalogue here: a draft that autosaves field by field, a stock grid,
photos (`photos.py`), then publishing. The category decides the form (`categories.form`), every
list is a lookup table. Rules:
- Only a verified store has products (`require_my_verified_store`); `404 not_found` for a product
  of another store.
- `PATCH` changes the fields sent and checks them all before it writes anything. The texts follow
  the community rules (no phone number, no label word). Hashtags are kept as `hashtag_key` keys.
- Status: draft -> published | scheduled | review (a sensitive category waits for a moderator,
  `review.py`) -> published | refused; published <-> paused; any -> removed (soft). A refused
  product can be edited and sent again.
- Prices have three decimals. The price of a published product changes with a `price_changed`
  event (the price history is real: nobody types an old price). A promotion is a lower price
  until a date; a job ends it and one releases scheduled products (`maintenance.py`).
- Stock lives on the cells of the grid; a cell that crosses 0 on a product that has been public
  writes `sold_out` / `back_in_stock` (and the job `product.back_in_stock`).
- Money never passes through the site: the price is what the buyer gives the delivery person.
"""

import json
import re
import uuid
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal, InvalidOperation
from typing import Any

from sqlalchemy import String, cast, func, or_, select
from sqlalchemy.dialects.postgresql import ARRAY as PG_ARRAY
from sqlalchemy.dialects.postgresql import array as pg_array
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.product_schemas import (
    ProductCreateIn,
    ProductEventOut,
    ProductEventPage,
    ProductExtraLineOut,
    ProductFactOut,
    ProductFreeOption,
    ProductOut,
    ProductPage,
    ProductPatchIn,
    ProductRowOut,
    ProductRowPhoto,
    ProductSizeGuide,
    ProductVariantIn,
    ProductVariantOut,
)
from app.models.catalogue import (
    ParcelSize,
    PreparationDelay,
    Product,
    ProductCondition,
    ProductEvent,
    ProductField,
    ProductOptionAxis,
    ProductOptionValue,
    ProductStatus,
    ProductType,
    ProductVariant,
)
from app.models.community import Media
from app.models.stores import Category, Governorate, StoreDelivery
from app.models.users import User
from app.services.catalogue.common import (
    EVENTS_SHOWN,
    FREE_KEY,
    PRICE_MAX,
    PRICE_MIN,
    CategoryForbiddenError,
    DeliveryModeOffError,
    ProductFieldError,
    ProductIncompleteError,
    ProductStateError,
    assess,
    ensure_editable,
    go_live,
    live_variants,
    log_event,
    log_promo_start,
    log_stock_crossing,
    money,
    money_str,
    owned_product,
    priced,
    refresh_completeness,
    settings_limits,
    shown_price,
    stock_of,
    utc,
)
from app.services.catalogue.hashtags import hashtag_key
from app.services.community.filters import (
    ContentBlockedError,
    check_one_word,
    ensure_allowed,
    ensure_one_word_allowed,
)
from app.services.community.present import Presenter
from app.services.my_store import MyStoreRef, require_my_verified_store
from app.services.paging import cut, decode_cursor, older_than
from app.services.settings import get_setting
from app.services.store_details import normalise_hashtag
from app.services.store_today.rules import rules_of

AXES_MAX = 3  # axes of one stock grid
HASHTAG_MIN, HASHTAG_MAX = 2, 40
FREE_VALUE_MAX = 40
SIZE_GUIDE_CELL_MAX = 24
NUMBER_DIGITS_MAX = 7  # a number line is never long enough to be a phone number
RELEASE_MAX_DAYS = 365  # a scheduled release is at most a year away
PROMO_MAX_DAYS = 365
CATEGORY_CHANGE_STATUSES = ("draft", "refused", "paused")  # the category is fixed once sent
PUBLISHABLE_STATUSES = ("draft", "refused", "scheduled")
SOLD_OUT = "sold_out"  # a filter of the list (and a count), not a status
PATCH_FIELDS = frozenset(ProductPatchIn.model_fields)
DEFAULT_PREPARATION = "h24"  # a new product leaves within 24 hours
# The delivery terms a product can say yes to, with the delivery mode each one needs.
MODE_FIELDS = {"own_delivery": "own", "shop_pickup": "pickup"}


def _clean(text: str | None) -> str:
    """A text as stored: trimmed, without NUL characters (PostgreSQL refuses them in text)."""
    return (text or "").replace(chr(0), "").strip()


def needs_review(product: Product, category: Category) -> bool:
    """A sensitive category waits for a moderator before the first publication, and again after a
    refusal; an approved product that is paused and resumed does not."""
    return category.sensitive and (product.reviewed_at is None or product.status == "refused")


def expected_keys(product: Product) -> set[str]:
    """The keys of a cell's options: the product's axes, plus `free` for its free option."""
    return set(product.option_axes) | ({FREE_KEY} if product.free_option else set())


def _canon(options: dict[str, str]) -> str:
    return json.dumps(options, sort_keys=True, ensure_ascii=False)


class ProductService:
    def __init__(self, session: AsyncSession, presenter: Presenter):
        self.s = session
        self.presenter = presenter

    async def _store(self, user: User) -> MyStoreRef:
        """The account's verified store (`404 no_store`, `403 store_not_verified`)."""
        return await require_my_verified_store(self.s, user)

    # ---------- reading ----------

    async def list_products(
        self,
        user: User,
        *,
        status: str | None,
        category: str | None,
        q: str | None,
        cursor: str | None,
        limit: int,
    ) -> ProductPage:
        """The store's products, newest first (removed ones only when asked for by status)."""
        ref = await self._store(user)
        pid = ref.profile.id
        where = [Product.profile_id == pid]
        if status == SOLD_OUT:  # not a status: every cell is at 0
            where += [Product.status != "removed", Product.id.in_(self._sold_out(pid))]
        elif status:
            known = await self.s.get(ProductStatus, status)
            if known is None:
                raise ProductFieldError("status_invalid", f"unknown status: {status}", "status")
            where.append(Product.status == status)
        else:
            where.append(Product.status != "removed")
        if category:
            where.append(Product.category_code == category)
        if q and q.strip():
            text = q.strip()
            like = "%" + text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
            key = hashtag_key(text)
            hit = [Product.name.ilike(like, escape="\\")]
            if key:
                hit.append(Product.hashtags.op("@>")(cast(pg_array([key]), PG_ARRAY(String(40)))))
            where.append(or_(*hit))
        stmt = (
            select(Product)
            .where(*where)
            .order_by(Product.created_at.desc(), Product.id.desc())
            .limit(limit + 1)
            .execution_options(populate_existing=True)
        )
        after = decode_cursor(cursor)
        if after is not None:
            stmt = stmt.where(older_than(Product.created_at, Product.id, after))
        rows, next_cursor = cut(list(await self.s.scalars(stmt)), limit)
        return ProductPage(
            items=await self._rows(rows),
            next_cursor=next_cursor,
            counts=await self._counts(pid),
        )

    async def _counts(self, profile_id: uuid.UUID) -> dict[str, int]:
        found = (
            await self.s.execute(
                select(Product.status, func.count())
                .where(Product.profile_id == profile_id, Product.status != "removed")
                .group_by(Product.status)
            )
        ).all()
        counts = {"all": 0, "published": 0, "draft": 0, "review": 0}
        for status, n in found:
            counts[status] = int(n)
        counts["all"] = sum(int(n) for _, n in found)
        counts["sold_out"] = int(
            await self.s.scalar(
                select(func.count()).select_from(self._sold_out(profile_id).subquery())
            )
            or 0
        )
        return counts

    @staticmethod
    def _sold_out(profile_id: uuid.UUID):
        """The store's products that have cells and none with stock left (not removed ones)."""
        return (
            select(ProductVariant.product_id)
            .join(Product, Product.id == ProductVariant.product_id)
            .where(
                Product.profile_id == profile_id,
                Product.status != "removed",
                ProductVariant.removed_at.is_(None),
            )
            .group_by(ProductVariant.product_id)
            .having(func.sum(ProductVariant.stock) == 0)
        )

    async def _rows(self, products: list[Product]) -> list[ProductRowOut]:
        if not products:
            return []
        ids = [p.id for p in products]
        stock = {
            pid: (int(cells), int(total))
            for pid, cells, total in (
                await self.s.execute(
                    select(
                        ProductVariant.product_id,
                        func.count(),
                        func.coalesce(func.sum(ProductVariant.stock), 0),
                    )
                    .where(ProductVariant.product_id.in_(ids), ProductVariant.removed_at.is_(None))
                    .group_by(ProductVariant.product_id)
                )
            ).all()
        }
        first: dict[uuid.UUID, Media] = {}
        for m in await self.s.scalars(
            select(Media)
            .where(Media.product_id.in_(ids))
            .order_by(Media.position, Media.id)
            .execution_options(populate_existing=True)
        ):
            first.setdefault(m.product_id, m)
        shown = {m.id: m for m in await self.presenter.media(first.values())}
        out = []
        for p in products:
            cells, total = stock.get(p.id, (0, 0))
            photo = first.get(p.id)
            out.append(
                ProductRowOut(
                    id=p.id,
                    name=p.name,
                    status=p.status,
                    category_code=p.category_code,
                    type_code=p.type_code,
                    price=shown_price(p),
                    promo_price=money(p.promo_price),
                    stock_total=total,
                    sold_out=cells > 0 and total == 0,
                    variants=cells,
                    photo=(
                        ProductRowPhoto(
                            url=shown[photo.id].url, thumb_url=shown[photo.id].thumb_url
                        )
                        if photo
                        else None
                    ),
                    hashtags=list(p.hashtags),
                    completeness=p.completeness,
                    updated_at=p.updated_at,
                    published_at=p.published_at,
                    release_at=p.release_at,
                )
            )
        return out

    async def get(self, user: User, product_id: uuid.UUID) -> ProductOut:
        ref = await self._store(user)
        return await self.view(await owned_product(self.s, ref.profile.id, product_id))

    async def view(self, product: Product) -> ProductOut:
        """A product as its store sees it: fields, grid, photos, what is missing, latest events."""
        await self.s.refresh(product, ["created_at", "updated_at"])  # set by the database
        readiness = await assess(self.s, product)
        low = int(await get_setting(self.s, "product_low_stock"))
        variants = await live_variants(self.s, product.id)
        photos: list[Media] = list(
            await self.s.scalars(
                select(Media)
                .where(Media.product_id == product.id)
                .order_by(Media.position, Media.id)
                .execution_options(populate_existing=True)
            )
        )
        events = list(
            await self.s.scalars(
                select(ProductEvent)
                .where(ProductEvent.product_id == product.id)
                .order_by(ProductEvent.created_at.desc(), ProductEvent.id.desc())
                .limit(EVENTS_SHOWN)
            )
        )
        total = sum(v.stock for v in variants)
        return ProductOut(
            id=product.id,
            profile_id=product.profile_id,
            category_code=product.category_code,
            type_code=product.type_code,
            name=product.name,
            description=product.description,
            price=shown_price(product),
            currency=product.currency,
            promo_price=money(product.promo_price),
            promo_ends_at=product.promo_ends_at,
            condition_code=product.condition_code,
            warranty_months=product.warranty_months,
            warranty_by=product.warranty_by,
            parcel_size_code=product.parcel_size_code,
            option_axes=list(product.option_axes),
            free_option=ProductFreeOption(**product.free_option) if product.free_option else None,
            facts=facts_out(product.facts),
            extra_lines=extra_lines_out(product.extra_lines),
            size_guide=ProductSizeGuide(**product.size_guide) if product.size_guide else None,
            excluded_governorates=list(product.excluded_governorates),
            hashtags=list(product.hashtags),
            preparation_code=product.preparation_code,
            free_delivery=product.free_delivery,
            exchange=product.exchange,
            own_delivery=product.own_delivery,
            shop_pickup=product.shop_pickup,
            status=product.status,
            release_at=product.release_at,
            published_at=product.published_at,
            review_note=product.review_note,
            completeness=readiness.completeness,
            missing=readiness.missing,
            variants=[
                ProductVariantOut(
                    id=v.id,
                    options=dict(v.options),
                    stock=v.stock,
                    price=money(v.price),
                    low_stock=0 < v.stock <= low,
                )
                for v in variants
            ],
            stock_total=total,
            sold_out=bool(variants) and total == 0,
            photos=await self.presenter.media(photos),
            events=[event_out(e) for e in events],
            created_at=product.created_at,
            updated_at=product.updated_at,
        )

    async def events(
        self, user: User, product_id: uuid.UUID, cursor: str | None, limit: int
    ) -> ProductEventPage:
        """Everything that happened to the product, newest first (CAT-5)."""
        ref = await self._store(user)
        await owned_product(self.s, ref.profile.id, product_id)
        stmt = (
            select(ProductEvent)
            .where(ProductEvent.product_id == product_id)
            .order_by(ProductEvent.created_at.desc(), ProductEvent.id.desc())
            .limit(limit + 1)
        )
        after = decode_cursor(cursor)
        if after is not None:
            stmt = stmt.where(older_than(ProductEvent.created_at, ProductEvent.id, after))
        rows, next_cursor = cut(list(await self.s.scalars(stmt)), limit)
        return ProductEventPage(items=[event_out(e) for e in rows], next_cursor=next_cursor)

    # ---------- writing ----------

    async def create(self, user: User, body: ProductCreateIn) -> ProductOut:
        """A new draft in a category: the form's defaults (parcel size, warranty), then whatever
        else was sent."""
        ref = await self._store(user)
        category = await self._category(body.category_code)
        product = Product(
            profile_id=ref.profile.id,
            owner_user_id=user.id,
            category_code=category.code,
            name="",
            description="",
            price=None,
            currency="TND",
            condition_code="new",
            warranty_months=category.default_warranty_months,
            warranty_by="store" if category.default_warranty_months else None,
            parcel_size_code=category.default_parcel_size_code or "small",
            option_axes=[],
            facts=[],
            extra_lines=[],
            excluded_governorates=[],
            hashtags=[],
            preparation_code=(await rules_of(self.s, ref.profile.id)).preparation_default,
            free_delivery=False,
            exchange=False,
            own_delivery=None,
            shop_pickup=None,
            status="draft",
            completeness=0,
        )
        values = await self._validated(product, body)
        for column, value in values.items():
            setattr(product, column, value)
        self.s.add(product)
        await self.s.flush()
        log_event(self.s, product.id, "added")
        await refresh_completeness(self.s, product)
        await self.s.flush()
        return await self.view(product)

    async def update(self, user: User, product_id: uuid.UUID, body: ProductPatchIn) -> ProductOut:
        """The fields sent, checked together, then written. Any status but removed."""
        ref = await self._store(user)
        product = await owned_product(self.s, ref.profile.id, product_id, lock=True)
        ensure_editable(product)
        before = {
            "price": money(product.price) if priced(product) else None,
            "promo": (money(product.promo_price), product.promo_ends_at),
            "axes": (list(product.option_axes), product.free_option),
        }
        values = await self._validated(product, body)
        for column, value in values.items():
            setattr(product, column, value)
        self._log_price_and_promo(product, before)
        if before["axes"] != (list(product.option_axes), product.free_option):
            await self._reconcile_variants(product)
        await self.s.flush()
        await refresh_completeness(self.s, product)
        await self.s.flush()
        return await self.view(product)

    def _log_price_and_promo(self, product: Product, before: dict[str, Any]) -> None:
        """The history of a product that has been public: the price it changed to, a promotion
        that starts or stops."""
        if product.published_at is None:
            return
        now_price = money(product.price) if priced(product) else None
        if before["price"] is not None and now_price is not None and now_price != before["price"]:
            log_event(
                self.s,
                product.id,
                "price_changed",
                {"old": money_str(before["price"]), "new": money_str(now_price)},
            )
        old_promo, new_promo = before["promo"][0], money(product.promo_price)
        if old_promo == new_promo:
            return
        if old_promo is not None:
            log_event(
                self.s,
                product.id,
                "promo_ended",
                {
                    "price": money_str(before["price"] or product.price),
                    "promo_price": money_str(old_promo),
                    "reason": "replaced" if new_promo is not None else "removed",
                },
            )
        if new_promo is not None:
            log_promo_start(self.s, product)

    # ---------- the stock grid ----------

    async def set_variants(
        self, user: User, product_id: uuid.UUID, cells: list[ProductVariantIn]
    ) -> ProductOut:
        """Replaces the grid: a cell for each combination the store sells. Cells left out are
        removed (kept in the history), the others change their stock."""
        ref = await self._store(user)
        product = await owned_product(self.s, ref.profile.id, product_id, lock=True)
        ensure_editable(product)
        limits = await settings_limits(self.s)
        if len(cells) > limits["variants_max"]:
            raise ProductFieldError(
                "variants_invalid", f"at most {limits['variants_max']} cells", "variants"
            )
        keys = expected_keys(product)
        allowed = await self._allowed_values(product)
        wanted: dict[str, ProductVariantIn] = {}
        for cell in cells:
            options = {k: (v if k != FREE_KEY else _clean(v)) for k, v in cell.options.items()}
            if set(options) != keys:
                raise ProductFieldError(
                    "variants_invalid",
                    f"a cell has one value for each of: {', '.join(sorted(keys)) or 'nothing'}",
                    "variants",
                )
            for key, value in options.items():
                if value not in allowed.get(key, set()):
                    raise ProductFieldError(
                        "variants_invalid", f"unknown value for {key}: {value}", "variants"
                    )
            canon = _canon(options)
            if canon in wanted:
                raise ProductFieldError(
                    "variants_invalid", "a combination is there twice", "variants"
                )
            wanted[canon] = cell.model_copy(update={"options": options})

        now = datetime.now(UTC)
        existing = {_canon(v.options): v for v in await live_variants(self.s, product.id)}
        crossings: list[tuple[dict[str, str], int, int]] = []
        for canon, cell in wanted.items():
            row = existing.get(canon)
            if row is None:
                self.s.add(
                    ProductVariant(
                        product_id=product.id,
                        options=cell.options,
                        stock=cell.stock,
                        price=money(cell.price),
                    )
                )
                continue
            old, row.stock, row.price = row.stock, cell.stock, money(cell.price)
            if (old > 0) != (cell.stock > 0):
                crossings.append((dict(row.options), old, cell.stock))
        for canon, row in existing.items():
            if canon not in wanted:
                row.removed_at = now
        await self.s.flush()
        _, total = await stock_of(self.s, product.id)
        for options, old, new in crossings:
            log_stock_crossing(self.s, product, options, old, new, total)
        product.updated_at = now  # the grid is part of the product
        await refresh_completeness(self.s, product)
        await self.s.flush()
        return await self.view(product)

    async def _allowed_values(self, product: Product) -> dict[str, set[str]]:
        """The values a cell may take for each key: the axis's active values, or the free
        option's own."""
        allowed: dict[str, set[str]] = {}
        if product.option_axes:
            for axis, code in await self.s.execute(
                select(ProductOptionValue.axis_code, ProductOptionValue.code).where(
                    ProductOptionValue.axis_code.in_(product.option_axes),
                    ProductOptionValue.active.is_(True),
                )
            ):
                allowed.setdefault(axis, set()).add(code)
        if product.free_option:
            allowed[FREE_KEY] = set(product.free_option["values"])
        return allowed

    async def _reconcile_variants(self, product: Product) -> None:
        """The axes or the free option changed: cells that no longer fit the grid are removed
        (the grid belongs to its axes; the store sends the new one with PUT …/variants)."""
        keys = expected_keys(product)
        allowed = await self._allowed_values(product)
        now = datetime.now(UTC)
        for v in await live_variants(self.s, product.id):
            fits = set(v.options) == keys and all(
                value in allowed.get(key, set()) for key, value in v.options.items()
            )
            if not fits:
                v.removed_at = now

    # ---------- status ----------

    async def publish(
        self, user: User, product_id: uuid.UUID, release_at: datetime | None
    ) -> ProductOut:
        """Publishes: `published`, `scheduled` (a future `release_at`) or `review` (a sensitive
        category waits for a moderator). `422 product_incomplete` lists what is missing."""
        ref = await self._store(user)
        product = await owned_product(self.s, ref.profile.id, product_id, lock=True)
        ensure_editable(product)
        if product.status not in PUBLISHABLE_STATUSES:
            raise ProductStateError(
                f"a {product.status} product cannot be published", product.status
            )
        category = await self._published_category(product)
        missing = (await assess(self.s, product)).missing
        if missing:
            raise ProductIncompleteError(missing)
        now = datetime.now(UTC)
        release = self._release(release_at, now)
        if needs_review(product, category):
            product.status, product.release_at = "review", release
            log_event(self.s, product.id, "submitted")
        elif release is not None:
            product.status, product.release_at = "scheduled", release
        else:
            go_live(self.s, product, now)
        await self.s.flush()
        return await self.view(product)

    @staticmethod
    def _release(release_at: datetime | None, now: datetime) -> datetime | None:
        if release_at is None:
            return None
        release = utc(release_at)
        if release <= now:
            raise ProductFieldError(
                "release_at_invalid", "the release is in the future (or leave it out)", "release_at"
            )
        if release > now + timedelta(days=RELEASE_MAX_DAYS):
            raise ProductFieldError(
                "release_at_invalid", f"at most {RELEASE_MAX_DAYS} days ahead", "release_at"
            )
        return release

    async def _published_category(self, product: Product) -> Category:
        category = await self.s.get(Category, product.category_code)
        if category is None or category.forbidden:
            raise CategoryForbiddenError(product.category_code)
        return category

    async def pause(self, user: User, product_id: uuid.UUID) -> ProductOut:
        """Takes a published product off the Marché for now (its page and history stay)."""
        ref = await self._store(user)
        product = await owned_product(self.s, ref.profile.id, product_id, lock=True)
        ensure_editable(product)
        if product.status != "published":
            raise ProductStateError("only a published product can be paused", product.status)
        product.status = "paused"
        log_event(self.s, product.id, "paused")
        await self.s.flush()
        return await self.view(product)

    async def resume(self, user: User, product_id: uuid.UUID) -> ProductOut:
        """Puts a paused product back online (a sold-out one too: it shows as sold out)."""
        ref = await self._store(user)
        product = await owned_product(self.s, ref.profile.id, product_id, lock=True)
        ensure_editable(product)
        if product.status != "paused":
            raise ProductStateError("only a paused product can be resumed", product.status)
        category = await self._published_category(product)
        missing = [m for m in (await assess(self.s, product)).missing if m != "stock"]
        if missing:
            raise ProductIncompleteError(missing)
        if needs_review(product, category):
            product.status = "review"
            log_event(self.s, product.id, "submitted")
        else:
            product.status = "published"
            log_event(self.s, product.id, "resumed")
        await self.s.flush()
        return await self.view(product)

    async def delete(self, user: User, product_id: uuid.UUID) -> None:
        """Soft delete: `removed_at`, status `removed`, an event. Nothing is erased."""
        ref = await self._store(user)
        product = await owned_product(self.s, ref.profile.id, product_id, lock=True)
        if product.status == "removed":
            return
        product.status = "removed"
        product.removed_at = datetime.now(UTC)
        log_event(self.s, product.id, "removed", {"by": "store"})
        await self.s.flush()

    # ---------- the rules of each field ----------

    async def _category(self, code: str) -> Category:
        category = await self.s.get(Category, code)
        if category is None:
            raise ProductFieldError(
                "category_invalid", f"unknown category: {code}", "category_code"
            )
        if category.forbidden:
            raise CategoryForbiddenError(code)
        if not category.active:
            raise ProductFieldError(
                "category_invalid", f"unknown category: {code}", "category_code"
            )
        return category

    async def _type(self, code: str | None, category_code: str) -> str | None:
        if code is None:
            return None
        row = await self.s.get(ProductType, code)
        if row is None or not row.active or row.category_code != category_code:
            raise ProductFieldError(
                "type_invalid", f"{code} is not a kind of product of this category", "type_code"
            )
        return code

    async def _code(self, model: Any, code: str | None, field: str, error: str) -> str:
        row = await self.s.get(model, code) if code else None
        if row is None or not row.active:
            raise ProductFieldError(error, f"unknown or inactive code: {code}", field)
        return code

    async def _validated(self, product: Product, body: ProductPatchIn) -> dict[str, Any]:
        """The new value of every column the body changes, normalised and checked, before any
        of them is written (a refused field leaves the product as it was)."""
        sent = body.model_fields_set & PATCH_FIELDS
        limits = await settings_limits(self.s)
        now = datetime.now(UTC)
        values: dict[str, Any] = {}
        texts: dict[str, str] = {}  # what the community rules read
        where: dict[str, tuple[str, int | None]] = {}  # text key -> (field, index)

        def note(key: str, text: str | None, field: str, index: int | None = None) -> None:
            if text:
                texts[key], where[key] = text, (field, index)

        # category and kind
        if "category_code" in sent:
            if body.category_code is None:
                raise ProductFieldError(
                    "category_invalid", "a product belongs to a category", "category_code"
                )
            if body.category_code != product.category_code:
                category = await self._category(body.category_code)
                if product.status not in CATEGORY_CHANGE_STATUSES:
                    raise ProductStateError(
                        "the category is fixed once the product is sent: pause or recreate it",
                        product.status,
                        code="category_locked",
                    )
                values["category_code"] = category.code
                values["reviewed_by"] = values["reviewed_at"] = None  # the check is the new one's
        category_code = values.get("category_code", product.category_code)
        if "type_code" in sent:
            values["type_code"] = await self._type(body.type_code, category_code)
        elif "category_code" in values and product.type_code:
            kind = await self.s.get(ProductType, product.type_code)
            if kind is None or kind.category_code != category_code:
                values["type_code"] = None

        # name and description
        if "name" in sent:
            name = _clean(body.name)
            if len(name) > limits["name_max"]:
                raise ProductFieldError(
                    "name_invalid", f"the name has at most {limits['name_max']} characters", "name"
                )
            values["name"] = name
            if name != product.name:
                note("name", name, "name")
        if "description" in sent:
            description = _clean(body.description)
            if len(description) > limits["description_max"]:
                raise ProductFieldError(
                    "description_invalid",
                    f"the description has at most {limits['description_max']} characters",
                    "description",
                )
            values["description"] = description
            if description != product.description:
                note("description", description, "description")

        self._money(product, body, sent, now, values)

        # condition, warranty, parcel
        if "condition_code" in sent and body.condition_code != product.condition_code:
            values["condition_code"] = await self._code(
                ProductCondition, body.condition_code, "condition_code", "condition_invalid"
            )
        if "warranty_months" in sent or "warranty_by" in sent:
            months = body.warranty_months if "warranty_months" in sent else product.warranty_months
            by = body.warranty_by if "warranty_by" in sent else product.warranty_by
            if not months:
                months, by = None, None
            elif by is None:
                by = "store"
            values["warranty_months"], values["warranty_by"] = months, by
        if "parcel_size_code" in sent and body.parcel_size_code != product.parcel_size_code:
            values["parcel_size_code"] = await self._code(
                ParcelSize, body.parcel_size_code, "parcel_size_code", "parcel_size_invalid"
            )

        # the grid's axes and the free option
        if "option_axes" in sent:
            axes = list(dict.fromkeys(body.option_axes or []))
            if len(axes) > AXES_MAX:
                raise ProductFieldError(
                    "option_axes_invalid", f"at most {AXES_MAX} axes", "option_axes"
                )
            for axis in (a for a in axes if a not in product.option_axes):
                await self._code(ProductOptionAxis, axis, "option_axes", "option_axes_invalid")
            values["option_axes"] = axes
        if "free_option" in sent:
            free = self._free_option(body.free_option)
            values["free_option"] = free
            if free is not None and free != product.free_option:
                note("free_option.name", free["name"], "free_option")
                for i, v in enumerate(free["values"]):
                    note(f"free_option.values[{i}]", v, "free_option", i)

        # the sheet
        if "facts" in sent:
            values["facts"], kinds = await self._facts(body.facts or [])
            for i, item in enumerate(values["facts"]):
                if item not in product.facts:
                    if kinds[i] == "text":  # a number or a date is checked by its own form
                        note(f"facts[{i}].value", item["value"], "facts", i)
                    if item["field"] is None:
                        note(f"facts[{i}].label", item["label"], "facts", i)
        if "extra_lines" in sent:
            values["extra_lines"] = self._extra_lines(body.extra_lines or [])
            for i, item in enumerate(values["extra_lines"]):
                if item not in product.extra_lines:
                    note(f"extra_lines[{i}].label", item["label"], "extra_lines", i)
                    note(f"extra_lines[{i}].value", item["value"], "extra_lines", i)
        if "facts" in values or "extra_lines" in values:
            count = len(values.get("facts", product.facts)) + len(
                values.get("extra_lines", product.extra_lines)
            )
            if count > limits["facts_max"]:
                raise ProductFieldError(
                    "too_many_facts", f"at most {limits['facts_max']} lines in the sheet", "facts"
                )
        if "size_guide" in sent:
            values["size_guide"] = self._size_guide(body.size_guide)

        if "excluded_governorates" in sent:
            codes = list(dict.fromkeys(body.excluded_governorates or []))
            for code in (c for c in codes if c not in product.excluded_governorates):
                await self._code(
                    Governorate, code, "excluded_governorates", "excluded_governorates_invalid"
                )
            values["excluded_governorates"] = codes

        await self._terms(product, body, sent, values)

        raw_tags = await self._hashtags(product, body, sent, values, limits)

        # the community rules: one pass over every text that changed
        await self._guard(texts, where)
        if values.get("size_guide") and values["size_guide"] != product.size_guide:
            await self._guard_cells(values["size_guide"])
        for index, raw in raw_tags:
            try:
                await ensure_one_word_allowed(self.s, "hashtags", raw)
            except ContentBlockedError as exc:
                exc.extra["index"] = index
                raise
        return values

    async def _terms(
        self, product: Product, body: ProductPatchIn, sent: set[str], values: dict[str, Any]
    ) -> None:
        """The delivery terms: the preparation delay (a code of the lookup), free delivery and
        exchange (`null` is off), and the store's own delivery and pick-up for this product (`null`
        is as the store; `true` only while the store has that mode, `409 delivery_mode_off`)."""
        if "preparation_code" in sent:
            if body.preparation_code is None:
                values["preparation_code"] = DEFAULT_PREPARATION
            elif body.preparation_code != product.preparation_code:
                values["preparation_code"] = await self._code(
                    PreparationDelay,
                    body.preparation_code,
                    "preparation_code",
                    "preparation_invalid",
                )
        for field in ("free_delivery", "exchange"):
            if field in sent:
                values[field] = bool(getattr(body, field))
        wanted = [f for f in MODE_FIELDS if f in sent and getattr(body, f) is True]
        if any(getattr(product, f) is not True for f in wanted):
            row = await self.s.get(StoreDelivery, product.profile_id)
            has = list(row.mode_codes or []) if row is not None else []
            for field in wanted:
                if getattr(product, field) is not True and MODE_FIELDS[field] not in has:
                    raise DeliveryModeOffError(field, MODE_FIELDS[field])
        for field in MODE_FIELDS:
            if field in sent:
                values[field] = getattr(body, field)

    def _money(
        self,
        product: Product,
        body: ProductPatchIn,
        sent: set[str],
        now: datetime,
        values: dict[str, Any],
    ) -> None:
        """The price and the promotion (a lower price until a date)."""
        price = product.price
        if "price" in sent:
            if body.price is None:
                if product.status not in ("draft", "refused"):
                    raise ProductFieldError(
                        "price_invalid", "a product that is sent keeps its price", "price"
                    )
                price = None
            else:
                price = money(body.price)
                if not PRICE_MIN <= price <= PRICE_MAX:
                    raise ProductFieldError(
                        "price_invalid",
                        f"the price is between {PRICE_MIN} and {PRICE_MAX}",
                        "price",
                    )
            values["price"] = price
        promo_price, promo_ends = money(product.promo_price), product.promo_ends_at
        if "promo_price" in sent or "promo_ends_at" in sent:
            if "promo_price" in sent and body.promo_price is None:
                promo_price = promo_ends = None  # the promotion is cleared
            else:
                if "promo_price" in sent:
                    promo_price = money(body.promo_price)
                if "promo_ends_at" in sent:
                    promo_ends = utc(body.promo_ends_at) if body.promo_ends_at else None
                if promo_price is None or promo_ends is None:
                    raise ProductFieldError(
                        "promo_invalid", "a promotion has a price and an end date", "promo_price"
                    )
                if not now < promo_ends <= now + timedelta(days=PROMO_MAX_DAYS):
                    raise ProductFieldError(
                        "promo_invalid",
                        f"the promotion ends in the future, within {PROMO_MAX_DAYS} days",
                        "promo_ends_at",
                    )
        if promo_price is not None and not (price is not None and 0 < promo_price < price):
            raise ProductFieldError(
                "promo_invalid", "the promotion price is under the price", "promo_price"
            )
        if (promo_price, promo_ends) != (money(product.promo_price), product.promo_ends_at):
            values["promo_price"], values["promo_ends_at"] = promo_price, promo_ends

    @staticmethod
    def _free_option(free: ProductFreeOption | None) -> dict[str, Any] | None:
        if free is None:
            return None
        name = _clean(free.name)
        seen: dict[str, str] = {}
        for raw in free.values:
            value = _clean(raw)
            if not value or len(value) > FREE_VALUE_MAX:
                raise ProductFieldError(
                    "free_option_invalid",
                    f"a value has 1 to {FREE_VALUE_MAX} characters",
                    "free_option",
                )
            seen.setdefault(value.casefold(), value)
        if not name or not seen:
            raise ProductFieldError(
                "free_option_invalid", "a free option has a name and values", "free_option"
            )
        return {"name": name, "values": list(seen.values())}

    async def _facts(self, items: list[Any]) -> tuple[list[dict[str, Any]], list[str]]:
        """The sheet: ready lines (label from the list, value checked by its kind) and the
        store's own lines (label typed). Returns the lines and the kind of each (`text`, `number`,
        `date`; an own line is text)."""
        fields = {
            f.code: f
            for f in await self.s.scalars(select(ProductField).where(ProductField.active.is_(True)))
        }
        out: list[dict[str, Any]] = []
        kinds: list[str] = []
        used: set[str] = set()
        for item in items:
            value = _clean(item.value)
            if not value:
                raise ProductFieldError("facts_invalid", "a line has a value", "facts")
            if item.field is None:
                label = _clean(item.label)
                if not label:
                    raise ProductFieldError("facts_invalid", "your own line has a label", "facts")
                out.append({"field": None, "label": label, "value": value})
                kinds.append("text")
                continue
            ready = fields.get(item.field)
            if ready is None or item.field in used:
                raise ProductFieldError(
                    "facts_invalid", f"unknown or repeated line: {item.field}", "facts"
                )
            used.add(item.field)
            out.append(
                {
                    "field": ready.code,
                    "label": ready.name_fr,
                    "value": _of_kind(ready.kind, value),
                }
            )
            kinds.append(ready.kind)
        return out, kinds

    @staticmethod
    def _extra_lines(items: list[Any]) -> list[dict[str, str]]:
        out = []
        for item in items:
            label, value = _clean(item.label), _clean(item.value)
            if not label or not value:
                raise ProductFieldError(
                    "extra_lines_invalid", "a line has a label and a value", "extra_lines"
                )
            out.append({"label": label, "value": value})
        return out

    @staticmethod
    def _size_guide(guide: ProductSizeGuide | None) -> dict[str, Any] | None:
        if guide is None:
            return None

        def invalid(why: str) -> ProductFieldError:
            return ProductFieldError("size_guide_invalid", why, "size_guide")

        columns = [_clean(c) for c in guide.columns]
        if not columns or not all(columns):
            raise invalid("a size guide has named columns")
        if not guide.rows:
            raise invalid("a size guide has at least one row")
        rows = []
        for row in guide.rows:
            if len(row) != len(columns):
                raise invalid("every row has one cell for each column")
            cells = [_clean(c) for c in row]
            if any(len(c) > SIZE_GUIDE_CELL_MAX for c in cells):
                raise invalid(f"a cell has at most {SIZE_GUIDE_CELL_MAX} characters")
            rows.append(cells)
        unit = _clean(guide.unit) or None
        return {"unit": unit, "columns": columns, "rows": rows}

    async def _hashtags(
        self,
        product: Product,
        body: ProductPatchIn,
        sent: set[str],
        values: dict[str, Any],
        limits: dict[str, int],
    ) -> list[tuple[int, str]]:
        """Hashtags as keys (`hashtag_key`: "#Lin", "kattan", "كتان" are one key). Returns the new
        ones with the words they were typed as, for the community rules (a number glued to a word
        is read before the key's letters change it)."""
        if "hashtags" not in sent:
            return []
        keys: list[str] = []
        fresh: list[tuple[int, str]] = []
        for raw in body.hashtags or []:
            key = hashtag_key(raw)
            if (
                not HASHTAG_MIN <= len(key) <= HASHTAG_MAX
                or not any(c.isalpha() for c in key)
                or len(normalise_hashtag(raw)) > HASHTAG_MAX
            ):
                raise ProductFieldError(
                    "hashtag_invalid",
                    f"a hashtag has {HASHTAG_MIN} to {HASHTAG_MAX} letters, digits or _ "
                    "and at least one letter",
                    "hashtags",
                )
            if key not in keys:
                keys.append(key)
                if key not in product.hashtags:
                    fresh.append((len(keys) - 1, normalise_hashtag(raw)))
        if len(keys) > limits["hashtags_max"]:
            raise ProductFieldError(
                "too_many_hashtags", f"at most {limits['hashtags_max']} hashtags", "hashtags"
            )
        values["hashtags"] = keys
        return fresh

    async def _guard(self, texts: dict[str, str], where: dict[str, tuple[str, int | None]]) -> None:
        """The community rules (no phone number, no label word) on the texts that changed."""
        if not texts:
            return
        try:
            await ensure_allowed(self.s, **texts)
        except ContentBlockedError as exc:
            field, index = where[exc.extra["field"]]
            exc.extra["field"] = field
            if index is not None:
                exc.extra["index"] = index
            raise

    async def _guard_cells(self, guide: dict[str, Any]) -> None:
        """A number glued in a size guide cell is a phone number too (cells are short words)."""
        words = [str(w) for w in await get_setting(self.s, "label_words")]
        for cell in [*guide["columns"], *(c for row in guide["rows"] for c in row)]:
            check = check_one_word(cell, words)
            if check.blocked:
                raise ContentBlockedError(check, "size_guide")


# ---------- shapes ----------

_NUMBER = re.compile(r"^[+-]?\d+(?:[.,]\d+)?$")


def _of_kind(kind: str, value: str) -> str:
    """A ready line's value as stored: a number as a plain number (no more digits than a phone
    number would hide), a date as ISO."""
    if kind == "number":
        if not _NUMBER.match(value) or sum(c.isdigit() for c in value) > NUMBER_DIGITS_MAX:
            raise ProductFieldError(
                "facts_invalid",
                f"this line takes a number of at most {NUMBER_DIGITS_MAX} digits",
                "facts",
            )
        try:
            return format(Decimal(value.replace(",", ".")).normalize(), "f")
        except InvalidOperation as exc:  # pragma: no cover  (the pattern keeps it a number)
            raise ProductFieldError("facts_invalid", "this line takes a number", "facts") from exc
    if kind == "date":
        try:
            return date.fromisoformat(value).isoformat()
        except ValueError as exc:
            raise ProductFieldError(
                "facts_invalid", "this line takes a date (YYYY-MM-DD)", "facts"
            ) from exc
    return value


def facts_out(facts: list[dict[str, Any]]) -> list[ProductFactOut]:
    return [ProductFactOut(field=f.get("field"), label=f["label"], value=f["value"]) for f in facts]


def extra_lines_out(lines: list[dict[str, Any]]) -> list[ProductExtraLineOut]:
    return [ProductExtraLineOut(label=x["label"], value=x["value"]) for x in lines]


def event_out(e: ProductEvent) -> ProductEventOut:
    return ProductEventOut(id=e.id, kind=e.kind, data=dict(e.data), created_at=e.created_at)


# ---------- the periodic jobs (`maintenance.py` runs them) ----------


async def end_promotions(session: AsyncSession, now: datetime | None = None) -> int:
    """A promotion whose end date came: the price goes back to the real one (`promo_ended` for a
    product that had been public). Returns how many ended."""
    now = now or datetime.now(UTC)
    rows = list(
        await session.scalars(
            select(Product)
            .where(
                Product.promo_ends_at.is_not(None),
                Product.promo_ends_at <= now,
                Product.removed_at.is_(None),
            )
            .with_for_update(skip_locked=True)
        )
    )
    for product in rows:
        if product.published_at is not None and product.promo_price is not None:
            log_event(
                session,
                product.id,
                "promo_ended",
                {
                    "price": money_str(product.price),
                    "promo_price": money_str(product.promo_price),
                    "reason": "ended",
                },
            )
        product.promo_price = product.promo_ends_at = None
    await session.flush()
    return len(rows)


async def release_scheduled(session: AsyncSession, now: datetime | None = None) -> int:
    """A scheduled product whose day came goes online (`published`). Returns how many."""
    now = now or datetime.now(UTC)
    rows = list(
        await session.scalars(
            select(Product)
            .where(
                Product.status == "scheduled",
                Product.release_at.is_not(None),
                Product.release_at <= now,
                Product.removed_at.is_(None),
            )
            .with_for_update(skip_locked=True)
        )
    )
    for product in rows:
        go_live(session, product, now)
    await session.flush()
    return len(rows)
