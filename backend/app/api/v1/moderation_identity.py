"""Staff: linked identities (Modération > Identités).

The identity graph for moderators: find a group, read it (its identifiers with numbers in full,
its links live and removed, its history), decide the suggested links (shared photos, numbers and
store links read in a claimant's evidence), link two identifiers or take a link away. Every
decision needs a written reason and is kept in the group's history and the audit log. Logic in
`services/identity/staff.py`. Values travel in POST bodies, never in URLs.
"""

import uuid
from datetime import datetime
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field, model_validator

from app.api.deps import DbSession, require_role
from app.core.crypto import get_crypto
from app.models.identity import ClusterAction, IdentifierEdge
from app.models.users import User
from app.services.identity.staff import (
    ClusterDetail,
    Decision,
    IdentifierRef,
    IdentityStaffService,
    StaffIdentifier,
    Suggestion,
)

router = APIRouter(prefix="/api/v1/moderation/identity", tags=["moderation: identity"])
Staff = Annotated[User, Depends(require_role("moderator", "admin"))]


def _service(session) -> IdentityStaffService:
    return IdentityStaffService(session, get_crypto())


# ---------- schemas ----------


class IdentityPersonOut(BaseModel):
    """An account as staff see it in these pages."""

    id: uuid.UUID
    nickname: str | None
    role: str

    @classmethod
    def of(cls, u: User | None) -> "IdentityPersonOut | None":
        return cls(id=u.id, nickname=u.nickname, role=u.role_code) if u else None


class IdentityPageOut(BaseModel):
    platform: str
    handle: str | None
    url: str


class IdentityStoreOut(BaseModel):
    profile_id: uuid.UUID
    name: str | None
    slug: str | None
    verification_kind: str | None = Field(description="social | native: verified now; else null")
    owner: IdentityPersonOut | None = Field(description="the account that verified it, now")


class IdentityMemberOut(BaseModel):
    id: uuid.UUID
    type: str = Field(description="a code of identifier_types: phone, profile, payment_handle...")
    display: str = Field(description="the masked hint (a number shows its last three digits)")
    value: str | None = Field(
        description="the clear value (a phone number in full): only in a group's view, for staff"
    )
    first_source: str
    created_at: datetime
    cluster_id: uuid.UUID
    cluster_size: int
    page: IdentityPageOut | None
    store: IdentityStoreOut | None
    account: IdentityPersonOut | None = Field(
        description="the account whose sign-in number this is"
    )

    @classmethod
    def of(cls, i: StaffIdentifier) -> "IdentityMemberOut":
        p = i.profile
        return cls(
            id=i.ident.id,
            type=i.ident.type_code,
            display=i.ident.display_hint,
            value=i.value,
            first_source=i.ident.first_source,
            created_at=i.ident.created_at,
            cluster_id=i.cluster_id,
            cluster_size=i.cluster_size,
            page=IdentityPageOut(platform=p.platform_code, handle=p.current_handle, url=p.url)
            if p
            else None,
            store=IdentityStoreOut(
                profile_id=p.id,
                name=i.store_name,
                slug=i.store_slug,
                verification_kind=i.verification_kind,
                owner=IdentityPersonOut.of(i.owner),
            )
            if p
            else None,
            account=IdentityPersonOut.of(i.account),
        )


class IdentityEdgeOut(BaseModel):
    id: uuid.UUID
    a: uuid.UUID
    b: uuid.UUID
    reason: str = Field(description="a code of edge_reasons (words: GET /reference)")
    status: Literal["active", "suggested", "removed"]
    weight: float
    source_type: str | None = Field(description="what produced it: evidence, image, moderator...")
    source_id: str | None
    claim_id: uuid.UUID | None = Field(description="the claim of the evidence file it was read in")
    created_at: datetime
    created_by: IdentityPersonOut | None
    confirmed_at: datetime | None
    confirmed_by: IdentityPersonOut | None
    confirm_reason: str | None
    removed_at: datetime | None
    removed_by: IdentityPersonOut | None
    removed_reason: str | None
    removed_from: str | None = Field(
        description="active: a link taken away | suggested: a suggestion refused"
    )

    @classmethod
    def of(
        cls,
        e: IdentifierEdge,
        people: dict[uuid.UUID, User] | None = None,
        claims: dict[str, uuid.UUID] | None = None,
    ) -> "IdentityEdgeOut":
        people, claims = people or {}, claims or {}

        def who(x: uuid.UUID | None) -> IdentityPersonOut | None:
            return IdentityPersonOut.of(people.get(x)) if x else None

        return cls(
            id=e.id,
            a=e.identifier_a_id,
            b=e.identifier_b_id,
            reason=e.reason_code,
            status=e.status,  # type: ignore[arg-type]
            weight=e.weight,
            source_type=e.source_type,
            source_id=e.source_id,
            claim_id=claims.get(e.source_id or "") if e.source_type == "evidence" else None,
            created_at=e.created_at,
            created_by=who(e.created_by),
            confirmed_at=e.confirmed_at,
            confirmed_by=who(e.confirmed_by),
            confirm_reason=e.confirm_reason,
            removed_at=e.removed_at,
            removed_by=who(e.removed_by),
            removed_reason=e.removed_reason,
            removed_from=e.removed_from,
        )


