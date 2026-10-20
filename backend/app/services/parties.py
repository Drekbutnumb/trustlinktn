import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.claims import Claim
from app.models.commerce import CarrierRepresentative
from app.models.identity import Identifier, IdentifierEdge, Profile
from app.models.ownership import OwnershipPeriod
from app.models.users import User
from app.services.settings import get_setting

WALLET_EDGE = "payment_handle_phone"


def number_held_since(user: User) -> datetime:
    return user.phone_since or user.created_at


async def holder_grace(session: AsyncSession) -> timedelta:
    return timedelta(days=int(await get_setting(session, "phone_holder_grace_days")))


def held_when_filed(user: User, claim: Claim, grace: timedelta) -> bool:
    return claim.created_at >= number_held_since(user) - grace


def _holder_filter(claim: Claim, grace: timedelta):
    return func.coalesce(User.phone_since, User.created_at) <= claim.created_at + grace


def owned_profile_identifiers(user_id: uuid.UUID):
    return (
        select(Profile.identifier_id)
        .join(OwnershipPeriod, OwnershipPeriod.profile_id == Profile.id)
        .where(
            OwnershipPeriod.user_id == user_id,
            OwnershipPeriod.ended_at.is_(None),
            OwnershipPeriod.valid_until > datetime.now(UTC),
        )
    )


def _responsible_period(
    periods: list[OwnershipPeriod], filed_at: datetime
) -> OwnershipPeriod | None:
    if not periods:
        return None
    before = [p for p in periods if p.started_at <= filed_at]
    return before[-1] if before else periods[0]


async def _store_respondent(session: AsyncSession, claim: Claim) -> uuid.UUID | None:
    periods = list(
        await session.scalars(
            select(OwnershipPeriod)
            .join(Profile, Profile.id == OwnershipPeriod.profile_id)
            .where(Profile.identifier_id == claim.target_identifier_id)
            .order_by(OwnershipPeriod.started_at)
        )
    )
    period = _responsible_period(periods, claim.created_at)
    if period is None:
        return None
    current = period.ended_at is None and period.valid_until > datetime.now(UTC)
    if current or period.ended_reason == "new_owner":
        return period.user_id
    return None


async def respondent_user_ids(session: AsyncSession, claim: Claim) -> list[uuid.UUID]:
    target_type = await session.scalar(
        select(Identifier.type_code).where(Identifier.id == claim.target_identifier_id)
    )
    if target_type == "phone":
        return list(
            await session.scalars(
                select(User.id).where(
                    User.phone_identifier_id == claim.target_identifier_id,
                    _holder_filter(claim, await holder_grace(session)),
                )
            )
        )
    if target_type == "payment_handle":
        t = claim.target_identifier_id
        return list(
            await session.scalars(
                select(User.id)
                .where(_holder_filter(claim, await holder_grace(session)))
                .join(
                    IdentifierEdge,
                    and_(
                        IdentifierEdge.reason_code == WALLET_EDGE,
                        IdentifierEdge.status == "active",
                        or_(
                            and_(
                                IdentifierEdge.identifier_a_id == t,
                                IdentifierEdge.identifier_b_id == User.phone_identifier_id,
                            ),
                            and_(
                                IdentifierEdge.identifier_b_id == t,
                                IdentifierEdge.identifier_a_id == User.phone_identifier_id,
                            ),
                        ),
                    ),
                )
            )
        )
    if target_type == "profile":
        owner = await _store_respondent(session, claim)
        return [owner] if owner else []
    if target_type == "carrier" and claim.carrier_code:
        return list(
            await session.scalars(
                select(CarrierRepresentative.user_id).where(
                    CarrierRepresentative.carrier_code == claim.carrier_code,
                    CarrierRepresentative.revoked_at.is_(None),
                )
            )
        )
    return []


