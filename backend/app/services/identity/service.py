"""Identity graph operations: add identifiers, link them, merge and split clusters.

Invariants:
- Every identifier has exactly one active link to an active cluster.
- A cluster is a connected component of *active* edges. Suggested edges (similar
  names, shared photos) never merge clusters; a moderator promotes them.
- Graph changes run under one transaction-scoped advisory lock, so concurrent
  merges/splits can't interleave.
"""

import uuid
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import UTC, datetime

from sqlalchemy import func, or_, select, text, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.core.errors import AppError, NotFoundError
from app.models.identity import (
    Cluster,
    ClusterAction,
    EdgeReason,
    Identifier,
    IdentifierEdge,
    IdentifierLink,
    IdentifierType,
    Profile,
    ProfileHandleHistory,
)
from app.models.system import OutboxJob
from app.services.identity.normalize import NormalizationError, Normalized, normalize
from app.services.identity.profile_url import ParsedPhoneLink, ParsedProfile, parse_profile_url

_GRAPH_LOCK_KEY = 7_401_001  # arbitrary constant, unique to the identity graph
_DISPLAY_MAX = 128  # identifiers.display_hint length


class EdgeStateError(AppError):
    """A decision that does not fit the link's state (confirming a link that is not a
    suggestion, unlinking a suggestion...)."""

    status_code = 409
    code = "conflict"


@dataclass
class Resolved:
    normalized: Normalized
    profile: ParsedProfile | None = None


@dataclass
class ClusterView:
    id: uuid.UUID
    members: list[Identifier]
    edges: list[IdentifierEdge] = field(default_factory=list)


def resolve(type_code: str, raw: str, provider: str | None = None) -> Resolved:
    """Raw input -> canonical value. Profile links may turn out to be phones (wa.me)."""
    if type_code != "profile":
        return Resolved(normalize(type_code, raw, provider))
    parsed = parse_profile_url(raw)
    if isinstance(parsed, ParsedPhoneLink):
        return Resolved(normalize("phone", parsed.phone))
    return Resolved(Normalized("profile", parsed.key, parsed.display), profile=parsed)


