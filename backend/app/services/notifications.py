"""Messages to people outside the app: WhatsApp first, SMS fallback (services/messaging.py)."""

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.models.claims import Claim
from app.models.identity import Identifier
from app.models.users import User
from app.services.audit import audit
from app.services.identity.service import IdentityService
from app.services.messaging import Notifier
from app.services.parties import respondent_user_ids

WHAT = {"payment_handle": "votre compte de paiement", "profile": "votre store"}
WHAT_CARRIER = "votre société"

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
    # Store owner (of the period the claim was filed in), wallet owner, company reps.
    user_ids = await respondent_user_ids(session, claim)
    phones = list(
        await session.scalars(
            select(Identifier)
            .join(User, User.phone_identifier_id == Identifier.id)
            .where(User.id.in_(user_ids))
        )
    )
    if not phones:
        # Unverified store: the owner sees it in their self-check when they verify, and
        # can still answer late (a late response reopens a "Not answered" claim).
        return "no_contact"
    what = WHAT_CARRIER if target.type_code == "carrier" else WHAT.get(target.type_code, "vous")
    numbers = [identity.reveal(phone) for phone in phones]  # before _send commits
    channels = [await _send(session, notifier, claim, number, what) for number in numbers]
    return channels[0]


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
