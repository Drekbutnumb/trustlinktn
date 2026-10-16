"""The notices "your store's verification ends soon" and "it ended" (`store.verification_ending`,
`store.verification_lapsed`).

A store verified by a code on its page elsewhere keeps that status `ownership_valid_days` (90);
then it has a buyer's rights only until the owner verifies it again (services/ownership.py: a new
check of the same store extends the same period). A store born here never ends (`native`) and is
never told.

An hourly check writes the outbox row `store.verification_notice` of a period whose end comes
within `ownership_ending_notice_days` (stage `ending`) or came less than
`ownership_lapsed_notice_hours` ago (stage `lapsed`), once per period, end date and stage (the rows
are the memory). The row's handler checks the period again (verified again meanwhile: the end date
moved, nobody is told) and tells the owner; the notice opens the new-store page (/setup).
"""

import math
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.ownership import OwnershipPeriod
from app.models.system import OutboxJob
from app.models.users import User
from app.services.inbox import notify_user
from app.services.settings import get_setting

KIND_ENDING = "store.verification_ending"
KIND_LAPSED = "store.verification_lapsed"
ROW = "store.verification_notice"
STAGES = {"ending": KIND_ENDING, "lapsed": KIND_LAPSED}
NATIVE = "native"  # a store born here: its verification never ends


async def queue_verification_notices(session: AsyncSession, *, now: datetime | None = None) -> int:
    """The hourly check: writes the rows of the periods ending soon or just ended, not told yet.
    How many rows."""
    now = now or datetime.now(UTC)
    ahead = int(await get_setting(session, "ownership_ending_notice_days"))
    behind = int(await get_setting(session, "ownership_lapsed_notice_hours"))
    periods = await session.scalars(
        select(OwnershipPeriod)
        .where(
            OwnershipPeriod.ended_at.is_(None),
            OwnershipPeriod.verification_kind != NATIVE,
            OwnershipPeriod.valid_until > now - timedelta(hours=behind),
            OwnershipPeriod.valid_until <= now + timedelta(days=ahead),
        )
        .order_by(OwnershipPeriod.valid_until, OwnershipPeriod.id)
    )
    written = 0
    for period in list(periods):
        stage = "lapsed" if period.valid_until <= now else "ending"
        end = period.valid_until.isoformat()
        told = await session.scalar(
            select(OutboxJob.id)
            .where(
                OutboxJob.job_type == ROW,
                OutboxJob.payload["period_id"].astext == str(period.id),
                OutboxJob.payload["valid_until"].astext == end,
                OutboxJob.payload["stage"].astext == stage,
            )
            .limit(1)
        )
        if told is not None:
            continue
        session.add(
            OutboxJob(
                job_type=ROW,
                payload={
                    "user_id": str(period.user_id),
                    "profile_id": str(period.profile_id),
                    "period_id": str(period.id),
                    "valid_until": end,
                    "stage": stage,
                },
            )
        )
        written += 1
    await session.flush()
    return written


def days_left(valid_until: datetime, now: datetime) -> int:
    """Whole days until the end, at least 1 while it has not ended."""
    return max(1, math.ceil((valid_until - now).total_seconds() / 86400))


async def notify_verification(
    session: AsyncSession,
    period_id: uuid.UUID,
    stage: str,
    valid_until: str,
    *,
    now: datetime | None = None,
) -> bool:
    """The row's handler: tells the owner if the period still ends (or ended) on that date. True
    when told."""
    if stage not in STAGES:
        return False
    try:
        end = datetime.fromisoformat(valid_until)
    except ValueError:
        return False
    now = now or datetime.now(UTC)
    period = await session.get(OwnershipPeriod, period_id)
    if (
        period is None
        or period.ended_at is not None
        or period.verification_kind == NATIVE
        or period.valid_until != end
    ):
        return False  # gone, handed over, or verified again (the end moved)
    if (stage == "ending") != (period.valid_until > now):
        return False  # an "ending" row that ran after the end: the "lapsed" row tells it
    user = await session.get(User, period.user_id)
    if user is None or user.status != "active":
        return False
    payload: dict[str, object] = {
        "profile_id": str(period.profile_id),
        "valid_until": period.valid_until.isoformat(),
    }
    if stage == "ending":
        payload["days_left"] = days_left(period.valid_until, now)
    await notify_user(
        session, period.user_id, KIND_ENDING if stage == "ending" else KIND_LAPSED, payload
    )
    return True
