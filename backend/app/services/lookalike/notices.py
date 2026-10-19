import uuid
from datetime import datetime, time, timedelta

from sqlalchemy import exists, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.tz import TUNIS
from app.models.identity import Profile
from app.models.images import Notification
from app.models.impact import LookalikeCheck
from app.models.ownership import OwnershipPeriod
from app.services.inbox import notify_user
from app.services.settings import get_setting

KIND = "store.lookalike_checked"
EXAMPLES_MAX = 3


def week_before(now: datetime) -> tuple[datetime, datetime]:
    today = now.astimezone(TUNIS).date()
    monday = today - timedelta(days=today.weekday())
    return (
        datetime.combine(monday - timedelta(days=7), time.min, tzinfo=TUNIS),
        datetime.combine(monday, time.min, tzinfo=TUNIS),
    )


async def _owner(session: AsyncSession, profile_id: uuid.UUID) -> uuid.UUID | None:
    return await session.scalar(
        select(OwnershipPeriod.user_id)
        .where(
            OwnershipPeriod.profile_id == profile_id,
            OwnershipPeriod.ended_at.is_(None),
            OwnershipPeriod.valid_until > func.now(),
        )
        .order_by(OwnershipPeriod.started_at.desc())
        .limit(1)
    )


async def _examples(
    session: AsyncSession, profile_id: uuid.UUID, start: datetime, end: datetime
) -> list[dict[str, str | None]]:
    rows = await session.execute(
        select(Profile.platform_code, Profile.current_handle)
        .join(LookalikeCheck, LookalikeCheck.page_profile_id == Profile.id)
        .where(
            LookalikeCheck.verified_profile_id == profile_id,
            LookalikeCheck.created_at >= start,
            LookalikeCheck.created_at < end,
            Profile.current_handle.is_not(None),
        )
        .group_by(Profile.platform_code, Profile.current_handle)
        .order_by(func.count().desc(), Profile.current_handle)
        .limit(EXAMPLES_MAX)
    )
    return [{"platform": platform, "handle": handle} for platform, handle in rows]


async def run_lookalike_notices(
    session: AsyncSession, *, now: datetime | None = None, force: bool = False
) -> int:
    local = (now or datetime.now(TUNIS)).astimezone(TUNIS)
    if not force and (
        local.weekday() != 0
        or local.hour != int(await get_setting(session, "lookalike_notice_hour"))
    ):
        return 0
    start, end = week_before(local)
    week = start.date().isoformat()
    counts = (
        await session.execute(
            select(
                LookalikeCheck.verified_profile_id,
                func.count(),
                func.count(func.distinct(LookalikeCheck.page_hmac)),
            )
            .where(LookalikeCheck.created_at >= start, LookalikeCheck.created_at < end)
            .group_by(LookalikeCheck.verified_profile_id)
            .order_by(LookalikeCheck.verified_profile_id)
        )
    ).all()
    told = 0
    for profile_id, checks, pages in counts:
        owner_id = await _owner(session, profile_id)
        if owner_id is None:
            continue
        already = await session.scalar(
            select(
                exists().where(
                    Notification.user_id == owner_id,
                    Notification.kind == KIND,
                    Notification.payload["week_start"].as_string() == week,
                    Notification.payload["profile_id"].as_string() == str(profile_id),
                )
            )
        )
        if already:
            continue
        store = await session.get_one(Profile, profile_id)
        await notify_user(
            session,
            owner_id,
            KIND,
            {
                "profile_id": str(profile_id),
                "week_start": week,
                "checks": int(checks),
                "pages": int(pages),
                "store": {"platform": store.platform_code, "handle": store.current_handle},
                "examples": await _examples(session, profile_id, start, end),
            },
        )
        told += 1
    await session.flush()
    return told