class IdentityActionOut(BaseModel):
    id: uuid.UUID
    action: str = Field(description="merge | split | link | unlink | confirm | reject")
    at: datetime
    cluster_id: uuid.UUID
    actor: IdentityPersonOut | None = Field(description="null: done by the system")
    reason: str
    before: dict[str, Any]
    after: dict[str, Any]

    @classmethod
    def of(cls, a: ClusterAction, people: dict[uuid.UUID, User]) -> "IdentityActionOut":
        return cls(
            id=a.id,
            action=a.action,
            at=a.created_at,
            cluster_id=a.cluster_id,
            actor=IdentityPersonOut.of(people.get(a.actor_id)) if a.actor_id else None,
            reason=a.reason,
            before=a.before or {},
            after=a.after or {},
        )


class IdentityClaimOut(BaseModel):
    id: uuid.UUID
    title: str
    status: str
    direction: str
    target_identifier_id: uuid.UUID
    created_at: datetime


class IdentityClusterOut(BaseModel):
    id: uuid.UUID
    status: str
    members: list[IdentityMemberOut]
    edges: list[IdentityEdgeOut] = Field(
        description="every link touching a member, removed ones too"
    )
    neighbours: list[IdentityMemberOut] = Field(
        description="identifiers of other groups at the far end of a link (suggestions, removed)"
    )
    actions: list[IdentityActionOut] = Field(description="the group's history, newest first")
    claims: list[IdentityClaimOut] = Field(description="the newest claims about its members")
    claims_total: int

    @classmethod
    def of(cls, d: ClusterDetail) -> "IdentityClusterOut":
        return cls(
            id=d.id,
            status=d.status,
            members=[IdentityMemberOut.of(m) for m in d.members],
            edges=[IdentityEdgeOut.of(e, d.people, d.evidence_claims) for e in d.edges],
            neighbours=[IdentityMemberOut.of(n) for n in d.neighbours],
            actions=[IdentityActionOut.of(a, d.people) for a in d.actions],
            claims=[IdentityClaimOut(**vars(c)) for c in d.claims],
            claims_total=d.claims_total,
        )


class IdentitySearchIn(BaseModel):
    query: str = Field(
        min_length=1,
        max_length=512,
        description="an id (group, identifier, account, store page), a full phone number, a "
        "store link, a @handle, a store's name, an account's nickname",
        examples=["+216 20 123 456"],
    )


class IdentitySearchMatchOut(BaseModel):
    identifier: IdentityMemberOut
    matched_by: Literal["id", "phone", "link", "handle", "store", "account"]


class IdentitySearchOut(BaseModel):
    items: list[IdentitySearchMatchOut]


class IdentitySuggestionOut(BaseModel):
    edge: IdentityEdgeOut
    a: IdentityMemberOut
    b: IdentityMemberOut
    same_group: bool = Field(
        description="both ends are already in one group (linked since by other links)"
    )

    @classmethod
    def of(cls, s: Suggestion) -> "IdentitySuggestionOut":
        claims = {s.edge.source_id or "": s.claim_id} if s.claim_id else {}
        return cls(
            edge=IdentityEdgeOut.of(s.edge, claims=claims),
            a=IdentityMemberOut.of(s.a),
            b=IdentityMemberOut.of(s.b),
            same_group=s.a.cluster_id == s.b.cluster_id,
        )


class IdentitySuggestionsOut(BaseModel):
    items: list[IdentitySuggestionOut]
    total: int = Field(description="suggestions waiting (with the reason filter)")
    next_before: datetime | None = Field(description="pass as `before` for the next page")


class IdentityReasonIn(BaseModel):
    reason: str = Field(min_length=5, max_length=1000, description="why (kept in the history)")


class IdentityRefIn(BaseModel):
    """An identifier by its id, or a typed value (a number, a store link) added if new."""

    id: uuid.UUID | None = None
    type: Literal["phone", "profile"] | None = None
    value: str | None = Field(default=None, max_length=512)

    @model_validator(mode="after")
    def _one(self) -> "IdentityRefIn":
        if self.id is None and not (self.type and (self.value or "").strip()):
            raise ValueError("an id, or a type and a value")
        return self


class IdentityLinkIn(IdentityReasonIn):
    a: IdentityRefIn
    b: IdentityRefIn


class IdentityDecisionOut(BaseModel):
    edge: IdentityEdgeOut
    cluster_ids: list[uuid.UUID] = Field(description="the groups after it (a split gives several)")

    @classmethod
    def of(cls, d: Decision) -> "IdentityDecisionOut":
        return cls(edge=IdentityEdgeOut.of(d.edge), cluster_ids=d.cluster_ids)


# ---------- routes ----------


