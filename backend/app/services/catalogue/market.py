"""The Marché's list (CAT-6): published products of verified, open stores, newest first or by price,
filtered, in cursor pages (never endless: "Voir plus").

Sorts are neutral: newest, price low to high, price high to low. Nothing is paid, boosted or
"recommended", and a store's level plays no part in the order. The price is what the product costs
now (the promotion price while it lasts).

Filters (all optional, all combined): category, type, condition, price range, a size, a colour,
in stock, a store, the store's type, a hashtag, an option of the stock grid ("Stockage: 128 Go"),
a line of the sheet ("Marque: Samsung", any case). A size, a colour or an option means "in stock
in it" (one cell of the stock grid with all of them when several are asked); `in_stock` means
"any stock". The reader's governorate adds the delivery totals to the cards and hides nothing,
unless she asks for it: "livré chez moi" (`delivers`: the store delivers this product there) and
"livraison en 48 h" (`fast`: delivered there within `market_fast_delivery_days`).

Search (search.py) reuses these filters and adds the words.
"""

import uuid
from collections.abc import Sequence
from dataclasses import dataclass, field
from decimal import Decimal
from typing import Literal

from sqlalchemy import and_, case, column, exists, func, literal, or_, select
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ValidationFailedError
from app.models.catalogue import Product, ProductField, ProductOptionAxis, ProductVariant
from app.models.community import StoreFollow
from app.models.stores import StoreDelivery, StoreDeliveryZone, StoreDetails
from app.models.users import User
from app.services.auth import AuthError
from app.services.catalogue.cards import MarketCards, reader_governorate
from app.services.catalogue.hashtags import hashtag_key
from app.services.catalogue.visibility import has_hashtag, price_now, public_clause
from app.services.community.present import paginate
from app.services.settings import get_setting

# `followed` is a filter, not a rank: the products of the stores I follow, newest first.
Sort = Literal["newest", "price_asc", "price_desc", "followed"]
MAX_PAGE = 60


@dataclass(frozen=True)
class SearchWord:
    """One searched word: as typed, its hashtag key, and what it also names. A word that names a
    colour or a category matches that colour (in stock) or that category, besides the word."""

    raw: str
    key: str
    category: str | None = None
    colour: str | None = None


@dataclass
class Filters:
    """What the reader narrowed the Marché to."""

    category: str | None = None
    type_code: str | None = None
    condition: str | None = None
    price_min: Decimal | None = None
    price_max: Decimal | None = None
    size: str | None = None
    colour: str | None = None
    in_stock: bool = False
    store: uuid.UUID | None = None
    store_type: str | None = None
    hashtag: str | None = None  # a shop hashtag key (hashtag_key)
    # Search words: a product must match every word.
    words: list[SearchWord] = field(default_factory=list)
    # Options of the stock grid, in stock: [("storage", "128")] (one cell with all of them).
    options: list[tuple[str, str]] = field(default_factory=list)
    # Lines of the sheet: [("brand", "Samsung")], the value compared without case.
    facts: list[tuple[str, str]] = field(default_factory=list)
    # Only what the store delivers to this governorate ("livré chez moi")...
    delivers_to: str | None = None
    # ...within this many days ("livraison en 48 h"); needs `delivers_to`.
    delivery_max_days: int | None = None

    def merged(self, other: "Filters") -> "Filters":
        """These filters, then what `other` adds (what `other` sets wins)."""
        out = Filters(**self.__dict__)
        for name, value in other.__dict__.items():
            if value not in (None, False, []):
                setattr(out, name, value)
        return out


FILTER_PAIRS_MAX = 6


def pairs_of(values: list[str] | None, what: str) -> list[tuple[str, str]]:
    """The `code:value` strings of a query (`option=storage:128`, `fact=brand:Samsung`) as pairs;
    `422 invalid_filter` for one without its two parts, or more than `FILTER_PAIRS_MAX`."""
    out: list[tuple[str, str]] = []
    for raw in values or []:
        code, sep, value = (raw or "").partition(":")
        code, value = code.strip().lower(), " ".join(value.split())
        if not sep or not code or not value:
            raise ValidationFailedError(
                f"a {what} filter is code:value, got {raw!r}", code="invalid_filter"
            )
        out.append((code, value))
    if len(out) > FILTER_PAIRS_MAX:
        raise ValidationFailedError(
            f"at most {FILTER_PAIRS_MAX} {what} filters", code="invalid_filter"
        )
    return out


