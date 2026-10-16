"""'Rappeler demain' and 'Les remettre' (holes 2026-10-16; drawing `dashboard-desktop`, tab
Aujourd'hui): the owner puts off a task of her queue until tomorrow morning
(`store_task_snooze_hour`, Tunis time), then it comes back by itself; 'Les remettre' brings every
put-off task back at once.

Only the kinds of `store_task_snooze_kinds` can be put off (the ones with no hard deadline: a
question, a review to answer, low stock); an order to confirm or a dispute to answer never leaves
the queue. Only the owner's to-do list changes: the tiles still count everything, and nothing here
touches a fact, a dispute, a review or what the public sees. A snooze is a row
(`store_task_snoozes`) that is never deleted: 'Les remettre' fills `cleared_at`.
"""

import uuid
from datetime import UTC, datetime, time, timedelta

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.store_today_schemas import TaskSnoozeOut
from app.core.errors import NotFoundError, ValidationFailedError
from app.core.tz import TUNIS
from app.models.stores import StoreTaskSnooze
from app.models.users import User
from app.services.my_store import require_my_verified_store
from app.services.settings import get_setting


class TaskNotSnoozableError(ValidationFailedError):
    code = "task_not_snoozable"


def snooze_until(now: datetime, hour: int) -> datetime:
    """Tomorrow (Tunis day) at `hour`."""
    day = now.astimezone(TUNIS).date() + timedelta(days=1)
    return datetime.combine(day, time(hour), tzinfo=TUNIS)


async def snoozable_kinds(session: AsyncSession) -> set[str]:
    return {str(k) for k in (await get_setting(session, "store_task_snooze_kinds") or [])}


async def live_snoozes(
    session: AsyncSession, profile_id: uuid.UUID, now: datetime
) -> dict[str, datetime]:
    """The tasks put off right now: task key -> when it comes back (the latest snooze wins)."""
    rows = await session.execute(
        select(StoreTaskSnooze.task_key, StoreTaskSnooze.until).where(
            StoreTaskSnooze.profile_id == profile_id,
            StoreTaskSnooze.cleared_at.is_(None),
            StoreTaskSnooze.until > now,
        )
    )
    out: dict[str, datetime] = {}
    for key, until in rows:
        out[key] = max(until, out.get(key, until))
    return out


class TaskSnoozeService:
    def __init__(self, session: AsyncSession):
        self.s = session

    async def snooze(self, user: User, key: str, now: datetime | None = None) -> TaskSnoozeOut:
        """Puts the task off until tomorrow morning. `422 task_not_snoozable` (a kind with a
        deadline), `404 task_not_found` (not in the queue now). A task already put off answers its
        snooze again."""
        from app.services.store_today.today import TodayService  # today.py reads the snoozes

        ref = await require_my_verified_store(self.s, user)
        now = now or datetime.now(UTC)
        kind = key.split(":", 1)[0]
        if kind not in await snoozable_kinds(self.s):
            raise TaskNotSnoozableError("this task cannot wait until tomorrow")
        live = await live_snoozes(self.s, ref.profile.id, now)
        if key in live:
            return TaskSnoozeOut(key=key, until=live[key])
        today = await TodayService(self.s).get(user, now)
        if key not in {t.key for g in today.groups for t in g.tasks}:
            raise NotFoundError("no such task in the queue", code="task_not_found")
        hour = int(await get_setting(self.s, "store_task_snooze_hour"))
        until = snooze_until(now, hour).astimezone(UTC)
        self.s.add(
            StoreTaskSnooze(
                profile_id=ref.profile.id, task_key=key, until=until, created_by=user.id
            )
        )
        await self.s.flush()
        return TaskSnoozeOut(key=key, until=until)

    async def restore_all(self, user: User, now: datetime | None = None) -> int:
        """'Les remettre': every task put off comes back now. Returns how many."""
        ref = await require_my_verified_store(self.s, user)
        now = now or datetime.now(UTC)
        result = await self.s.execute(
            update(StoreTaskSnooze)
            .where(
                StoreTaskSnooze.profile_id == ref.profile.id,
                StoreTaskSnooze.cleared_at.is_(None),
                StoreTaskSnooze.until > now,
            )
            .values(cleared_at=now)
        )
        await self.s.flush()
        return int(result.rowcount or 0)  # type: ignore[attr-defined]
