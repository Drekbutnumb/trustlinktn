import math
import re
import uuid
from collections import defaultdict
from collections.abc import Iterable
from dataclasses import asdict, dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, NotFoundError
from app.models.ai import WatcherAlert
from app.models.claims import Claim, ClaimEntry, ClaimOutcome, ClaimType, Evidence
from app.models.commerce import Order
from app.models.credibility import ReporterCredibility, TrustScore, TrustScoreHistory
from app.models.identity import Cluster, Identifier, IdentifierLink
from app.models.users import Device, OtpChallenge, User
from app.services.audit import audit
from app.services.auth import ForbiddenError
from app.services.parties import party_role
from app.services.settings import get_setting

SCORE_VERSION = "v2"
SIDES = {"buyer_to_seller": "seller", "seller_to_buyer": "buyer", "to_delivery": "delivery"}
STRENGTH_FACTOR = {1: 0.6, 2: 0.8, 3: 1.0}
OPEN_WEIGHT = {"awaiting_response": 1.0, "disputed": 0.6}
TOP_TIER = "corroborated"
FACTORS = ("type", "evidence", "credibility", "outcome", "decay")
LINK_CODES = (
    "same_identity_group",
    "same_device",
    "same_file",
    "similar_photo",
    "same_network",
    "created_together",
)
PARAM_SETTINGS = {
    "saturation": "score_saturation",
    "half_life_days": "score_half_life_days",
    "min_reporters": "corroboration_min_reporters",
    "enter": "corroborated_score_enter",
    "stay": "corroborated_score_stay",
}
WHAT_IF_SETTINGS = (
    *PARAM_SETTINGS.values(),
    "score_ip_max_accounts",
    "score_ip_window_days",
    "score_created_together_hours",
    "image_phash_max_distance",
)
_BITS64 = (1 << 64) - 1
_WORD = re.compile(r"\w+")
_DIGITS = re.compile(r"\d+")


@dataclass
class ClaimFacts:
    claim_id: str
    group: str
    type_weight: float
    strength: int
    credibility: float
    status: str
    visibility: str
    outcome_category: str | None
    outcome_weight: float | None
    age_days: float
    final_review_pending: bool = False
    unverified: bool = False
    reporter: str = ""


@dataclass
class ScoreParams:
    saturation: float = 2.0
    half_life_days: float = 365
    min_reporters: int = 2
    enter: float = 40.0
    stay: float = 30.0


@dataclass
class ScoreResult:
    score: float
    candidate_tier: str
    independent_groups: int
    under_review: int
    reviewed: int
    claims: list[dict] = field(default_factory=list)
    under_final_review: int = 0
    raw: float = 0.0
    groups: list[dict] = field(default_factory=list)
    held_by: list[dict] = field(default_factory=list)


def claim_factors(c: ClaimFacts, p: ScoreParams) -> dict[str, float]:
    if c.outcome_category is not None:
        outcome = c.outcome_weight or 0.0
    else:
        outcome = OPEN_WEIGHT.get(c.status, 1.0)
    half_life = p.half_life_days / (2 if c.outcome_category == "resolved" else 1)
    return {
        "type": c.type_weight,
        "evidence": STRENGTH_FACTOR.get(c.strength, 0.6),
        "credibility": 0.5 + min(1.0, max(0.0, c.credibility)),
        "outcome": outcome,
        "decay": 0.5 ** (c.age_days / half_life),
    }


def claim_weight(c: ClaimFacts, p: ScoreParams) -> float:
    return math.prod(claim_factors(c, p).values())


def saturation(raw: float, p: ScoreParams) -> float:
    return round(100 * (1 - math.exp(-raw / p.saturation)), 2)


