"""The numbers of the app frame (left menu badges, the bell): one call per page load.

- disputes_to_answer: my disputes (as the reporter or the reported party) where the next
  move is mine: it is my turn and I have a turn left (services/turns.py: the reported side's
  first answer, then every reply the other side passed to me), the other side proposed an
  outcome, or a moderator asked me for more evidence. An ajout alone is never a to-do.
- orders_to_act: as a buyer, orders to confirm or to mark received / not received.
- store_to_do: for a store account (or any account with a verified store), 1 while it
  isn't verified (the verification is the to-do); once verified, the orders it confirmed
  and still has to ship.
- messages_unread: conversations with something unread for me, on either side (a store counts the
  ones where it is a buyer too): the other side's messages after my last read.
- saved_unseen: saved things (products, posts, followed disputes and stores, saved searches) that
  changed since I last looked at them (services/saved/unseen.py): the badge of "Enregistrés".
"""

import uuid
from dataclasses import dataclass

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.claims import Claim, ClaimResolution
from app.models.commerce import Order
from app.models.users import User
from app.services import turns
from app.services.conversations.queries import messages_unread
from app.services.inbox import unread_count
from app.services.outcomes import OPEN_STATUSES
from app.services.parties import candidate_target_ids, party_role
from app.services.permissions import has_verified_store
from app.services.saved.unseen import count as saved_unseen
from app.services.settings import get_setting

# The buyer can answer "received" / "not received" once the store moved the order on.
_TO_RECEIVE = ("shipped", "delivered")
# A Marché order asks "reçu ?" only once the tracking says delivered (next_action).


@dataclass(frozen=True)
class Counters:
    notifications_unread: int
    disputes_to_answer: int
    orders_to_act: int
    store_to_do: int | None
    messages_unread: int | None = None
    saved_unseen: int = 0


async def _my_claims(session: AsyncSession, user: User) -> list[tuple[Claim, str]]:
    """(claim, my role) for every claim I filed or answer for, without duplicates."""
    filed = await session.scalars(select(Claim).where(Claim.claimant_user_id == user.id))
    mine: dict[uuid.UUID, tuple[Claim, str]] = {c.id: (c, "claimant") for c in filed}
    for c in await session.scalars(select(Claim).where(candidate_target_ids(user))):
        if c.id not in mine and await party_role(session, user, c) == "respondent":
            mine[c.id] = (c, "respondent")
    return list(mine.values())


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
    entries = await turns.entries_of(session, ids)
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
    turn_days = int(await get_setting(session, "thread_turn_window_days"))
    total = 0
    for claim, role in live:
        # A proposal waits for an answer even when no entry is possible any more.
        proposed = proposals.get(claim.id)
        if claim.status in OPEN_STATUSES and proposed not in (None, role):
            total += 1
            continue
        thread = turns.compute_turns(claim, entries.get(claim.id, []), max_rounds)
        if turns.turn_info(claim, role, thread, turn_days=turn_days).can_write:
            total += 1
    return total


async def buyer_orders_to_act(session: AsyncSession, user: User) -> int:
    mine = or_(
        Order.buyer_user_id == user.id, Order.buyer_identifier_id == user.phone_identifier_id
    )
    to_confirm = (Order.buyer_confirmed_at.is_(None)) & (Order.status == "pending_confirmation")
    to_receive = (
        Order.status.in_(_TO_RECEIVE)
        & ((Order.source == "book") | (Order.status == "delivered"))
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
        messages_unread=await messages_unread(session, user.id),
        saved_unseen=await saved_unseen(session, user.id),
    )
