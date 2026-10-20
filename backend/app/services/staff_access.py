import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ValidationFailedError
from app.models.claims import Claim, Evidence
from app.models.credibility import Appeal
from app.models.system import AuditLog
from app.models.users import User
from app.services.audit import audit
from app.services.auth import ForbiddenError
from app.services.public_disputes import auto_published
from app.services.settings import get_setting

GRANT_ACTION = "claim.original_access"
VIEW_ACTION = "evidence.view_original"
AUTO_REASONS = ("assigned_case", "decided_case", "open_case")
OPEN_CASE_STATUSES = ("submitted", "awaiting_response", "disputed")
NOTE_MAX = 300


class OriginalReasonRequiredError(ForbiddenError):
    code = "original_reason_required"


@dataclass
class OriginalAccess:
    reason: str | None
    auto: bool
    until: datetime | None = None
    reasons: list[str] = field(default_factory=list)

    @property
    def needs_reason(self) -> bool:
        return self.reason is None


async def reason_codes(session: AsyncSession) -> list[str]:
    return [str(r) for r in await get_setting(session, "staff_original_reasons")]


async def case_reason(session: AsyncSession, staff: User, claim: Claim) -> str | None:
    if claim.assigned_to == staff.id:
        return "assigned_case"
    if staff.id in (claim.reviewed_by, claim.outcome_set_by):
        return "decided_case"
    appeals = list(
        (
            await session.execute(
                select(Appeal.status, Appeal.decided_by).where(
                    Appeal.target_type == "claim_outcome", Appeal.target_id == claim.id
                )
            )
        ).all()
    )
    if any(decider == staff.id for _, decider in appeals):
        return "decided_case"
    waiting_final = (
        auto_published(claim)
        and claim.reviewed_by is None
        and claim.status != "removed_by_moderation"
    )
    if (
        claim.status in OPEN_CASE_STATUSES
        or waiting_final
        or any(status == "open" for status, _ in appeals)
    ):
        return "open_case"
    return None


async def _granted(
    session: AsyncSession, staff: User, claim_id: uuid.UUID
) -> tuple[str, datetime] | None:
    minutes = int(await get_setting(session, "staff_original_grant_minutes"))
    since = datetime.now(UTC) - timedelta(minutes=minutes)
    row = await session.scalar(
        select(AuditLog)
        .where(
            AuditLog.actor_id == staff.id,
            AuditLog.action == GRANT_ACTION,
            AuditLog.target_type == "claim",
            AuditLog.target_id == str(claim_id),
            AuditLog.created_at >= since,
        )
        .order_by(AuditLog.created_at.desc())
        .limit(1)
    )
    if row is None:
        return None
    return str((row.detail or {}).get("reason")), row.created_at + timedelta(minutes=minutes)


async def original_access(session: AsyncSession, staff: User, claim: Claim) -> OriginalAccess:
    auto = await case_reason(session, staff, claim)
    reasons = await reason_codes(session)
    if auto is not None:
        return OriginalAccess(auto, True, reasons=reasons)
    granted = await _granted(session, staff, claim.id)
    if granted is not None:
        return OriginalAccess(granted[0], False, granted[1], reasons)
    return OriginalAccess(None, False, reasons=reasons)


async def grant(
    session: AsyncSession, staff: User, claim: Claim, reason: str, note: str | None
) -> OriginalAccess:
    if reason not in await reason_codes(session):
        raise ValidationFailedError("choose one of the listed reasons", code="invalid_reason")
    clean = " ".join((note or "").split())[:NOTE_MAX] or None
    audit(session, staff.id, GRANT_ACTION, "claim", claim.id, {"reason": reason, "note": clean})
    await session.flush()
    return await original_access(session, staff, claim)


def masking_work(claim: Claim, ev: Evidence) -> bool:
    return (
        ev.redacted_key is None
        and claim.case_number is not None
        and claim.visibility == "public"
        and claim.status != "removed_by_moderation"
    )


async def reason_for_view(
    session: AsyncSession, staff: User, claim: Claim | None, ev: Evidence
) -> dict:
    if claim is None:
        return {"reason": "not_a_claim", "auto": True}
    if masking_work(claim, ev):
        return {"reason": "open_case", "auto": True, "claim_id": str(claim.id)}
    access = await original_access(session, staff, claim)
    if access.needs_reason:
        err = OriginalReasonRequiredError(
            "this case is not yours: say why you open its originals",
        )
        err.extra = {"claim_id": str(claim.id), "reasons": access.reasons}
        raise err
    return {"reason": access.reason, "auto": access.auto, "claim_id": str(claim.id)}


async def staff_original_views(
    session: AsyncSession, since: datetime
) -> dict[uuid.UUID, tuple[int, int]]:
    out: dict[uuid.UUID, list[int]] = {}
    rows = await session.execute(
        select(AuditLog.actor_id, AuditLog.detail).where(
            AuditLog.action == VIEW_ACTION,
            AuditLog.created_at >= since,
            AuditLog.actor_id.is_not(None),
        )
    )
    for actor, detail in rows.all():
        counts = out.setdefault(actor, [0, 0])
        counts[0] += 1
        if (detail or {}).get("auto") is False:
            counts[1] += 1
    return {k: (v[0], v[1]) for k, v in out.items()}


async def cases_handled(
    session: AsyncSession, staff_ids: list[uuid.UUID], since: datetime
) -> dict[uuid.UUID, int]:
    if not staff_ids:
        return {}
    rows = await session.execute(
        select(AuditLog.actor_id, AuditLog.target_id)
        .where(
            AuditLog.actor_id.in_(staff_ids),
            AuditLog.created_at >= since,
            AuditLog.target_type.in_(("claim", "appeal")),
            or_(AuditLog.action.like("claim.%"), AuditLog.action.like("appeal.%")),
            AuditLog.action != GRANT_ACTION,
        )
        .distinct()
    )
    out: dict[uuid.UUID, int] = {}
    for actor, _ in rows.all():
        out[actor] = out.get(actor, 0) + 1
    return out