class IdentityService:
    def __init__(self, session: AsyncSession, crypto: IdentifierCrypto):
        self.s = session
        self.crypto = crypto

    # ---------- identifiers ----------

    async def add(
        self, type_code: str, raw: str, provider: str | None = None, source: str = "manual"
    ) -> tuple[Identifier, bool]:
        """Get or create. Returns (identifier, created)."""
        resolved = resolve(type_code, raw, provider)
        ident, created = await self._get_or_create(resolved, source)
        if resolved.normalized.linked_phone:
            phone, _ = await self._get_or_create(
                Resolved(normalize("phone", resolved.normalized.linked_phone)), source
            )
            await self.add_edge(ident.id, phone.id, "payment_handle_phone", source_type=source)
        return ident, created

    async def find(
        self, type_code: str, raw: str, provider: str | None = None
    ) -> Identifier | None:
        n = resolve(type_code, raw, provider).normalized
        return await self.s.scalar(
            select(Identifier).where(
                Identifier.type_code == n.type_code,
                Identifier.value_hmac == self.crypto.hmac(n.type_code, n.value),
                Identifier.deleted_at.is_(None),
            )
        )

    def reveal(self, ident: Identifier) -> str:
        """Clear value. Only for moderator-level code paths."""
        return self.crypto.decrypt(ident.value_encrypted, aad=ident.type_code)

    async def _get_or_create(self, r: Resolved, source: str) -> tuple[Identifier, bool]:
        n = r.normalized
        active = await self.s.scalar(
            select(IdentifierType.active).where(IdentifierType.code == n.type_code)
        )
        if not active:
            raise NormalizationError(f"identifier type not supported: {n.type_code}")

        value_hmac = self.crypto.hmac(n.type_code, n.value)
        new_id = await self.s.scalar(
            insert(Identifier)
            .values(
                type_code=n.type_code,
                value_hmac=value_hmac,
                hmac_key_version=self.crypto.hmac_version,
                value_encrypted=self.crypto.encrypt(n.value, aad=n.type_code),
                display_hint=_fit(n.display, _DISPLAY_MAX),
                first_source=source,
            )
            .on_conflict_do_nothing(index_elements=["type_code", "value_hmac"])
            .returning(Identifier.id)
        )
        if new_id is None:
            existing = await self.s.scalar(
                select(Identifier).where(
                    Identifier.type_code == n.type_code, Identifier.value_hmac == value_hmac
                )
            )
            assert existing is not None
            return existing, False

        cluster = Cluster()
        self.s.add(cluster)
        await self.s.flush()
        self.s.add(IdentifierLink(identifier_id=new_id, cluster_id=cluster.id, source=source))
        if r.profile:
            await self._create_profile(new_id, r.profile)
        await self.s.flush()
        ident = await self.s.get_one(Identifier, new_id)
        return ident, True

    async def _create_profile(self, identifier_id: uuid.UUID, p: ParsedProfile) -> None:
        profile = Profile(
            platform_code=p.platform,
            platform_internal_id=p.internal_id,
            current_handle=p.handle,
            url=p.url,
            identifier_id=identifier_id,
            needs_resolution=p.needs_resolution,
        )
        self.s.add(profile)
        if p.handle:
            await self.s.flush()
            self.s.add(
                ProfileHandleHistory(
                    profile_id=profile.id, handle=p.handle, seen_from=datetime.now(UTC)
                )
            )

    # ---------- clusters ----------

    async def cluster_id_of(self, identifier_id: uuid.UUID) -> uuid.UUID:
        cid = await self.s.scalar(
            select(IdentifierLink.cluster_id).where(
                IdentifierLink.identifier_id == identifier_id, IdentifierLink.removed_at.is_(None)
            )
        )
        if cid is None:
            raise NotFoundError("identifier not found")
        return cid

    async def cluster_view(self, cluster_id: uuid.UUID) -> ClusterView:
        cluster = await self.s.get(Cluster, cluster_id)
        if cluster is None:
            raise NotFoundError("cluster not found")
        while cluster.status == "merged" and cluster.merged_into_id:
            cluster = await self.s.get_one(Cluster, cluster.merged_into_id)
        members = list(
            await self.s.scalars(
                select(Identifier)
                .join(IdentifierLink, IdentifierLink.identifier_id == Identifier.id)
                .where(IdentifierLink.cluster_id == cluster.id, IdentifierLink.removed_at.is_(None))
                .order_by(Identifier.created_at)
            )
        )
        ids = [m.id for m in members]
        edges = list(
            await self.s.scalars(
                select(IdentifierEdge).where(
                    IdentifierEdge.status != "removed",
                    or_(
                        IdentifierEdge.identifier_a_id.in_(ids),
                        IdentifierEdge.identifier_b_id.in_(ids),
                    ),
                )
            )
        )
        return ClusterView(cluster.id, members, edges)

    # ---------- edges ----------

    async def _lock_graph(self) -> None:
        await self.s.execute(text("SELECT pg_advisory_xact_lock(:k)"), {"k": _GRAPH_LOCK_KEY})

    async def add_edge(
        self,
        a_id: uuid.UUID,
        b_id: uuid.UUID,
        reason_code: str,
        *,
        source_type: str | None = None,
        source_id: str | None = None,
        actor_id: uuid.UUID | None = None,
        respect_removed: bool = True,
        merge_reason: str | None = None,
    ) -> IdentifierEdge:
        """Link two identifiers (active reasons merge their clusters).

        A link that was removed (a moderator's unlink) is never re-created by an
        automatic source (snapshots, photo matches, wallets): the removed edge is
        returned instead. Only an explicit decision re-creates it: a moderator
        (actor_id set) or a caller passing respect_removed=False. `merge_reason`: the
        words kept with the merge (a moderator's written reason), else the edge's id.
        """
        if a_id == b_id:
            raise AppError("cannot link an identifier to itself", code="self_link")
        a_id, b_id = sorted((a_id, b_id))
        reason = await self.s.get(EdgeReason, reason_code)
        if reason is None:
            raise AppError(f"unknown edge reason: {reason_code}", code="unknown_reason")
        for i in (a_id, b_id):
            if await self.s.get(Identifier, i) is None:
                raise NotFoundError("identifier not found")

        await self._lock_graph()
        existing = await self.s.scalar(
            select(IdentifierEdge).where(
                IdentifierEdge.identifier_a_id == a_id,
                IdentifierEdge.identifier_b_id == b_id,
                IdentifierEdge.reason_code == reason_code,
                IdentifierEdge.status != "removed",
            )
        )
        if existing:
            return existing
        if respect_removed and actor_id is None:
            removed = await self.s.scalar(
                select(IdentifierEdge)
                .where(
                    IdentifierEdge.identifier_a_id == a_id,
                    IdentifierEdge.identifier_b_id == b_id,
                    IdentifierEdge.reason_code == reason_code,
                    IdentifierEdge.status == "removed",
                )
                .order_by(IdentifierEdge.removed_at.desc())
                .limit(1)
            )
            if removed:
                return removed

        edge = IdentifierEdge(
            identifier_a_id=a_id,
            identifier_b_id=b_id,
            reason_code=reason_code,
            status="active" if reason.auto_cluster else "suggested",
            weight=reason.default_weight,
            source_type=source_type,
            source_id=source_id,
            created_by=actor_id,
        )
        self.s.add(edge)
        await self.s.flush()

        if edge.status == "active":
            ca, cb = await self.cluster_id_of(a_id), await self.cluster_id_of(b_id)
            if ca != cb:
                await self._merge(
                    ca, cb, actor_id, merge_reason or f"edge {edge.id} ({reason_code})"
                )
        return edge

    async def confirm_edge(
        self, edge_id: uuid.UUID, *, reason: str, actor_id: uuid.UUID | None
    ) -> IdentifierEdge:
        """A moderator promotes a suggestion (shared photos, a number read in evidence...) to a
        link: the edge becomes active (its reason and source stay, who and why are kept) and the
        two clusters merge if they differ. `409 edge_not_suggested` for any other edge."""
        await self._lock_graph()
        edge = await self.s.get(IdentifierEdge, edge_id, with_for_update=True)
        if edge is None:
            raise NotFoundError("edge not found")
        if edge.status != "suggested":
            raise EdgeStateError("this link is not a suggestion", code="edge_not_suggested")
        edge.status = "active"
        edge.confirmed_at = datetime.now(UTC)
        edge.confirmed_by = actor_id
        edge.confirm_reason = reason
        await self.s.flush()
        ca = await self.cluster_id_of(edge.identifier_a_id)
        cb = await self.cluster_id_of(edge.identifier_b_id)
        if ca != cb:
            await self._merge(ca, cb, actor_id, reason)
        return edge

    def log_action(
        self,
        action: str,
        cluster_id: uuid.UUID,
        actor_id: uuid.UUID | None,
        reason: str,
        before: dict,
        after: dict,
    ) -> ClusterAction:
        """One row of the append-only cluster history (a staff decision: link, unlink, confirm,
        reject; merges and splits write their own)."""
        row = ClusterAction(
            action=action,
            cluster_id=cluster_id,
            actor_id=actor_id,
            reason=reason,
            before=before,
            after=after,
        )
        self.s.add(row)
        return row

    async def remove_edge(
        self, edge_id: uuid.UUID, *, reason: str, actor_id: uuid.UUID | None = None
    ) -> list[uuid.UUID]:
        """Remove an edge; split the cluster if it falls apart. Returns resulting cluster ids."""
        await self._lock_graph()
        edge = await self.s.get(IdentifierEdge, edge_id, with_for_update=True)
        if edge is None or edge.status == "removed":
            raise NotFoundError("edge not found")
        was_active = edge.status == "active"
        edge.removed_from = edge.status
        edge.status = "removed"
        edge.removed_at = datetime.now(UTC)
        edge.removed_by = actor_id
        edge.removed_reason = reason
        await self.s.flush()

        cluster_id = await self.cluster_id_of(edge.identifier_a_id)
        if not was_active:
            return [cluster_id]
        return await self._split_if_disconnected(cluster_id, actor_id, reason)

    # ---------- merge / split ----------

    async def _member_ids(self, cluster_id: uuid.UUID) -> list[uuid.UUID]:
        return list(
            await self.s.scalars(
                select(IdentifierLink.identifier_id).where(
                    IdentifierLink.cluster_id == cluster_id, IdentifierLink.removed_at.is_(None)
                )
            )
        )

    async def _relink(
        self, identifier_ids: list[uuid.UUID], to_cluster: uuid.UUID, source: str
    ) -> None:
        now = datetime.now(UTC)
        await self.s.execute(
            update(IdentifierLink)
            .where(
                IdentifierLink.identifier_id.in_(identifier_ids),
                IdentifierLink.removed_at.is_(None),
            )
            .values(removed_at=now)
        )
        self.s.add_all(
            IdentifierLink(identifier_id=i, cluster_id=to_cluster, source=source)
            for i in identifier_ids
        )
        await self.s.flush()

    async def _merge(
        self, c1: uuid.UUID, c2: uuid.UUID, actor_id: uuid.UUID | None, reason: str
    ) -> uuid.UUID:
        m1, m2 = await self._member_ids(c1), await self._member_ids(c2)
        # Bigger cluster survives (fewer rows to move); tie -> older id (uuidv7 is time-ordered).
        keep, drop = (c1, c2) if (len(m1), c2) >= (len(m2), c1) else (c2, c1)
        moved = m2 if keep == c1 else m1
        before = {"clusters": {str(c1): _ids(m1), str(c2): _ids(m2)}}

        await self._relink(moved, keep, "merge")
        await self.s.execute(
            update(Cluster)
            .where(or_(Cluster.id == drop, Cluster.merged_into_id == drop))
            .values(status="merged", merged_into_id=keep, updated_at=func.now())
        )
        after = {"clusters": {str(keep): _ids(m1 + m2)}, "merged": str(drop)}
        self.s.add(
            ClusterAction(
                action="merge",
                cluster_id=keep,
                actor_id=actor_id,
                reason=reason,
                before=before,
                after=after,
            )
        )
        self._cluster_changed([keep], dropped=[drop])
        await self.s.flush()
        return keep

    async def _split_if_disconnected(
        self, cluster_id: uuid.UUID, actor_id: uuid.UUID | None, reason: str
    ) -> list[uuid.UUID]:
        members = await self._member_ids(cluster_id)
        member_set = set(members)
        rows = await self.s.execute(
            select(IdentifierEdge.identifier_a_id, IdentifierEdge.identifier_b_id).where(
                IdentifierEdge.status == "active",
                IdentifierEdge.identifier_a_id.in_(members),
            )
        )
        graph: dict[uuid.UUID, set[uuid.UUID]] = defaultdict(set)
        for a, b in rows:
            if b in member_set:
                graph[a].add(b)
                graph[b].add(a)

        components = _components(members, graph)
        if len(components) == 1:
            return [cluster_id]

        # Largest part keeps the id; tie -> the part with the oldest identifier (uuidv7).
        components.sort(key=lambda c: (-len(c), min(c)))
        result = [cluster_id]
        for comp in components[1:]:
            new = Cluster()
            self.s.add(new)
            await self.s.flush()
            await self._relink(sorted(comp), new.id, "split")
            result.append(new.id)
        self.s.add(
            ClusterAction(
                action="split",
                cluster_id=cluster_id,
                actor_id=actor_id,
                reason=reason,
                before={"clusters": {str(cluster_id): _ids(members)}},
                after={
                    "clusters": {
                        str(cid): _ids(c) for cid, c in zip(result, components, strict=True)
                    }
                },
            )
        )
        self._cluster_changed(result, dropped=[])
        await self.s.flush()
        return result

    def _cluster_changed(self, cluster_ids: list[uuid.UUID], dropped: list[uuid.UUID]) -> None:
        """Trust scores are keyed by cluster: recompute them after a merge or split.

        Same transaction as the graph change (outbox), so the job can't be lost.
        """
        self.s.add(
            OutboxJob(
                job_type="cluster.changed",
                payload={"cluster_ids": _ids(cluster_ids), "dropped": _ids(dropped)},
            )
        )


def _components(
    nodes: list[uuid.UUID], graph: dict[uuid.UUID, set[uuid.UUID]]
) -> list[set[uuid.UUID]]:
    seen: set[uuid.UUID] = set()
    out: list[set[uuid.UUID]] = []
    for start in nodes:
        if start in seen:
            continue
        comp, stack = set(), [start]
        while stack:
            n = stack.pop()
            if n in comp:
                continue
            comp.add(n)
            stack.extend(graph[n] - comp)
        seen |= comp
        out.append(comp)
    return out


def _ids(ids) -> list[str]:
    return sorted(str(i) for i in ids)


def _fit(text: str, limit: int) -> str:
    return text if len(text) <= limit else text[: limit - 1] + "…"
