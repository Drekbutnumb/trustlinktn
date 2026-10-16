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
from app.services.preferences.delivery import enqueue_external, plan_for
from app.services.preferences.groups import BELL_TWINS

WHAT = {"payment_handle": "votre compte de paiement", "profile": "votre store"}
WHAT_CARRIER = "votre société"

# Neutral wording: a claim exists, you can answer. Never a verdict.
CLAIM_APPROVED = (
    "TrustLinkTN : une réclamation concernant {what} a été publiée. "
    "Connectez-vous pour la consulter et répondre avec vos preuves."
)


KIND = "claim.approved"


async def notify_claim_approved(
    session: AsyncSession, notifier: Notifier, crypto: IdentifierCrypto, claim_id: uuid.UUID
) -> str:
    """The reported side learns about a claim only once a moderator approved it.

    This is the dedicated sender of `claim.approved` outside the app (the generic notices of
    services/preferences skip that kind). An account on the reported side keeps its choices
    (ACC-4): WhatsApp switched off for disputes = nothing sent here (it sees the dispute in the
    app, which is always on); quiet hours = a neutral notice held until they end, instead of the
    template now; a confirmed e-mail with the dispute e-mail on gets the neutral e-mail. A number
    with no account is told as before. The claimant is told on the channels she left on."""
    claim = await session.get(Claim, claim_id)
    if claim is None or claim.status not in ("awaiting_response", "disputed"):
        return "ignored"
    target = await session.get_one(Identifier, claim.target_identifier_id)
    identity = IdentityService(session, crypto)
    # (the number, what it says, the account behind it or None), read before any commit
    recipients: list[tuple[str, str, uuid.UUID | None]] = []
    if target.type_code == "phone":
        owners = await respondent_user_ids(session, claim)
        recipients.append((identity.reveal(target), "votre numéro", owners[0] if owners else None))
    else:
        # Store owner (of the period the claim was filed in), wallet owner, company reps.
        user_ids = await respondent_user_ids(session, claim)
        rows = (
            await session.execute(
                select(User.id, Identifier)
                .select_from(User)
                .join(Identifier, User.phone_identifier_id == Identifier.id)
                .where(User.id.in_(user_ids))
            )
        ).all()
        if not rows:
            # Unverified store: the owner sees it in their self-check when they verify, and
            # can still answer late (a late response reopens a "Not answered" claim).
            return "no_contact"
        what = WHAT_CARRIER if target.type_code == "carrier" else WHAT.get(target.type_code, "vous")
        recipients += [(identity.reveal(phone), what, user_id) for user_id, phone in rows]
    results: list[str] = []
    to_send: list[tuple[str, str]] = []
    for number, what, user_id in recipients:
        gate = await _gate(session, user_id)
        if gate == "send":
            to_send.append((number, what))
        results.append(gate)
    if claim.claimant_user_id is not None:  # her own notice, on the channels she left on
        plan = await plan_for(session, claim.claimant_user_id, KIND, own_sender=True)
        # (the push went with her bell row: `notify_user`, BELL_TWINS)
        enqueue_external(
            session,
            claim.claimant_user_id,
            KIND,
            plan,
            tuple(c for c in plan.external if c not in BELL_TWINS),
        )
    channels = list(results)
    for number, what in to_send:
        channels[channels.index("send")] = await _send(session, notifier, claim, number, what)
    await session.commit()  # the held / e-mail jobs written above
    return channels[0]


async def _gate(session: AsyncSession, user_id: uuid.UUID | None) -> str:
    """What the claim notice does for one recipient: `send` (the template now: a number with no
    account, or an account that left WhatsApp on outside its quiet hours), `held` (quiet hours: a
    neutral notice waits for their end), `skipped` (WhatsApp off for disputes). A confirmed e-mail
    with the dispute e-mail on also gets a neutral e-mail job."""
    if user_id is None:
        return "send"
    plan = await plan_for(session, user_id, KIND, own_sender=True)
    enqueue_external(session, user_id, KIND, plan, tuple(c for c in plan.external if c == "email"))
    if "whatsapp" not in plan.external:
        return "skipped"
    if plan.run_after is not None:
        enqueue_external(session, user_id, KIND, plan, ("whatsapp",))
        return "held"
    return "send"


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
