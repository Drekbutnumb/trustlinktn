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
    target_type: Literal["claim_outcome", "ownership_rejection", "sanction"]
    target_id: uuid.UUID
    text: str = Field(min_length=20, max_length=3000)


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


class DecisionIn(BaseModel):
    decision: Literal["uphold", "overturn"]
    reason: str = Field(min_length=10, max_length=2000)


@router.post("/appeals", response_model=AppealOut, status_code=status.HTTP_201_CREATED)
async def file_appeal(body: AppealIn, user: CurrentUserAllowSuspended, svc: Service) -> AppealOut:
    """A suspended account can still appeal (its suspension included)."""
    appeal = await svc.file(user, body.target_type, body.target_id, body.text)
    await svc.s.commit()
    return AppealOut.of(appeal)


@router.get("/me/appeals", response_model=list[AppealOut])
async def my_appeals(user: CurrentUserAllowSuspended, svc: Service) -> list[AppealOut]:
    return [AppealOut.of(a) for a in await svc.mine(user)]


@router.get("/moderation/appeals", response_model=list[StaffAppealOut])
async def appeal_queue(mod: Staff, svc: Service) -> list[StaffAppealOut]:
    """Open appeals you can decide (never your own decisions), with their context."""
    return [StaffAppealOut.of_staff(item) for item in await svc.queue(mod)]


@router.post("/moderation/appeals/{appeal_id}/decision", response_model=AppealOut)
async def decide(appeal_id: uuid.UUID, body: DecisionIn, mod: Staff, svc: Service) -> AppealOut:
    appeal = await svc.decide(mod, appeal_id, body.decision == "overturn", body.reason)
    await svc.s.commit()
    return AppealOut.of(appeal)