@router.post("/search", response_model=IdentitySearchOut, summary="Find a group of identifiers")
async def search_identity(
    body: IdentitySearchIn, actor: Staff, session: DbSession
) -> IdentitySearchOut:
    """Moderator or admin. Matches by an id, a full phone number (staff only), a store link or
    a @handle, a store's name, a nickname; each with its group. A search by number is logged.

    Errors: `403 forbidden`."""
    found = await _service(session).search(actor, body.query)
    await session.commit()
    return IdentitySearchOut(
        items=[
            IdentitySearchMatchOut(identifier=IdentityMemberOut.of(m.item), matched_by=m.matched_by)  # type: ignore[arg-type]
            for m in found
        ]
    )


@router.get(
    "/clusters/{cluster_id}", response_model=IdentityClusterOut, summary="A group of identifiers"
)
async def get_identity_cluster(
    cluster_id: uuid.UUID, actor: Staff, session: DbSession
) -> IdentityClusterOut:
    """Moderator or admin. Its identifiers (numbers in full), every link touching them (live and
    removed), the identifiers of other groups they point to, its history, the claims about it.
    A group merged into another answers that one. The view is logged.

    Errors: `403 forbidden`, `404 not_found`."""
    detail = await _service(session).cluster(actor, cluster_id)
    await session.commit()
    return IdentityClusterOut.of(detail)


@router.get(
    "/suggestions", response_model=IdentitySuggestionsOut, summary="Suggested links to decide"
)
async def list_identity_suggestions(
    _: Staff,
    session: DbSession,
    reason: Annotated[str | None, Query(max_length=32, description="an edge reason code")] = None,
    before: Annotated[datetime | None, Query(description="older than this (next page)")] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 30,
) -> IdentitySuggestionsOut:
    """Moderator or admin. The suggested links (shared photos, numbers and store links read in
    a claimant's evidence...), newest first, with both ends (masked) and their groups.

    Errors: `403 forbidden`."""
    items, total = await _service(session).suggestions(limit=limit, before=before, reason=reason)
    return IdentitySuggestionsOut(
        items=[IdentitySuggestionOut.of(s) for s in items],
        total=total,
        next_before=items[-1].edge.created_at if len(items) == limit else None,
    )


@router.post(
    "/edges/{edge_id}/confirm", response_model=IdentityDecisionOut, summary="Confirm a suggestion"
)
async def confirm_identity_edge(
    edge_id: uuid.UUID, body: IdentityReasonIn, actor: Staff, session: DbSession
) -> IdentityDecisionOut:
    """Moderator or admin, with a written reason. The suggestion becomes a link: the two groups
    merge (their scores are computed again). Kept in the history and the audit log.

    Errors: `403 forbidden`, `404 not_found`, `409 edge_not_suggested`, `422 reason_required`."""
    decision = await _service(session).confirm(actor, edge_id, body.reason)
    await session.commit()
    return IdentityDecisionOut.of(decision)


@router.post(
    "/edges/{edge_id}/reject", response_model=IdentityDecisionOut, summary="Refuse a suggestion"
)
async def reject_identity_edge(
    edge_id: uuid.UUID, body: IdentityReasonIn, actor: Staff, session: DbSession
) -> IdentityDecisionOut:
    """Moderator or admin, with a written reason. The suggestion is refused: kept as a removed
    link, never proposed again by the system. Kept in the history and the audit log.

    Errors: `403 forbidden`, `404 not_found`, `409 edge_not_suggested`, `422 reason_required`."""
    decision = await _service(session).reject(actor, edge_id, body.reason)
    await session.commit()
    return IdentityDecisionOut.of(decision)


@router.post("/edges/{edge_id}/remove", response_model=IdentityDecisionOut, summary="Remove a link")
async def remove_identity_edge(
    edge_id: uuid.UUID, body: IdentityReasonIn, actor: Staff, session: DbSession
) -> IdentityDecisionOut:
    """Moderator or admin, with a written reason. The live link is removed (kept in history,
    never re-created by an automatic source); the group splits when it falls apart
    (`cluster_ids` lists the parts). Kept in the history and the audit log.

    Errors: `403 forbidden`, `404 not_found`, `409 edge_not_active`, `422 reason_required`."""
    decision = await _service(session).unlink(actor, edge_id, body.reason)
    await session.commit()
    return IdentityDecisionOut.of(decision)


@router.post("/links", response_model=IdentityDecisionOut, summary="Link two identifiers")
async def link_identifiers(
    body: IdentityLinkIn, actor: Staff, session: DbSession
) -> IdentityDecisionOut:
    """Moderator or admin, with a written reason. Each end is an identifier's id or a typed
    number / store link (added if new); a moderator's link merges their groups (it may re-create
    a link removed earlier: an explicit decision). Kept in the history and the audit log.

    Errors: `403 forbidden`, `404 not_found`, `409 already_linked`, `422 self_link`,
    `422 invalid_identifier`, `422 reason_required`."""
    decision = await _service(session).link(
        actor,
        IdentifierRef(id=body.a.id, type=body.a.type, value=body.a.value),
        IdentifierRef(id=body.b.id, type=body.b.type, value=body.b.value),
        body.reason,
    )
    await session.commit()
    return IdentityDecisionOut.of(decision)
