"""Store owners: verify ownership of a store profile."""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import AppSettings, CurrentUser, DbSession, require_role
from app.core.crypto import get_crypto
from app.core.errors import NotFoundError, ValidationFailedError
from app.models.identity import Profile
from app.models.ownership import OwnershipChallenge
from app.models.system import Snapshot
from app.models.users import User
from app.services.ownership import OwnershipService, ReviewItem
from app.services.store_check import StoreCheckService

router = APIRouter(prefix="/api/v1", tags=["stores"])

Staff = Annotated[User, Depends(require_role("moderator", "admin"))]
SNAPSHOT_URL_TTL = 300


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


# What the owner reads after an automatic check (by last_check_result).
CHECK_MESSAGES = {
    "code_found": "Code found in your bio: your store is verified.",
    "code_not_found": (
        "We opened your page but didn't find the code. Check the bio is saved and public, "
        "then run the check again."
    ),
    "blocked": (
        "The platform didn't let our automatic check see your page. Upload a screenshot "
        "of your bio showing the code; a moderator will confirm it."
    ),
    "not_found": "This page doesn't exist or isn't public. Check the link.",
    "error": "The check couldn't finish. Try again in a minute.",
    "other_account": (
        "This link now opens a different account than the store on file, so it can't "
        "be verified automatically. A moderator needs to review this store."
    ),
    "store_already_verified": (
        "This store is already verified by another account. A moderator handles ownership changes."
    ),
}


class ChallengeOut(BaseModel):
    id: uuid.UUID
    code: str
    status: str
    method: str | None
    expires_at: datetime
    last_check_result: str | None
    last_check_message: str | None = None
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
            last_check_message=CHECK_MESSAGES.get(c.last_check_result or ""),
            instructions=(
                f"Put {c.code} in your store's bio (or description), then run the check. "
                "If the check is blocked, upload a screenshot of the bio showing the code."
            ),
        )


class ReviewItemOut(ChallengeOut):
    """Staff queue item: which store, who asked, the screenshot to open
    (GET /evidence/{evidence_id}/view?variant=original, audited) and whether the
    store already has a verified owner (approving is then refused)."""

    store: StoreOut
    requested_by: uuid.UUID
    requested_at: datetime
    evidence_id: uuid.UUID | None
    snapshot_id: uuid.UUID | None  # last automatic check (GET /moderation/snapshots/{id})
    attempts: int
    store_currently_verified: bool
    verified_by_requester: bool

    @classmethod
    def of_item(cls, item: ReviewItem) -> "ReviewItemOut":
        c = item.challenge
        return cls(
            **ChallengeOut.of(c).model_dump(),
            store=StoreOut.of(item.profile),
            requested_by=c.user_id,
            requested_at=c.created_at,
            evidence_id=c.evidence_id,
            snapshot_id=c.snapshot_id,
            attempts=c.attempts,
            store_currently_verified=item.store_currently_verified,
            verified_by_requester=item.verified_by_requester,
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
    active: bool  # False: verification lapsed, verify again to keep store features
    badge: str  # "owner verified" | "verification expired", never "trusted"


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
    taken_at: datetime
    store: StoreOut | None
    result: str  # ok | blocked | not_found | error | other_account
    final_url: str | None
    title: str | None
    description: str | None
    has_screenshot: bool
    screenshot_url: str | None  # short-lived link to the page screenshot
    expires_in: int = SNAPSHOT_URL_TTL

    @classmethod
    def of(cls, snap: Snapshot, profile: Profile | None, screenshot_url: str | None):
        return cls(
            id=snap.id,
            taken_at=snap.created_at,
            store=StoreOut.of(profile) if profile else None,
            result=snap.result,
            final_url=snap.final_url,
            title=snap.title,
            description=snap.description,
            has_screenshot=snap.screenshot_key is not None,
            screenshot_url=screenshot_url,
        )


def _screenshot_url(request: Request, bucket: str, snap: Snapshot) -> str | None:
    if not snap.screenshot_key:
        return None
    return request.app.state.s3_public.generate_presigned_url(
        "get_object",
        Params={"Bucket": bucket, "Key": snap.screenshot_key},
        ExpiresIn=SNAPSHOT_URL_TTL,
    )


@router.post("/stores/ownership/{challenge_id}/check", response_model=ChallengeOut)
async def run_check(challenge_id: uuid.UUID, user: CurrentUser, checker: Checker) -> ChallengeOut:
    """Queue an automatic check of the public bio. Poll GET .../{id} for the result."""
    challenge = await checker.request_check(user, challenge_id)
    await checker.s.commit()
    return ChallengeOut.of(challenge)


@router.post("/moderation/profiles/snapshot", response_model=SnapshotOut)
async def snapshot_profile(
    body: SnapshotIn, request: Request, settings: AppSettings, _: Staff, checker: Checker
) -> SnapshotOut:
    """Staff: open a store page now (10-30 s) and keep a snapshot (HTML + screenshot)."""
    ident, _ = await checker.identity.add("profile", body.url, source="snapshot")
    profile = await checker.s.scalar(select(Profile).where(Profile.identifier_id == ident.id))
    if profile is None:
        raise ValidationFailedError("that link is not a store profile", code="not_a_store")
    await checker.s.commit()  # no DB transaction held while the browser runs
    page = await checker.fetch(profile.url)
    profile = await checker.s.get_one(
        Profile, profile.id, with_for_update=True, populate_existing=True
    )
    snap, _ = await checker.snapshot_profile(profile, page)
    await checker.s.commit()
    url = _screenshot_url(request, settings.s3_bucket_evidence, snap)
    return SnapshotOut.of(snap, profile, url)


@router.get("/moderation/snapshots/{snapshot_id}", response_model=SnapshotOut)
async def get_snapshot(
    snapshot_id: uuid.UUID, request: Request, settings: AppSettings, _: Staff, session: DbSession
) -> SnapshotOut:
    """Staff: a saved page snapshot (e.g. the last automatic ownership check)."""
    snap = await session.get(Snapshot, snapshot_id)
    if snap is None:
        raise NotFoundError("snapshot not found")
    profile = await session.get(Profile, snap.target_id) if snap.target_type == "profile" else None
    url = _screenshot_url(request, settings.s3_bucket_evidence, snap)
    return SnapshotOut.of(snap, profile, url)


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
    """Lapsed verifications are listed too (active=false) so the owner can re-verify."""
    return [
        MyStoreOut(
            store=StoreOut.of(v.profile),
            verified_since=v.period.started_at,
            valid_until=v.period.valid_until,
            active=v.active,
            badge="owner verified" if v.active else "verification expired",
        )
        for v in await svc.my_stores(user, active_only=False)
    ]


@router.get("/moderation/ownership", response_model=list[ReviewItemOut])
async def review_queue(_: Staff, svc: Service) -> list[ReviewItemOut]:
    """Screenshot verifications waiting for a moderator, oldest first."""
    return [ReviewItemOut.of_item(item) for item in await svc.review_queue()]


@router.post("/moderation/ownership/{challenge_id}/decision", response_model=ChallengeOut)
async def decide(
    challenge_id: uuid.UUID, body: DecisionIn, mod: Staff, svc: Service
) -> ChallengeOut:
    challenge = await svc.decide(mod, challenge_id, body.decision == "approve", body.reason)
    await svc.s.commit()
    return ChallengeOut.of(challenge)
