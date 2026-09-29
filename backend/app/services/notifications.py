"""Messages to people outside the app: WhatsApp first, SMS fallback (services/messaging.py)."""

import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.models.claims import Claim
from app.models.identity import Identifier, Profile
from app.models.ownership import OwnershipPeriod
from app.models.users import User
from app.services.audit import audit
from app.services.identity.service import IdentityService
from app.services.messaging import Notifier

# Neutral wording: a claim exists, you can answer. Never a verdict.
CLAIM_APPROVED = (
    "TrustLinkTN : une réclamation concernant {what} a été publiée. "
    "Connectez-vous pour la consulter et répondre avec vos preuves."
)


async def notify_claim_approved(
    session: AsyncSession, notifier: Notifier, crypto: IdentifierCrypto, claim_id: uuid.UUID
) -> str:
    """The reported side learns about a claim only once a moderator approved it."""
    claim = await session.get(Claim, claim_id)
    if claim is None or claim.status not in ("awaiting_response", "disputed"):
        return "ignored"
    target = await session.get_one(Identifier, claim.target_identifier_id)
    identity = IdentityService(session, crypto)
    if target.type_code == "phone":
        return await _send(session, notifier, claim, identity.reveal(target), "votre numéro")
    if target.type_code == "profile":
        owner_phone = await session.scalar(
            select(Identifier)
            .join(User, User.phone_identifier_id == Identifier.id)
            .join(OwnershipPeriod, OwnershipPeriod.user_id == User.id)
            .join(Profile, Profile.id == OwnershipPeriod.profile_id)
            .where(
                Profile.identifier_id == target.id,
                OwnershipPeriod.ended_at.is_(None),
                OwnershipPeriod.valid_until > datetime.now(UTC),
            )
        )
        if owner_phone is not None:
            return await _send(
                session, notifier, claim, identity.reveal(owner_phone), "votre store"
            )
    return "no_contact"  # unverified store: the owner sees it when they verify


async def _send(
    session: AsyncSession, notifier: Notifier, claim: Claim, phone: str, what: str
) -> str:
    delivery = await notifier.claim_published(phone, what, CLAIM_APPROVED.format(what=what))
    audit(
        session,
        None,
        f"notify.claim_published.{delivery.channel}",
        "claim",
        claim.id,
        {"ok": delivery.ok, "detail": delivery.detail},
    )
    await session.commit()
    return delivery.channel
