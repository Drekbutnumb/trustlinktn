"""Trust score (internal, 0..100) and public tiers. project-context section 8c.

Per cluster and side ("seller": claims by buyers; "buyer": claims by stores).

Each moderator-reviewed claim gets a weight:
    type weight x evidence strength x reporter credibility x outcome x age decay
- evidence strength: best level among its files (1: 0.6, 2: 0.8, 3: 1.0)
- credibility: 0.5 + reporter score (0.5..1.5; a new reporter is 1.0)
- outcome: the outcome's score_weight; open claims 1.0 (awaiting answer) / 0.6 (disputed)
- decay: halves every `score_half_life_days` (twice as fast once settled)

Independence: reporters that look like the same person (phones in the same identity
cluster, same device, same evidence file) form one group, and a group counts once
(its strongest claim). Mass reporting by one ring can't stack up.

score = 100 x (1 - exp(-sum_of_group_weights / saturation))  -> diminishing returns

Tiers (describe the evidence, never the person):
    no_reports | under_review | under_final_review | resolved | disputed |
    single_report | multiple_reports | corroborated (needs a moderator's confirmation)
under_final_review: claims published by the AI fast-track ("Revue finale") that no
moderator has reviewed yet. Claims published as "Non vérifié" (every required automatic
check passed, no fast-track) count as under_review, like the old pending rows. Both weigh
0 until a moderator confirms them (public states: services/public_disputes.py).
The number is never returned by any public API.
"""

import math
import uuid
from dataclasses import asdict, dataclass, field
from datetime import UTC, datetime

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, NotFoundError
from app.models.claims import Claim, ClaimEntry, ClaimOutcome, ClaimType, Evidence
from app.models.commerce import Order
from app.models.credibility import ReporterCredibility, TrustScore, TrustScoreHistory
from app.models.identity import Cluster, IdentifierLink
from app.models.users import Device, User
from app.services.audit import audit
from app.services.auth import ForbiddenError
from app.services.parties import party_role
from app.services.settings import get_setting

SCORE_VERSION = "v1"
# Claim direction -> score side.
SIDES = {"buyer_to_seller": "seller", "seller_to_buyer": "buyer", "to_delivery": "delivery"}
STRENGTH_FACTOR = {1: 0.6, 2: 0.8, 3: 1.0}
OPEN_WEIGHT = {"awaiting_response": 1.0, "disputed": 0.6}
TOP_TIER = "corroborated"


@dataclass
class ClaimFacts:
    claim_id: str
    group: str  # independence group of the reporter
    type_weight: float
    strength: int
    credibility: float
    status: str
    visibility: str
    outcome_category: str | None
    outcome_weight: float | None
    age_days: float
    # Published by the AI fast-track, not reviewed by a moderator yet: weighs 0.
    final_review_pending: bool = False
    # Published as "Non vérifié" (automatic checks), not reviewed yet: weighs 0, under review.
    unverified: bool = False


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


def claim_weight(c: ClaimFacts, p: ScoreParams) -> float:
    if c.outcome_category is not None:
        outcome = c.outcome_weight or 0.0
    else:
        outcome = OPEN_WEIGHT.get(c.status, 1.0)
    half_life = p.half_life_days / (2 if c.outcome_category == "resolved" else 1)
    decay = 0.5 ** (c.age_days / half_life)
    credibility = 0.5 + min(1.0, max(0.0, c.credibility))
    return c.type_weight * STRENGTH_FACTOR.get(c.strength, 0.6) * credibility * outcome * decay


def compute(claims: list[ClaimFacts], p: ScoreParams, previous_tier: str | None) -> ScoreResult:
    """Pure function: same facts in, same score out (versioned as SCORE_VERSION)."""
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
    details, groups, live_groups = [], {}, {}
    for c in reviewed:
        w = claim_weight(c, p)
        details.append({"claim_id": c.claim_id, "group": c.group, "weight": round(w, 4)})
        groups[c.group] = max(groups.get(c.group, 0.0), w)
        if _is_live(c):
            live_groups[c.group] = max(live_groups.get(c.group, 0.0), w)
    raw = sum(groups.values())
    score = round(100 * (1 - math.exp(-raw / p.saturation)), 2)
    # "Resolved by agreement is neutral": settled claims keep a small weight in the
    # internal score, but never count as independent reports for the tier.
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
    return ScoreResult(score, tier, independent, len(pending), len(reviewed), details, len(final))


def _below_top(result: ScoreResult) -> str:
    return "multiple_reports" if result.independent_groups >= 2 else "single_report"


def _is_live(c: ClaimFacts) -> bool:
    """Still a report: not settled by agreement, not dismissed."""
    return c.outcome_category not in ("resolved", "dismissed")


def _answered_with_evidence(c: ClaimFacts) -> bool:
    """Open and answered, or closed as "answered with contradicting evidence"
    (a contested outcome that lowers the claim's weight)."""
    if c.status == "disputed":
        return True
    return c.outcome_category == "contested" and (c.outcome_weight or 0) < 1


