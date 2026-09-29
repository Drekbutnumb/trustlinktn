"""Original photo registry (stores), notifications (users), image tools (moderators)."""

import uuid
from datetime import datetime
from typing import Annotated
from urllib.parse import quote

import httpx
from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import (
    AppSettings,
    CurrentUser,
    CurrentUserAllowSuspended,
    DbSession,
    require_role,
)
from app.core.crypto import get_crypto
from app.core.errors import AppError, NotFoundError
from app.models.claims import Evidence
from app.models.identity import Profile
from app.models.images import Image, Notification
from app.models.users import User
from app.services import inbox
from app.services.audit import audit
from app.services.image_match import find_matches
from app.services.originals import OriginalsService
from app.services.redaction import ensure_no_conflict

router = APIRouter(prefix="/api/v1", tags=["images"])
Staff = Annotated[User, Depends(require_role("moderator", "admin"))]
URL_TTL = 300


def _presign(request: Request, bucket: str, key: str | None) -> str | None:
    if not key:
        return None
    return request.app.state.s3_public.generate_presigned_url(
        "get_object", Params={"Bucket": bucket, "Key": key}, ExpiresIn=URL_TTL
    )


# ---------- original photo registry (verified stores) ----------


class RegisterIn(BaseModel):
    evidence_id: uuid.UUID = Field(description='a completed upload of kind "original_photo"')
    store_url: str | None = Field(
        default=None, max_length=2048, description="your store's link, if you own several"
    )


class OriginalOut(BaseModel):
    id: uuid.UUID
    registered_at: datetime
    width: int | None
    height: int | None


class RegisterOut(BaseModel):
    original: OriginalOut
    # The same photo was already seen on this many other stores before you registered it.
    seen_on_other_stores: int


@router.post(
    "/stores/originals",
    response_model=RegisterOut,
    status_code=201,
    summary="Register an original product photo",
)
async def register_original(
    body: RegisterIn, request: Request, user: CurrentUser, session: DbSession, settings: AppSettings
) -> RegisterOut:
    """Verified store owner. Registers the photo as yours (dated), so copies used by
    other stores can be found. Returns it and how many other stores already showed it.

    Errors: `403 store_required`, `422 not_your_store`, `422 evidence_invalid` (not your
    completed original_photo upload), `400 not_processed` (still processing), `409
    already_registered`, `409 photo_already_registered` (another store registered it)."""
    svc = OriginalsService(session, request.app.state.s3, settings.s3_bucket_evidence, get_crypto())
    reg = await svc.register(user, body.evidence_id, body.store_url)
    await session.commit()
    img = reg.image
    return RegisterOut(
        original=OriginalOut(
            id=img.id, registered_at=img.created_at, width=img.width, height=img.height
        ),
        seen_on_other_stores=reg.seen_on_other_stores,
    )


@router.get("/stores/originals", response_model=list[OriginalOut], summary="My registered photos")
async def list_my_originals(
    request: Request, user: CurrentUser, session: DbSession, settings: AppSettings
) -> list[OriginalOut]:
    """Signed-in, active user. The original photos you registered."""
    svc = OriginalsService(session, request.app.state.s3, settings.s3_bucket_evidence, get_crypto())
    return [
        OriginalOut(id=i.id, registered_at=i.created_at, width=i.width, height=i.height)
        for i in await svc.mine(user)
    ]


# ---------- notifications ----------


class NotificationOut(BaseModel):
    id: uuid.UUID
    kind: str
    payload: dict
    created_at: datetime
    read: bool

    @classmethod
    def of(cls, n: Notification) -> "NotificationOut":
        return cls(
            id=n.id,
            kind=n.kind,
            payload=n.payload,
            created_at=n.created_at,
            read=n.read_at is not None,
        )


class NotificationPageOut(BaseModel):
    """A page of notifications, newest first. Pass next_cursor back as ?cursor= for
    older ones; null = no more."""

    items: list[NotificationOut]
    next_cursor: str | None
    unread_count: int  # all unread notifications (the bell), not only this page


class ReadAllOut(BaseModel):
    marked: int  # notifications that were unread
    unread_count: int  # 0 after this call


