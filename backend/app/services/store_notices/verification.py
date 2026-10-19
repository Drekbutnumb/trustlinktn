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
NATIVE = "native"


async def queue_verification_notices(session: AsyncSession, *, now: datetime | None = None) -> int:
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
    return max(1, math.ceil((valid_until - now).total_seconds() / 86400))


async def notify_verification(
    session: AsyncSession,
    period_id: uuid.UUID,
    stage: str,
    valid_until: str,
    *,
    now: datetime | None = None,
) -> bool:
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
        return False
    if (stage == "ending") != (period.valid_until > now):
        return False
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
