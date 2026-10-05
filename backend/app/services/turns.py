"""Thread turns: who writes now, how many entries, until when (build map THR-1, 2, 4).

The two sides write in turns (decisions.md "Dispute thread: drawing <-> backend contract").
Nothing is stored for the turns: they are computed from the entries, so there is no schema
to migrate and a rule change is a code change here.

- The claim is the claimant's opening. It passes the turn to the reported side at once.
  The opening is turn 0 and does not use any of `thread_max_rounds_per_side`.
- A **reply** (entry types `response`, then `rebuttal`) is the first entry of a side's turn
  and passes the turn at once. Turn n of each side is one reply, so "TOUR 1" is the reported
  side's first answer and the claimant's first rebuttal.
- An **ajout** (entry type `correction`) is the one more entry a side keeps for its turn. It
  is written while it is the other side's turn (to add a fact or a proof it forgot) and does
  not pass the turn or move the clock. When the side takes its next turn, the old ajout
  lapses and the new turn brings a new one.
- Each side has `thread_max_rounds_per_side` turns after the opening. When the side that has
  to write next has none left, the thread has reached its limit: a moderator decides.
- A moderator's request for more evidence (claim still in review) is answered with a
  `correction` that stays outside the turns (turn 0, never the ajout of the opening turn).
- Each turn has a clock for the side that holds it: the reported side's first answer uses
  the claim's `response_deadline` (set when the claim opens, the existing job closes the
  claim as "Not answered" when it passes); every later turn lasts `thread_turn_window_days`
  from the entry that passed it. A late turn is not locked: a moderator is told once
  (`alert_overdue_turns`, run by the worker) and decides.
- An entry a moderator hid does not pass the turn (its author writes it again) but still
  counts against the side's turns, so hiding does not give unlimited retries.
- Settlement proposals do not pass the turn and do not stop the entries (the proposal is its
  own block; the other side answers it with Accept / Decline).

Entries are read through attributes (id, role, entry_type, status, created_at), so ORM rows
and rows of a column select both work.
"""

import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, ValidationFailedError
from app.models.claims import Claim, ClaimEntry, ClaimResolution
from app.models.images import Notification
from app.models.users import User
from app.services.inbox import notify_user
from app.services.outcomes import OPEN_STATUSES, ClaimNotOpenError
from app.services.parties import party_role
from app.services.permissions import STAFF_ROLES
from app.services.settings import get_setting

SIDES = ("claimant", "respondent")
ENTRIES_PER_TURN = 2  # the reply + one ajout
AJOUT = "correction"
MAX_ROUND = 20  # claim_entries.round is CHECKed 0..20


def other_side(role: str) -> str:
    return "respondent" if role == "claimant" else "claimant"


class TurnError(AppError):
    """It is not possible to write this now because of the turn rules (409)."""

    status_code = 409
    code = "not_your_turn"


@dataclass
class ThreadTurns:
    """The state of a thread's turns, computed from its entries (see `compute_turns`)."""

    max_rounds: int
    holder: str = "respondent"  # the side that writes the next reply
    last_reply_by: str = "claimant"  # the side whose reply passed the turn last
    started_at: datetime | None = None  # when the holder's turn started
    started_by: uuid.UUID | None = None  # the entry that passed the turn (None: the claim)
    # Reply turns taken by each side, the opening excluded (hidden ones not counted: a
    # hidden reply must be written again).
    replies: dict[str, int] = field(default_factory=lambda: {"claimant": 0, "respondent": 0})
    # The same with hidden replies: what counts against thread_max_rounds_per_side.
    spent: dict[str, int] = field(default_factory=lambda: {"claimant": 0, "respondent": 0})
    # The side's ajout for its current turn was written.
    ajout_used: dict[str, bool] = field(
        default_factory=lambda: {"claimant": False, "respondent": False}
    )
    # Entries per side, the opening and staff notes excluded (the old "counts").
    entry_counts: dict[str, int] = field(default_factory=dict)
    # Per entry id: (turn number, slot) with slot = opening | reply | ajout | review.
    slots: dict[uuid.UUID, tuple[int, str]] = field(default_factory=dict)

    @property
    def answered(self) -> bool:
        """The reported side has a visible answer."""
        return self.replies["respondent"] > 0

    @property
    def limit_reached(self) -> bool:
        """The side that should write next has used all its turns."""
        return self.spent[self.holder] >= self.max_rounds

    @property
    def number(self) -> int:
        """The turn the holder is on (1 = the first answer of the reported side)."""
        return self.replies[self.holder] + 1

    def can_add(self, role: str) -> bool:
        """The side's last reply is the latest one and its ajout is still free."""
        return role in SIDES and self.last_reply_by == role and not self.ajout_used[role]

    def reply_type(self, role: str) -> str:
        return "response" if role == "respondent" and not self.answered else "rebuttal"


