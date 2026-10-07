"""The Marché's list (CAT-6): published products of verified, open stores, newest first or by price,
filtered, in cursor pages (never endless: "Voir plus").

Sorts are neutral: newest, price low to high, price high to low. Nothing is paid, boosted or
"recommended", and a store's level plays no part in the order. The price is what the product costs
now (the promotion price while it lasts).

Filters (all optional, all combined): category, type, condition, price range, a size, a colour,
in stock, a store, the store's type, a hashtag. A size or a colour means "in stock in that size or
colour" (one cell of the stock grid with both when both are asked); `in_stock` means "any stock".
The reader's governorate only adds the delivery totals to the cards: it never hides a product (a
product the store does not deliver there says so on its card and can't be ordered).

Search (search.py) reuses these filters and adds the words.
"""

import uuid
from collections.abc import Sequence
from dataclasses import dataclass, field
from decimal import Decimal
from typing import Literal

from sqlalchemy import and_, exists, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.catalogue import Product, ProductOptionAxis, ProductVariant
from app.models.community import StoreFollow
from app.models.stores import StoreDetails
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

    def merged(self, other: "Filters") -> "Filters":
        """These filters, then what `other` adds (what `other` sets wins)."""
        out = Filters(**self.__dict__)
        for name, value in other.__dict__.items():
            if value not in (None, False, []):
                setattr(out, name, value)
        return out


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
    if f.size or f.colour or f.in_stock:
        cell = [ProductVariant.product_id == Product.id, ProductVariant.removed_at.is_(None)]
        cell.append(ProductVariant.stock > 0)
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
