"""Who may do what. One place for the rules."""

from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.ownership import OwnershipPeriod
from app.models.users import User
from app.services.settings import get_setting

STAFF_ROLES = {"moderator", "admin"}


def is_staff(user: User) -> bool:
    return user.role_code in STAFF_ROLES


async def _active_period_started(session: AsyncSession, user: User) -> datetime | None:
    """Earliest start among the user's currently valid store ownerships."""
    return await session.scalar(
        select(OwnershipPeriod.started_at)
        .where(
            OwnershipPeriod.user_id == user.id,
            OwnershipPeriod.ended_at.is_(None),
            OwnershipPeriod.valid_until > datetime.now(UTC),
        )
        .order_by(OwnershipPeriod.started_at)
        .limit(1)
    )


async def has_verified_store(session: AsyncSession, user: User) -> bool:
    return await _active_period_started(session, user) is not None


async def can_report_buyers(session: AsyncSession, user: User) -> bool:
    """Only stores (verified sellers) can file claims against buyers."""
    return is_staff(user) or await has_verified_store(session, user)


async def can_check_buyers(session: AsyncSession, user: User) -> bool:
    """Verified for a minimum time: no fresh store created just to peek at buyers."""
    started = await _active_period_started(session, user)
    if started is None:
        return False
    min_days = int(await get_setting(session, "buyer_check_min_ownership_days"))
    return started <= datetime.now(UTC) - timedelta(days=min_days)
