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
ENTRIES_PER_TURN = 2
AJOUT = "correction"
MAX_ROUND = 20


def other_side(role: str) -> str:
    return "respondent" if role == "claimant" else "claimant"


class TurnError(AppError):
    status_code = 409
    code = "not_your_turn"


@dataclass
class ThreadTurns:
    max_rounds: int
    holder: str = "respondent"
    last_reply_by: str = "claimant"
    started_at: datetime | None = None
    started_by: uuid.UUID | None = None
    replies: dict[str, int] = field(default_factory=lambda: {"claimant": 0, "respondent": 0})
    spent: dict[str, int] = field(default_factory=lambda: {"claimant": 0, "respondent": 0})
    ajout_used: dict[str, bool] = field(
        default_factory=lambda: {"claimant": False, "respondent": False}
    )
    entry_counts: dict[str, int] = field(default_factory=dict)
    slots: dict[uuid.UUID, tuple[int, str]] = field(default_factory=dict)

    @property
    def answered(self) -> bool:
        return self.replies["respondent"] > 0

    @property
    def limit_reached(self) -> bool:
        return self.spent[self.holder] >= self.max_rounds

    @property
    def number(self) -> int:
        return self.replies[self.holder] + 1

    def can_add(self, role: str) -> bool:
        return role in SIDES and self.last_reply_by == role and not self.ajout_used[role]

    def reply_type(self, role: str) -> str:
        return "response" if role == "respondent" and not self.answered else "rebuttal"


def compute_turns(claim: Claim, entries: list[Any], max_rounds: int) -> ThreadTurns:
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
    if t.holder == "respondent" and not t.answered:
        return claim.response_deadline
    if t.started_at is None:
        return None
    return t.started_at + timedelta(days=turn_days)


@dataclass(frozen=True)
class TurnInfo:
    state: str
    holder: str | None
    number: int | None
    turns_per_side: int
    turns_used: dict[str, int]
    entries_per_turn: int
    started_at: datetime | None
    deadline: datetime | None
    overdue: bool
    can_write: bool
    can_add: bool
    next_entry: int | None
    late_reply: bool
    allowed: list[str] = field(default_factory=list)


def turn_info(
    claim: Claim,
    role: str,
    t: ThreadTurns,
    *,
    turn_days: int,
    late_reply_ok: bool = False,
    now: datetime | None = None,
) -> TurnInfo:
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
    if entry_type == AJOUT:
        n = 0 if claim.status == "submitted" else t.replies[role]
    else:
        n = t.replies[role] + 1
    return min(n, MAX_ROUND)


def refusal(claim: Claim, role: str, entry_type: str, info: TurnInfo, t: ThreadTurns) -> AppError:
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


def proposal_rights(
    claim: Claim, role: str, resolution: ClaimResolution | None
) -> tuple[bool, bool]:
    if resolution is None or role not in SIDES or claim.status not in OPEN_STATUSES:
        return False, False
    mine = resolution.proposed_role == role
    return not mine, mine


async def entries_of(session: AsyncSession, claim_ids: list[uuid.UUID]) -> dict[uuid.UUID, list]:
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


async def alert_overdue_turns(session: AsyncSession, now: datetime | None = None) -> int:
    now = now or datetime.now(UTC)
    days = int(await get_setting(session, "thread_turn_window_days"))
    max_rounds = int(await get_setting(session, "thread_max_rounds_per_side"))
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
        if t.limit_reached:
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
