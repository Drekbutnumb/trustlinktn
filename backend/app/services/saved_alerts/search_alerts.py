"""New-results alerts of the saved searches (SAV-3).

A saved search with its alert on (`alert_new`) tells her when it has new results: public products
that match its query and came online after her last look at it (`last_seen_at`, else the day she
saved it) and after the last alert of this search. So:
- **at most one alert per `saved_search_alert_hours`** (a day) for one search, and
- **never the same results twice**: a search she does not open is told once for what came since the
  last alert, not again every day for the same products.

The daily run (`daily.py`) goes over every live search of an active account, refreshes its
`last_count` (the results now), and writes one outbox row `saved.search_new {user_id, search_id,
new_results, at}` for each search that is due. That row is the memory of the last alert (its `at`).
The handler (`notify_search_new`) tells her `saved.search_new {search_id, new_results}` if the
search is still hers and still has its alert on.
"""

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.saved import SavedSearch
from app.models.system import OutboxJob
from app.models.users import User
from app.services.inbox import notify_user
from app.services.saved_alerts.searches import count_results, since_of
from app.services.settings import get_setting

KIND = "saved.search_new"
# The daily cron never runs at exactly the same second: a run a few minutes early still counts as
# a day later, or a search would be skipped every other day.
GRACE = timedelta(minutes=10)


async def last_alerts(session: AsyncSession, search_ids: list[uuid.UUID]) -> dict[str, datetime]:
    """search id -> when it was last alerted, from the rows already written."""
    rows = await session.scalars(
        select(OutboxJob.payload).where(
            OutboxJob.job_type == KIND,
            OutboxJob.payload["search_id"].astext.in_([str(i) for i in search_ids]),
        )
    )
    last: dict[str, datetime] = {}
    for payload in rows:
        at = datetime.fromisoformat(payload["at"])
        if payload["search_id"] not in last or at > last[payload["search_id"]]:
            last[payload["search_id"]] = at
    return last


async def run_search_alerts(session: AsyncSession, now: datetime | None = None) -> int:
    """Refreshes the counts of every live saved search and writes the alert rows that are due.
    Idempotent inside a window: a second run writes nothing new. How many rows were written."""
    now = now or datetime.now(UTC)
    hours = int(await get_setting(session, "saved_search_alert_hours"))
    rows = list(
        await session.scalars(
            select(SavedSearch)
            .join(User, User.id == SavedSearch.user_id)
            .where(SavedSearch.removed_at.is_(None), User.status == "active")
            .order_by(SavedSearch.created_at, SavedSearch.id)
            .with_for_update(of=SavedSearch, skip_locked=True)
        )
    )
    last = await last_alerts(session, [r.id for r in rows]) if rows else {}
    written = 0
    for row in rows:
        told_at = last.get(str(row.id))
        since = max(since_of(row), told_at) if told_at else since_of(row)
        total, fresh = await count_results(session, row.query, since)
        row.last_count = total
        if not row.alert_new or fresh == 0:
            continue
        if told_at is not None and now - told_at < timedelta(hours=hours) - GRACE:
            continue
        session.add(
            OutboxJob(
                job_type=KIND,
                payload={
                    "user_id": str(row.user_id),
                    "search_id": str(row.id),
                    "new_results": fresh,
                    "at": now.isoformat(),
                },
            )
        )
        written += 1
    await session.flush()
    return written


async def notify_search_new(
    session: AsyncSession, user_id: uuid.UUID, search_id: uuid.UUID, new_results: int
) -> bool:
    """The outbox row's handler: tells her, if the search is still hers with its alert on."""
    row = await session.scalar(
        select(SavedSearch)
        .join(User, User.id == SavedSearch.user_id)
        .where(
            SavedSearch.id == search_id,
            SavedSearch.user_id == user_id,
            SavedSearch.removed_at.is_(None),
            SavedSearch.alert_new.is_(True),
            User.status == "active",
        )
    )
    if row is None:
        return False
    await notify_user(
        session, user_id, KIND, {"search_id": str(search_id), "new_results": int(new_results)}
    )
    return True
