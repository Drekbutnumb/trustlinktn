"""Appeals: users contest a moderator decision; a different moderator decides."""

import uuid
from datetime import datetime
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field

from app.api.deps import CurrentUserAllowSuspended, DbSession, RedisDep, require_role
from app.core.crypto import get_crypto
from app.models.credibility import Appeal
from app.models.users import User
from app.services.appeals import AppealService, StaffAppeal

router = APIRouter(prefix="/api/v1", tags=["appeals"])
Staff = Annotated[User, Depends(require_role("moderator", "admin"))]


def get_service(session: DbSession, redis: RedisDep) -> AppealService:
    return AppealService(session, redis, get_crypto())


Service = Annotated[AppealService, Depends(get_service)]


class AppealIn(BaseModel):
    target_type: Literal["claim_outcome", "ownership_rejection", "sanction"] = Field(
        description="what you contest: a moderator's claim outcome, a rejected store "
        "verification, or a sanction on your account"
    )
    target_id: uuid.UUID = Field(description="the claim, verification or sanction id")
    text: str = Field(min_length=20, max_length=3000, description="why the decision is wrong")


class AppealOut(BaseModel):
    id: uuid.UUID
    target_type: str
    target_id: uuid.UUID
    text: str
    status: str
    decision_reason: str | None
    created_at: datetime
    decided_at: datetime | None

    @classmethod
    def of(cls, a: Appeal) -> "AppealOut":
        return cls(
            id=a.id,
            target_type=a.target_type,
            target_id=a.target_id,
            text=a.text,
            status=a.status,
            decision_reason=a.decision_reason,
            created_at=a.created_at,
            decided_at=a.decided_at,
        )


class StaffAppealOut(AppealOut):
    appellant_id: uuid.UUID
    # What was decided (claim outcome + reason / sanction kind, reason, dates /
    # store, screenshot evidence id, rejection reason).
    context: dict[str, Any]
    # False: the decision changed since the appeal was filed; it can only be upheld.
    decision_current: bool

    @classmethod
    def of_staff(cls, item: StaffAppeal) -> "StaffAppealOut":
        return cls(
            **AppealOut.of(item.appeal).model_dump(),
            appellant_id=item.appeal.appellant_id,
            context=item.context,
            decision_current=item.decision_current,
        )


class AppealDecisionIn(BaseModel):
    decision: Literal["uphold", "overturn"] = Field(
        description="overturn: the decision is undone (claim reopened, store verified, "
        "sanction lifted)"
    )
    reason: str = Field(min_length=10, max_length=2000, description="shown to the appellant")


@router.post(
    "/appeals",
    response_model=AppealOut,
    status_code=status.HTTP_201_CREATED,
    summary="Appeal a decision",
)
async def file_appeal(body: AppealIn, user: CurrentUserAllowSuspended, svc: Service) -> AppealOut:
    """Signed-in user the decision is about (a suspended account can still appeal, its
    suspension included). Once per decision, within the appeal window. Returns the
    appeal; another moderator decides it.

    Errors: `404 not_found`, `409 already_appealed`, `400 not_appealable` (not a
    moderator decision, not a rejection, or no longer active), `400
    appeal_window_passed`."""
    appeal = await svc.file(user, body.target_type, body.target_id, body.text)
    await svc.s.commit()
    return AppealOut.of(appeal)


@router.get("/me/appeals", response_model=list[AppealOut], summary="My appeals")
async def list_my_appeals(user: CurrentUserAllowSuspended, svc: Service) -> list[AppealOut]:
    """Signed-in user (a suspended account too). Your appeals and their decisions."""
    return [AppealOut.of(a) for a in await svc.mine(user)]


@router.get("/moderation/appeals", response_model=list[StaffAppealOut], summary="Appeals to decide")
async def list_appeal_queue(mod: Staff, svc: Service) -> list[StaffAppealOut]:
    """Moderator or admin. Open appeals you can decide (never your own decisions), with
    what was decided and whether that decision is still current.

    Errors: `403 forbidden`."""
    return [StaffAppealOut.of_staff(item) for item in await svc.queue(mod)]


@router.post(
    "/moderation/appeals/{appeal_id}/decision",
    response_model=AppealOut,
    summary="Decide an appeal",
)
async def decide_appeal(
    appeal_id: uuid.UUID, body: AppealDecisionIn, mod: Staff, svc: Service
) -> AppealOut:
    """Moderator or admin who didn't take the appealed decision (account suspensions and
    staff sanctions: admin only). Returns the decided appeal.

    Errors: `403 forbidden`, `403 conflict_of_interest`, `403 admin_only`, `404
    not_found`, `400 appeal_closed` (already decided), `409 appeal_moot` (the decision
    changed since: uphold to close it), `409 newer_claim_open` (the reporter has a newer
    open claim on this target)."""
    appeal = await svc.decide(mod, appeal_id, body.decision == "overturn", body.reason)
    await svc.s.commit()
    return AppealOut.of(appeal)