def compute_turns(claim: Claim, entries: list[Any], max_rounds: int) -> ThreadTurns:
    """Walk the entries in order and say whose turn it is and what each side may still do."""
    t = ThreadTurns(max_rounds=max_rounds, started_at=claim.created_at)
    opened = [at for at in (claim.reviewed_at, claim.fast_tracked_at) if at is not None]
    opened_at = min(opened) if opened else None
    in_review = claim.status == "submitted"
    for e in sorted(entries, key=lambda e: (e.created_at, e.id)):
        if e.entry_type == "moderator_note" or e.role not in SIDES:
            continue
        opening = e.entry_type == "opening"
        ajout = e.entry_type == AJOUT
        if not opening:
            t.entry_counts[e.role] = t.entry_counts.get(e.role, 0) + 1
        if e.status != "visible":
            if not opening and not ajout:
                t.spent[e.role] += 1
            elif ajout:
                t.ajout_used[e.role] = True
            continue
        if ajout:
            # A claimant's correction written before the claim opened answers a moderator's
            # request for evidence (the claim's opening time is unknown only for claims that
            # were opened by hand; then "still in review" decides).
            before_open = e.created_at < opened_at if opened_at is not None else in_review
            if e.role == "claimant" and before_open:
                t.slots[e.id] = (0, "review")
            else:
                t.ajout_used[e.role] = True
                t.slots[e.id] = (t.replies[e.role], "ajout")
            continue
        if not opening:
            t.replies[e.role] += 1
            t.spent[e.role] += 1
        t.ajout_used[e.role] = False
        t.holder, t.last_reply_by = other_side(e.role), e.role
        t.started_at, t.started_by = e.created_at, e.id
        t.slots[e.id] = (t.replies[e.role], "opening" if opening else "reply")
    return t


def turn_deadline(claim: Claim, t: ThreadTurns, turn_days: int) -> datetime | None:
    """When the holder's turn runs out (None: no clock yet)."""
    if t.holder == "respondent" and not t.answered:
        return claim.response_deadline  # the first answer: set when the claim opened
    if t.started_at is None:
        return None
    return t.started_at + timedelta(days=turn_days)


@dataclass(frozen=True)
class TurnInfo:
    """What one viewer sees of the turns (the page shows exactly this, it decides nothing)."""

    # in_review (not open yet) | open | limit_reached (a moderator decides) | closed
    state: str
    holder: str | None  # claimant | respondent: whose turn (only while open)
    number: int | None  # the turn the holder is on
    turns_per_side: int
    turns_used: dict[str, int]
    entries_per_turn: int
    started_at: datetime | None
    deadline: datetime | None  # until when the holder should write
    overdue: bool
    can_write: bool  # the viewer holds the turn (or answers a moderator's request)
    can_add: bool  # the viewer may write the ajout of their turn now
    next_entry: int | None  # 1 = the reply, 2 = the ajout, None = nothing to write
    late_reply: bool  # writing now reopens a claim closed as "Not answered"
    allowed: list[str] = field(default_factory=list)  # entry types the viewer may post now


def turn_info(
    claim: Claim,
    role: str,
    t: ThreadTurns,
    *,
    turn_days: int,
    late_reply_ok: bool = False,
    now: datetime | None = None,
) -> TurnInfo:
    """late_reply_ok: the claim closed as "Not answered", the viewer is the reported side and
    no newer claim stands in the way (ClaimsService.late_reply_blocked)."""
    now = now or datetime.now(UTC)
    is_side = role in SIDES
    if claim.status in OPEN_STATUSES:
        state = "limit_reached" if t.limit_reached else "open"
    elif claim.status == "submitted":
        state = "in_review"
    else:
        state = "closed"
    asked_for_evidence = (
        state == "in_review" and role == "claimant" and claim.more_evidence_requested_at is not None
    )
    late = is_side and late_reply_ok and state == "closed"
    can_write = is_side and ((state == "open" and t.holder == role) or asked_for_evidence or late)
    can_add = is_side and state in ("open", "limit_reached") and t.can_add(role)
    allowed: list[str] = []
    if can_write:
        if state == "open":
            allowed.append(t.reply_type(role))
        else:
            allowed.append(AJOUT if asked_for_evidence else "response")
    if can_add:
        allowed.append(AJOUT)
    holder = t.holder if state == "open" else None
    deadline = turn_deadline(claim, t, turn_days) if holder else None
    return TurnInfo(
        state=state,
        holder=holder,
        number=t.number if holder else None,
        turns_per_side=t.max_rounds,
        turns_used=dict(t.replies),
        entries_per_turn=ENTRIES_PER_TURN,
        started_at=t.started_at if holder else None,
        deadline=deadline,
        overdue=deadline is not None and now > deadline,
        can_write=can_write,
        can_add=can_add,
        next_entry=1 if can_write else 2 if can_add else None,
        late_reply=late and can_write,
        allowed=allowed,
    )


def new_entry_round(claim: Claim, t: ThreadTurns, role: str, entry_type: str) -> int:
    """The turn number stored in `claim_entries.round`: a reply opens the side's next turn,
    an ajout belongs to its current one (0 = the opening turn, or an answer to a request)."""
    if entry_type == AJOUT:
        n = 0 if claim.status == "submitted" else t.replies[role]
    else:
        n = t.replies[role] + 1
    return min(n, MAX_ROUND)


