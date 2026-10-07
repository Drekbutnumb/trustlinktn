"""The store's products on its page (SPG-5): search inside the store, its categories, three orders
and the timeline by month.

Only what the Marché shows: published products of a store that is verified and open or paused (a
closed store shows none: `catalogue/visibility.py`). Cards
are the Marché's cards (`MarketCards`), so a price, a stock or a sold-out mark is the same
everywhere. Sorts are neutral: newest, price, or how many orders the store took (a count, never
paid, never "recommended").

Searching inside the store: every word must match the product's name (the start of a word too, so
the box filters as one types), the name or description as words, or a hashtag it carries (the same
key for every spelling: "kattan", "كتان" and "lin" are one hashtag).
"""

import uuid
from collections.abc import Iterable
from typing import Literal

from sqlalchemy import and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.store_page_schemas import (
    CategoryCountOut,
    MonthGroupOut,
    StoreProductsOut,
)
from app.core.errors import ValidationFailedError
from app.models.catalogue import Product
from app.models.commerce import Order, OrderLine
from app.models.stores import Category
from app.models.users import User
from app.services.catalogue.cards import KnownStore, MarketCards, reader_governorate
from app.services.catalogue.hashtags import hashtag_key
from app.services.catalogue.market import Filters, filter_clauses, order_for
from app.services.catalogue.visibility import has_hashtag, public_clause
from app.services.community.filters import PHONE_BLOCKED, find_phone_numbers
from app.services.community.present import paginate
from app.services.settings import get_setting
from app.services.store_page.common import code_name, tunis_month

Sort = Literal["new", "price_asc", "price_desc", "most_ordered"]
MAX_PAGE = 60
MAX_WORDS = 8
# An order counts as "ordered" once the store took it: confirmed, on its way or delivered.
TAKEN = ("confirmed", "shipped", "delivered")


def _escape(word: str) -> str:
    return word.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def word_clause(raw: str):
    """One searched word: a prefix of a word of the name, the word in the name or the description
    (as a word), or a hashtag the product carries (by key)."""
    parts = [
        Product.name.ilike(f"%{_escape(raw)}%", escape="\\"),
        Product.search.op("@@")(func.plainto_tsquery("simple", raw)),
    ]
    key = hashtag_key(raw)
    if key:
        parts.append(has_hashtag(key))
    return or_(*parts)


def words_of(q: str | None) -> list[str]:
    return [w for w in (q or "").split() if w][:MAX_WORDS]


def ordered_counts():
    """SQL: how many orders the store took of each product (a subquery: product_id, n)."""
    return (
        select(OrderLine.product_id, func.count(func.distinct(OrderLine.order_id)).label("n"))
        .join(Order, Order.id == OrderLine.order_id)
        .where(Order.status.in_(TAKEN))
        .group_by(OrderLine.product_id)
        .subquery()
    )


