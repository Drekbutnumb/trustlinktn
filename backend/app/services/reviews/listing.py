"""A store's reviews as the Avis tab draws them (build map REV-1, section 9c part I): the filter
chips (all / with photos / not as described), the sort (newest, or "les plus utiles"), keyset
paging and the count of each chip. The store page and Réputation › Avis both read through here, so
the two tabs never disagree.

- filters: `photos` = at least one photo a moderator checked (a waiting or hidden photo is not
  public, so it does not count); `not_as_described` = the buyer said "pas comme annoncé" (an older
  four-criteria row has no such answer, so it is never here);
- sorts: `newest`, or `useful` = "utile" votes first, then newest. A vote that arrives between two
  pages can move a row: the order is stable for readers who do not wait for it;
- the counts say how many reviews each chip holds, whatever chip is on.

Hard rules: only published reviews; "utile" only orders the list, it never touches tiers, facts or
ratings.
"""

import uuid
from collections.abc import Sequence
from typing import Any, Literal

from sqlalchemy import Select, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.review_schemas import ReviewCountsOut
from app.core.errors import ValidationFailedError
from app.models.commerce import StoreRating
from app.services.community.present import paginate
from app.services.reviews.shape import has_shown_photo_sql

ReviewFilter = Literal["all", "photos", "not_as_described"]
ReviewSort = Literal["newest", "useful"]


def published(profile_ids: Sequence[uuid.UUID]) -> tuple[Any, ...]:
    """The reviews of these store profiles that are shown (not pending, not refused)."""
    return (StoreRating.profile_id.in_(profile_ids), StoreRating.status == "published")


def filter_clause(name: str) -> Any | None:
    """SQL for one filter chip; None for `all`."""
    if name == "all":
        return None
    if name == "photos":
        return has_shown_photo_sql()
    if name == "not_as_described":
        return StoreRating.as_described.is_(False)
    raise ValidationFailedError(f"unknown filter: {name}", code="invalid_filter")


async def counts(session: AsyncSession, profile_ids: Sequence[uuid.UUID]) -> ReviewCountsOut:
    """How many published reviews each filter holds."""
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
    """One page of `stmt`: a select whose first column is the `StoreRating` (and any joins the
    caller needs). Adds the published rule, the filter, the sort and the cursor; rows come back
    as they were selected, with the `next_cursor` (null on the last page). A cursor from the other
    sort is `422 invalid_cursor`."""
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
