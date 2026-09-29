"""Internal/dev identity endpoints (seeding, testing, moderator tooling later).

Not public: need the X-Internal-Key header, and are disabled when INTERNAL_API_KEY is
empty. Public lookup with access rules comes with accounts (step 3).
Values travel in POST bodies, never in URLs (URLs end up in logs).
"""

import hmac
import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Header, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.crypto import get_crypto
from app.db import get_session
from app.models.identity import Identifier, IdentifierEdge
from app.services.identity.normalize import mask_phone
from app.services.identity.profile_url import ParsedPhoneLink, parse_profile_url
from app.services.identity.service import ClusterView, IdentityService


def require_internal_key(
    settings: Annotated[Settings, Depends(get_settings)],
    x_internal_key: Annotated[
        str | None, Header(description="INTERNAL_API_KEY from the server's .env")
    ] = None,
) -> None:
    expected = settings.internal_api_key.get_secret_value()
    if not expected:
        raise HTTPException(status.HTTP_404_NOT_FOUND)
    if not x_internal_key or not hmac.compare_digest(x_internal_key, expected):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "invalid internal key")


router = APIRouter(
    prefix="/api/v1/internal",
    tags=["internal: identity"],
    dependencies=[Depends(require_internal_key)],
)

TypeCode = Literal["phone", "profile", "payment_handle", "name"]


async def get_service(session: Annotated[AsyncSession, Depends(get_session)]) -> IdentityService:
    return IdentityService(session, get_crypto())


Service = Annotated[IdentityService, Depends(get_service)]


# ---------- schemas ----------


class IdentifierIn(BaseModel):
    type: TypeCode
    value: str = Field(
        min_length=1,
        max_length=512,
        description="the number, store link, wallet handle or name",
        examples=["+216 20 123 456"],
    )
    provider: str | None = Field(
        default=None, max_length=32, description="payment_handle only: the wallet (e.g. d17)"
    )


class AddIdentifierIn(IdentifierIn):
    source: str = Field(default="internal", max_length=32, description="where it came from")


class IdentifierOut(BaseModel):
    id: uuid.UUID
    type: str
    display: str

    @classmethod
    def of(cls, i: Identifier) -> "IdentifierOut":
        return cls(id=i.id, type=i.type_code, display=i.display_hint)


class EdgeOut(BaseModel):
    id: uuid.UUID
    a: uuid.UUID
    b: uuid.UUID
    reason: str
    status: str

    @classmethod
    def of(cls, e: IdentifierEdge) -> "EdgeOut":
        return cls(
            id=e.id, a=e.identifier_a_id, b=e.identifier_b_id, reason=e.reason_code, status=e.status
        )


class ClusterOut(BaseModel):
    id: uuid.UUID
    members: list[IdentifierOut]
    edges: list[EdgeOut]

    @classmethod
    def of(cls, v: ClusterView) -> "ClusterOut":
        return cls(
            id=v.id,
            members=[IdentifierOut.of(m) for m in v.members],
            edges=[EdgeOut.of(e) for e in v.edges],
        )


class AddIdentifierOut(BaseModel):
    identifier: IdentifierOut
    created: bool
    cluster_id: uuid.UUID


class IdentifierLookupOut(BaseModel):
    found: bool
    identifier: IdentifierOut | None = None
    cluster: ClusterOut | None = None


class AddEdgeIn(BaseModel):
    a: IdentifierIn
    b: IdentifierIn
    reason: str = Field(default="moderator_link", max_length=32, description="a link reason code")
    source_type: str | None = Field(default=None, max_length=32)
    source_id: str | None = Field(default=None, max_length=64)


class AddEdgeOut(BaseModel):
    edge: EdgeOut
    cluster: ClusterOut


class RemoveEdgeIn(BaseModel):
    reason: str = Field(min_length=3, max_length=500, description="why the link is wrong")


class ParseProfileIn(BaseModel):
    url: str = Field(
        min_length=3,
        max_length=2048,
        description="any profile, listing, share or wa.me link",
        examples=["https://vm.tiktok.com/ZMabc123/"],
    )


class ParseProfileOut(BaseModel):
    kind: Literal["profile", "phone"]
    platform: str | None = None
    internal_id: str | None = None
    handle: str | None = None
    url: str | None = None
    listing_id: str | None = None
    needs_resolution: bool = False
    phone_display: str | None = None


# ---------- routes ----------