async def respondent_user_ids_many(
    session: AsyncSession, claims: list[Claim]
) -> dict[uuid.UUID, list[uuid.UUID]]:
    out: dict[uuid.UUID, list[uuid.UUID]] = {}
    if not claims:
        return out
    targets = {c.target_identifier_id for c in claims}
    types = dict(
        (
            await session.execute(
                select(Identifier.id, Identifier.type_code).where(Identifier.id.in_(targets))
            )
        ).all()
    )
    of_type = {
        kind: {t for t in targets if types.get(t) == kind}
        for kind in ("phone", "profile", "carrier")
    }
    owners: dict[uuid.UUID, list[tuple[uuid.UUID, datetime]]] = {}
    if of_type["phone"]:
        for phone_id, user_id, since in (
            await session.execute(
                select(
                    User.phone_identifier_id,
                    User.id,
                    func.coalesce(User.phone_since, User.created_at),
                ).where(User.phone_identifier_id.in_(of_type["phone"]))
            )
        ).all():
            owners.setdefault(phone_id, []).append((user_id, since))
    grace = await holder_grace(session) if of_type["phone"] else timedelta(0)
    periods: dict[uuid.UUID, list[OwnershipPeriod]] = {}
    if of_type["profile"]:
        for identifier_id, period in (
            await session.execute(
                select(Profile.identifier_id, OwnershipPeriod)
                .join(OwnershipPeriod, OwnershipPeriod.profile_id == Profile.id)
                .where(Profile.identifier_id.in_(of_type["profile"]))
                .order_by(OwnershipPeriod.started_at)
            )
        ).all():
            periods.setdefault(identifier_id, []).append(period)
    carriers = {
        c.carrier_code
        for c in claims
        if c.carrier_code and c.target_identifier_id in of_type["carrier"]
    }
    representatives: dict[str, list[uuid.UUID]] = {}
    if carriers:
        for code, user_id in (
            await session.execute(
                select(CarrierRepresentative.carrier_code, CarrierRepresentative.user_id).where(
                    CarrierRepresentative.carrier_code.in_(carriers),
                    CarrierRepresentative.revoked_at.is_(None),
                )
            )
        ).all():
            representatives.setdefault(code, []).append(user_id)
    now = datetime.now(UTC)
    for claim in claims:
        target = claim.target_identifier_id
        kind = types.get(target)
        if kind == "phone":
            out[claim.id] = [
                user_id
                for user_id, since in owners.get(target, [])
                if since <= claim.created_at + grace
            ]
        elif kind == "profile":
            period = _responsible_period(periods.get(target, []), claim.created_at)
            current = period is not None and period.ended_at is None and period.valid_until > now
            if period is not None and (current or period.ended_reason == "new_owner"):
                out[claim.id] = [period.user_id]
            else:
                out[claim.id] = []
        elif kind == "carrier" and claim.carrier_code:
            out[claim.id] = list(representatives.get(claim.carrier_code, []))
        else:
            out[claim.id] = await respondent_user_ids(session, claim)
    return out


async def party_roles(
    session: AsyncSession,
    user: User,
    claims: list[Claim],
    answering: dict[uuid.UUID, list[uuid.UUID]] | None = None,
) -> dict[uuid.UUID, str | None]:
    roles: dict[uuid.UUID, str | None] = {}
    asking = []
    grace = await holder_grace(session)
    for claim in claims:
        if claim.claimant_user_id == user.id:
            roles[claim.id] = "claimant"
        elif claim.target_identifier_id == user.phone_identifier_id:
            roles[claim.id] = "respondent" if held_when_filed(user, claim, grace) else None
        else:
            asking.append(claim)
    if answering is None:
        answering = await respondent_user_ids_many(session, asking)
    for claim in asking:
        roles[claim.id] = "respondent" if user.id in answering[claim.id] else None
    return roles


async def party_role(session: AsyncSession, user: User, claim: Claim) -> str | None:
    if claim.claimant_user_id == user.id:
        return "claimant"
    if claim.target_identifier_id == user.phone_identifier_id:
        held = held_when_filed(user, claim, await holder_grace(session))
        return "respondent" if held else None
    if user.id in await respondent_user_ids(session, claim):
        return "respondent"
    return None


async def party_user_ids(session: AsyncSession, claim: Claim) -> dict[str, list[uuid.UUID]]:
    return {
        "claimant": [claim.claimant_user_id],
        "respondent": await respondent_user_ids(session, claim),
    }


async def represented_carriers(session: AsyncSession, user_id: uuid.UUID) -> list[str]:
    return list(
        await session.scalars(
            select(CarrierRepresentative.carrier_code)
            .where(
                CarrierRepresentative.user_id == user_id,
                CarrierRepresentative.revoked_at.is_(None),
            )
            .order_by(CarrierRepresentative.carrier_code)
        )
    )


def candidate_target_ids(user: User):
    wallets_a = select(IdentifierEdge.identifier_a_id).where(
        IdentifierEdge.identifier_b_id == user.phone_identifier_id,
        IdentifierEdge.reason_code == WALLET_EDGE,
        IdentifierEdge.status == "active",
    )
    wallets_b = select(IdentifierEdge.identifier_b_id).where(
        IdentifierEdge.identifier_a_id == user.phone_identifier_id,
        IdentifierEdge.reason_code == WALLET_EDGE,
        IdentifierEdge.status == "active",
    )
    stores = (
        select(Profile.identifier_id)
        .join(OwnershipPeriod, OwnershipPeriod.profile_id == Profile.id)
        .where(OwnershipPeriod.user_id == user.id)
    )
    return or_(
        Claim.target_identifier_id == user.phone_identifier_id,
        Claim.target_identifier_id.in_(wallets_a),
        Claim.target_identifier_id.in_(wallets_b),
        Claim.target_identifier_id.in_(stores),
        Claim.carrier_code.in_(
            select(CarrierRepresentative.carrier_code).where(
                CarrierRepresentative.user_id == user.id,
                CarrierRepresentative.revoked_at.is_(None),
            )
        ),
    )
