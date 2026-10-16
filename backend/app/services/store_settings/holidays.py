"""'Congés prévus' (Ma boutique > Réglages > Ouverture; holes 2026-10-16): a date range of Tunis
days, both included. On the first day the store pauses itself (the same pause as the owner's switch:
the store and its products stay visible, nobody can add them to a basket or place a new order, the
orders already placed go on), and the day after the last one it reopens by itself.

What paused a store is kept (`store_details.pause_source`: `owner` or `holiday`), so the end of the
holidays only reopens a store the holidays paused: a store the owner paused herself stays paused.
The owner resuming during her holidays ends them (the dates are cleared); closing the store clears
them too. Every change writes a `store_detail_changes` row (`holidays`, `status`): history over
overwrite. A worker run (`run_holidays`, every 15 minutes) applies the days; saving or clearing
the dates applies them at once.
"""

import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Any

from sqlalchemy import and_, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.store_settings_schemas import StoreSettingsOut
from app.core.crypto import IdentifierCrypto
from app.core.errors import ValidationFailedError
from app.core.tz import TUNIS
from app.models.stores import StoreDetailChange, StoreDetails
from app.models.users import User
from app.services.my_store import require_my_verified_store
from app.services.settings import get_setting
from app.services.store_settings.common import PAUSED
from app.services.store_settings.view import details_for_update, present
from app.services.store_setup import StoreNotOpenError

OPEN = "open"
OWNER, HOLIDAY = "owner", "holiday"  # what paused a store (`store_details.pause_source`)


class HolidaysInvalidError(ValidationFailedError):
    code = "holidays_invalid"


def tunis_day(now: datetime) -> date:
    return now.astimezone(TUNIS).date()


def _range(details: StoreDetails) -> dict[str, str] | None:
    if details.holiday_from is None or details.holiday_until is None:
        return None
    return {
        "first_day": details.holiday_from.isoformat(),
        "last_day": details.holiday_until.isoformat(),
    }


def _log(
    session: AsyncSession, details: StoreDetails, by: uuid.UUID, field: str, old: Any, new: Any
):
    session.add(
        StoreDetailChange(
            profile_id=details.profile_id, changed_by=by, field=field, old_value=old, new_value=new
        )
    )


def _in_holidays(details: StoreDetails, today: date) -> bool:
    return (
        details.holiday_from is not None
        and details.holiday_until is not None
        and details.holiday_from <= today <= details.holiday_until
    )


def apply_holidays(
    session: AsyncSession, details: StoreDetails, today: date, by: uuid.UUID, now: datetime
) -> str | None:
    """Pauses an open store inside its holidays, reopens a store its holidays paused once they are
    over (or moved), clears dates that are over. Returns `paused`, `reopened` or None."""
    inside = _in_holidays(details, today)
    if inside and details.status == OPEN:
        details.status, details.paused_at, details.pause_source = PAUSED, now, HOLIDAY
        _log(session, details, by, "status", OPEN, PAUSED)
        return "paused"
    if not inside and details.status == PAUSED and details.pause_source == HOLIDAY:
        details.status, details.paused_at, details.pause_source = OPEN, None, None
        _log(session, details, by, "status", PAUSED, OPEN)
        if details.holiday_until is not None and details.holiday_until < today:
            _log(session, details, by, "holidays", _range(details), None)
            details.holiday_from = details.holiday_until = None
        return "reopened"
    if details.holiday_until is not None and details.holiday_until < today:
        _log(session, details, by, "holidays", _range(details), None)
        details.holiday_from = details.holiday_until = None
    return None


class StoreHolidayService:
    def __init__(self, session: AsyncSession, crypto: IdentifierCrypto):
        self.s = session
        self.crypto = crypto

    async def plan(
        self, user: User, first_day: date, last_day: date, now: datetime | None = None
    ) -> StoreSettingsOut:
        """Saves the holidays and applies them at once (a range that holds today pauses an open
        store now). `409 store_not_open` (a store in preparation or closed), `422
        holidays_invalid` (the last day before the first, a range over, too long, or a first day
        in the past that is not the one already planned)."""
        ref = await require_my_verified_store(self.s, user)
        now = now or datetime.now(UTC)
        today = tunis_day(now)
        details = await details_for_update(self.s, ref.profile.id, user)
        if details is None or details.status not in (OPEN, PAUSED):
            raise StoreNotOpenError("only an open or paused store plans holidays")
        longest = int(await get_setting(self.s, "store_holiday_max_days"))
        started = details.holiday_from is not None and first_day == details.holiday_from
        if (
            last_day < first_day
            or last_day < today
            or (first_day < today and not started)
            or (last_day - first_day) + timedelta(days=1) > timedelta(days=longest)
        ):
            exc = HolidaysInvalidError(
                f"holidays run from today or later, the last day after the first, {longest} days "
                "at most"
            )
            exc.extra = {"max_days": longest}
            raise exc
        old = _range(details)
        details.holiday_from, details.holiday_until = first_day, last_day
        if _range(details) != old:
            _log(self.s, details, user.id, "holidays", old, _range(details))
        apply_holidays(self.s, details, today, user.id, now)
        await self.s.flush()
        return await present(self.s, self.crypto, ref)

    async def cancel(self, user: User, now: datetime | None = None) -> StoreSettingsOut:
        """No holidays any more; a store they paused reopens now."""
        ref = await require_my_verified_store(self.s, user)
        now = now or datetime.now(UTC)
        details = await details_for_update(self.s, ref.profile.id, user)
        if details is not None and details.holiday_from is not None:
            _log(self.s, details, user.id, "holidays", _range(details), None)
            details.holiday_from = details.holiday_until = None
            apply_holidays(self.s, details, tunis_day(now), user.id, now)
            await self.s.flush()
        return await present(self.s, self.crypto, ref)


async def run_holidays(session: AsyncSession, now: datetime | None = None) -> tuple[int, int]:
    """The worker's run: pauses the open stores whose holidays hold today, reopens the ones their
    holidays paused once these are over, clears dates that are over. Returns (paused, reopened);
    the caller commits."""
    now = now or datetime.now(UTC)
    today = tunis_day(now)
    rows = await session.scalars(
        select(StoreDetails)
        .where(
            or_(
                and_(
                    StoreDetails.status == OPEN,
                    StoreDetails.holiday_from <= today,
                    StoreDetails.holiday_until >= today,
                ),
                and_(StoreDetails.status == PAUSED, StoreDetails.pause_source == HOLIDAY),
                StoreDetails.holiday_until < today,
            )
        )
        .with_for_update(skip_locked=True)
    )
    paused = reopened = 0
    for details in list(rows):
        done = apply_holidays(session, details, today, details.owner_user_id, now)
        paused += done == "paused"
        reopened += done == "reopened"
    await session.flush()
    return paused, reopened