def refusal(claim: Claim, role: str, entry_type: str, info: TurnInfo, t: ThreadTurns) -> AppError:
    """The error that says why `entry_type` can't be posted now (info.allowed lacks it)."""
    if info.state in ("in_review", "closed") and not info.allowed:
        return ClaimNotOpenError("this claim is not open for replies")
    reply = entry_type in ("response", "rebuttal")
    if info.state == "limit_reached" and (reply or t.holder == role):
        return AppError(
            f"all {t.max_rounds} turns of the thread are used: a moderator decides",
            code="rounds_exhausted",
        )
    if info.state == "open" and t.holder == role:
        return ValidationFailedError(
            f"it's your turn: your next entry must be a {t.reply_type(role)}",
            code="invalid_entry_type",
        )
    if info.state in ("open", "limit_reached"):
        if reply:
            return TurnError("it's the other side's turn")
        if entry_type == AJOUT:
            return TurnError(
                "you already added to this turn: wait for the other side", code="ajout_used"
            )
    return ValidationFailedError("this kind of entry isn't possible now", code="invalid_entry_type")


# ---------- settlement block (THR-4) ----------


def proposal_rights(
    claim: Claim, role: str, resolution: ClaimResolution | None
) -> tuple[bool, bool]:
    """(can_answer, can_withdraw) for the open settlement proposal: the other side accepts or
    declines it, its author may take it back (decline). Only while the claim is open."""
    if resolution is None or role not in SIDES or claim.status not in OPEN_STATUSES:
        return False, False
    mine = resolution.proposed_role == role
    return not mine, mine


# ---------- reading the entries of one or many claims ----------


async def entries_of(session: AsyncSession, claim_ids: list[uuid.UUID]) -> dict[uuid.UUID, list]:
    """The entries (cut down to the columns the turns need) of each claim, in order."""
    out: dict[uuid.UUID, list] = {}
    if not claim_ids:
        return out
    rows = await session.execute(
        select(
            ClaimEntry.id,
            ClaimEntry.claim_id,
            ClaimEntry.role,
            ClaimEntry.entry_type,
            ClaimEntry.status,
            ClaimEntry.created_at,
        )
        .where(ClaimEntry.claim_id.in_(claim_ids))
        .order_by(ClaimEntry.created_at, ClaimEntry.id)
    )
    for row in rows:
        out.setdefault(row.claim_id, []).append(row)
    return out


# ---------- a turn ran out (THR-2) ----------


async def alert_overdue_turns(session: AsyncSession, now: datetime | None = None) -> int:
    """A turn after the first answer ran out of time: every moderator who is not a party is
    told once per turn (in-app, kind `claim.turn_overdue`). The first answer has its own job
    (maintenance.close_unanswered). A side that proposed a settlement is engaging: no alert.
    Returns how many notices were added."""
    now = now or datetime.now(UTC)
    days = int(await get_setting(session, "thread_turn_window_days"))
    max_rounds = int(await get_setting(session, "thread_max_rounds_per_side"))
    # A turn can only be late if the entry that started it is older than the window.
    old_enough = select(ClaimEntry.claim_id).where(
        ClaimEntry.created_at < now - timedelta(days=days)
    )
    claims = list(
        await session.scalars(
            select(Claim).where(Claim.status == "disputed", Claim.id.in_(old_enough))
        )
    )
    if not claims:
        return 0
    moderators = list(
        await session.scalars(
            select(User).where(User.role_code.in_(STAFF_ROLES), User.status == "active")
        )
    )
    entries = await entries_of(session, [c.id for c in claims])
    sent = 0
    for claim in claims:
        t = compute_turns(claim, entries.get(claim.id, []), max_rounds)
        if t.limit_reached:  # nobody can write: it already waits for a moderator's decision
            continue
        deadline = turn_deadline(claim, t, days)
        if deadline is None or deadline >= now:
            continue
        proposal = await session.scalar(
            select(ClaimResolution.proposed_role).where(
                ClaimResolution.claim_id == claim.id,
                ClaimResolution.accepted_at.is_(None),
                ClaimResolution.cancelled_at.is_(None),
            )
        )
        if proposal == t.holder:
            continue
        turn_key = str(t.started_by or claim.id)
        payload = {
            "claim_id": str(claim.id),
            "side": t.holder,
            "turn": t.number,
            "deadline": deadline.isoformat(),
            "turn_key": turn_key,
        }
        for mod in moderators:
            if await party_role(session, mod, claim):
                continue
            already = await session.scalar(
                select(Notification.id).where(
                    Notification.user_id == mod.id,
                    Notification.kind == "claim.turn_overdue",
                    Notification.payload["claim_id"].astext == str(claim.id),
                    Notification.payload["turn_key"].astext == turn_key,
                )
            )
            if not already:
                await notify_user(session, mod.id, "claim.turn_overdue", payload)
                sent += 1
    await session.flush()
    return sent
