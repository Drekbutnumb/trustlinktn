import asyncio
import uuid
from datetime import datetime
from typing import Annotated, Literal

from botocore.exceptions import ClientError
from fastapi import APIRouter, Depends, Request, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import (
    AppSettings,
    CurrentUser,
    CurrentUserAllowSuspended,
    DbSession,
    get_auth_service,
    require_role,
)
from app.core.crypto import get_crypto
from app.core.errors import NotFoundError, ValidationFailedError
from app.models.community import Media
from app.models.identity import Identifier, Profile
from app.models.images import Image
from app.models.ownership import OwnershipChallenge
from app.models.stores import StoreDetails
from app.models.system import Snapshot
from app.models.users import User
from app.services.auth import AuthService
from app.services.business_phone import BusinessPhoneService, format_phone
from app.services.native_store import shown_valid_until
from app.services.ownership import EMAIL_METHOD, OwnChallenge, OwnershipService, ReviewItem
from app.services.store_check import StoreCheckService, bio_key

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


CHECK_MESSAGES = {
    "code_found": "Code found in your bio: your store is verified.",
    "code_not_found": (
        "We opened your page but didn't find the code. Check the bio is saved and public, "
        "then run the check again."
    ),
    "code_in_page_body": (
        "We found the code on your page, but not in your bio or description, where only you "
        "can write. A moderator will check who published it; the answer comes in your "
        "notifications."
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
                "Confirm your account's e-mail address (the link or the 6-digit code we "
                "sent): it verifies your store born on TrustLinkTN."
                if c.method == EMAIL_METHOD
                else f"Put {c.code} in your store's bio (or description), then run the check. "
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
    snapshot_id: uuid.UUID | None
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
    url: str = Field(
        min_length=3,
        max_length=2048,
        description="link to the store page (Facebook, Instagram, TikTok, Tayara...)",
        examples=["https://www.instagram.com/some.store"],
    )


class StartOut(BaseModel):
    challenge: ChallengeOut
    store: StoreOut


class ScreenshotIn(BaseModel):
    evidence_id: uuid.UUID = Field(
        description="a completed upload (kind profile_screenshot) of the bio showing the code"
    )


class MyStoreOut(BaseModel):
    profile_id: uuid.UUID
    store: StoreOut
    verified_since: datetime
    valid_until: datetime | None
    active: bool
    badge: str
    verification_kind: Literal["social", "native"]
    business_phone: str | None


class OwnershipDecisionIn(BaseModel):
    decision: Literal["approve", "reject"]
    reason: str = Field(
        min_length=5, max_length=1000, description="shown to the requester (and in appeals)"
    )


@router.post(
    "/stores/ownership",
    response_model=StartOut,
    status_code=status.HTTP_201_CREATED,
    summary="Start a store ownership verification",
)
async def start_store_verification(body: StartIn, user: CurrentUser, svc: Service) -> StartOut:
    """Signed-in, active user. Returns a code to put in the store's bio (or reuses your
    open verification of that store) and the store as recognised from the link.
    Errors: `422 not_a_store` (not a store profile link, or a store page on TrustLinkTN:
    those are verified by the e-mail), `422 profile_link_needed`
    (a share or listing link: send the store's own profile link), `422
    invalid_identifier`, `409
    store_already_verified` (another account owns it: a moderator handles changes)."""
    challenge, profile = await svc.start(user, body.url)
    await svc.s.commit()
    return StartOut(challenge=ChallengeOut.of(challenge), store=StoreOut.of(profile))


@router.get(
    "/stores/ownership/{challenge_id}",
    response_model=ChallengeOut,
    summary="Read my store verification",
)
async def get_store_verification(
    challenge_id: uuid.UUID, user: CurrentUser, svc: Service
) -> ChallengeOut:
    """The user who started it. Poll it after `runStoreCheck`: `status`,
    `last_check_result` and a ready-to-show `last_check_message`.
    Errors: `404 not_found`."""
    return ChallengeOut.of(await svc.get_own(user, challenge_id))


def get_store_check(
    request: Request, session: DbSession, settings: AppSettings
) -> StoreCheckService:
    return StoreCheckService(
        session, request.app.state.s3, settings.s3_bucket_evidence, get_crypto()
    )


Checker = Annotated[StoreCheckService, Depends(get_store_check)]


class SnapshotIn(BaseModel):
    url: str = Field(
        min_length=3,
        max_length=2048,
        description="link to the store page to open now",
        examples=["https://www.tiktok.com/@some.store"],
    )


class SnapshotOut(BaseModel):
    id: uuid.UUID
    taken_at: datetime
    store: StoreOut | None
    result: str
    final_url: str | None
    title: str | None
    description: str | None
    has_screenshot: bool
    screenshot_url: str | None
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


@router.post(
    "/stores/ownership/{challenge_id}/check",
    response_model=ChallengeOut,
    summary="Check the store bio for the code",
)
async def run_store_check(
    challenge_id: uuid.UUID, user: CurrentUser, checker: Checker
) -> ChallengeOut:
    """The user who started the verification. Queues an automatic check of the public
    bio and returns the verification; poll `getStoreVerification` for the result.
    Errors: `404 not_found`, `400 challenge_closed` (already waiting for a moderator, or
    a store born on TrustLinkTN: confirm the e-mail instead), `400 too_many_checks`
    (upload a screenshot instead)."""
    challenge = await checker.request_check(user, challenge_id)
    await checker.s.commit()
    return ChallengeOut.of(challenge)


@router.post(
    "/moderation/profiles/snapshot",
    response_model=SnapshotOut,
    summary="Snapshot a store page now",
)
async def snapshot_profile(
    body: SnapshotIn, request: Request, settings: AppSettings, _: Staff, checker: Checker
) -> SnapshotOut:
    """Moderator or admin. Opens a store page now (10-30 s) and keeps a snapshot (HTML +
    screenshot). Returns the snapshot with a short-lived screenshot link.
    Errors: `403 forbidden`, `422 not_a_store`, `422 invalid_identifier`."""
    ident, _ = await checker.identity.add("profile", body.url, source="snapshot")
    profile = await checker.s.scalar(select(Profile).where(Profile.identifier_id == ident.id))
    if profile is None:
        raise ValidationFailedError("that link is not a store profile", code="not_a_store")
    await checker.s.commit()
    page = await checker.fetch(profile.url)
    profile = await checker.s.get_one(
        Profile, profile.id, with_for_update=True, populate_existing=True
    )
    snap, _ = await checker.snapshot_profile(profile, page)
    await checker.s.commit()
    url = _screenshot_url(request, settings.s3_bucket_evidence, snap)
    return SnapshotOut.of(snap, profile, url)


@router.get(
    "/moderation/snapshots/{snapshot_id}", response_model=SnapshotOut, summary="Read a snapshot"
)
async def get_snapshot(
    snapshot_id: uuid.UUID, request: Request, settings: AppSettings, _: Staff, session: DbSession
) -> SnapshotOut:
    """Moderator or admin. A saved page snapshot (e.g. the last automatic ownership
    check), with a short-lived screenshot link.
    Errors: `403 forbidden`, `404 not_found`."""
    snap = await session.get(Snapshot, snapshot_id)
    if snap is None:
        raise NotFoundError("snapshot not found")
    profile = await session.get(Profile, snap.target_id) if snap.target_type == "profile" else None
    url = _screenshot_url(request, settings.s3_bucket_evidence, snap)
    return SnapshotOut.of(snap, profile, url)


class StoreReceiptOut(BaseModel):
    """What the automatic check read on the store's page when it found the code: the
    page's title and description, a short-lived link to its screenshot and, when the
    page has a profile header (logo, name, bio), a close-up of it (`bio_url`). `picture_url`:
    the store's logo (taken from the page's own profile picture when the store had none), or
    the page's picture while it is being copied; `null` until one is ready."""

    challenge_id: uuid.UUID
    status: str
    store: StoreOut
    taken_at: datetime
    title: str | None
    description: str | None
    screenshot_url: str | None
    bio_url: str | None
    picture_url: str | None
    expires_in: int = SNAPSHOT_URL_TTL


async def _picture_key(session, profile_id: uuid.UUID, snap: Snapshot) -> str | None:
    details = await session.get(StoreDetails, profile_id)
    if details is not None and details.logo_media_id is not None:
        media = await session.get(Media, details.logo_media_id)
        if media is not None and media.storage_key:
            return media.storage_key
    if not snap.image_url:
        return None
    return await session.scalar(
        select(Image.storage_key)
        .where(
            Image.profile_id == profile_id,
            Image.source == "store_photo",
            Image.source_url == snap.image_url,
            Image.status == "indexed",
            Image.storage_key.is_not(None),
        )
        .order_by(Image.created_at.desc())
        .limit(1)
    )


def _bio_url(request: Request, bucket: str, snap: Snapshot) -> str | None:
    key = bio_key(snap.id)
    try:
        request.app.state.s3.head_object(Bucket=bucket, Key=key)
    except ClientError:
        return None
    return request.app.state.s3_public.generate_presigned_url(
        "get_object", Params={"Bucket": bucket, "Key": key}, ExpiresIn=SNAPSHOT_URL_TTL
    )


@router.get(
    "/stores/ownership/{challenge_id}/receipt",
    response_model=StoreReceiptOut,
    summary="What the check read on my store's page",
)
async def get_store_receipt(
    challenge_id: uuid.UUID,
    request: Request,
    settings: AppSettings,
    user: CurrentUser,
    svc: Service,
) -> StoreReceiptOut:
    """The user who started the verification. The page reading saved by the last automatic
    check (shown after the code is found, so the owner sees what was read).
    Errors: `404 not_found` (not yours, or no reading saved)."""
    challenge = await svc.get_own(user, challenge_id)
    snap = await svc.s.get(Snapshot, challenge.snapshot_id) if challenge.snapshot_id else None
    if snap is None:
        raise NotFoundError("no page reading for this verification")
    profile = await svc.s.get_one(Profile, challenge.profile_id)
    picture_key = await _picture_key(svc.s, profile.id, snap)
    bucket = settings.s3_bucket_evidence
    return StoreReceiptOut(
        challenge_id=challenge.id,
        status=challenge.status,
        store=StoreOut.of(profile),
        taken_at=snap.created_at,
        title=snap.title,
        description=snap.description,
        screenshot_url=_screenshot_url(request, settings.s3_bucket_evidence, snap),
        bio_url=await asyncio.to_thread(_bio_url, request, bucket, snap),
        picture_url=request.app.state.s3_public.generate_presigned_url(
            "get_object", Params={"Bucket": bucket, "Key": picture_key}, ExpiresIn=SNAPSHOT_URL_TTL
        )
        if picture_key
        else None,
    )


@router.post(
    "/stores/ownership/{challenge_id}/withdraw",
    response_model=ChallengeOut,
    summary="This is not my account: undo the verification",
)
async def withdraw_store_verification(
    challenge_id: uuid.UUID, user: CurrentUser, svc: Service
) -> ChallengeOut:
    """The user whose check verified the store. Ends that ownership at once (the account
    keeps a buyer's rights) and marks the verification `withdrawn`.
    Errors: `404 not_found`, `409 challenge_closed` (not the verification that made
    you the owner, or already ended)."""
    challenge = await svc.withdraw(user, challenge_id)
    await svc.s.commit()
    return ChallengeOut.of(challenge)


@router.post(
    "/stores/ownership/{challenge_id}/screenshot",
    response_model=ChallengeOut,
    summary="Send a bio screenshot for review",
)
async def submit_store_screenshot(
    challenge_id: uuid.UUID, body: ScreenshotIn, user: CurrentUser, svc: Service
) -> ChallengeOut:
    """The user who started the verification. Fallback when the platform blocks
    automatic checks: a moderator reviews the screenshot (`status` pending_review).
    Errors: `404 not_found`, `400 challenge_closed`, `400 challenge_expired` (start
    again), `422 evidence_invalid` (not your completed profile_screenshot upload)."""
    challenge = await svc.submit_screenshot(user, challenge_id, body.evidence_id)
    await svc.s.commit()
    return ChallengeOut.of(challenge)


class MyChallengeOut(ChallengeOut):
    """One of my verification attempts, with its store and the moderator's decision."""

    store: StoreOut
    created_at: datetime
    decided_at: datetime | None
    decision_reason: str | None
    appealable: bool
    appeal_id: uuid.UUID | None

    @classmethod
    def of_own(cls, item: OwnChallenge) -> "MyChallengeOut":
        c = item.challenge
        return cls(
            **ChallengeOut.of(c).model_dump(),
            store=StoreOut.of(item.profile),
            created_at=c.created_at,
            decided_at=c.decided_at,
            decision_reason=c.decision_reason,
            appealable=item.appealable,
            appeal_id=item.appeal_id,
        )


@router.get(
    "/me/ownership-challenges",
    response_model=list[MyChallengeOut],
    summary="My store verifications",
)
async def list_my_store_verifications(
    user: CurrentUserAllowSuspended, svc: Service
) -> list[MyChallengeOut]:
    """Signed-in user (a suspended account too, to appeal a rejection). My store
    verification attempts, newest first (latest 100): status, store, code, expiry and
    the last check result. A `pending` one past `expires_at` is expired: start again.
    Appeal an `appealable` rejection with `POST /appeals {target_type:
    "ownership_rejection", target_id: id}`."""
    return [MyChallengeOut.of_own(x) for x in await svc.my_challenges(user)]


@router.get("/stores/mine", response_model=list[MyStoreOut], summary="My verified stores")
async def list_my_stores(user: CurrentUser, svc: Service) -> list[MyStoreOut]:
    """Signed-in, active user. Stores you verified, with how (`verification_kind`).
    Lapsed verifications are listed too (active=false) so the owner can re-verify. A store
    born on TrustLinkTN (native) never lapses (`valid_until` null)."""
    phones = BusinessPhoneService(svc.s, get_crypto())
    out = []
    for v in await svc.my_stores(user, active_only=False):
        row = await phones.owner_view(v.profile.id)
        ident = await svc.s.get(Identifier, row.identifier_id) if row else None
        out.append(
            MyStoreOut(
                profile_id=v.profile.id,
                store=StoreOut.of(v.profile),
                verified_since=v.period.started_at,
                valid_until=shown_valid_until(v.period.verification_kind, v.period.valid_until),
                active=v.active,
                badge="owner verified" if v.active else "verification expired",
                verification_kind=v.period.verification_kind,
                business_phone=phones.display(ident) if ident else None,
            )
        )
    return out


@router.get(
    "/moderation/ownership",
    response_model=list[ReviewItemOut],
    summary="Store verifications to review",
)
async def list_ownership_reviews(_: Staff, svc: Service) -> list[ReviewItemOut]:
    """Moderator or admin. Screenshot verifications waiting for a moderator, oldest
    first.
    Errors: `403 forbidden`."""
    return [ReviewItemOut.of_item(item) for item in await svc.review_queue()]


@router.post(
    "/moderation/ownership/{challenge_id}/decision",
    response_model=ChallengeOut,
    summary="Approve or reject a store verification",
)
async def decide_ownership(
    challenge_id: uuid.UUID, body: OwnershipDecisionIn, mod: Staff, svc: Service
) -> ChallengeOut:
    """Moderator or admin (never for their own store). Approving verifies the store for
    the requester. Returns the verification.
    Errors: `403 forbidden`, `403 conflict_of_interest`, `404 not_found`, `400
    challenge_closed` (nothing to review), `409 store_already_verified`."""
    challenge = await svc.decide(mod, challenge_id, body.decision == "approve", body.reason)
    await svc.s.commit()
    return ChallengeOut.of(challenge)


def get_business_phone_service(
    session: DbSession, auth: Annotated[AuthService, Depends(get_auth_service)]
) -> BusinessPhoneService:
    return BusinessPhoneService(session, get_crypto(), auth)


Phones = Annotated[BusinessPhoneService, Depends(get_business_phone_service)]


class BusinessPhoneStartIn(BaseModel):
    phone: str = Field(
        min_length=6,
        max_length=32,
        description="Tunisian number (+216) to show on the store and its trust card",
        examples=["+216 22 123 456"],
    )


class BusinessPhoneStartOut(BaseModel):
    expires_in: int


class BusinessPhoneVerifyIn(BusinessPhoneStartIn):
    code: str = Field(pattern=r"^\d{6}$", description="6-digit code sent by SMS")


class BusinessPhoneOut(BaseModel):
    business_phone: str
    verified_at: datetime


@router.post(
    "/stores/{profile_id}/business-phone/start",
    response_model=BusinessPhoneStartOut,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Send a code to the store's business number",
)
async def start_business_phone(
    profile_id: uuid.UUID,
    body: BusinessPhoneStartIn,
    request: Request,
    user: CurrentUser,
    phones: Phones,
) -> BusinessPhoneStartOut:
    """The store's verified owner (valid ownership). Texts a 6-digit code to the number
    the store wants to show publicly. Your own account phone stays private: the
    business number is a separate, public one.
    Errors: `403 not_store_owner`, `404 not_found`, `422 phone_not_tunisian`, `422
    invalid_identifier`, `429 rate_limited`."""
    ip = request.client.host if request.client else None
    ttl = await phones.start(user, profile_id, body.phone, ip)
    await phones.s.commit()
    return BusinessPhoneStartOut(expires_in=ttl)


@router.post(
    "/stores/{profile_id}/business-phone/verify",
    response_model=BusinessPhoneOut,
    summary="Confirm and publish the store's business number",
)
async def verify_business_phone(
    profile_id: uuid.UUID, body: BusinessPhoneVerifyIn, user: CurrentUser, phones: Phones
) -> BusinessPhoneOut:
    """The store's verified owner. Checks the code and makes the number the store's
    public one (store lookup, trust card), replacing the previous one (kept in history).
    The number is linked to the store in the identity graph.
    Errors: `401 otp_invalid` (wrong, expired or not requested), `401 otp_locked`,
    `403 not_store_owner`, `404 not_found`, `422 phone_not_tunisian`, `422
    invalid_identifier`."""
    row, phone = await phones.verify(user, profile_id, body.phone, body.code)
    await phones.s.commit()
    return BusinessPhoneOut(business_phone=format_phone(phone), verified_at=row.verified_at)


@router.delete(
    "/stores/{profile_id}/business-phone",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    summary="Remove the store's business number",
)
async def remove_business_phone(profile_id: uuid.UUID, user: CurrentUser, phones: Phones) -> None:
    """The store's owner (also after the verification lapsed). The number stops showing
    publicly and is unlinked from the store (kept in history).
    Errors: `403 not_store_owner`, `404 not_found` (unknown store or no number)."""
    await phones.remove(user, profile_id)
    await phones.s.commit()
