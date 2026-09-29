"""AI router metrics for the dashboard (staff): per task, who answered (local model /
teacher / rules), the share handled locally, the external calls saved, and the local
model's agreement with the teacher — over a window (default 14 days) plus a daily
series for charts. Read from the rows router.run_task() writes (ai_feedback "ai_route"
and "teacher_label" with a `task`).

Public (the integration exposes them, e.g. GET /ai/admin/router?days=14):

    overview(session, days=14) -> RouterOverview
        everything below in one call: settings, totals, per task, daily series
    task_metrics(session, days=14, task=None) -> list[TaskMetrics]
        one row per task: the tasks of setting ai_task_risk (zeros included, ordered
        low -> medium -> high) + any other task seen in the window
    daily(session, days=14, task=None) -> list[DayPoint]
        oldest first, one point per day (days without calls are zeros); task=None = all

Per model (claim_type, accusation, help_intent): agreement with the teacher over time
and accuracy on gold labels (moderator decisions) are already on a2's dashboard
(dashboard.models() -> teacher.agreement / teacher.weekly / teacher.gold_accuracy). The
router's silver labels (teacher_label rows with `model`) feed those numbers too.

Days are Tunisian days (Africa/Tunis, UTC+1, no DST), like the admin charts.
"""

from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta, timezone
from datetime import time as dtime
from typing import Any

from sqlalchemy import func, literal_column, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.ai import AiFeedback
from app.services.ai.router import (
    RISKS,
    ROUTE_SIGNAL,
    TEACHER_SIGNAL,
    risk_map,
)
from app.services.settings import get_setting

TIMEZONE = "Africa/Tunis"  # same days as the admin charts (app.services.admin)
TUNIS = timezone(timedelta(hours=1), TIMEZONE)  # Windows has no tz database
MAX_DAYS = 90

_task_col = AiFeedback.detail["task"].astext
_engine_col = AiFeedback.detail["engine"].astext
_agree_col = AiFeedback.detail["agree"].astext
_teacher_called = AiFeedback.detail["teacher_called"].astext == "true"


@dataclass
class TaskMetrics:
    task: str  # "all" for the totals
    risk: str | None  # low | medium | high (None for the totals)
    calls: int = 0
    local: int = 0  # answered by the local model
    teacher: int = 0  # answered by the external AI
    rules: int = 0  # nobody: the caller's rules (+ a human on high-risk tasks)
    teacher_calls: int = 0  # external calls made (answers, samples, failed attempts)
    compared: int = 0  # items both answered with a comparable label
    agreed: int = 0
    # medium: the local answer is trusted now (a2's thresholds over its window)
    local_trusted: bool = False

    @property
    def local_share(self) -> float | None:
        return round(self.local / self.calls, 4) if self.calls else None

    @property
    def saved_calls(self) -> int:
        """Calls answered without asking the external AI."""
        return self.calls - self.teacher_calls

    @property
    def agreement(self) -> float | None:
        return round(self.agreed / self.compared, 4) if self.compared else None

    def as_dict(self) -> dict[str, Any]:
        return {
            "task": self.task,
            "risk": self.risk,
            "calls": self.calls,
            "engines": {"local": self.local, "teacher": self.teacher, "rules": self.rules},
            "local_share": self.local_share,
            "teacher_calls": self.teacher_calls,
            "saved_calls": self.saved_calls,
            "compared": self.compared,
            "agreed": self.agreed,
            "agreement": self.agreement,
            "local_trusted": self.local_trusted,
        }


@dataclass
class DayPoint:
    day: date
    calls: int = 0
    local: int = 0
    teacher: int = 0
    rules: int = 0
    teacher_calls: int = 0
    compared: int = 0
    agreed: int = 0

    @property
    def local_share(self) -> float | None:
        return round(self.local / self.calls, 4) if self.calls else None

    @property
    def agreement(self) -> float | None:
        return round(self.agreed / self.compared, 4) if self.compared else None

    def as_dict(self) -> dict[str, Any]:
        return {
            "day": self.day.isoformat(),
            "calls": self.calls,
            "local": self.local,
            "teacher": self.teacher,
            "rules": self.rules,
            "teacher_calls": self.teacher_calls,
            "local_share": self.local_share,
            "compared": self.compared,
            "agreed": self.agreed,
            "agreement": self.agreement,
        }


@dataclass
class RouterOverview:
    days: int
    since: datetime  # start of the first day (Tunis midnight)
    settings: dict[str, Any]  # the thresholds, so the dashboard can explain them
    totals: TaskMetrics
    tasks: list[TaskMetrics] = field(default_factory=list)
    daily: list[DayPoint] = field(default_factory=list)

    def as_dict(self) -> dict[str, Any]:
        return {
            "days": self.days,
            "since": self.since.isoformat(),
            "settings": self.settings,
            "totals": self.totals.as_dict(),
            "tasks": [t.as_dict() for t in self.tasks],
            "daily": [d.as_dict() for d in self.daily],
        }


def _window(days: int) -> tuple[int, date, datetime]:
    """(days clamped, first day, its Tunis midnight): `days` whole days incl. today."""
    days = min(max(int(days), 1), MAX_DAYS)
    first = datetime.now(TUNIS).date() - timedelta(days=days - 1)
    return days, first, datetime.combine(first, dtime.min, tzinfo=TUNIS)


def _day(col: Any) -> Any:
    return func.date(func.timezone(literal_column(f"'{TIMEZONE}'"), col))


