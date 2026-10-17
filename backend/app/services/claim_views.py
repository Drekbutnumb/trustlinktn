"""What moved since a reader's last look, the numbers of "Mes litiges", and marking as seen
(CLM-5, build map section 5).

A reader's last look at a thread is kept per account and claim (`claim_views`). A claim "moved"
for someone when, after that look, the other side or the platform did something they may see:

- the other side wrote an entry (not a moderator's note; a reported side sees entries only once the
  claim is public: before that it only knows a claim exists),
- the other side proposed a settlement, or accepted the one this side proposed,
- a moderator or the system gave it an outcome (a moderator's decision, "not answered"),
- it was approved, or published by the automatic checks, or a moderator asked for more evidence.

What the reader did themselves never counts. Never looked at it: a claim someone filed against you
is new to you (moved); one you filed started at its filing, so only what came after counts. Nothing
here reads texts or evidence: only who did what, and when.

The numbers (my claims = filed by me + about me, the same list as "Mes litiges"): to_answer (it is
my move: `dispute_moves`, the rule of the menu badge and of /me/todo), open (still open, not
to_answer), finished (not to_answer), drafts.
A public dispute I follow moved when its public activity (an entry of either side, an outcome) is
newer than my last look at it, or than the day I followed it when I never looked.
moved_since_visit counts my claims and the disputes I follow ("tout marquer comme vu" clears both).
"""

import uuid
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import and_, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.models.claims import (
    ACTIVE_CLAIM_STATUSES,
    Claim,
    ClaimEntry,
    ClaimOutcome,
    ClaimResolution,
    ClaimView,
    DisputeFollow,
)
from app.models.users import User
from app.services.claim_drafts import count_live_drafts
from app.services.dispute_moves import dispute_moves, my_claims
from app.services.parties import party_role
from app.services.public_disputes import activity_sql

Role = str  # claimant | respondent


@dataclass(frozen=True)
class Seen:
    seen_at: datetime | None  # the reader's last look; None = never
    moved: bool


@dataclass(frozen=True)
class ClaimCounts:
    to_answer: int
    open: int
    finished: int
    drafts: int
    moved_since_visit: int
    followed: int  # public disputes I follow (their list: GET /me/followed-disputes)


async def seen_states(
    session: AsyncSession, user: User, items: Sequence[tuple[Claim, Role]]
) -> dict[uuid.UUID, Seen]:
    """`Seen` of each (claim, my role): one batch of queries for the whole list."""
    if not items:
        return {}
    ids = [c.id for c, _ in items]
    seen_at = dict(
        (
            await session.execute(
                select(ClaimView.claim_id, ClaimView.seen_at).where(
                    ClaimView.user_id == user.id, ClaimView.claim_id.in_(ids)
                )
            )
        ).all()
    )

    # What the other side did. A reported side reads entries and proposals once the claim is
    # public; before that it only knows a claim exists.
    i_filed = [c.id for c, role in items if role == "claimant"]
    about_me = [c.id for c, role in items if role == "respondent" and c.visibility == "public"]
    latest: dict[uuid.UUID, datetime] = {}

    def keep(rows: Iterable[tuple[uuid.UUID, datetime | None]]) -> None:
        for claim_id, at in rows:
            if at is not None and (claim_id not in latest or at > latest[claim_id]):
                latest[claim_id] = at

    for mine, theirs in ((i_filed, "respondent"), (about_me, "claimant")):
        if not mine:
            continue
        keep(
            (
                await session.execute(
                    select(ClaimEntry.claim_id, func.max(ClaimEntry.created_at))
                    .where(
                        ClaimEntry.claim_id.in_(mine),
                        ClaimEntry.status == "visible",
                        ClaimEntry.entry_type != "moderator_note",
                        ClaimEntry.role == theirs,
                    )
                    .group_by(ClaimEntry.claim_id)
                )
            ).all()
        )
        # settlements: proposed by the other side, or accepted when this side proposed it
        for claim_id, proposed, created, accepted in (
            await session.execute(
                select(
                    ClaimResolution.claim_id,
                    ClaimResolution.proposed_role,
                    ClaimResolution.created_at,
                    ClaimResolution.accepted_at,
                ).where(ClaimResolution.claim_id.in_(mine))
            )
        ).all():
            keep([(claim_id, created if proposed == theirs else accepted)])

    # The platform: approval, automatic publication, a request for evidence, an outcome that
    # neither party agreed on (a moderator's decision, or "not answered").
    set_by = dict((await session.execute(select(ClaimOutcome.code, ClaimOutcome.set_by))).all())
    for claim, role in items:
        if role == "respondent" and claim.visibility != "public":
            continue
        for at in (claim.reviewed_at, claim.fast_tracked_at, claim.unverified_published_at):
            keep([(claim.id, at)])
        if role == "claimant":
            keep([(claim.id, claim.more_evidence_requested_at)])
        if claim.outcome_code and set_by.get(claim.outcome_code) in ("moderator", "system"):
            keep([(claim.id, claim.outcome_set_at)])

    out: dict[uuid.UUID, Seen] = {}
    for claim, role in items:
        looked = seen_at.get(claim.id)
        if looked is None and role == "respondent":
            moved = True  # a claim about you that you never opened is new to you
        else:
            at = latest.get(claim.id)
            moved = at is not None and at > (looked or claim.created_at)
        out[claim.id] = Seen(looked, moved)
    return out


