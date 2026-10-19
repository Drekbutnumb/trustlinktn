from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Literal

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, NotFoundError
from app.models.identity import Profile
from app.models.ownership import OwnershipChallenge, OwnershipPeriod
from app.models.stores import StoreDetails
from app.models.users import User

NATIVE_PLATFORM = "trustlinktn"


class NoStoreError(NotFoundError):
    code = "no_store"


class StoreNotVerifiedError(AppError):
    status_code = 403
    code = "store_not_verified"


@dataclass(frozen=True)
class MyStoreRef:
    profile: Profile
    kind: Literal["page", "here"]
    period: OwnershipPeriod | None
    challenge: OwnershipChallenge | None

    @property
    def verified(self) -> bool:
        return self.period is not None


async def _active_period(
    session: AsyncSession, user: User, profile_id=None
) -> OwnershipPeriod | None:
    stmt = select(OwnershipPeriod).where(
        OwnershipPeriod.user_id == user.id,
        OwnershipPeriod.ended_at.is_(None),
        OwnershipPeriod.valid_until > datetime.now(UTC),
    )
    if profile_id is not None:
        stmt = stmt.where(OwnershipPeriod.profile_id == profile_id)
    return await session.scalar(stmt.order_by(OwnershipPeriod.started_at.desc()).limit(1))


async def _latest_challenge(
    session: AsyncSession, user: User, profile_id=None
) -> OwnershipChallenge | None:
    stmt = select(OwnershipChallenge).where(OwnershipChallenge.user_id == user.id)
    if profile_id is not None:
        stmt = stmt.where(OwnershipChallenge.profile_id == profile_id)
    return await session.scalar(stmt.order_by(OwnershipChallenge.created_at.desc()).limit(1))


async def resolve_my_store(session: AsyncSession, user: User) -> MyStoreRef | None:
    native = await session.scalar(
        select(Profile)
        .where(
            Profile.platform_code == NATIVE_PLATFORM,
            or_(
                Profile.id.in_(
                    select(OwnershipPeriod.profile_id).where(OwnershipPeriod.user_id == user.id)
                ),
                Profile.id.in_(
                    select(OwnershipChallenge.profile_id).where(
                        OwnershipChallenge.user_id == user.id
                    )
                ),
            ),
        )
        .order_by(Profile.created_at.desc())
        .limit(1)
    )
    if native is not None:
        return MyStoreRef(
            profile=native,
            kind="here",
            period=await _active_period(session, user, native.id),
            challenge=await _latest_challenge(session, user, native.id),
        )
    has_details = (
        select(StoreDetails.profile_id)
        .where(StoreDetails.profile_id == Profile.id, StoreDetails.owner_user_id == user.id)
        .exists()
    )
    owned = (
        await session.execute(
            select(OwnershipPeriod, Profile)
            .join(Profile, Profile.id == OwnershipPeriod.profile_id)
            .where(
                OwnershipPeriod.user_id == user.id,
                OwnershipPeriod.ended_at.is_(None),
                OwnershipPeriod.valid_until > datetime.now(UTC),
            )
            .order_by(has_details.desc(), OwnershipPeriod.started_at.desc())
            .limit(1)
        )
    ).first()
    if owned is not None:
        period, profile = owned
        return MyStoreRef(
            profile=profile,
            kind="page",
            period=period,
            challenge=await _latest_challenge(session, user, profile.id),
        )
    challenge = await _latest_challenge(session, user)
    if challenge is not None:
        profile = await session.get_one(Profile, challenge.profile_id)
        return MyStoreRef(profile=profile, kind="page", period=None, challenge=challenge)
    return None


async def require_my_store(session: AsyncSession, user: User) -> MyStoreRef:
    ref = await resolve_my_store(session, user)
    if ref is None:
        raise NoStoreError("this account has no store")
    return ref


async def require_my_verified_store(session: AsyncSession, user: User) -> MyStoreRef:
    ref = await require_my_store(session, user)
    if not ref.verified:
        raise StoreNotVerifiedError("verify the store first")
    return ref
