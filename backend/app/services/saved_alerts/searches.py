import uuid
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.saved_alerts_schemas import (
    MySavedSearchesOut,
    MySavedSearchIn,
    MySavedSearchOut,
    MySavedSearchPatchIn,
    MySavedSearchQueryIn,
    MySavedSearchQueryOut,
)
from app.core.errors import NotFoundError, ValidationFailedError
from app.models.catalogue import Product
from app.models.saved import SavedSearch
from app.models.stores import Category
from app.models.users import User
from app.services.catalogue.cards import money, reader_governorate
from app.services.catalogue.market import Filters, check_filter_codes, filter_clauses, pairs_of
from app.services.catalogue.search import search_filters
from app.services.catalogue.visibility import public_clause
from app.services.claims import ConflictError
from app.services.community.filters import PHONE_BLOCKED, find_phone_numbers
from app.services.settings import get_setting

NAME_MAX = 60


def published_on():
    return func.coalesce(Product.published_at, Product.created_at)


def _price(value: Decimal | None) -> str | None:
    m = money(value)
    return None if m is None else str(m)


def _decimal(value: Any) -> Decimal | None:
    return money(value) if value is not None else None


async def clean_query(session: AsyncSession, body: MySavedSearchQueryIn) -> dict[str, Any]:
    q = " ".join((body.q or "").split()) or None
    if q is not None and find_phone_numbers(q):
        raise ValidationFailedError(
            "a phone number is not searched here: check it with Vérifier", code=PHONE_BLOCKED
        )
    category = (body.category or "").strip().lower() or None
    if category is not None:
        row = await session.get(Category, category)
        if row is None or not row.active or row.forbidden:
            raise ValidationFailedError(f"unknown category: {category}", code="unknown_category")
    governorate = await reader_governorate(session, None, body.governorate)
    low, high = _decimal(body.price_min), _decimal(body.price_max)
    if low is not None and high is not None and low > high:
        raise ValidationFailedError(
            "the lowest price is above the highest", code="invalid_price_range"
        )
    more = await _more_filters(session, body)
    if q is None and category is None and low is None and high is None and not more:
        raise ValidationFailedError(
            "a saved search needs words, a category or a price", code="search_empty"
        )
    return {
        "q": q,
        "category": category,
        "governorate": governorate,
        "price_min": _price(low),
        "price_max": _price(high),
        "sort": body.sort,
        **more,
    }


_CODES = ("condition", "type", "size", "colour", "store_type")


async def _more_filters(session: AsyncSession, body: MySavedSearchQueryIn) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for name in _CODES:
        value = (getattr(body, name) or "").strip().lower()
        if value:
            out[name] = value
    if body.in_stock:
        out["in_stock"] = True
    options, facts = pairs_of(body.option, "option"), pairs_of(body.fact, "sheet")
    await check_filter_codes(session, Filters(options=options, facts=facts))
    if options:
        out["option"] = sorted(f"{a}:{v}" for a, v in options)
    if facts:
        out["fact"] = sorted(f"{a}:{v}" for a, v in facts)
    return out


async def query_filters(session: AsyncSession, query: dict[str, Any]) -> Filters:
    extra = Filters(
        category=query.get("category"),
        price_min=_decimal(query.get("price_min")),
        price_max=_decimal(query.get("price_max")),
        condition=query.get("condition"),
        type_code=query.get("type"),
        size=query.get("size"),
        colour=query.get("colour"),
        store_type=query.get("store_type"),
        in_stock=bool(query.get("in_stock")),
        options=pairs_of(query.get("option"), "option"),
        facts=pairs_of(query.get("fact"), "sheet"),
    )
    return (await search_filters(session, query.get("q") or "", extra))[1]


async def count_results(
    session: AsyncSession, query: dict[str, Any], since: datetime | None = None
) -> tuple[int, int]:
    filters = await query_filters(session, query)
    fresh = published_on() > since if since is not None else Product.id.is_(None)
    row = (
        await session.execute(
            select(func.count(Product.id), func.count(Product.id).filter(fresh)).where(
                public_clause(), *await filter_clauses(session, filters)
            )
        )
    ).one()
    return int(row[0]), int(row[1])


def derived_name(query: dict[str, Any]) -> str | None:
    text = query.get("q") or query.get("category")
    return text[:NAME_MAX] if text else None


