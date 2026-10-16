"""Who may do what. One place for the rules."""

from datetime import UTC, datetime, timedelta

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.ownership import OwnershipPeriod
from app.models.users import User, UserSanction
from app.services.settings import get_setting

STAFF_ROLES = {"moderator", "admin"}
# A store whose buyer reports were revoked by staff (a leaked report, checks far above its orders:
# services/buyer_reports): no buyer report any more, its other lookups stay.
BUYER_CHECKS_REVOKED = "buyer_checks_revoked"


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
    """Verified for a minimum time: no fresh store created just to peek at buyers. Never while
    staff revoked the account's buyer reports (an active `buyer_checks_revoked` sanction)."""
    started = await _active_period_started(session, user)
    if started is None:
        return False
    min_days = int(await get_setting(session, "buyer_check_min_ownership_days"))
    if started > datetime.now(UTC) - timedelta(days=min_days):
        return False
    return not await buyer_checks_revoked(session, user.id)


async def buyer_checks_revoked(session: AsyncSession, user_id) -> bool:
    """An active `buyer_checks_revoked` sanction on the account (the sanctions' own rule of
    "active": not lifted, started, not ended)."""
    now = datetime.now(UTC)
    found = await session.scalar(
        select(UserSanction.id)
        .where(
            UserSanction.user_id == user_id,
            UserSanction.kind == BUYER_CHECKS_REVOKED,
            UserSanction.lifted_at.is_(None),
            UserSanction.starts_at <= now,
            or_(UserSanction.ends_at.is_(None), UserSanction.ends_at > now),
        )
        .limit(1)
    )
    return found is not None