def compute(claims: list[ClaimFacts], p: ScoreParams, previous_tier: str | None) -> ScoreResult:
    pending = [
        c
        for c in claims
        if (c.visibility == "pending_public" and c.status == "submitted")
        or (c.visibility == "public" and c.unverified)
    ]
    final = [
        c
        for c in claims
        if c.visibility == "public" and c.final_review_pending and not c.unverified
    ]
    reviewed = [
        c
        for c in claims
        if c.visibility == "public" and not c.final_review_pending and not c.unverified
    ]
    live = [c for c in reviewed if _is_live(c)]
    details: list[dict] = []
    groups: dict[str, float] = {}
    live_groups: dict[str, float] = {}
    best: dict[str, str] = {}
    members: dict[str, list[ClaimFacts]] = defaultdict(list)
    for c in reviewed:
        factors = claim_factors(c, p)
        w = math.prod(factors.values())
        details.append(
            {
                "claim_id": c.claim_id,
                "group": c.group,
                "weight": round(w, 4),
                "factors": {k: round(v, 4) for k, v in factors.items()},
                "strength": c.strength,
                "age_days": c.age_days,
                "live": _is_live(c),
            }
        )
        members[c.group].append(c)
        if c.group not in groups or w > groups[c.group]:
            best[c.group] = c.claim_id
        groups[c.group] = max(groups.get(c.group, 0.0), w)
        if _is_live(c):
            live_groups[c.group] = max(live_groups.get(c.group, 0.0), w)
    for d in details:
        d["counted"] = best.get(d["group"]) == d["claim_id"]
    raw = sum(groups.values())
    score = saturation(raw, p)
    independent = sum(1 for w in live_groups.values() if w > 0)

    if not reviewed:
        tier = "under_final_review" if final else "under_review" if pending else "no_reports"
    elif not live:
        tier = "resolved"
    else:
        threshold = p.stay if previous_tier == TOP_TIER else p.enter
        if independent >= p.min_reporters and score >= threshold:
            tier = TOP_TIER
        elif all(_answered_with_evidence(c) for c in live):
            tier = "disputed"
        elif independent >= 2:
            tier = "multiple_reports"
        else:
            tier = "single_report"
    group_rows = [
        {
            "group": g,
            "claim_ids": [c.claim_id for c in members[g]],
            "reporters": len({c.reporter or c.claim_id for c in members[g]}),
            "weight": round(w, 4),
            "live": live_groups.get(g, 0.0) > 0,
            "reasons": {},
            "links": [],
        }
        for g, w in sorted(groups.items(), key=lambda kv: -kv[1])
    ]
    return ScoreResult(
        score=score,
        candidate_tier=tier,
        independent_groups=independent,
        under_review=len(pending),
        reviewed=len(reviewed),
        claims=details,
        under_final_review=len(final),
        raw=round(raw, 4),
        groups=group_rows,
    )


def explain_groups(
    result: ScoreResult,
    links: list[tuple[Any, Any, str, dict]],
    group_of: dict[Any, str],
    claim_of: dict[Any, str],
    limit: int,
) -> None:
    rows = {g["group"]: g for g in result.groups}
    for a, b, code, detail in links:
        row = rows.get(group_of.get(a, ""))
        if row is None:
            continue
        row["reasons"][code] = row["reasons"].get(code, 0) + 1
        if len(row["links"]) < limit:
            row["links"].append(
                {"code": code, "a": claim_of.get(a), "b": claim_of.get(b), **detail}
            )


def phash_distance(a: int, b: int) -> int:
    return bin((a ^ b) & _BITS64).count("1")


def words_of(text: str | None) -> tuple[set[str], set[str]]:
    flat = "".join(_WORD.findall((text or "").lower())).replace("_", "")
    return {flat[i : i + 3] for i in range(len(flat) - 2)}, set(_DIGITS.findall(flat))


def same_words(a: str | None, b: str | None, min_share: float) -> bool:
    (ta, na), (tb, nb) = words_of(a), words_of(b)
    if not ta and not tb:
        return True
    if not ta or not tb:
        return False

    def share(x: set[str], y: set[str]) -> float:
        return len(x & y) / len(x | y) if x | y else 1.0

    return share(ta, tb) >= min_share and share(na, nb) >= min_share


def _below_top(result: ScoreResult) -> str:
    return "multiple_reports" if result.independent_groups >= 2 else "single_report"


def _is_live(c: ClaimFacts) -> bool:
    return c.outcome_category not in ("resolved", "dismissed")


def _answered_with_evidence(c: ClaimFacts) -> bool:
    if c.status == "disputed":
        return True
    return c.outcome_category == "contested" and (c.outcome_weight or 0) < 1


