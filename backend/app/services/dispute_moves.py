"""What waits for me in my disputes: one rule for the left menu's badge (`GET /me/counters`
`disputes_to_answer`), the tile "À vous" of Mes litiges (`GET /me/claims/counts` `to_answer`) and
the disputes of "À vous" (`GET /me/todo`), so the three never disagree.

My claims are the ones I filed and the ones I answer for (`my_claims`). A claim is one move at most,
the first that applies:

- `dispute_proposal`: the other side proposed a settlement (an open claim): it waits for my answer;
- `dispute_late`: the claim closed as "Not answered" and my late first answer is still possible
  (the reported side, no newer claim of the reporter in the way: `claims.claim_turns`);
- `dispute_evidence`: a moderator asked me (the reporter) for more evidence while it is in review;
- `dispute_turn`: it is my turn and I have a turn left (services/turns.py).

An ajout alone is never a move.
"""

import uuid
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.claims import Claim, ClaimResolution
from app.models.users import User
from app.services import turns
from app.services.claims import claim_turns
from app.services.outcomes import OPEN_STATUSES
from app.services.parties import candidate_target_ids, party_role


@dataclass(frozen=True)
class DisputeMove:
    claim: Claim
    role: str  # claimant | respondent
    kind: str  # dispute_proposal | dispute_late | dispute_evidence | dispute_turn
    thread: turns.ThreadTurns
    turn: turns.TurnInfo
    proposal_at: datetime | None  # dispute_proposal: when the other side proposed


async def my_claims(session: AsyncSession, user: User) -> list[tuple[Claim, str]]:
    """(claim, my role) for every claim I filed or answer for, without duplicates."""
    filed = await session.scalars(select(Claim).where(Claim.claimant_user_id == user.id))
    mine: dict[uuid.UUID, tuple[Claim, str]] = {c.id: (c, "claimant") for c in filed}
    for c in await session.scalars(select(Claim).where(candidate_target_ids(user))):
        if c.id not in mine and await party_role(session, user, c) == "respondent":
            mine[c.id] = (c, "respondent")
    return list(mine.values())


def _may_wait(claim: Claim, role: str) -> bool:
    """A claim where a move of mine is possible at all (the others are skipped unread)."""
    return (
        claim.status in OPEN_STATUSES
        or (claim.status == "submitted" and claim.more_evidence_requested_at is not None)
        or (claim.status == "unanswered" and role == "respondent")
    )


async def dispute_moves(
    session: AsyncSession, user: User, mine: list[tuple[Claim, str]] | None = None
) -> list[DisputeMove]:
    """My moves, in the order of `my_claims` (pass `mine` when it is already read)."""
    claims = mine if mine is not None else await my_claims(session, user)
    live = [(c, role) for c, role in claims if _may_wait(c, role)]
    if not live:
        return []
    ids = [c.id for c, _ in live]
    entries = await turns.entries_of(session, ids)
    proposals = {
        row.claim_id: row
        for row in await session.execute(
            select(
                ClaimResolution.claim_id,
                ClaimResolution.proposed_role,
                ClaimResolution.created_at,
            ).where(
                ClaimResolution.claim_id.in_(ids),
                ClaimResolution.accepted_at.is_(None),
                ClaimResolution.cancelled_at.is_(None),
            )
        )
    }
    out: list[DisputeMove] = []
    for claim, role in live:
        thread, turn = await claim_turns(session, claim, role, entries.get(claim.id, []))
        proposal = proposals.get(claim.id)
        proposal_at = None
        mine_to_answer = proposal is not None and proposal.proposed_role != role
        if claim.status in OPEN_STATUSES and mine_to_answer:
            kind, proposal_at = "dispute_proposal", proposal.created_at
        elif turn.can_write and turn.late_reply:
            kind = "dispute_late"
        elif turn.can_write and turn.state == "in_review":
            kind = "dispute_evidence"
        elif turn.can_write and turn.state == "open":
            kind = "dispute_turn"
        else:
            continue
        out.append(DisputeMove(claim, role, kind, thread, turn, proposal_at))
    return out
