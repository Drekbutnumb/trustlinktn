"""What Analyse and Audience share: the period, the errors, the Tunis-time SQL, the small-cell rule.

- A period is the last `days` Tunis days up to and including today; the period before is the same
  number of days just before it (the "previous" series and the deltas read it).
- A cell that counts fewer than `audience_min_people` people is hidden (`under_five`): the number
  of people, and any count that would give it away, is left out.
- The longest period is 90 days and the one before it 90 more, so at most 180 days of product views
  are read as rows; `fold.py` keeps exactly that many (`product_views_keep_days`) and folds the
  older ones into daily totals.
"""

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta

from sqlalchemy import Date, cast, extract, func, literal_column
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ValidationFailedError
from app.core.tz import TIMEZONE, TUNIS, tunis_today
from app.services.settings import get_setting

CURRENCY = "TND"
DEFAULT_DAYS = 30


class InvalidPeriodError(ValidationFailedError):
    code = "invalid_period"


@dataclass(frozen=True)
class Period:
    """`days` Tunis days ending today: [start, end) and the period before it [prev_start, start)."""

    days: int
    start: datetime
    end: datetime
    prev_start: datetime

    def day_list(self) -> list[date]:
        first = self.start.astimezone(TUNIS).date()
        return [first + timedelta(days=i) for i in range(self.days)]


def period_of(days: int, today: date | None = None) -> Period:
    today = today or tunis_today()
    midnight = time.min
    start = datetime.combine(today - timedelta(days=days - 1), midnight, tzinfo=TUNIS)
    end = datetime.combine(today + timedelta(days=1), midnight, tzinfo=TUNIS)
    return Period(days=days, start=start, end=end, prev_start=start - timedelta(days=days))


async def resolve_period(session: AsyncSession, days: int | None) -> Period:
    """The period asked for (default 30 days); `422 invalid_period` for a length the setting
    `analysis_periods` does not offer."""
    asked = DEFAULT_DAYS if days is None else days
    offered = [int(d) for d in await get_setting(session, "analysis_periods")]
    if asked not in offered:
        exc = InvalidPeriodError(f"days must be one of {offered}")
        exc.extra = {"periods": offered}
        raise exc
    return period_of(asked)


def tunis_time(column):
    """SQL expression: a timestamp as Tunis wall-clock time (the zone is written into the
    statement, so a GROUP BY on a derived expression is the same expression as the SELECT's)."""
    return func.timezone(literal_column(f"'{TIMEZONE}'"), column)


def tunis_day(column):
    """SQL expression: the Tunis day (a date) of a timestamp."""
    return cast(tunis_time(column), Date)


def tunis_hour(column):
    """SQL expression: the Tunis hour (0-23) of a timestamp."""
    return extract("hour", tunis_time(column))


async def min_people(session: AsyncSession) -> int:
    return max(int(await get_setting(session, "audience_min_people")), 1)


def hidden(people: int, minimum: int) -> bool:
    """A cell of fewer than `minimum` people: its number is not shown."""
    return people < minimum


def change_pct(now: int, before: int) -> float | None:
    """How much `now` moved against `before`, in % with one decimal; None when `before` is 0 (no
    comparison to make)."""
    if before <= 0:
        return None
    return round((now - before) * 100.0 / before, 1)
