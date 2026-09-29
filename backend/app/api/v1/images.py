"""Original photo registry (stores), notifications (users), image tools (moderators)."""

import uuid
from datetime import datetime
from typing import Annotated
from urllib.parse import quote

import httpx
from fastapi import APIRouter, Depends, Request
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
    evidence_id: uuid.UUID  # uploaded with kind "original_photo"
    store_url: str | None = Field(default=None, max_length=2048, description="if you own several")


class OriginalOut(BaseModel):
    id: uuid.UUID
    registered_at: datetime
    width: int | None
    height: int | None


class RegisterOut(BaseModel):
    original: OriginalOut
    # The same photo was already seen on this many other stores before you registered it.
    seen_on_other_stores: int


@router.post("/stores/originals", response_model=RegisterOut, status_code=201)
async def register_original(
    body: RegisterIn, request: Request, user: CurrentUser, session: DbSession, settings: AppSettings
) -> RegisterOut:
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


@router.get("/stores/originals", response_model=list[OriginalOut])
async def my_originals(
    request: Request, user: CurrentUser, session: DbSession, settings: AppSettings
) -> list[OriginalOut]:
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


@router.get("/me/notifications", response_model=list[NotificationOut])
async def my_notifications(
    user: CurrentUserAllowSuspended, session: DbSession
) -> list[NotificationOut]:
    rows = await session.scalars(
        select(Notification)
        .where(Notification.user_id == user.id)
        .order_by(Notification.created_at.desc())
        .limit(100)
    )
    return [
        NotificationOut(
            id=n.id,
            kind=n.kind,
            payload=n.payload,
            created_at=n.created_at,
            read=n.read_at is not None,
        )
        for n in rows
    ]


@router.post("/me/notifications/{notification_id}/read", status_code=204)
async def mark_read(
    notification_id: uuid.UUID, user: CurrentUserAllowSuspended, session: DbSession
) -> None:
    n = await session.get(Notification, notification_id)
    if n is None or n.user_id != user.id:
        raise NotFoundError("notification not found")
    if n.read_at is None:
        n.read_at = datetime.now(n.created_at.tzinfo)
        await session.commit()


# ---------- moderators: similar images, web search ----------


class MatchOut(BaseModel):
    image_id: uuid.UUID
    source: str  # evidence | store_photo | original
    kind: str  # identical | same_photo | similar
    distance: int | None
    similarity: float | None
    evidence_id: uuid.UUID | None
    store: dict | None  # platform, handle, url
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


@router.get("/moderation/evidence/{evidence_id}/similar", response_model=ImageOut)
async def evidence_similar(
    evidence_id: uuid.UUID, request: Request, mod: Staff, session: DbSession, settings: AppSettings
) -> ImageOut:
    """Same or visually similar images anywhere: other claims' evidence, store photos,
    registered originals."""
    await _no_conflict(session, mod, evidence_id)
    image = await session.scalar(select(Image).where(Image.evidence_id == evidence_id))
    if image is None:
        raise AppError(
            "not indexed yet (images only, processed by the worker)", code="not_processed"
        )
    return await _image_view(session, request, settings.s3_bucket_evidence, image)


@router.get("/moderation/images/{image_id}/similar", response_model=ImageOut)
async def image_similar(
    image_id: uuid.UUID, request: Request, mod: Staff, session: DbSession, settings: AppSettings
) -> ImageOut:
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


@router.post("/moderation/images/{image_id}/web-search", response_model=list[WebResult])
async def web_search(
    image_id: uuid.UUID, mod: Staff, session: DbSession, settings: AppSettings
) -> list[WebResult]:
    """Automatic Google Lens search through SerpApi (free quota). Public photos only."""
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