# ---------- database side ----------


class TrustScoreService:
    def __init__(self, session: AsyncSession):
        self.s = session

    async def _params(self) -> ScoreParams:
        g = lambda k: get_setting(self.s, k)  # noqa: E731
        return ScoreParams(
            saturation=float(await g("score_saturation")),
            half_life_days=float(await g("score_half_life_days")),
            min_reporters=int(await g("corroboration_min_reporters")),
            enter=float(await g("corroborated_score_enter")),
            stay=float(await g("corroborated_score_stay")),
        )

    async def _live_cluster(self, cluster_id: uuid.UUID) -> Cluster:
        """Follow merges to the cluster that holds the links today."""
        cluster = await self.s.get_one(Cluster, cluster_id)
        while cluster.status == "merged" and cluster.merged_into_id:
            cluster = await self.s.get_one(Cluster, cluster.merged_into_id)
        return cluster

    async def recompute(self, cluster_id: uuid.UUID, side: str) -> TrustScore:
        cluster = await self._live_cluster(cluster_id)
        direction = {v: k for k, v in SIDES.items()}[side]
        claims = list(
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
            )
        )
        now = datetime.now(UTC)
        facts = await self._claim_facts(claims, now)
        row = await self.s.get(TrustScore, (cluster.id, side), with_for_update=True)
        confirmed = row.tier if row else None
        result = compute(facts, await self._params(), confirmed)

        tier, proposed = result.candidate_tier, None
        if tier == TOP_TIER and confirmed != TOP_TIER:
            # Highest tier needs a moderator: show the next one until confirmed.
            proposed = TOP_TIER
            tier = _below_top(result)
        breakdown = {**asdict(result), "params": asdict(await self._params())}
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
        facts = await self._claim_facts(claims, datetime.now(UTC))
        result = compute(facts, await self._params(), None)
        return _below_top(result) if result.candidate_tier == TOP_TIER else result.candidate_tier

    async def _claim_facts(self, claims: list[Claim], now: datetime) -> list[ClaimFacts]:
        groups = await self._independence_groups({c.claimant_user_id for c in claims})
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
                )
            )
        return facts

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
        if cluster_id is None:  # target not linked to any cluster: nothing to score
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
        """Conflict of interest: a party to one of the claims, or someone whose own
        number is in this cluster, can't confirm the top tier."""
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
        """Sides worth computing: those with public-facing claims or a stored row."""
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
        """After an identity merge/split: recompute every side of the resulting clusters
        and delete the current rows of clusters that no longer exist (history is kept)."""
        stale = {uuid.UUID(str(c)) for c in dropped or []}
        live: set[uuid.UUID] = set()
        for cid in {uuid.UUID(str(c)) for c in cluster_ids}:
            if await self.s.get(Cluster, cid) is None:
                continue
            cluster = await self._live_cluster(cid)
            if cluster.id != cid:  # merged again since the job was queued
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
        """Nightly: age decay changes scores even without new events. Also visits every
        stored row (a row whose claims moved away in an identity split gets corrected)
        and deletes rows of clusters that were merged into another one."""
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

    # ---------- facts ----------

    async def _type_weight(self, claim: Claim) -> float:
        if claim.claim_type_code is None:
            return 1.0
        ctype = await self.s.get(ClaimType, claim.claim_type_code)
        return ctype.weight if ctype else 1.0

    async def _strength(self, claim: Claim) -> int:
        """Best evidence level. An order the buyer confirmed by OTP (both sides agree
        the transaction happened) is externally verifiable: level 3. Level 2
        (metadata/OCR consistency) comes with the AI step."""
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

    async def _independence_groups(self, reporter_ids: set[uuid.UUID]) -> dict[uuid.UUID, str]:
        """Union reporters sharing a phone cluster, a device, or an evidence file."""
        parent = {r: r for r in reporter_ids}

        def find(x):
            while parent[x] != x:
                parent[x] = parent[parent[x]]
                x = parent[x]
            return x

        def union(a, b):
            parent[find(a)] = find(b)

        def link_by(pairs):
            seen: dict = {}
            for user_id, key in pairs:
                if key in seen:
                    union(user_id, seen[key])
                else:
                    seen[key] = user_id

        if not reporter_ids:
            return {}
        ids = list(reporter_ids)
        link_by(
            await self.s.execute(
                select(User.id, IdentifierLink.cluster_id)
                .join(IdentifierLink, IdentifierLink.identifier_id == User.phone_identifier_id)
                .where(User.id.in_(ids), IdentifierLink.removed_at.is_(None))
            )
        )
        link_by(
            await self.s.execute(
                select(Device.user_id, Device.device_key_hash).where(Device.user_id.in_(ids))
            )
        )
        link_by(
            await self.s.execute(
                select(Evidence.uploader_user_id, Evidence.sha256).where(
                    Evidence.uploader_user_id.in_(ids), Evidence.sha256.is_not(None)
                )
            )
        )
        return {r: str(find(r)) for r in reporter_ids}