async def check_filter_codes(session: AsyncSession, f: Filters) -> None:
    """The option axes and sheet lines asked for exist: `422 unknown_option`, `unknown_field`."""
    if f.options:
        known = set(await session.scalars(select(ProductOptionAxis.code)))
        for axis, _ in f.options:
            if axis not in known:
                raise ValidationFailedError(f"unknown option: {axis}", code="unknown_option")
    if f.facts:
        known = set(await session.scalars(select(ProductField.code)))
        for name, _ in f.facts:
            if name not in known:
                raise ValidationFailedError(f"unknown sheet line: {name}", code="unknown_field")


async def delivery_filters(
    session: AsyncSession, f: Filters, governorate: str | None, *, delivers: bool, fast: bool
) -> Filters:
    """`f` with "livré chez moi" (`delivers`) and "livraison en 48 h" (`fast`) for the reader's
    governorate: `422 governorate_required` without one."""
    if not (delivers or fast):
        return f
    if governorate is None:
        raise ValidationFailedError(
            "choose the governorate you are delivered to first", code="governorate_required"
        )
    f.delivers_to = governorate
    if fast:
        f.delivery_max_days = max(0, int(await get_setting(session, "market_fast_delivery_days")))
    return f


def delivers_clause(governorate: str, max_days: int | None = None):
    """SQL: the store delivers this product to the governorate (its fee plan serves it, the product
    does not leave it out) and, with `max_days`, within that many days. The rules of the store's
    delivery quote (`StoreDeliveryService.quote`), in SQL."""
    zone = StoreDeliveryZone
    here = and_(zone.profile_id == StoreDelivery.profile_id, zone.governorate_code == governorate)
    per_zone = StoreDelivery.fee_plan_code == "per_governorate"
    served = or_(
        StoreDelivery.fee_plan_code.in_(("flat", "flat_south")),
        and_(per_zone, exists().where(here, zone.served.is_(True))),
    )
    stores = select(StoreDelivery.profile_id).where(served)
    if max_days is not None:
        zone_days = select(zone.delay_days).where(here).scalar_subquery()
        delay = case(
            (per_zone, func.coalesce(zone_days, StoreDelivery.default_delay_days)),
            else_=StoreDelivery.default_delay_days,
        )
        stores = stores.where(delay <= max_days)
    left_out = literal(governorate) == func.any(Product.excluded_governorates)
    return and_(Product.profile_id.in_(stores), ~func.coalesce(left_out, False))


def fact_clause(name: str, value: str):
    """SQL: a line of the product's sheet is this field with this value (any case, spaces around
    left out)."""
    line = func.jsonb_array_elements(Product.facts).table_valued(column("value", JSONB)).alias()
    return (
        select(1)
        .select_from(line)
        .where(
            line.c.value["field"].astext == name,
            func.lower(func.btrim(line.c.value["value"].astext)) == value.lower(),
        )
        .exists()
    )


async def axes_of_kind(session: AsyncSession, kind: str) -> list[str]:
    return list(
        await session.scalars(select(ProductOptionAxis.code).where(ProductOptionAxis.kind == kind))
    )


async def filter_clauses(session: AsyncSession, f: Filters) -> list:
    """The SQL conditions of the filters (on top of `public_clause`)."""
    conds: list = []
    now = price_now()
    if f.category:
        conds.append(Product.category_code == f.category)
    if f.type_code:
        conds.append(Product.type_code == f.type_code)
    if f.condition:
        conds.append(Product.condition_code == f.condition)
    if f.price_min is not None:
        conds.append(now >= f.price_min)
    if f.price_max is not None:
        conds.append(now <= f.price_max)
    if f.store:
        conds.append(Product.profile_id == f.store)
    if f.store_type:
        conds.append(
            Product.profile_id.in_(
                select(StoreDetails.profile_id).where(StoreDetails.store_type_code == f.store_type)
            )
        )
    if f.hashtag:
        conds.append(has_hashtag(hashtag_key(f.hashtag)))
    colour_axes = await axes_of_kind(session, "colour") if any(w.colour for w in f.words) else []
    for word in f.words:
        conds.append(_word_clause(word, colour_axes))
    for name, value in f.facts:
        conds.append(fact_clause(name, value))
    if f.delivers_to:
        conds.append(delivers_clause(f.delivers_to, f.delivery_max_days))
    if f.size or f.colour or f.in_stock or f.options:
        cell = [ProductVariant.product_id == Product.id, ProductVariant.removed_at.is_(None)]
        cell.append(ProductVariant.stock > 0)
        for axis, value in f.options:
            cell.append(ProductVariant.options[axis].astext == value.lower())
        if f.size:
            axes = await axes_of_kind(session, "size")
            cell.append(or_(*[ProductVariant.options[a].astext == f.size for a in axes]))
        if f.colour:
            axes = await axes_of_kind(session, "colour")
            cell.append(or_(*[ProductVariant.options[a].astext == f.colour for a in axes]))
        conds.append(exists().where(and_(*cell)))
    return conds