@router.post("/identifiers", response_model=AddIdentifierOut, summary="Add an identifier")
async def add_identifier(body: AddIdentifierIn, svc: Service) -> AddIdentifierOut:
    """Internal key holders. Normalizes and stores the identifier (or finds it) and
    returns it with its cluster.

    Errors: `401 unauthorized` (wrong X-Internal-Key), `404` (internal API disabled),
    `422 invalid_identifier`."""
    ident, created = await svc.add(body.type, body.value, body.provider, source=body.source)
    cluster_id = await svc.cluster_id_of(ident.id)
    await svc.s.commit()
    return AddIdentifierOut(
        identifier=IdentifierOut.of(ident), created=created, cluster_id=cluster_id
    )


@router.post(
    "/identifiers/lookup", response_model=IdentifierLookupOut, summary="Find an identifier"
)
async def lookup_identifier(body: IdentifierIn, svc: Service) -> IdentifierLookupOut:
    """Internal key holders. The identifier and its cluster, or `found: false`.

    Errors: `401 unauthorized`, `404` (internal API disabled), `422
    invalid_identifier`."""
    ident = await svc.find(body.type, body.value, body.provider)
    if ident is None:
        return IdentifierLookupOut(found=False)
    view = await svc.cluster_view(await svc.cluster_id_of(ident.id))
    return IdentifierLookupOut(
        found=True, identifier=IdentifierOut.of(ident), cluster=ClusterOut.of(view)
    )


@router.post("/edges", response_model=AddEdgeOut, summary="Link two identifiers")
async def add_edge(body: AddEdgeIn, svc: Service) -> AddEdgeOut:
    """Internal key holders. Adds both identifiers if needed and links them (may
    re-create a link removed earlier). Returns the link and the merged cluster.

    Errors: `401 unauthorized`, `404` (internal API disabled), `422
    invalid_identifier`, `400 self_link`, `400 unknown_reason`."""
    a, _ = await svc.add(body.a.type, body.a.value, body.a.provider)
    b, _ = await svc.add(body.b.type, body.b.value, body.b.provider)
    # Explicit (moderator/dev) link: may re-create a link that was removed earlier.
    edge = await svc.add_edge(
        a.id,
        b.id,
        body.reason,
        source_type=body.source_type,
        source_id=body.source_id,
        respect_removed=False,
    )
    view = await svc.cluster_view(await svc.cluster_id_of(a.id))
    await svc.s.commit()
    return AddEdgeOut(edge=EdgeOut.of(edge), cluster=ClusterOut.of(view))


@router.post("/edges/{edge_id}/remove", response_model=list[ClusterOut], summary="Remove a link")
async def remove_edge(edge_id: uuid.UUID, body: RemoveEdgeIn, svc: Service) -> list[ClusterOut]:
    """Internal key holders. Removes the link (kept in history); the cluster may split.
    Returns the resulting clusters.

    Errors: `401 unauthorized`, `404 not_found` (or internal API disabled)."""
    cluster_ids = await svc.remove_edge(edge_id, reason=body.reason)
    views = [ClusterOut.of(await svc.cluster_view(c)) for c in cluster_ids]
    await svc.s.commit()
    return views


@router.get("/clusters/{cluster_id}", response_model=ClusterOut, summary="Read a cluster")
async def get_cluster(cluster_id: uuid.UUID, svc: Service) -> ClusterOut:
    """Internal key holders. Members (masked) and links of a cluster.

    Errors: `401 unauthorized`, `404 not_found` (or internal API disabled)."""
    return ClusterOut.of(await svc.cluster_view(cluster_id))


@router.post("/profiles/parse", response_model=ParseProfileOut, summary="Parse a profile link")
async def parse_profile(body: ParseProfileIn) -> ParseProfileOut:
    """Internal key holders. How a link is read: platform, handle or id, listing, or a
    phone number (wa.me). Stores nothing.

    Errors: `401 unauthorized`, `404` (internal API disabled), `422
    invalid_identifier`."""
    parsed = parse_profile_url(body.url)
    if isinstance(parsed, ParsedPhoneLink):
        return ParseProfileOut(kind="phone", phone_display=mask_phone(parsed.phone))
    return ParseProfileOut(
        kind="profile",
        platform=parsed.platform,
        internal_id=parsed.internal_id,
        handle=parsed.handle,
        url=parsed.url,
        listing_id=parsed.listing_id,
        needs_resolution=parsed.needs_resolution,
    )