class Joiner:
    def __init__(self, members: Iterable[Any]):
        self.parent = {m: m for m in members}
        self.links: list[tuple[Any, Any, str, dict]] = []
        self._seen: set[tuple[str, str, str]] = set()

    def find(self, x: Any) -> Any:
        while self.parent[x] != x:
            self.parent[x] = self.parent[self.parent[x]]
            x = self.parent[x]
        return x

    def join(self, a: Any, b: Any, code: str, detail: dict | None = None) -> None:
        if a == b or a not in self.parent or b not in self.parent:
            return
        sa, sb = str(a), str(b)
        key = (min(sa, sb), max(sa, sb), code)
        if key not in self._seen:
            self._seen.add(key)
            self.links.append((a, b, code, detail or {}))
        self.parent[self.find(a)] = self.find(b)

    def link_by(self, code: str, pairs: Iterable[tuple[Any, Any]]) -> None:
        seen: dict = {}
        for member, key in pairs:
            if key in seen:
                self.join(member, seen[key], code)
            else:
                seen[key] = member


def network_links(
    events: list[tuple[Any, bytes, datetime, str]],
    seen_on: dict[bytes, list[tuple[datetime, bytes, str]]],
    *,
    cap: int,
    window: timedelta,
    together: timedelta,
) -> list[tuple[Any, Any, str, dict]]:
    def people(ip: bytes, start: datetime, end: datetime, kind: str | None = None) -> int:
        return len(
            {
                who
                for at, who, k in seen_on.get(ip, [])
                if start <= at <= end and (kind is None or k == kind)
            }
        )

    by_ip: dict[bytes, list[tuple[datetime, Any, str]]] = defaultdict(list)
    for member, ip, at, kind in events:
        by_ip[ip].append((at, member, kind))
    out: list[tuple[Any, Any, str, dict]] = []
    done: set[tuple[str, str]] = set()
    for ip, rows in by_ip.items():
        rows.sort(key=lambda r: r[0])
        for i, (ta, ua, ka) in enumerate(rows):
            for tb, ub, kb in rows[i + 1 :]:
                gap = tb - ta
                if gap > window:
                    break
                pair = (min(str(ua), str(ub)), max(str(ua), str(ub)))
                if ua == ub or pair in done:
                    continue
                if ka == kb == "signup" and gap <= together:
                    n = people(ip, ta, ta + together, "signup")
                    if n <= cap:
                        hours = round(gap.total_seconds() / 3600, 1)
                        out.append((ua, ub, "created_together", {"hours": hours, "accounts": n}))
                        done.add(pair)
                        continue
                n = people(ip, ta, ta + window)
                if n <= cap:
                    out.append((ua, ub, "same_network", {"days": gap.days, "accounts": n}))
                    done.add(pair)
    return out