async def task_metrics(
    session: AsyncSession, days: int = 14, task: str | None = None
) -> list[TaskMetrics]:
    """One row per task over the last `days` days (module doc)."""
    days, _, since = _window(days)
    risks = await risk_map(session)
    by_task: dict[str, TaskMetrics] = {
        t: TaskMetrics(t, r) for t, r in risks.items() if task is None or t == task
    }

    def row(name: str) -> TaskMetrics:
        if name not in by_task:
            by_task[name] = TaskMetrics(name, risks.get(name, "high"))
        return by_task[name]

    route_where = [AiFeedback.signal == ROUTE_SIGNAL, AiFeedback.created_at >= since]
    agree_where = [
        AiFeedback.signal == TEACHER_SIGNAL,
        _task_col.is_not(None),
        _agree_col.in_(("true", "false")),
        AiFeedback.created_at >= since,
    ]
    if task is not None:
        route_where.append(_task_col == task)
        agree_where.append(_task_col == task)

    for name, engine, n, called in (
        await session.execute(
            select(_task_col, _engine_col, func.count(), func.count().filter(_teacher_called))
            .where(*route_where)
            .group_by(_task_col, _engine_col)
        )
    ).all():
        if name is None:
            continue
        m = row(name)
        m.calls += n
        m.teacher_calls += called
        if engine in ("local", "teacher", "rules"):
            setattr(m, engine, getattr(m, engine) + n)

    for name, n, agreed in (
        await session.execute(
            select(_task_col, func.count(), func.count().filter(_agree_col == "true"))
            .where(*agree_where)
            .group_by(_task_col)
        )
    ).all():
        m = row(name)
        m.compared, m.agreed = n, agreed

    await _mark_trusted(session, [m for m in by_task.values() if m.risk == "medium"])
    order = {r: i for i, r in enumerate(RISKS)}
    return sorted(by_task.values(), key=lambda m: (order.get(m.risk or "high", 3), m.task))


async def _mark_trusted(session: AsyncSession, rows: list[TaskMetrics]) -> None:
    """Is the medium-risk gate open now (the same rule as router.local_trusted, minus the
    per-item confidence)? One query for all tasks."""
    if not rows:
        return
    window = int(await get_setting(session, "ai_teacher_window_days"))
    min_items = int(await get_setting(session, "ai_teacher_trust_min_items"))
    min_rate = float(await get_setting(session, "ai_teacher_trust_agreement"))
    since = datetime.now(UTC) - timedelta(days=window)
    stats = {
        name: (n, agreed)
        for name, n, agreed in (
            await session.execute(
                select(_task_col, func.count(), func.count().filter(_agree_col == "true"))
                .where(
                    AiFeedback.signal == TEACHER_SIGNAL,
                    _task_col.in_([m.task for m in rows]),
                    _agree_col.in_(("true", "false")),
                    AiFeedback.created_at >= since,
                )
                .group_by(_task_col)
            )
        ).all()
    }
    for m in rows:
        n, agreed = stats.get(m.task, (0, 0))
        m.local_trusted = n >= min_items and n > 0 and agreed / n >= min_rate


async def daily(session: AsyncSession, days: int = 14, task: str | None = None) -> list[DayPoint]:
    """One point per day, oldest first (module doc)."""
    days, first, since = _window(days)
    points = {first + timedelta(days=i): DayPoint(first + timedelta(days=i)) for i in range(days)}

    route_day = _day(AiFeedback.created_at)
    route_where = [AiFeedback.signal == ROUTE_SIGNAL, AiFeedback.created_at >= since]
    agree_where = [
        AiFeedback.signal == TEACHER_SIGNAL,
        _task_col.is_not(None),
        _agree_col.in_(("true", "false")),
        AiFeedback.created_at >= since,
    ]
    if task is not None:
        route_where.append(_task_col == task)
        agree_where.append(_task_col == task)

    for day, engine, n, called in (
        await session.execute(
            select(route_day, _engine_col, func.count(), func.count().filter(_teacher_called))
            .where(*route_where)
            .group_by(route_day, _engine_col)
        )
    ).all():
        p = points.get(day)
        if p is None:
            continue
        p.calls += n
        p.teacher_calls += called
        if engine in ("local", "teacher", "rules"):
            setattr(p, engine, getattr(p, engine) + n)

    for day, n, agreed in (
        await session.execute(
            select(route_day, func.count(), func.count().filter(_agree_col == "true"))
            .where(*agree_where)
            .group_by(route_day)
        )
    ).all():
        p = points.get(day)
        if p is not None:
            p.compared, p.agreed = n, agreed
    return [points[d] for d in sorted(points)]


async def overview(session: AsyncSession, days: int = 14) -> RouterOverview:
    """Settings, totals, per-task rows and the daily series of the last `days` days."""
    days, _, since = _window(days)
    tasks = await task_metrics(session, days)
    totals = TaskMetrics("all", None)
    for m in tasks:
        for f in ("calls", "local", "teacher", "rules", "teacher_calls", "compared", "agreed"):
            setattr(totals, f, getattr(totals, f) + getattr(m, f))
    settings = {
        key: await get_setting(session, key)
        for key in (
            "ai_teacher_sample_rate",
            "ai_teacher_trust_confidence",
            "ai_teacher_trust_agreement",
            "ai_teacher_trust_min_items",
            "ai_teacher_window_days",
            "ai_silver_label_weight",
        )
    }
    return RouterOverview(
        days=days,
        since=since,
        settings=settings,
        totals=totals,
        tasks=tasks,
        daily=await daily(session, days),
    )