class StoreCatalogue:
    """The products of one store's page."""

    def __init__(
        self,
        session: AsyncSession,
        viewer: User | None,
        *,
        s3_public,
        bucket,
        redis=None,
        preview_profile_id: uuid.UUID | None = None,
    ):
        self.s = session
        self.viewer = viewer
        self.s3_public = s3_public
        self.bucket = bucket
        self.redis = redis
        # The one store still in preparation its owner looks at (C1): her published products show.
        self.preview_profile_id = preview_profile_id
        # What the page already read about its store (profile, details, tier): not read again.
        self.known_stores: dict[uuid.UUID, KnownStore] = {}

    def cards(self, governorate: str | None) -> MarketCards:
        return MarketCards(
            self.s,
            self.viewer,
            s3_public=self.s3_public,
            bucket=self.bucket,
            redis=self.redis,
            governorate=governorate,
            known_stores=self.known_stores,
        )

    # ---------- what the store shows ----------

    def base(self, profile_id: uuid.UUID) -> list:
        """The conditions of "a product of this store the Marché shows". For the owner's preview of
        a store in preparation: its published products, as they will show once it opens."""
        if profile_id == self.preview_profile_id:
            return [
                Product.status == "published",
                Product.removed_at.is_(None),
                Product.profile_id == profile_id,
            ]
        return [public_clause(), Product.profile_id == profile_id]

    async def count(self, profile_id: uuid.UUID) -> int:
        return (
            await self.s.scalar(
                select(func.count()).select_from(Product).where(*self.base(profile_id))
            )
            or 0
        )

    async def by_ids(self, profile_id: uuid.UUID, ids: list[uuid.UUID]) -> list[Product]:
        """These products when the store shows them, in the order asked."""
        if not ids:
            return []
        rows = {
            p.id: p
            for p in await self.s.scalars(
                select(Product).where(*self.base(profile_id), Product.id.in_(ids))
            )
        }
        return [rows[i] for i in ids if i in rows]

    async def public_by_ids(self, ids: Iterable[uuid.UUID]) -> list[Product]:
        """These products when the Marché shows them, whichever store (a post shares a product by
        this rule), in no particular order."""
        wanted = set(ids)
        if not wanted:
            return []
        return list(
            await self.s.scalars(select(Product).where(Product.id.in_(wanted), public_clause()))
        )

    async def newest(self, profile_id: uuid.UUID, limit: int) -> list[Product]:
        if limit <= 0:
            return []
        pub = func.coalesce(Product.published_at, Product.created_at)
        return list(
            await self.s.scalars(
                select(Product)
                .where(*self.base(profile_id))
                .order_by(pub.desc(), Product.id.desc())
                .limit(limit)
            )
        )

    async def most_ordered(self, profile_id: uuid.UUID, limit: int) -> list[Product]:
        """The products the store took the most orders of (at least one), then the newest."""
        if limit <= 0:
            return []
        ordered = ordered_counts()
        pub = func.coalesce(Product.published_at, Product.created_at)
        rows = await self.s.scalars(
            select(Product)
            .join(ordered, ordered.c.product_id == Product.id)
            .where(*self.base(profile_id))
            .order_by(ordered.c.n.desc(), pub.desc(), Product.id.desc())
            .limit(limit)
        )
        return list(rows)

    # ---------- the list ----------

    async def listing(
        self,
        profile_id: uuid.UUID,
        *,
        q: str | None = None,
        category: str | None = None,
        sort: Sort = "new",
        group: str | None = None,
        cursor: str | None = None,
        limit: int | None = None,
        governorate: str | None = None,
        price_min=None,
        price_max=None,
        in_stock: bool = False,
        hashtag: str | None = None,
    ) -> StoreProductsOut:
        if group not in (None, "month"):
            raise ValidationFailedError("group can only be month", code="invalid_group")
        if q and find_phone_numbers(q):
            raise ValidationFailedError(
                "a phone number is not searched here: check it with Vérifier", code=PHONE_BLOCKED
            )
        size = await self._size(limit)
        gov = await reader_governorate(self.s, self.viewer, governorate)
        # What the search and the filters leave, with and without the category (the facets).
        found = [*self.base(profile_id), *self._searched(q)]
        found += await filter_clauses(
            self.s,
            Filters(price_min=price_min, price_max=price_max, in_stock=in_stock, hashtag=hashtag),
        )
        shown = [*found, Product.category_code == category] if category else found

        products, next_cursor = await self._page(shown, sort, cursor, size)
        return StoreProductsOut(
            items=await self.cards(gov).cards(products),
            next_cursor=next_cursor,
            groups=await self._groups(shown) if group == "month" else None,
            categories=await self._categories(found),
        )

    def _searched(self, q: str | None) -> list:
        return [word_clause(w) for w in words_of(q)]

    async def _size(self, asked: int | None) -> int:
        if asked is not None:
            return max(1, min(asked, MAX_PAGE))
        return max(
            1, min(int(await get_setting(self.s, "store_page_products_page_size")), MAX_PAGE)
        )

    async def _page(
        self, conditions: list, sort: str, cursor: str | None, limit: int
    ) -> tuple[list[Product], str | None]:
        if sort == "most_ordered":
            ordered = ordered_counts()
            n = func.coalesce(ordered.c.n, 0)
            pub = func.coalesce(Product.published_at, Product.created_at)
            stmt = (
                select(Product, n.label("n"), pub.label("pub"))
                .outerjoin(ordered, ordered.c.product_id == Product.id)
                .where(*conditions)
            )
            order = [(n, True), (pub, True), (Product.id, True)]
            rows, next_cursor = await paginate(
                self.s,
                stmt,
                order,
                cursor=cursor,
                limit=limit,
                key=lambda r: [r[1], r[2], r[0].id],
                scalars=False,
            )
        elif sort in ("new", "price_asc", "price_desc"):
            order, key, value = order_for("newest" if sort == "new" else sort)
            stmt = select(Product, value.label("sort_value")).where(*conditions)
            rows, next_cursor = await paginate(
                self.s, stmt, order, cursor=cursor, limit=limit, key=key, scalars=False
            )
        else:
            raise ValidationFailedError(f"unknown sort: {sort}", code="invalid_sort")
        return [r[0] for r in rows], next_cursor

    async def _groups(self, conditions: list) -> list[MonthGroupOut]:
        """The timeline: how many products went online each month (Tunis), newest month first."""
        month = tunis_month(func.coalesce(Product.published_at, Product.created_at))
        rows = await self.s.execute(
            select(month, func.count())
            .where(and_(*conditions))
            .group_by(month)
            .order_by(month.desc())
        )
        return [MonthGroupOut(month=m, count=n) for m, n in rows]

    async def _categories(self, conditions: list) -> list[CategoryCountOut]:
        rows = (
            await self.s.execute(
                select(Product.category_code, func.count())
                .where(and_(*conditions))
                .group_by(Product.category_code)
            )
        ).all()
        if not rows:
            return []
        names = {
            c.code: c
            for c in await self.s.scalars(
                select(Category).where(Category.code.in_([r[0] for r in rows]))
            )
        }
        out = [
            CategoryCountOut(**code_name(names[code]).model_dump(), count=n)
            for code, n in rows
            if code in names
        ]
        return sorted(out, key=lambda c: (-c.count, c.code))