async def followed_states(
    session: AsyncSession, user: User, claim_ids: list[uuid.UUID] | None = None
) -> dict[uuid.UUID, Seen]:
    """`Seen` of the public disputes the reader follows (all, or these ids)."""
    stmt = (
        select(Claim.id, activity_sql(), ClaimView.seen_at, DisputeFollow.created_at)
        .select_from(Claim)
        .join(
            DisputeFollow,
            and_(
                DisputeFollow.claim_id == Claim.id,
                DisputeFollow.user_id == user.id,
                DisputeFollow.removed_at.is_(None),
            ),
        )
        .outerjoin(ClaimView, and_(ClaimView.claim_id == Claim.id, ClaimView.user_id == user.id))
    )
    if claim_ids is not None:
        stmt = stmt.where(Claim.id.in_(claim_ids))
    return {
        claim_id: Seen(seen, activity > (seen or followed_at))
        for claim_id, activity, seen, followed_at in (await session.execute(stmt)).all()
    }


async def mark_seen(session: AsyncSession, user: User, claim_id: uuid.UUID) -> datetime:
    """The reader looked at this thread now. A party of the claim only (no commit)."""
    claim = await session.get(Claim, claim_id)
    if claim is None or await party_role(session, user, claim) is None:
        raise NotFoundError("claim not found")
    return await _upsert(session, user.id, [claim.id])


async def mark_followed_seen(session: AsyncSession, user: User, claim_id: uuid.UUID) -> datetime:
    """The reader looked at a public dispute they follow (no commit)."""
    return await _upsert(session, user.id, [claim_id])


async def mark_all_seen(session: AsyncSession, user: User) -> tuple[int, datetime]:
    """ "Tout marquer comme vu": my claims (filed and about me) and the disputes I follow."""
    ids = {c.id for c, _ in await my_claims(session, user)}
    ids.update(await followed_states(session, user))
    now = await _upsert(session, user.id, sorted(ids))
    return len(ids), now


async def _upsert(
    session: AsyncSession, user_id: uuid.UUID, claim_ids: list[uuid.UUID]
) -> datetime:
    # The database's clock, like every timestamp this is compared with (created_at, entries...):
    # the app's clock may differ by a few seconds.
    now = await session.scalar(select(func.now()))
    if claim_ids:
        stmt = insert(ClaimView).values(
            [{"user_id": user_id, "claim_id": cid, "seen_at": now} for cid in claim_ids]
        )
        await session.execute(
            stmt.on_conflict_do_update(
                index_elements=["user_id", "claim_id"], set_={"seen_at": stmt.excluded.seen_at}
            )
        )
    return now


async def counts(session: AsyncSession, user: User) -> ClaimCounts:
    mine = await my_claims(session, user)
    # À vous: the moves of `dispute_moves` (a late answer on a closed claim included), so the
    # tile, the menu badge and "À vous" on the home count the same claims; each claim is in one
    # tile only.
    due = {m.claim.id for m in await dispute_moves(session, user, mine)}
    rest = [c for c, _ in mine if c.id not in due]
    active = sum(1 for c in rest if c.status in ACTIVE_CLAIM_STATUSES)
    moved = sum(1 for s in (await seen_states(session, user, mine)).values() if s.moved)
    followed = await followed_states(session, user)
    return ClaimCounts(
        to_answer=len(due),
        open=active,
        finished=len(rest) - active,
        drafts=await count_live_drafts(session, user.id),
        moved_since_visit=moved + sum(1 for s in followed.values() if s.moved),
        followed=len(followed),
    )
