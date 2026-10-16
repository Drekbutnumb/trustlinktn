"""Staff: the identity graph for moderators ("Modération > Identités", /moderation/identity/*).

The proposal's graph-based identity resolution, decided by people: the system proposes links
(shared photos, numbers / handles / store links read in a claimant's evidence: suggested edges
that never merge anything), a moderator confirms or refuses them, links two identifiers or takes
a link away. Rules of `service.py` hold: history over overwrite (a removed edge stays, with who,
when and why), a refused or removed link is never re-created by an automatic source, merges and
splits run under the graph lock and recompute the trust scores (outbox `cluster.changed`).

- `search`: a group by an id (group, identifier, account or store page), a full phone number
  (found by its HMAC; staff only), a store link or a @handle, a store's name or page name, an
  account's nickname.
- `cluster`: its identifiers (numbers in full: staff only, the view is logged), every edge that
  touches them (live and removed), the identifiers at the other end of edges that leave the group
  (suggestions towards other groups), its history (`cluster_actions`), the claims about it.
- `suggestions`: the suggested edges, newest first, with both ends (masked hints only).
- decisions, each with a written reason, kept in `cluster_actions` and the audit log, never
  silent: `confirm` (a suggestion becomes a link: the groups merge), `reject` (refused, kept as a
  removed edge), `link` (two identifiers, a `moderator_link` edge: the groups merge), `unlink` (a
  live edge removed: the group splits when it falls apart).
"""

import re
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.core.errors import NotFoundError, ValidationFailedError
from app.models.claims import Claim, ClaimEntry, Evidence
from app.models.identity import (
    Cluster,
    ClusterAction,
    Identifier,
    IdentifierEdge,
    IdentifierLink,
    Profile,
)
from app.models.ownership import OwnershipPeriod
from app.models.stores import StoreDetails
from app.models.users import User
from app.services.audit import audit
from app.services.identity.normalize import NormalizationError
from app.services.identity.service import EdgeStateError, IdentityService
from app.services.native_store import verification_kinds
from app.services.settings import get_setting

LINK_REASON = "moderator_link"
REASON_MIN, REASON_MAX = 5, 1000
_UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", re.I)
_PHONE = re.compile(r"^\+?[\d\s().-]+$")
_HANDLE = re.compile(r"^@?([a-z0-9_.]{2,40})$", re.I)
_NICKNAME = re.compile(r"^[a-z0-9._]{3,20}$")


# ---------- what the pages read ----------


@dataclass
class StaffIdentifier:
    """One identifier as staff see it."""

    ident: Identifier
    cluster_id: uuid.UUID
    cluster_size: int
    value: str | None = None  # the clear value (cluster view only)
    profile: Profile | None = None
    store_name: str | None = None
    store_slug: str | None = None
    verification_kind: str | None = None  # social | native: a verified owner now
    owner: User | None = None  # the verified owner of this store page
    account: User | None = None  # the account whose sign-in number this is


@dataclass
class ClaimLine:
    id: uuid.UUID
    title: str
    status: str
    direction: str
    target_identifier_id: uuid.UUID
    created_at: datetime


@dataclass
class ClusterDetail:
    id: uuid.UUID
    status: str
    members: list[StaffIdentifier]
    edges: list[IdentifierEdge]
    neighbours: list[StaffIdentifier]
    actions: list[ClusterAction]
    claims: list[ClaimLine]
    claims_total: int
    people: dict[uuid.UUID, User] = field(default_factory=dict)  # actors of edges / actions
    evidence_claims: dict[str, uuid.UUID] = field(default_factory=dict)  # evidence id -> claim


@dataclass
class SearchMatch:
    item: StaffIdentifier
    matched_by: str  # id | phone | link | handle | store | account


@dataclass
class Suggestion:
    edge: IdentifierEdge
    a: StaffIdentifier
    b: StaffIdentifier
    claim_id: uuid.UUID | None  # the claim of the file it was read in (found_in_evidence)


@dataclass
class Decision:
    edge: IdentifierEdge
    cluster_ids: list[uuid.UUID]  # the groups after the decision (a split gives several)


@dataclass
class IdentifierRef:
    """One end of a link a moderator makes: an identifier's id, or a typed value."""

    id: uuid.UUID | None = None
    type: str | None = None
    value: str | None = None


