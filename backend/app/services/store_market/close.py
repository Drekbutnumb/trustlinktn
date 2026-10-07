"""Close products (DSH-6): the products of other stores a buyer could put next to mine.

A close product is a published product of another verified and **open** store, in the same category
as mine, whose name looks like mine: the words they have in common over all the words they use
(`common.similarity`, a plural or a small spelling slip counts as the same word) reach
`close_products_min_similarity` (0.5). At most `close_products_max` (8) per product of mine, the
closest first, then the cheapest. Prices are what the products cost now (a promotion price while
it lasts). Only public facts of other stores are read: their name, their public product, its price;
the Marché's sorting is never touched.
"""

import uuid
from collections import defaultdict
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.models.catalogue import Product
from app.models.stores import StoreDetails
from app.services.catalogue.cards import money
from app.services.catalogue.visibility import price_now, public_clause
from app.services.settings import get_setting
from app.services.store_market.common import int_setting, name_words, similarity


@dataclass(frozen=True)
class Candidate:
    """A product of another open store that could be close to mine."""

    product_id: uuid.UUID
    name: str
    words: list[str]
    category_code: str
    profile_id: uuid.UUID
    price: Decimal
    store_name: str
    store_slug: str | None


@dataclass(frozen=True)
class CloseProduct:
    product_id: uuid.UUID
    name: str
    store_name: str
    store_slug: str | None
    price: Decimal
    similarity: float


async def load_candidates(
    session: AsyncSession,
    categories: Iterable[str],
    *,
    exclude_profile: uuid.UUID | None = None,
    product_ids: Sequence[uuid.UUID] | None = None,
) -> list[Candidate]:
    """The Marché's products (published, verified and **open** store, with a price) in these
    categories, other than the store's own: the first `close_products_scan` of them. `product_ids`
    narrows to those products (one price event)."""
    cats = set(categories)
    if not cats:
        return []
    details = aliased(StoreDetails)
    stmt = (
        select(
            Product.id,
            Product.name,
            Product.category_code,
            Product.profile_id,
            price_now(),
            details.name,
            details.slug,
        )
        .join(details, details.profile_id == Product.profile_id)
        .where(
            public_clause(),
            details.status == "open",
            Product.category_code.in_(cats),
            Product.price.is_not(None),
        )
        .order_by(Product.id)
        .limit(await int_setting(session, "close_products_scan"))
    )
    if exclude_profile is not None:
        stmt = stmt.where(Product.profile_id != exclude_profile)
    if product_ids is not None:
        stmt = stmt.where(Product.id.in_(list(product_ids)))
    rows = await session.execute(stmt)
    return [
        Candidate(pid, name, name_words(name), cat, profile, money(price), store or "", slug)
        for pid, name, cat, profile, price, store, slug in rows
    ]


async def find_close(
    session: AsyncSession, profile_id: uuid.UUID, mine: Sequence[Product]
) -> dict[uuid.UUID, list[CloseProduct]]:
    """For each product of mine, its close products: the closest first, then the cheapest, at most
    `close_products_max`. A product with none has an empty list."""
    out: dict[uuid.UUID, list[CloseProduct]] = {p.id: [] for p in mine}
    if not mine:
        return out
    min_similarity = float(await get_setting(session, "close_products_min_similarity"))
    cap = max(await int_setting(session, "close_products_max"), 0)
    by_category: dict[str, list[Candidate]] = defaultdict(list)
    for c in await load_candidates(
        session, {p.category_code for p in mine}, exclude_profile=profile_id
    ):
        by_category[c.category_code].append(c)
    for product in mine:
        words = name_words(product.name)
        scored = [
            (score, c)
            for c in by_category.get(product.category_code, [])
            if (score := similarity(words, c.words)) >= min_similarity
        ]
        scored.sort(key=lambda r: (-r[0], r[1].price, str(r[1].product_id)))
        out[product.id] = [
            CloseProduct(c.product_id, c.name, c.store_name, c.store_slug, c.price, score)
            for score, c in scored[:cap]
        ]
    return out
