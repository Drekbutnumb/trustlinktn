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
    asked = DEFAULT_DAYS if days is None else days
    offered = [int(d) for d in await get_setting(session, "analysis_periods")]
    if asked not in offered:
        exc = InvalidPeriodError(f"days must be one of {offered}")
        exc.extra = {"periods": offered}
        raise exc
    return period_of(asked)


def tunis_time(column):
    return func.timezone(literal_column(f"'{TIMEZONE}'"), column)


def tunis_day(column):
    return cast(tunis_time(column), Date)


def tunis_hour(column):
    return extract("hour", tunis_time(column))


async def min_people(session: AsyncSession) -> int:
    return max(int(await get_setting(session, "audience_min_people")), 1)


def hidden(people: int, minimum: int) -> bool:
    return people < minimum


def change_pct(now: int, before: int) -> float | None:
    if before <= 0:
        return None
    return round((now - before) * 100.0 / before, 1)