@router.get(
    "/me/notifications",
    response_model=NotificationPageOut | list[NotificationOut],
    summary="My notifications",
)
async def list_my_notifications(
    user: CurrentUserAllowSuspended,
    session: DbSession,
    cursor: Annotated[
        str | None, Query(max_length=128, description="next_cursor of the previous page")
    ] = None,
    limit: Annotated[int | None, Query(ge=1, le=100, description="page size")] = None,
) -> NotificationPageOut | list[NotificationOut]:
    """Signed-in user (a suspended account too). Newest first. `kind` says what
    happened (e.g. claim.proposal, order.not_received); `payload` holds the ids to open.

    With `limit` and/or `cursor` (what the app should send): a page
    `{items, next_cursor, unread_count}` (default 20 per page). Without both: the older
    shape, a plain list of the latest 100 (kept for compatibility).

    Errors: `422 invalid_cursor` (damaged cursor: reload from the first page)."""
    if cursor is None and limit is None:
        rows, _ = await inbox.page_for(session, user.id, None, 100)
        return [NotificationOut.of(n) for n in rows]
    rows, next_cursor = await inbox.page_for(session, user.id, cursor, limit or 20)
    return NotificationPageOut(
        items=[NotificationOut.of(n) for n in rows],
        next_cursor=next_cursor,
        unread_count=await inbox.unread_count(session, user.id),
    )


@router.post(
    "/me/notifications/read-all",
    response_model=ReadAllOut,
    summary="Mark all my notifications as read",
)
async def mark_all_notifications_read(
    user: CurrentUserAllowSuspended, session: DbSession
) -> ReadAllOut:
    """Signed-in user (a suspended account too). No body. Clears the bell."""
    marked = await inbox.mark_all_read(session, user.id)
    await session.commit()
    return ReadAllOut(marked=marked, unread_count=0)


@router.post(
    "/me/notifications/{notification_id}/read",
    status_code=204,
    summary="Mark a notification as read",
)
async def mark_notification_read(
    notification_id: uuid.UUID, user: CurrentUserAllowSuspended, session: DbSession
) -> None:
    """The notification's owner (a suspended account too). No body.

    Errors: `404 not_found`."""
    n = await session.get(Notification, notification_id)
    if n is None or n.user_id != user.id:
        raise NotFoundError("notification not found")
    if n.read_at is None:
        n.read_at = datetime.now(n.created_at.tzinfo)
        await session.commit()


# ---------- moderators: similar images, web search ----------


class MatchStoreOut(BaseModel):
    platform: str
    handle: str | None
    url: str


class MatchOut(BaseModel):
    image_id: uuid.UUID
    source: str  # evidence | store_photo | original
    kind: str  # identical | same_photo | similar
    distance: int | None
    similarity: float | None
    evidence_id: uuid.UUID | None
    store: MatchStoreOut | None
    source_url: str | None  # where the photo is online (store photos)
    view_url: str | None  # our stored copy (store photos)
    seen_at: datetime


class WebLinksOut(BaseModel):
    google_lens: str
    tineye: str
    bing: str
    yandex: str


class ImageOut(BaseModel):
    image_id: uuid.UUID
    source: str
    source_url: str | None
    matches: list[MatchOut]
    # Only for photos that are public online (store photos); evidence stays private.
    web_search: WebLinksOut | None


def web_links(url: str) -> WebLinksOut:
    u = quote(url, safe="")
    return WebLinksOut(
        google_lens=f"https://lens.google.com/uploadbyurl?url={u}",
        tineye=f"https://tineye.com/search?url={u}",
        bing=f"https://www.bing.com/images/search?view=detailv2&iss=sbi&q=imgurl:{u}",
        yandex=f"https://yandex.com/images/search?rpt=imageview&url={u}",
    )


async def _image_view(session: DbSession, request: Request, bucket: str, image: Image) -> ImageOut:
    matches = await find_matches(session, image)
    profiles = {
        p.id: p
        for p in await session.scalars(
            select(Profile).where(Profile.id.in_({m.image.profile_id for m in matches} - {None}))
        )
    }
    out = []
    for m in matches:
        p = profiles.get(m.image.profile_id)
        out.append(
            MatchOut(
                image_id=m.image.id,
                source=m.image.source,
                kind=m.kind,
                distance=m.distance,
                similarity=m.similarity,
                evidence_id=m.image.evidence_id,
                store={"platform": p.platform_code, "handle": p.current_handle, "url": p.url}
                if p
                else None,
                source_url=m.image.source_url,
                view_url=_presign(request, bucket, m.image.storage_key),
                seen_at=m.image.created_at,
            )
        )
    return ImageOut(
        image_id=image.id,
        source=image.source,
        source_url=image.source_url,
        matches=out,
        web_search=web_links(image.source_url) if image.source_url else None,
    )


