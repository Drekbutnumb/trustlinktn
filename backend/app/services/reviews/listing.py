import uuid
from collections.abc import Sequence
from typing import Any

from sqlalchemy import Select, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.review_schemas import ReviewCountsOut
from app.core.errors import ValidationFailedError
from app.models.commerce import StoreRating
from app.services.community.present import paginate
from app.services.reviews.shape import has_shown_photo_sql


def published(profile_ids: Sequence[uuid.UUID]) -> tuple[Any, ...]:
    return (StoreRating.profile_id.in_(profile_ids), StoreRating.status == "published")


def filter_clause(name: str) -> Any | None:
    if name == "all":
        return None
    if name == "photos":
        return has_shown_photo_sql()
    if name == "not_as_described":
        return StoreRating.as_described.is_(False)
    raise ValidationFailedError(f"unknown filter: {name}", code="invalid_filter")


async def counts(session: AsyncSession, profile_ids: Sequence[uuid.UUID]) -> ReviewCountsOut:
    row = (
        await session.execute(
            select(
                func.count(),
                func.count().filter(has_shown_photo_sql()),
                func.count().filter(StoreRating.as_described.is_(False)),
            ).where(*published(profile_ids))
        )
    ).one()
    return ReviewCountsOut(all=row[0], photos=row[1], not_as_described=row[2])


async def page(
    session: AsyncSession,
    stmt: Select,
    profile_ids: Sequence[uuid.UUID],
    *,
    filter_name: str,
    sort: str,
    cursor: str | None,
    size: int,
) -> tuple[list[Any], str | None]:
    stmt = stmt.where(*published(profile_ids))
    clause = filter_clause(filter_name)
    if clause is not None:
        stmt = stmt.where(clause)
    order: list[tuple[Any, bool]] = [(StoreRating.created_at, True), (StoreRating.id, True)]
    if sort == "useful":
        order = [(StoreRating.useful_count, True), *order]
    elif sort != "newest":
        raise ValidationFailedError(f"unknown sort: {sort}", code="invalid_sort")

    def key(row: Any) -> list[Any]:
        r = row[0]
        values = [r.created_at, r.id]
        return [r.useful_count, *values] if sort == "useful" else values

    return await paginate(session, stmt, order, cursor=cursor, limit=size, key=key, scalars=False)
