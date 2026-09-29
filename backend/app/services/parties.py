"""Who is a party to a claim.

- claimant: filed it
- respondent: owns the exact target: it's the user's own verified phone, a store
  profile the user currently owns (active, valid ownership period), or a delivery
  company the user officially represents.
Only the exact target counts, never the whole cluster: a wrong graph link must not
give someone access to another person's claims.
"""

import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.claims import Claim
from app.models.commerce import CarrierRepresentative
from app.models.identity import Identifier, Profile
from app.models.ownership import OwnershipPeriod
from app.models.users import User


def owned_profile_identifiers(user_id: uuid.UUID):
    """Identifier ids of store profiles the user currently owns (subquery)."""
    return (
        select(Profile.identifier_id)
        .join(OwnershipPeriod, OwnershipPeriod.profile_id == Profile.id)
        .where(
            OwnershipPeriod.user_id == user_id,
            OwnershipPeriod.ended_at.is_(None),
            OwnershipPeriod.valid_until > datetime.now(UTC),
        )
    )


async def party_role(session: AsyncSession, user: User, claim: Claim) -> str | None:
    if claim.claimant_user_id == user.id:
        return "claimant"
    if claim.target_identifier_id == user.phone_identifier_id:
        return "respondent"
    owned = await session.scalar(
        owned_profile_identifiers(user.id).where(
            Profile.identifier_id == claim.target_identifier_id
        )
    )
    if owned:
        return "respondent"
    if claim.carrier_code:  # the company's official representative (set by an admin)
        target_type = await session.scalar(
            select(Identifier.type_code).where(Identifier.id == claim.target_identifier_id)
        )
        if target_type == "carrier":
            rep = await session.scalar(
                select(CarrierRepresentative.id).where(
                    CarrierRepresentative.user_id == user.id,
                    CarrierRepresentative.carrier_code == claim.carrier_code,
                    CarrierRepresentative.revoked_at.is_(None),
                )
            )
            if rep:
                return "respondent"
    return None
