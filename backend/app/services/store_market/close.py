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