def clean_reason(reason: str | None) -> str:
    text = " ".join((reason or "").split())
    if len(text) < REASON_MIN:
        raise ValidationFailedError("write why (a few words)", code="reason_required")
    return text[:REASON_MAX]


class IdentityStaffService:
    def __init__(self, session: AsyncSession, crypto: IdentifierCrypto):
        self.s = session
        self.crypto = crypto
        self.identity = IdentityService(session, crypto)

    # ---------- search ----------

    async def search(self, actor: User, query: str) -> list[SearchMatch]:
        text = (query or "").strip()
        if not text:
            return []
        limit = int(await get_setting(self.s, "identity_search_max"))
        found: list[tuple[uuid.UUID, str]] = []

        def keep(ident_id: uuid.UUID | None, how: str) -> None:
            if ident_id is not None and ident_id not in {i for i, _ in found}:
                found.append((ident_id, how))

        if _UUID.match(text):
            for ident_id in await self._by_id(uuid.UUID(text)):
                keep(ident_id, "id")
        else:
            digits = re.sub(r"\D", "", text)
            if _PHONE.match(text) and 6 <= len(digits) <= 15:
                try:
                    ident = await self.identity.find("phone", text)
                except NormalizationError:
                    ident = None
                keep(ident.id if ident else None, "phone")
                audit(self.s, actor.id, "identity.search", "identity", "phone", {"by": "phone"})
            else:
                for ident_id, how in await self._by_words(text):
                    keep(ident_id, how)
        items = await self._items([i for i, _ in found[:limit]])
        how = dict(found)
        return [SearchMatch(item, how[item.ident.id]) for item in items]

    async def _by_id(self, value: uuid.UUID) -> list[uuid.UUID]:
        """A group's id (its members), an identifier's, an account's (its number) or a store
        page's (its identifier)."""
        cluster = await self.s.get(Cluster, value)
        if cluster is not None:
            view = await self.identity.cluster_view(cluster.id)
            return [m.id for m in view.members]
        if await self.s.get(Identifier, value) is not None:
            return [value]
        user = await self.s.get(User, value)
        if user is not None:
            return [user.phone_identifier_id]
        profile = await self.s.get(Profile, value)
        return [profile.identifier_id] if profile is not None else []

    async def _by_words(self, text: str) -> list[tuple[uuid.UUID, str]]:
        out: list[tuple[uuid.UUID, str]] = []
        try:  # a store link (any platform), or a wa.me link (a number)
            ident = await self.identity.find("profile", text)
        except NormalizationError:
            ident = None
        if ident is not None:
            out.append((ident.id, "link"))
        handle = _HANDLE.match(text)
        if handle:
            name = handle.group(1).lower()
            for ident_id in await self.s.scalars(
                select(Profile.identifier_id)
                .where(func.lower(Profile.current_handle) == name)
                .order_by(Profile.created_at)
                .limit(10)
            ):
                out.append((ident_id, "handle"))
            if _NICKNAME.match(name):
                user = await self.s.scalar(select(User).where(User.nickname == name))
                if user is not None:
                    out.append((user.phone_identifier_id, "account"))
        pattern = f"%{_like(text)}%"
        for ident_id in await self.s.scalars(
            select(Profile.identifier_id)
            .join(StoreDetails, StoreDetails.profile_id == Profile.id)
            .where(or_(StoreDetails.name.ilike(pattern), StoreDetails.slug.ilike(pattern)))
            .order_by(StoreDetails.name)
            .limit(10)
        ):
            out.append((ident_id, "store"))
        return out

    # ---------- reading ----------

    async def cluster(self, actor: User, cluster_id: uuid.UUID) -> ClusterDetail:
        """A group as staff see it (numbers in full; the view is logged)."""
        view = await self.identity.cluster_view(cluster_id)  # follows merges; 404 if unknown
        cluster = await self.s.get_one(Cluster, view.id)
        member_ids = [m.id for m in view.members]
        members = await self._items(member_ids, reveal=True)
        edges = list(
            await self.s.scalars(
                select(IdentifierEdge)
                .where(
                    or_(
                        IdentifierEdge.identifier_a_id.in_(member_ids),
                        IdentifierEdge.identifier_b_id.in_(member_ids),
                    )
                )
                .order_by(IdentifierEdge.created_at.desc())
            )
        )
        inside = set(member_ids)
        outside = list(
            dict.fromkeys(
                end
                for e in edges
                for end in (e.identifier_a_id, e.identifier_b_id)
                if end not in inside
            )
        )
        neighbours = await self._items(outside)
        actions = await self._history(view.id, [e.id for e in edges])
        claims, total = await self._claims(member_ids)
        people = await self._people(
            [
                *(x for e in edges for x in (e.created_by, e.confirmed_by, e.removed_by)),
                *(a.actor_id for a in actions),
            ]
        )
        audit(self.s, actor.id, "identity.cluster_viewed", "cluster", view.id)
        await self.s.flush()
        return ClusterDetail(
            id=view.id,
            status=cluster.status,
            members=members,
            edges=edges,
            neighbours=neighbours,
            actions=actions,
            claims=claims,
            claims_total=total,
            people=people,
            evidence_claims=await self._evidence_claims(edges),
        )

    async def suggestions(
        self, *, limit: int, before: datetime | None = None, reason: str | None = None
    ) -> tuple[list[Suggestion], int]:
        """Suggested edges, newest first (`before`: older than this time), and how many wait."""
        limit = min(max(limit, 1), int(await get_setting(self.s, "identity_suggestions_page_max")))
        where = [IdentifierEdge.status == "suggested"]
        if reason:
            where.append(IdentifierEdge.reason_code == reason)
        total = int(
            await self.s.scalar(select(func.count()).select_from(IdentifierEdge).where(*where)) or 0
        )
        stmt = select(IdentifierEdge).where(*where)
        if before is not None:
            stmt = stmt.where(IdentifierEdge.created_at < before)
        edges = list(
            await self.s.scalars(
                stmt.order_by(IdentifierEdge.created_at.desc(), IdentifierEdge.id.desc()).limit(
                    limit
                )
            )
        )
        ends = await self._items(
            list(dict.fromkeys(x for e in edges for x in (e.identifier_a_id, e.identifier_b_id)))
        )
        by_id = {i.ident.id: i for i in ends}
        claims = await self._evidence_claims(edges)
        out = [
            Suggestion(
                edge=e,
                a=by_id[e.identifier_a_id],
                b=by_id[e.identifier_b_id],
                claim_id=claims.get(e.source_id or "") if e.source_type == "evidence" else None,
            )
            for e in edges
            if e.identifier_a_id in by_id and e.identifier_b_id in by_id
        ]
        return out, total

    # ---------- decisions ----------

    async def confirm(self, actor: User, edge_id: uuid.UUID, reason: str) -> Decision:
        why = clean_reason(reason)
        before = await self._edge_state(edge_id)
        edge = await self.identity.confirm_edge(edge_id, reason=why, actor_id=actor.id)
        return await self._decided("confirm", actor, edge, why, before)

    async def reject(self, actor: User, edge_id: uuid.UUID, reason: str) -> Decision:
        why = clean_reason(reason)
        edge = await self._edge(edge_id)
        if edge.status != "suggested":
            raise EdgeStateError("this link is not a suggestion", code="edge_not_suggested")
        before = await self._edge_state(edge_id)
        await self.identity.remove_edge(edge_id, reason=why, actor_id=actor.id)
        return await self._decided("reject", actor, edge, why, before)

    async def unlink(self, actor: User, edge_id: uuid.UUID, reason: str) -> Decision:
        why = clean_reason(reason)
        edge = await self._edge(edge_id)
        if edge.status != "active":
            raise EdgeStateError("only a live link can be removed", code="edge_not_active")
        before = await self._edge_state(edge_id)
        parts = await self.identity.remove_edge(edge_id, reason=why, actor_id=actor.id)
        return await self._decided("unlink", actor, edge, why, before, parts)

    async def link(self, actor: User, a: IdentifierRef, b: IdentifierRef, reason: str) -> Decision:
        why = clean_reason(reason)
        first, second = await self._ref(a), await self._ref(b)
        if first.id == second.id:
            raise ValidationFailedError("the same identifier twice", code="self_link")
        x, y = sorted((first.id, second.id))
        live = await self.s.scalar(
            select(IdentifierEdge.id).where(
                IdentifierEdge.identifier_a_id == x,
                IdentifierEdge.identifier_b_id == y,
                IdentifierEdge.reason_code == LINK_REASON,
                IdentifierEdge.status != "removed",
            )
        )
        if live is not None:
            raise EdgeStateError("these two are already linked", code="already_linked")
        before = {
            "clusters": {
                str(c): sorted(str(i) for i in await self._member_ids(c))
                for c in {
                    await self.identity.cluster_id_of(first.id),
                    await self.identity.cluster_id_of(second.id),
                }
            }
        }
        edge = await self.identity.add_edge(
            first.id,
            second.id,
            LINK_REASON,
            source_type="moderator",
            actor_id=actor.id,
            respect_removed=False,
            merge_reason=why,
        )
        before["edge_id"] = str(edge.id)
        return await self._decided("link", actor, edge, why, before)

    # ---------- internals ----------

    async def _edge(self, edge_id: uuid.UUID) -> IdentifierEdge:
        edge = await self.s.get(IdentifierEdge, edge_id)
        if edge is None or edge.status == "removed":
            raise NotFoundError("link not found")
        return edge

    async def _edge_state(self, edge_id: uuid.UUID) -> dict:
        edge = await self._edge(edge_id)
        clusters = {
            await self.identity.cluster_id_of(edge.identifier_a_id),
            await self.identity.cluster_id_of(edge.identifier_b_id),
        }
        return {
            "edge_id": str(edge.id),
            "status": edge.status,
            "clusters": {
                str(c): sorted(str(i) for i in await self._member_ids(c)) for c in clusters
            },
        }

    async def _decided(
        self,
        action: str,
        actor: User,
        edge: IdentifierEdge,
        why: str,
        before: dict,
        parts: list[uuid.UUID] | None = None,
    ) -> Decision:
        """The decision's own history row (before / after: the edge and its groups) and its
        audit row. `parts`: the groups a removal left (a split gives several)."""
        await self.s.refresh(edge)
        ends = [
            await self.identity.cluster_id_of(edge.identifier_a_id),
            await self.identity.cluster_id_of(edge.identifier_b_id),
        ]
        ids = list(dict.fromkeys([*ends, *(parts or [])]))
        after = {
            "edge_id": str(edge.id),
            "status": edge.status,
            "clusters": {str(c): sorted(str(i) for i in await self._member_ids(c)) for c in ids},
        }
        self.identity.log_action(action, ids[0], actor.id, why, before, after)
        audit(
            self.s,
            actor.id,
            f"identity.{action}",
            "identifier_edge",
            edge.id,
            {
                "reason": why,
                "reason_code": edge.reason_code,
                "a": str(edge.identifier_a_id),
                "b": str(edge.identifier_b_id),
                "clusters": [str(c) for c in ids],
            },
        )
        await self.s.flush()
        return Decision(edge, ids)

    async def _ref(self, ref: IdentifierRef) -> Identifier:
        if ref.id is not None:
            ident = await self.s.get(Identifier, ref.id)
            if ident is None or ident.deleted_at is not None:
                raise NotFoundError("identifier not found")
            return ident
        if not ref.type or not (ref.value or "").strip():
            raise ValidationFailedError("an identifier or a value", code="invalid_identifier")
        ident, _ = await self.identity.add(ref.type, ref.value or "", source="moderator")
        return ident

    async def _member_ids(self, cluster_id: uuid.UUID) -> list[uuid.UUID]:
        return list(
            await self.s.scalars(
                select(IdentifierLink.identifier_id).where(
                    IdentifierLink.cluster_id == cluster_id, IdentifierLink.removed_at.is_(None)
                )
            )
        )

    async def _items(self, ids: list[uuid.UUID], reveal: bool = False) -> list[StaffIdentifier]:
        """The identifiers with their group, page, store and account (a fixed number of
        queries), in the order given."""
        if not ids:
            return []
        idents = {
            i.id: i for i in await self.s.scalars(select(Identifier).where(Identifier.id.in_(ids)))
        }
        links = dict(
            (
                await self.s.execute(
                    select(IdentifierLink.identifier_id, IdentifierLink.cluster_id).where(
                        IdentifierLink.identifier_id.in_(ids), IdentifierLink.removed_at.is_(None)
                    )
                )
            ).all()
        )
        sizes = dict(
            (
                await self.s.execute(
                    select(IdentifierLink.cluster_id, func.count())
                    .where(
                        IdentifierLink.cluster_id.in_(set(links.values())),
                        IdentifierLink.removed_at.is_(None),
                    )
                    .group_by(IdentifierLink.cluster_id)
                )
            ).all()
        )
        profiles = {
            p.identifier_id: p
            for p in await self.s.scalars(select(Profile).where(Profile.identifier_id.in_(ids)))
        }
        profile_ids = [p.id for p in profiles.values()]
        details = {
            d.profile_id: d
            for d in await self.s.scalars(
                select(StoreDetails).where(StoreDetails.profile_id.in_(profile_ids))
            )
        }
        kinds = await verification_kinds(self.s, profile_ids)
        owners: dict[uuid.UUID, User] = {}
        if profile_ids:
            now = datetime.now(UTC)
            for profile_id, user in (
                await self.s.execute(
                    select(OwnershipPeriod.profile_id, User)
                    .join(User, User.id == OwnershipPeriod.user_id)
                    .where(
                        OwnershipPeriod.profile_id.in_(profile_ids),
                        OwnershipPeriod.ended_at.is_(None),
                        OwnershipPeriod.valid_until > now,
                    )
                )
            ).all():
                owners[profile_id] = user
        accounts = {
            u.phone_identifier_id: u
            for u in await self.s.scalars(select(User).where(User.phone_identifier_id.in_(ids)))
        }
        out = []
        for ident_id in ids:
            ident = idents.get(ident_id)
            if ident is None or ident_id not in links:
                continue
            cluster_id = links[ident_id]
            profile = profiles.get(ident_id)
            detail = details.get(profile.id) if profile else None
            out.append(
                StaffIdentifier(
                    ident=ident,
                    cluster_id=cluster_id,
                    cluster_size=int(sizes.get(cluster_id, 1)),
                    value=self.identity.reveal(ident) if reveal else None,
                    profile=profile,
                    store_name=detail.name if detail else None,
                    store_slug=detail.slug if detail else None,
                    verification_kind=kinds.get(profile.id) if profile else None,
                    owner=owners.get(profile.id) if profile else None,
                    account=accounts.get(ident_id),
                )
            )
        return out

    async def _history(
        self, cluster_id: uuid.UUID, edge_ids: list[uuid.UUID]
    ) -> list[ClusterAction]:
        """The group's rows of cluster_actions, newest first: its own, the groups merged into it,
        the ones that name it, and the decisions on its edges."""
        shown = int(await get_setting(self.s, "identity_history_shown"))
        merged = list(
            await self.s.scalars(select(Cluster.id).where(Cluster.merged_into_id == cluster_id))
        )
        ids = [cluster_id, *merged]
        key = str(cluster_id)
        conditions = [
            ClusterAction.cluster_id.in_(ids),
            ClusterAction.after["clusters"].has_key(key),
            ClusterAction.before["clusters"].has_key(key),
        ]
        if edge_ids:
            conditions.append(ClusterAction.after["edge_id"].astext.in_([str(e) for e in edge_ids]))
        return list(
            await self.s.scalars(
                select(ClusterAction)
                .where(or_(*conditions))
                .order_by(ClusterAction.created_at.desc(), ClusterAction.id.desc())
                .limit(shown)
            )
        )

    async def _claims(self, member_ids: list[uuid.UUID]) -> tuple[list[ClaimLine], int]:
        if not member_ids:
            return [], 0
        where = Claim.target_identifier_id.in_(member_ids)
        total = int(await self.s.scalar(select(func.count()).select_from(Claim).where(where)) or 0)
        rows = await self.s.scalars(
            select(Claim).where(where).order_by(Claim.created_at.desc()).limit(20)
        )
        return [
            ClaimLine(c.id, c.title, c.status, c.direction, c.target_identifier_id, c.created_at)
            for c in rows
        ], total

    async def _people(self, ids) -> dict[uuid.UUID, User]:
        wanted = {i for i in ids if i is not None}
        if not wanted:
            return {}
        return {u.id: u for u in await self.s.scalars(select(User).where(User.id.in_(wanted)))}

    async def _evidence_claims(self, edges: list[IdentifierEdge]) -> dict[str, uuid.UUID]:
        """Evidence id (as the edge's source_id) -> the claim of that file."""
        ids = []
        for e in edges:
            if e.source_type == "evidence" and e.source_id:
                try:
                    ids.append(uuid.UUID(e.source_id))
                except ValueError:
                    continue
        if not ids:
            return {}
        rows = await self.s.execute(
            select(Evidence.id, ClaimEntry.claim_id)
            .join(ClaimEntry, ClaimEntry.id == Evidence.entry_id)
            .where(Evidence.id.in_(ids))
        )
        return {str(ev_id): claim_id for ev_id, claim_id in rows}


def _like(text: str) -> str:
    return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