async def _no_conflict(session: DbSession, mod: User, evidence_id: uuid.UUID | None) -> None:
    """A moderator who is a party to the evidence's claim can't inspect it as staff."""
    ev = await session.get(Evidence, evidence_id) if evidence_id else None
    if ev is not None:
        await ensure_no_conflict(session, mod, ev)


@router.get(
    "/moderation/evidence/{evidence_id}/similar",
    response_model=ImageOut,
    summary="Images similar to an evidence file",
)
async def find_similar_to_evidence(
    evidence_id: uuid.UUID, request: Request, mod: Staff, session: DbSession, settings: AppSettings
) -> ImageOut:
    """Moderator or admin (not a party to the claim). Same or visually similar images
    anywhere: other claims' evidence, store photos, registered originals.

    Errors: `403 forbidden`, `403 conflict_of_interest`, `400 not_processed` (not
    indexed yet: images only, processed by the worker)."""
    await _no_conflict(session, mod, evidence_id)
    image = await session.scalar(select(Image).where(Image.evidence_id == evidence_id))
    if image is None:
        raise AppError(
            "not indexed yet (images only, processed by the worker)", code="not_processed"
        )
    return await _image_view(session, request, settings.s3_bucket_evidence, image)


@router.get(
    "/moderation/images/{image_id}/similar",
    response_model=ImageOut,
    summary="Images similar to an indexed image",
)
async def find_similar_images(
    image_id: uuid.UUID, request: Request, mod: Staff, session: DbSession, settings: AppSettings
) -> ImageOut:
    """Moderator or admin (not a party to the claim). Same as `findSimilarToEvidence`,
    from an image id (e.g. a match or a store photo). Public photos come with
    reverse-search links (`web_search`).

    Errors: `403 forbidden`, `403 conflict_of_interest`, `404 not_found`."""
    image = await session.get(Image, image_id)
    if image is None:
        raise NotFoundError("image not found")
    await _no_conflict(session, mod, image.evidence_id)
    return await _image_view(session, request, settings.s3_bucket_evidence, image)


class WebResult(BaseModel):
    title: str | None
    link: str | None
    source: str | None
    thumbnail: str | None


@router.post(
    "/moderation/images/{image_id}/web-search",
    response_model=list[WebResult],
    summary="Search a public photo on the web",
)
async def web_search_image(
    image_id: uuid.UUID, mod: Staff, session: DbSession, settings: AppSettings
) -> list[WebResult]:
    """Moderator or admin. Automatic Google Lens search through SerpApi (free quota).
    Public photos only (store photos; evidence stays private). Returns up to 15 visual
    matches.

    Errors: `403 forbidden`, `400 not_configured` (SERPAPI_KEY missing), `400
    not_public`, `400 web_search_failed`."""
    key = settings.serpapi_key.get_secret_value()
    if not key:
        raise AppError("set SERPAPI_KEY to enable automatic web search", code="not_configured")
    image = await session.get(Image, image_id)
    if image is None or not image.source_url:
        raise AppError("only photos that are public online can be searched", code="not_public")
    async with httpx.AsyncClient(timeout=30) as client:
        r = await client.get(
            "https://serpapi.com/search.json",
            params={"engine": "google_lens", "url": image.source_url, "api_key": key},
        )
    if r.status_code != 200:
        raise AppError("web search failed", code="web_search_failed")
    results = [
        WebResult(
            title=v.get("title"),
            link=v.get("link"),
            source=v.get("source"),
            thumbnail=v.get("thumbnail"),
        )
        for v in (r.json().get("visual_matches") or [])[:15]
    ]
    audit(session, mod.id, "image.web_search", "image", image.id, {"results": len(results)})
    await session.commit()
    return results