def _word_clause(word: SearchWord, colour_axes: list[str]):
    """One searched word: a product carries it as a hashtag (the same key, exactly: "lin" never
    finds "lina"), or has it as a word of its name or description (also by its key, so "kattan"
    finds a description that says "lin"). A colour word also matches a colour in stock, a category
    word also matches that category."""
    parts = []
    if word.key:
        parts.append(has_hashtag(word.key))
        parts.append(Product.search.op("@@")(func.plainto_tsquery("simple", word.key)))
    if word.raw:
        parts.append(Product.search.op("@@")(func.plainto_tsquery("simple", word.raw)))
    if word.category:
        parts.append(Product.category_code == word.category)
    if word.colour and colour_axes:
        parts.append(
            exists().where(
                ProductVariant.product_id == Product.id,
                ProductVariant.removed_at.is_(None),
                ProductVariant.stock > 0,
                or_(*[ProductVariant.options[a].astext == word.colour for a in colour_axes]),
            )
        )
    return or_(*parts) if parts else Product.id.is_(None)


def order_for(sort: Sort):
    """(order columns for `paginate`, key of the last row for the cursor). Rows are
    `(Product, sort value)`; the id closes every order."""
    pub = func.coalesce(Product.published_at, Product.created_at)
    if sort == "price_asc":
        value = price_now()
        return [(value, False), (Product.id, False)], lambda r: [r[1], r[0].id], value
    if sort == "price_desc":
        value = price_now()
        return [(value, True), (Product.id, True)], lambda r: [r[1], r[0].id], value
    return [(pub, True), (Product.id, True)], lambda r: [r[1], r[0].id], pub


class MarketService:
    def __init__(
        self, session: AsyncSession, viewer: User | None, *, s3_public, bucket=None, redis=None
    ):
        self.s = session
        self.viewer = viewer
        self.s3_public = s3_public
        self.bucket = bucket
        self.redis = redis

    def cards(self, governorate: str | None) -> MarketCards:
        return MarketCards(
            self.s,
            self.viewer,
            s3_public=self.s3_public,
            bucket=self.bucket,
            redis=self.redis,
            governorate=governorate,
        )

    async def page_size(self, asked: int | None) -> int:
        if asked is not None:
            return max(1, min(asked, MAX_PAGE))
        return max(1, min(int(await get_setting(self.s, "market_page_size")), MAX_PAGE))

    async def products(
        self, f: Filters, sort: Sort, cursor: str | None, limit: int
    ) -> tuple[list[Product], str | None]:
        """One page of public products. `followed`: only the stores the reader follows (a signed-in
        reader: `401` otherwise), newest first."""
        order, key, value = order_for(sort)
        await check_filter_codes(self.s, f)
        conds = await filter_clauses(self.s, f)
        if sort == "followed":
            if self.viewer is None:
                raise AuthError("sign in to see the stores you follow")
            conds.append(
                Product.profile_id.in_(
                    select(StoreFollow.profile_id).where(StoreFollow.user_id == self.viewer.id)
                )
            )
        stmt = select(Product, value.label("sort_value")).where(public_clause(), *conds)
        rows, next_cursor = await paginate(
            self.s, stmt, order, cursor=cursor, limit=limit, key=key, scalars=False
        )
        return [r[0] for r in rows], next_cursor

    async def listing(
        self,
        f: Filters,
        *,
        sort: Sort = "newest",
        cursor: str | None = None,
        limit: int | None = None,
        governorate: str | None = None,
    ) -> tuple[list, str | None, str | None]:
        """(cards, next cursor, the governorate the totals are for)."""
        gov = await reader_governorate(self.s, self.viewer, governorate)
        products, next_cursor = await self.products(f, sort, cursor, await self.page_size(limit))
        return await self.cards(gov).cards(products), next_cursor, gov

    async def recent(self, governorate: str | None = None) -> tuple[list, str | None]:
        """Arrivés récemment: the newest products, `market_recent_count` of them (by date, never by
        rank)."""
        gov = await reader_governorate(self.s, self.viewer, governorate)
        count = int(await get_setting(self.s, "market_recent_count"))
        products, _ = await self.products(Filters(), "newest", None, max(1, min(count, MAX_PAGE)))
        return await self.cards(gov).cards(products), gov

    async def cards_for(self, products: Sequence[Product], governorate: str | None = None) -> list:
        """Cards of products already chosen (the reader's governorate from their preference)."""
        gov = await reader_governorate(self.s, self.viewer, governorate)
        return await self.cards(gov).cards(products)