class TrustScoreService:
    def __init__(self, session: AsyncSession):
        self.s = session
        self.overrides: dict[str, Any] = {}

    async def _setting(self, key: str) -> Any:
        if key in self.overrides:
            return self.overrides[key]
        return await get_setting(self.s, key)

    async def _params(self) -> ScoreParams:
        values = {name: await self._setting(key) for name, key in PARAM_SETTINGS.items()}
        return ScoreParams(
            saturation=float(values["saturation"]),
            half_life_days=float(values["half_life_days"]),
            min_reporters=int(values["min_reporters"]),
            enter=float(values["enter"]),
            stay=float(values["stay"]),
        )

    async def _live_cluster(self, cluster_id: uuid.UUID) -> Cluster:
        cluster = await self.s.get_one(Cluster, cluster_id)
        while cluster.status == "merged" and cluster.merged_into_id:
            cluster = await self.s.get_one(Cluster, cluster.merged_into_id)
        return cluster

    async def _target_claims(self, cluster: Cluster, side: str) -> list[Claim]:
        direction = {v: k for k, v in SIDES.items()}[side]
        return list(
            await self.s.scalars(
                select(Claim)
                .join(
                    IdentifierLink,
                    (IdentifierLink.identifier_id == Claim.target_identifier_id)
                    & IdentifierLink.removed_at.is_(None),
                )
                .where(
                    IdentifierLink.cluster_id == cluster.id,
                    Claim.direction == direction,
                    Claim.status != "removed_by_moderation",
                )
                .order_by(Claim.created_at, Claim.id)
            )
        )

    async def _evaluate(
        self,
        cluster: Cluster,
        side: str,
        params: ScoreParams,
        confirmed: str | None,
        now: datetime,
        without: set[str] | None = None,
    ) -> tuple[ScoreResult, set[uuid.UUID]]:
        claims = [
            c
            for c in await self._target_claims(cluster, side)
            if str(c.id) not in (without or set())
        ]
        facts, links, group_of = await self._claim_facts(claims, now)
        result = compute(facts, params, confirmed)
        claim_of: dict[uuid.UUID, str] = {}
        for c in claims:
            claim_of.setdefault(c.claimant_user_id, str(c.id))
        limit = int(await get_setting(self.s, "score_group_links_max"))
        explain_groups(result, links, group_of, claim_of, limit)
        return result, {cluster.id, *(c.target_cluster_id for c in claims)}

    async def _tiers(
        self, result: ScoreResult, confirmed: str | None, cluster_ids: set[uuid.UUID]
    ) -> tuple[str, str | None]:
        tier, proposed = result.candidate_tier, None
        if tier == TOP_TIER and confirmed != TOP_TIER:
            tier = _below_top(result)
            result.held_by = await self._holding_alerts(cluster_ids)
            proposed = None if result.held_by else TOP_TIER
        return tier, proposed

    async def _holding_alerts(self, cluster_ids: set[uuid.UUID]) -> list[dict]:
        kinds = list(await get_setting(self.s, "score_hold_alert_kinds") or [])
        if not kinds or not cluster_ids:
            return []
        rows = await self.s.execute(
            select(WatcherAlert.id, WatcherAlert.kind, WatcherAlert.created_at)
            .where(
                WatcherAlert.subject_type == "cluster",
                WatcherAlert.subject_id.in_(cluster_ids),
                WatcherAlert.resolved_at.is_(None),
                WatcherAlert.kind.in_(kinds),
            )
            .order_by(WatcherAlert.created_at)
        )
        return [
            {"alert_id": str(alert_id), "kind": kind, "since": at.isoformat()}
            for alert_id, kind, at in rows
        ]

    async def recompute(self, cluster_id: uuid.UUID, side: str) -> TrustScore:
        cluster = await self._live_cluster(cluster_id)
        now = datetime.now(UTC)
        row = await self.s.get(TrustScore, (cluster.id, side), with_for_update=True)
        confirmed = row.tier if row else None
        params = await self._params()
        result, cluster_ids = await self._evaluate(cluster, side, params, confirmed, now)
        tier, proposed = await self._tiers(result, confirmed, cluster_ids)
        breakdown = {**asdict(result), "params": asdict(params)}
        if row is None:
            row = TrustScore(cluster_id=cluster.id, side=side)
            self.s.add(row)
        row.score, row.tier, row.proposed_tier = result.score, tier, proposed
        if tier != TOP_TIER:
            row.tier_confirmed_by = None
        row.score_version, row.breakdown, row.computed_at = SCORE_VERSION, breakdown, now
        self.s.add(
            TrustScoreHistory(
                cluster_id=cluster.id,
                side=side,
                score=result.score,
                tier=tier,
                proposed_tier=proposed,
                score_version=SCORE_VERSION,
                breakdown=breakdown,
            )
        )
        await self.s.flush()
        return row

    async def what_if(
        self,
        cluster_id: uuid.UUID,
        side: str,
        *,
        without: set[uuid.UUID],
        settings: dict[str, Any],
    ) -> dict[str, Any]:
        if await self.s.get(Cluster, cluster_id) is None:
            raise NotFoundError("no such group")
        unknown = set(settings) - set(WHAT_IF_SETTINGS)
        if unknown:
            raise AppError(f"not a score setting: {sorted(unknown)[0]}", code="invalid_setting")
        cluster = await self._live_cluster(cluster_id)
        row = await self.s.get(TrustScore, (cluster.id, side))
        confirmed = row.tier if row else None
        self.overrides = dict(settings)
        try:
            params = await self._params()
            result, cluster_ids = await self._evaluate(
                cluster, side, params, confirmed, datetime.now(UTC), {str(c) for c in without}
            )
            tier, proposed = await self._tiers(result, confirmed, cluster_ids)
        finally:
            self.overrides = {}
        return {
            "cluster_id": cluster.id,
            "side": side,
            "score": result.score,
            "tier": tier,
            "proposed_tier": proposed,
            "score_version": SCORE_VERSION,
            "breakdown": {**asdict(result), "params": asdict(params)},
            "now_score": row.score if row else None,
            "now_tier": row.tier if row else None,
            "without": sorted(str(c) for c in without),
            "settings": dict(settings),
        }

    async def tier_of(self, identifier_ids: list[uuid.UUID], side: str) -> str:
        direction = {v: k for k, v in SIDES.items()}[side]
        claims = list(
            await self.s.scalars(
                select(Claim).where(
                    Claim.target_identifier_id.in_(identifier_ids),
                    Claim.direction == direction,
                    Claim.status != "removed_by_moderation",
                )
            )
        )
        facts, _, _ = await self._claim_facts(claims, datetime.now(UTC))
        result = compute(facts, await self._params(), None)
        return _below_top(result) if result.candidate_tier == TOP_TIER else result.candidate_tier

    async def _claim_facts(
        self, claims: list[Claim], now: datetime
    ) -> tuple[list[ClaimFacts], list[tuple[Any, Any, str, dict]], dict[Any, str]]:
        groups, links = await self._independence_groups(
            {c.claimant_user_id for c in claims}, [c.id for c in claims]
        )
        facts = []
        for c in claims:
            outcome = await self._outcome(c)
            incident = datetime.combine(c.incident_date, datetime.min.time(), UTC)
            facts.append(
                ClaimFacts(
                    claim_id=str(c.id),
                    group=groups[c.claimant_user_id],
                    type_weight=await self._type_weight(c),
                    strength=await self._strength(c),
                    credibility=await self._credibility(c.claimant_user_id),
                    status=c.status,
                    visibility=c.visibility,
                    outcome_category=outcome.category if outcome else None,
                    outcome_weight=outcome.score_weight if outcome else None,
                    age_days=(now - incident).days,
                    final_review_pending=c.fast_tracked_at is not None and c.reviewed_by is None,
                    unverified=c.unverified_published_at is not None
                    and c.fast_tracked_at is None
                    and c.reviewed_by is None,
                    reporter=str(c.claimant_user_id),
                )
            )
        return facts, links, groups

    async def recompute_for_claim(self, claim_id: uuid.UUID) -> TrustScore | None:
        claim = await self.s.get(Claim, claim_id)
        if claim is None:
            return None
        cluster_id = await self.s.scalar(
            select(IdentifierLink.cluster_id).where(
                IdentifierLink.identifier_id == claim.target_identifier_id,
                IdentifierLink.removed_at.is_(None),
            )
        )
        if cluster_id is None:
            return None
        side = SIDES[claim.direction]
        return await self.recompute(cluster_id, side)

    async def confirm_top_tier(
        self, moderator: User, cluster_id: uuid.UUID, side: str
    ) -> TrustScore:
        row = await self.s.get(TrustScore, (cluster_id, side), with_for_update=True)
        if row is None:
            raise NotFoundError("no score for this target")
        if row.proposed_tier != TOP_TIER:
            raise AppError("nothing to confirm", code="nothing_to_confirm")
        await self._check_not_involved(moderator, cluster_id, row)
        row.tier, row.proposed_tier, row.tier_confirmed_by = TOP_TIER, None, moderator.id
        audit(
            self.s,
            moderator.id,
            "score.confirm_tier",
            "cluster",
            cluster_id,
            {"side": side, "score": row.score},
        )
        await self.s.flush()
        return row

    async def pending_confirmations(self) -> list[TrustScore]:
        return list(
            await self.s.scalars(
                select(TrustScore)
                .where(TrustScore.proposed_tier == TOP_TIER)
                .order_by(TrustScore.score.desc())
            )
        )

    async def _check_not_involved(
        self, moderator: User, cluster_id: uuid.UUID, row: TrustScore
    ) -> None:
        claim_ids = [uuid.UUID(c["claim_id"]) for c in (row.breakdown or {}).get("claims", [])]
        involved = False
        for claim in await self.s.scalars(select(Claim).where(Claim.id.in_(claim_ids))):
            if await party_role(self.s, moderator, claim):
                involved = True
                break
        if not involved and moderator.phone_identifier_id:
            own_cluster = await self.s.scalar(
                select(IdentifierLink.cluster_id).where(
                    IdentifierLink.identifier_id == moderator.phone_identifier_id,
                    IdentifierLink.removed_at.is_(None),
                )
            )
            involved = own_cluster == cluster_id
        if involved:
            raise ForbiddenError(
                "you are involved in this target's claims", code="conflict_of_interest"
            )

    async def _sides_of(self, cluster_id: uuid.UUID) -> set[str]:
        directions = await self.s.scalars(
            select(Claim.direction)
            .join(
                IdentifierLink,
                (IdentifierLink.identifier_id == Claim.target_identifier_id)
                & IdentifierLink.removed_at.is_(None),
            )
            .where(IdentifierLink.cluster_id == cluster_id, Claim.visibility != "private")
            .distinct()
        )
        sides = {SIDES[d] for d in directions}
        stored = await self.s.scalars(
            select(TrustScore.side).where(TrustScore.cluster_id == cluster_id)
        )
        return sides | set(stored)

    async def recompute_clusters(
        self, cluster_ids: list[str | uuid.UUID], dropped: list[str | uuid.UUID] | None = None
    ) -> int:
        stale = {uuid.UUID(str(c)) for c in dropped or []}
        live: set[uuid.UUID] = set()
        for cid in {uuid.UUID(str(c)) for c in cluster_ids}:
            if await self.s.get(Cluster, cid) is None:
                continue
            cluster = await self._live_cluster(cid)
            if cluster.id != cid:
                stale.add(cid)
            live.add(cluster.id)
        live -= stale
        if stale:
            await self.s.execute(delete(TrustScore).where(TrustScore.cluster_id.in_(stale)))
        n = 0
        for cid in sorted(live, key=str):
            for side in sorted(await self._sides_of(cid)):
                await self.recompute(cid, side)
                n += 1
        await self.s.flush()
        return n

    async def recompute_all(self) -> int:
        targets = (
            await self.s.execute(
                select(IdentifierLink.cluster_id, Claim.direction)
                .join(Claim, Claim.target_identifier_id == IdentifierLink.identifier_id)
                .where(IdentifierLink.removed_at.is_(None), Claim.visibility != "private")
                .distinct()
            )
        ).all()
        pairs = {(cluster_id, SIDES[direction]) for cluster_id, direction in targets}
        stored = (
            await self.s.execute(
                select(TrustScore.cluster_id, TrustScore.side, Cluster.status).join(
                    Cluster, Cluster.id == TrustScore.cluster_id
                )
            )
        ).all()
        merged = {cid for cid, _, status in stored if status != "active"}
        if merged:
            await self.s.execute(delete(TrustScore).where(TrustScore.cluster_id.in_(merged)))
        pairs |= {(cid, side) for cid, side, status in stored if status == "active"}
        for cluster_id, side in sorted(pairs, key=lambda p: (str(p[0]), p[1])):
            await self.recompute(cluster_id, side)
        return len(pairs)

    async def _type_weight(self, claim: Claim) -> float:
        if claim.claim_type_code is None:
            return 1.0
        ctype = await self.s.get(ClaimType, claim.claim_type_code)
        return ctype.weight if ctype else 1.0

    async def _strength(self, claim: Claim) -> int:
        if claim.order_id is not None:
            confirmed = await self.s.scalar(
                select(Order.buyer_confirmed_at).where(Order.id == claim.order_id)
            )
            if confirmed is not None:
                return 3
        level = await self.s.scalar(
            select(func.max(Evidence.strength_level))
            .join(ClaimEntry, ClaimEntry.id == Evidence.entry_id)
            .where(ClaimEntry.claim_id == claim.id, ClaimEntry.role == "claimant")
        )
        return level or 1

    async def _credibility(self, user_id: uuid.UUID) -> float:
        row = await self.s.get(ReporterCredibility, user_id)
        return row.score if row else float(await get_setting(self.s, "credibility_start"))

    async def _outcome(self, claim: Claim) -> ClaimOutcome | None:
        return await self.s.get(ClaimOutcome, claim.outcome_code) if claim.outcome_code else None

    async def _independence_groups(
        self, reporter_ids: set[uuid.UUID], claim_ids: list[uuid.UUID] | None = None
    ) -> tuple[dict[uuid.UUID, str], list[tuple[Any, Any, str, dict]]]:
        claim_ids = claim_ids or []
        if not reporter_ids:
            return {}, []
        joiner = Joiner(reporter_ids)
        ids = list(reporter_ids)
        joiner.link_by(
            "same_identity_group",
            await self.s.execute(
                select(User.id, IdentifierLink.cluster_id)
                .join(IdentifierLink, IdentifierLink.identifier_id == User.phone_identifier_id)
                .where(User.id.in_(ids), IdentifierLink.removed_at.is_(None))
            ),
        )
        joiner.link_by(
            "same_device",
            await self.s.execute(
                select(Device.user_id, Device.device_key_hash).where(Device.user_id.in_(ids))
            ),
        )
        joiner.link_by(
            "same_file",
            await self.s.execute(
                select(Evidence.uploader_user_id, Evidence.sha256).where(
                    Evidence.uploader_user_id.in_(ids), Evidence.sha256.is_not(None)
                )
            ),
        )
        await self._link_similar_photos(joiner, ids, claim_ids)
        await self._link_networks(joiner, ids)
        return {r: str(joiner.find(r)) for r in reporter_ids}, joiner.links

    async def _link_similar_photos(
        self, joiner: Joiner, ids: list[uuid.UUID], claim_ids: list[uuid.UUID]
    ) -> None:
        if not claim_ids:
            return
        max_bits = int(await self._setting("image_phash_max_distance"))
        min_share = float(await self._setting("score_photo_words_min_share"))
        rows = (
            await self.s.execute(
                select(
                    Evidence.uploader_user_id, Evidence.phash, Evidence.sha256, Evidence.ocr_text
                )
                .join(ClaimEntry, ClaimEntry.id == Evidence.entry_id)
                .where(
                    Evidence.uploader_user_id.in_(ids),
                    Evidence.phash.is_not(None),
                    ClaimEntry.role == "claimant",
                    ClaimEntry.claim_id.in_(claim_ids),
                )
                .order_by(Evidence.uploader_user_id, Evidence.id)
            )
        ).all()
        for i, (ua, pa, sa, ta) in enumerate(rows):
            for ub, pb, sb, tb in rows[i + 1 :]:
                if ua == ub or (sa is not None and sa == sb):
                    continue
                d = phash_distance(pa, pb)
                if d <= max_bits and same_words(ta, tb, min_share):
                    joiner.join(ua, ub, "similar_photo", {"distance": d})

    async def _link_networks(self, joiner: Joiner, ids: list[uuid.UUID]) -> None:
        cap = int(await self._setting("score_ip_max_accounts"))
        if cap < 2:
            return
        window = timedelta(days=float(await self._setting("score_ip_window_days")))
        together = timedelta(hours=float(await self._setting("score_created_together_hours")))
        phones = dict(
            (
                await self.s.execute(
                    select(Identifier.value_hmac, User.id)
                    .join(User, User.phone_identifier_id == Identifier.id)
                    .where(User.id.in_(ids))
                )
            ).all()
        )
        events: list[tuple[Any, bytes, datetime, str]] = []
        if phones:
            signups = await self.s.execute(
                select(
                    OtpChallenge.phone_hmac, OtpChallenge.ip_hash, OtpChallenge.created_at
                ).where(
                    OtpChallenge.phone_hmac.in_(list(phones)),
                    OtpChallenge.purpose == "signup",
                    OtpChallenge.consumed_at.is_not(None),
                    OtpChallenge.ip_hash.is_not(None),
                )
            )
            events += [(phones[h], ip, at, "signup") for h, ip, at in signups]
        filings = await self.s.execute(
            select(Claim.claimant_user_id, Claim.filed_ip_hash, Claim.created_at).where(
                Claim.claimant_user_id.in_(ids), Claim.filed_ip_hash.is_not(None)
            )
        )
        events += [(u, ip, at, "filing") for u, ip, at in filings]
        if not events:
            return
        ips = list({e[1] for e in events})
        start = min(e[2] for e in events) - window
        end = max(e[2] for e in events) + window
        seen_on: dict[bytes, list[tuple[datetime, bytes, str]]] = defaultdict(list)
        codes = await self.s.execute(
            select(
                OtpChallenge.ip_hash,
                OtpChallenge.created_at,
                OtpChallenge.phone_hmac,
                OtpChallenge.purpose,
            ).where(OtpChallenge.ip_hash.in_(ips), OtpChallenge.created_at.between(start, end))
        )
        for ip, at, who, purpose in codes:
            seen_on[ip].append((at, who, "signup" if purpose == "signup" else "code"))
        filed = await self.s.execute(
            select(Claim.filed_ip_hash, Claim.created_at, Identifier.value_hmac)
            .join(User, User.id == Claim.claimant_user_id)
            .join(Identifier, Identifier.id == User.phone_identifier_id)
            .where(Claim.filed_ip_hash.in_(ips), Claim.created_at.between(start, end))
        )
        for ip, at, who in filed:
            seen_on[ip].append((at, who, "filing"))
        for a, b, code, detail in network_links(
            events, seen_on, cap=cap, window=window, together=together
        ):
            joiner.join(a, b, code, detail)
