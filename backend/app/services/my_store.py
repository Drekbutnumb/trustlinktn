"""Which store is "my store" (one account = one store), and the shared errors of /me/store.

Every `/me/store/*` service starts here, so the set-up, the details and the delivery all speak of
the same store (build map section 1):
1. a store born here: the account's profile on the internal platform "trustlinktn";
2. else the store the account owns now (an active ownership period: the page the store was set up
   on when it has several verified pages, else the most recent);
3. else the store of its latest verification attempt (any state: pending, refused, expired);
4. else none (a buyer account, or a store account that never started).
"""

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
    kind: Literal["page", "here"]  # here = born on TrustLinkTN
    # The account's active ownership of this profile (verified), if any.
    period: OwnershipPeriod | None
    # The account's latest verification attempt on this profile, if any.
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
    """The account's store, by the rules of the module docstring, or None."""
    # 1. born here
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
    # 2. the store owned now (the period and its profile in one query); with several verified
    # pages, the one the store was set up on (its details, products, settings) stays the store:
    # the others are its linked pages, verifying one more never empties Ma boutique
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
    # 3. the latest attempt
    challenge = await _latest_challenge(session, user)
    if challenge is not None:
        profile = await session.get_one(Profile, challenge.profile_id)
        return MyStoreRef(profile=profile, kind="page", period=None, challenge=challenge)
    return None


async def require_my_store(session: AsyncSession, user: User) -> MyStoreRef:
    """The account's store, or `404 no_store`."""
    ref = await resolve_my_store(session, user)
    if ref is None:
        raise NoStoreError("this account has no store")
    return ref


async def require_my_verified_store(session: AsyncSession, user: User) -> MyStoreRef:
    """The account's verified store, or `404 no_store` / `403 store_not_verified`."""
    ref = await require_my_store(session, user)
    if not ref.verified:
        raise StoreNotVerifiedError("verify the store first")
    return ref
