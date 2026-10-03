"""The numbers of the app frame (left menu badges, the bell): one call per page load.

- disputes_to_answer: my disputes (as the reporter or the reported party) where the next
  move is mine: the other side's latest entry is newer than mine, I'm the reported party
  and haven't answered yet, the other side proposed an outcome, or a moderator asked me
  for more evidence. Counted only when the thread rules still let me post.
- orders_to_act: as a buyer, orders to confirm or to mark received / not received.
- store_to_do: for a store account (or any account with a verified store), 1 while it
  isn't verified (the verification is the to-do); once verified, the orders it confirmed
  and still has to ship.
- messages_unread: conversations come later (build map, section 7); None until then.
"""

import uuid
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.claims import Claim, ClaimEntry, ClaimResolution
from app.models.commerce import Order
from app.models.users import User
from app.services.claims import entry_types_allowed
from app.services.inbox import unread_count
from app.services.outcomes import OPEN_STATUSES
from app.services.parties import candidate_target_ids, party_role
from app.services.permissions import has_verified_store
from app.services.settings import get_setting

# The buyer can answer "received" / "not received" once the store moved the order on.
_TO_RECEIVE = ("shipped", "delivered")


@dataclass(frozen=True)
class Counters:
    notifications_unread: int
    disputes_to_answer: int
    orders_to_act: int
    store_to_do: int | None
    messages_unread: int | None = None


async def _my_claims(session: AsyncSession, user: User) -> list[tuple[Claim, str]]:
    """(claim, my role) for every claim I filed or answer for, without duplicates."""
    filed = await session.scalars(select(Claim).where(Claim.claimant_user_id == user.id))
    mine: dict[uuid.UUID, tuple[Claim, str]] = {c.id: (c, "claimant") for c in filed}
    for c in await session.scalars(select(Claim).where(candidate_target_ids(user))):
        if c.id not in mine and await party_role(session, user, c) == "respondent":
            mine[c.id] = (c, "respondent")
    return list(mine.values())


def _is_my_turn(
    claim: Claim,
    role: str,
    last_at: dict[str, datetime],
    counts: dict[str, int],
    proposed_by_other: bool,
) -> bool:
    other = "respondent" if role == "claimant" else "claimant"
    if claim.status == "submitted":
        # Only the reporter can be asked for more evidence before approval.
        requested = claim.more_evidence_requested_at
        return (
            role == "claimant"
            and requested is not None
            and last_at.get("claimant", datetime.min.replace(tzinfo=requested.tzinfo)) < requested
        )
    if claim.status not in OPEN_STATUSES:
        return False
    if proposed_by_other:
        return True
    if role == "respondent" and counts.get("respondent", 0) == 0:
        return True
    theirs, mine = last_at.get(other), last_at.get(role)
    return theirs is not None and (mine is None or theirs > mine)


async def disputes_to_answer(session: AsyncSession, user: User) -> int:
    claims = await _my_claims(session, user)
    live = [
        (c, role)
        for c, role in claims
        if c.status in OPEN_STATUSES
        or (c.status == "submitted" and c.more_evidence_requested_at is not None)
    ]
    if not live:
        return 0
    ids = [c.id for c, _ in live]
    last_at: dict[uuid.UUID, dict[str, datetime]] = {}
    counts: dict[uuid.UUID, dict[str, int]] = {}
    rows = await session.execute(
        select(ClaimEntry.claim_id, ClaimEntry.role, func.max(ClaimEntry.created_at), func.count())
        .where(
            ClaimEntry.claim_id.in_(ids),
            ClaimEntry.entry_type.not_in(("opening", "moderator_note")),
        )
        .group_by(ClaimEntry.claim_id, ClaimEntry.role)
    )
    for claim_id, role, at, n in rows:
        last_at.setdefault(claim_id, {})[role] = at
        counts.setdefault(claim_id, {})[role] = n
    proposals = dict(
        (
            await session.execute(
                select(ClaimResolution.claim_id, ClaimResolution.proposed_role).where(
                    ClaimResolution.claim_id.in_(ids),
                    ClaimResolution.accepted_at.is_(None),
                    ClaimResolution.cancelled_at.is_(None),
                )
            )
        ).all()
    )
    max_rounds = int(await get_setting(session, "thread_max_rounds_per_side"))
    total = 0
    for claim, role in live:
        c = counts.get(claim.id, {})
        proposed = proposals.get(claim.id)
        if not _is_my_turn(claim, role, last_at.get(claim.id, {}), c, proposed not in (None, role)):
            continue
        # A proposal waits for an answer even when no entry is possible any more.
        if proposed not in (None, role) or entry_types_allowed(claim, role, c, max_rounds):
            total += 1
    return total


async def buyer_orders_to_act(session: AsyncSession, user: User) -> int:
    mine = or_(
        Order.buyer_user_id == user.id, Order.buyer_identifier_id == user.phone_identifier_id
    )
    to_confirm = (Order.buyer_confirmed_at.is_(None)) & (Order.status == "pending_confirmation")
    to_receive = (
        Order.status.in_(_TO_RECEIVE)
        & Order.buyer_received_at.is_(None)
        & Order.buyer_not_received_at.is_(None)
    )
    return int(
        await session.scalar(
            select(func.count()).select_from(Order).where(mine, or_(to_confirm, to_receive))
        )
        or 0
    )


async def store_to_do(session: AsyncSession, user: User) -> int | None:
    # A verified store is a store even when its account predates the sign-up form's
    # "account type" (null for accounts made before it).
    verified = await has_verified_store(session, user)
    if user.account_type != "store" and not verified:
        return None
    if not verified:
        return 1
    return int(
        await session.scalar(
            select(func.count())
            .select_from(Order)
            .where(Order.seller_user_id == user.id, Order.status == "confirmed")
        )
        or 0
    )


async def my_counters(session: AsyncSession, user: User) -> Counters:
    return Counters(
        notifications_unread=await unread_count(session, user.id),
        disputes_to_answer=await disputes_to_answer(session, user),
        orders_to_act=await buyer_orders_to_act(session, user),
        store_to_do=await store_to_do(session, user),
    )
