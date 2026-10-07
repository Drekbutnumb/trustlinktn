"""DSH-6, "La demande": what buyers look for, in numbers.

- `searches`: the words typed in the Marché's search during the last `demand_days` (30) days, the
  most typed first; a search shows only when it was typed at least `demand_min_searches` (3) times,
  so one person's odd words never show. No account, no device is behind a search.
- `empty`: the same, for searches that found no product ("cherché, mais introuvable").
- `sold_out`: my own sold-out cells that readers wait for (the alert "me prévenir quand il
  revient"): how many wait, never who.
- `saves`: saves per category over the last `demand_saves_days` (7) days, for the categories I sell
  in; a category where fewer than `demand_min_stores` (3) stores sell is left out, so nobody's own
  count can be read out of it.
"""

from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.store_market_schemas import (
    CategorySavesOut,
    DemandOut,
    SearchCountOut,
    SoldOutWaitingOut,
)
from app.models.catalogue import MarketSearch, Product, ProductVariant
from app.models.community import Reaction
from app.models.stores import Category
from app.services.catalogue.alerts import matches
from app.services.catalogue.visibility import public_clause
from app.services.my_store import MyStoreRef
from app.services.store_market.common import int_setting, waiting_options
from app.services.store_page.common import code_name


async def search_counts(
    session: AsyncSession, *, empty: bool, since: datetime, minimum: int, limit: int
) -> list[SearchCountOut]:
    """The searches since then typed at least `minimum` times (`empty`: only those that found
    nothing), the most typed first."""
    n = func.count()
    stmt = (
        select(MarketSearch.q, n)
        .where(MarketSearch.created_at >= since)
        .group_by(MarketSearch.q)
        .having(n >= minimum)
        .order_by(n.desc(), MarketSearch.q)
        .limit(limit)
    )
    if empty:
        stmt = stmt.where(MarketSearch.results == 0)
    return [SearchCountOut(q=q, n=int(count)) for q, count in await session.execute(stmt)]


async def sold_out_waiting(
    session: AsyncSession, ref: MyStoreRef, limit: int
) -> list[SoldOutWaitingOut]:
    """My published products' sold-out cells with at least one reader waiting."""
    cells = (
        await session.execute(
            select(Product.id, Product.name, ProductVariant.options)
            .join(ProductVariant, ProductVariant.product_id == Product.id)
            .where(
                Product.profile_id == ref.profile.id,
                Product.status == "published",
                Product.removed_at.is_(None),
                ProductVariant.removed_at.is_(None),
                ProductVariant.stock == 0,
            )
        )
    ).all()
    if not cells:
        return []
    waiting = await waiting_options(session, {c[0] for c in cells})
    rows = []
    for product_id, name, options in cells:
        n = sum(1 for wanted in waiting.get(product_id, []) if matches(wanted, options))
        if n:
            rows.append(
                SoldOutWaitingOut(
                    product_id=product_id, name=name, options=dict(options), waiting=n
                )
            )
    rows.sort(key=lambda r: (-r.waiting, r.name.casefold(), sorted(r.options.items())))
    return rows[:limit]


async def saves_by_category(
    session: AsyncSession, ref: MyStoreRef, *, days: int, min_stores: int, limit: int
) -> list[CategorySavesOut]:
    """Saves of the Marché's products per category, for the categories I sell in."""
    mine = set(
        await session.scalars(
            select(Product.category_code)
            .where(
                Product.profile_id == ref.profile.id,
                Product.status == "published",
                Product.removed_at.is_(None),
            )
            .distinct()
        )
    )
    if not mine:
        return []
    stores = dict(
        (
            await session.execute(
                select(Product.category_code, func.count(func.distinct(Product.profile_id)))
                .where(public_clause(), Product.category_code.in_(mine))
                .group_by(Product.category_code)
            )
        ).all()
    )
    open_categories = {c for c, n in stores.items() if n >= min_stores}
    if not open_categories:
        return []
    since = datetime.now(UTC) - timedelta(days=days)
    saves = func.count(Reaction.id)
    rows = (
        await session.execute(
            select(Product.category_code, saves)
            .join(Reaction, Reaction.target_id == Product.id)
            .where(
                Reaction.target_type == "product",
                Reaction.kind == "save",
                Reaction.created_at >= since,
                public_clause(),
                Product.category_code.in_(open_categories),
            )
            .group_by(Product.category_code)
            .order_by(saves.desc(), Product.category_code)
            .limit(limit)
        )
    ).all()
    names = {c.code: c for c in await session.scalars(select(Category))}
    return [
        CategorySavesOut(category=code_name(names[code]), n=int(n))
        for code, n in rows
        if code in names
    ]


async def demand(session: AsyncSession, ref: MyStoreRef) -> DemandOut:
    days = await int_setting(session, "demand_days")
    minimum = await int_setting(session, "demand_min_searches")
    limit = await int_setting(session, "demand_rows_max")
    since = datetime.now(UTC) - timedelta(days=days)
    return DemandOut(
        searches=await search_counts(
            session, empty=False, since=since, minimum=minimum, limit=limit
        ),
        empty=await search_counts(session, empty=True, since=since, minimum=minimum, limit=limit),
        sold_out=await sold_out_waiting(session, ref, limit),
        saves=await saves_by_category(
            session,
            ref,
            days=await int_setting(session, "demand_saves_days"),
            min_stores=await int_setting(session, "demand_min_stores"),
            limit=limit,
        ),
    )
