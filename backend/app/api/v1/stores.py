"""Store owners: verify ownership of a store profile."""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import AppSettings, CurrentUser, DbSession, require_role
from app.core.crypto import get_crypto
from app.core.errors import ValidationFailedError
from app.models.identity import Profile
from app.models.ownership import OwnershipChallenge
from app.models.users import User
from app.services.ownership import OwnershipService
from app.services.store_check import StoreCheckService

router = APIRouter(prefix="/api/v1", tags=["stores"])

Staff = Annotated[User, Depends(require_role("moderator", "admin"))]


def get_ownership_service(session: DbSession) -> OwnershipService:
    return OwnershipService(session, get_crypto())


Service = Annotated[OwnershipService, Depends(get_ownership_service)]


class StoreOut(BaseModel):
    platform: str
    handle: str | None
    url: str

    @classmethod
    def of(cls, p: Profile) -> "StoreOut":
        return cls(platform=p.platform_code, handle=p.current_handle, url=p.url)


class ChallengeOut(BaseModel):
    id: uuid.UUID
    code: str
    status: str
    method: str | None
    expires_at: datetime
    last_check_result: str | None
    instructions: str

    @classmethod
    def of(cls, c: OwnershipChallenge) -> "ChallengeOut":
        return cls(
            id=c.id,
            code=c.code,
            status=c.status,
            method=c.method,
            expires_at=c.expires_at,
            last_check_result=c.last_check_result,
            instructions=(
                f"Put {c.code} in your store's bio (or description), then run the check. "
                "If the check is blocked, upload a screenshot of the bio showing the code."
            ),
        )


class StartIn(BaseModel):
    url: str = Field(min_length=3, max_length=2048)


class StartOut(BaseModel):
    challenge: ChallengeOut
    store: StoreOut


class ScreenshotIn(BaseModel):
    evidence_id: uuid.UUID


class MyStoreOut(BaseModel):
    store: StoreOut
    verified_since: datetime
    valid_until: datetime
    badge: str = "owner verified"  # never "trusted"


class DecisionIn(BaseModel):
    decision: Literal["approve", "reject"]
    reason: str = Field(min_length=5, max_length=1000)


@router.post("/stores/ownership", response_model=StartOut, status_code=status.HTTP_201_CREATED)
async def start_verification(body: StartIn, user: CurrentUser, svc: Service) -> StartOut:
    challenge, profile = await svc.start(user, body.url)
    await svc.s.commit()
    return StartOut(challenge=ChallengeOut.of(challenge), store=StoreOut.of(profile))


@router.get("/stores/ownership/{challenge_id}", response_model=ChallengeOut)
async def get_verification(
    challenge_id: uuid.UUID, user: CurrentUser, svc: Service
) -> ChallengeOut:
    return ChallengeOut.of(await svc.get_own(user, challenge_id))


def get_store_check(
    request: Request, session: DbSession, settings: AppSettings
) -> StoreCheckService:
    return StoreCheckService(
        session, request.app.state.s3, settings.s3_bucket_evidence, get_crypto()
    )


Checker = Annotated[StoreCheckService, Depends(get_store_check)]


class SnapshotIn(BaseModel):
    url: str = Field(min_length=3, max_length=2048)


class SnapshotOut(BaseModel):
    id: uuid.UUID
    result: str  # ok | blocked | not_found | error
    final_url: str | None
    title: str | None
    description: str | None
    has_screenshot: bool


@router.post("/stores/ownership/{challenge_id}/check", response_model=ChallengeOut)
async def run_check(challenge_id: uuid.UUID, user: CurrentUser, checker: Checker) -> ChallengeOut:
    """Queue an automatic check of the public bio. Poll GET .../{id} for the result."""
    challenge = await checker.request_check(user, challenge_id)
    await checker.s.commit()
    return ChallengeOut.of(challenge)


@router.post("/moderation/profiles/snapshot", response_model=SnapshotOut)
async def snapshot_profile(body: SnapshotIn, _: Staff, checker: Checker) -> SnapshotOut:
    """Staff: open a store page now and keep a snapshot (HTML + screenshot)."""
    ident, _ = await checker.identity.add("profile", body.url, source="snapshot")
    profile = await checker.s.scalar(select(Profile).where(Profile.identifier_id == ident.id))
    if profile is None:
        raise ValidationFailedError("that link is not a store profile", code="not_a_store")
    snap, _ = await checker.snapshot_profile(profile)
    await checker.s.commit()
    return SnapshotOut(
        id=snap.id,
        result=snap.result,
        final_url=snap.final_url,
        title=snap.title,
        description=snap.description,
        has_screenshot=snap.screenshot_key is not None,
    )


@router.post("/stores/ownership/{challenge_id}/screenshot", response_model=ChallengeOut)
async def submit_screenshot(
    challenge_id: uuid.UUID, body: ScreenshotIn, user: CurrentUser, svc: Service
) -> ChallengeOut:
    """Fallback when the platform blocks automatic checks: a moderator reviews it."""
    challenge = await svc.submit_screenshot(user, challenge_id, body.evidence_id)
    await svc.s.commit()
    return ChallengeOut.of(challenge)


@router.get("/stores/mine", response_model=list[MyStoreOut])
async def my_stores(user: CurrentUser, svc: Service) -> list[MyStoreOut]:
    return [
        MyStoreOut(
            store=StoreOut.of(v.profile),
            verified_since=v.period.started_at,
            valid_until=v.period.valid_until,
        )
        for v in await svc.my_stores(user)
    ]


@router.get("/moderation/ownership", response_model=list[ChallengeOut])
async def review_queue(_: Staff, svc: Service) -> list[ChallengeOut]:
    return [ChallengeOut.of(c) for c in await svc.review_queue()]


@router.post("/moderation/ownership/{challenge_id}/decision", response_model=ChallengeOut)
async def decide(
    challenge_id: uuid.UUID, body: DecisionIn, mod: Staff, svc: Service
) -> ChallengeOut:
    challenge = await svc.decide(mod, challenge_id, body.decision == "approve", body.reason)
    await svc.s.commit()
    return ChallengeOut.of(challenge)