def _clean_name(name: str | None, query: dict[str, Any]) -> str | None:
    given = " ".join((name or "").split())[:NAME_MAX]
    return given or derived_name(query)


def since_of(row: SavedSearch) -> datetime:
    return row.last_seen_at or row.created_at


def query_out(query: dict[str, Any]) -> MySavedSearchQueryOut:
    return MySavedSearchQueryOut(
        q=query.get("q"),
        category=query.get("category"),
        governorate=query.get("governorate"),
        price_min=_decimal(query.get("price_min")),
        price_max=_decimal(query.get("price_max")),
        sort=query.get("sort") or "newest",
        condition=query.get("condition"),
        type=query.get("type"),
        size=query.get("size"),
        colour=query.get("colour"),
        store_type=query.get("store_type"),
        in_stock=bool(query.get("in_stock")),
        option=list(query.get("option") or []),
        fact=list(query.get("fact") or []),
    )


class SavedSearchService:
    def __init__(self, session: AsyncSession):
        self.s = session

    async def _live(self, user: User) -> list[SavedSearch]:
        return list(
            await self.s.scalars(
                select(SavedSearch)
                .where(SavedSearch.user_id == user.id, SavedSearch.removed_at.is_(None))
                .order_by(SavedSearch.created_at.desc(), SavedSearch.id.desc())
            )
        )

    async def _mine(self, user: User, search_id: uuid.UUID) -> SavedSearch:
        row = await self.s.scalar(
            select(SavedSearch).where(
                SavedSearch.id == search_id,
                SavedSearch.user_id == user.id,
                SavedSearch.removed_at.is_(None),
            )
        )
        if row is None:
            raise NotFoundError("saved search not found", code="search_not_found")
        return row

    async def _out(self, row: SavedSearch) -> MySavedSearchOut:
        total, fresh = await count_results(self.s, row.query, since_of(row))
        if row.last_count != total:
            row.last_count = total
        return MySavedSearchOut(
            id=row.id,
            name=row.name,
            query=query_out(row.query),
            alert_new=row.alert_new,
            note=row.note,
            last_count=total,
            new_results=fresh,
            last_seen_at=row.last_seen_at,
            created_at=row.created_at,
        )

    async def list_mine(self, user: User) -> MySavedSearchesOut:
        items = [await self._out(row) for row in await self._live(user)]
        await self.s.flush()
        return MySavedSearchesOut(
            items=items, limit=int(await get_setting(self.s, "saved_searches_max"))
        )

    async def create(self, user: User, body: MySavedSearchIn) -> MySavedSearchOut:
        query = await clean_query(self.s, body.query)
        live = await self._live(user)
        limit = int(await get_setting(self.s, "saved_searches_max"))
        if len(live) >= limit:
            raise ConflictError(
                f"you already keep {limit} saved searches", code="too_many_searches"
            )
        if any(row.query == query for row in live):
            raise ConflictError("this search is already saved", code="search_already_saved")
        total, _ = await count_results(self.s, query)
        row = SavedSearch(
            user_id=user.id,
            name=_clean_name(body.name, query),
            query=query,
            alert_new=body.alert_new,
            last_seen_at=datetime.now(UTC),
            last_count=total,
        )
        self.s.add(row)
        await self.s.flush()
        return await self._out(row)

    async def update(
        self, user: User, search_id: uuid.UUID, body: MySavedSearchPatchIn
    ) -> MySavedSearchOut:
        row = await self._mine(user, search_id)
        sent = body.model_fields_set
        if "name" in sent:
            row.name = _clean_name(body.name, row.query)
        if "alert_new" in sent and body.alert_new is not None:
            row.alert_new = body.alert_new
        if "note" in sent:
            row.note = " ".join((body.note or "").split()) or None
        await self.s.flush()
        return await self._out(row)

    async def delete(self, user: User, search_id: uuid.UUID) -> None:
        row = await self._mine(user, search_id)
        row.removed_at = datetime.now(UTC)
        await self.s.flush()

    async def mark_seen(self, user: User, search_ids: list[uuid.UUID] | None = None) -> int:
        now = datetime.now(UTC)
        moved = 0
        for row in await self._live(user):
            if search_ids is None or row.id in search_ids:
                row.last_seen_at = now
                moved += 1
        await self.s.flush()
        return moved
