"""Platform watcher: an hourly look at what an admin should know (cron in jobs.py).

Findings (staff only, never public; ids and masked hints, never phone numbers):
- claim_spike      claims on one target (identity cluster) or delivery company in the
                   last 24 h far above its daily average of the baseline days
- vote_ring        >= N accounts whose counted upvotes / helpful votes concentrate on one
                   author or store: their votes on that author's content stop counting
                   (reactions.counted = false, counters + ranking recomputed)
- sybil_filing     >= N accounts younger than N days filing on the same target within
                   the window
- outbox_failing / outbox_stuck   background jobs failing / not dispatched
- claims_backlog / final_review_backlog / content_backlog   waiting too long
Alerts are deduplicated by dedup_key while open, not raised again within the cooldown
after being resolved, and condition alerts (outbox, backlogs) resolve themselves once
the condition is gone. Severity: info | attention. Thresholds are settings.
Briefing: a short summary for the admin (external provider when available, else rules).
"""

import json
import uuid
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any

from redis.asyncio import Redis
from sqlalchemy import String, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, NotFoundError
from app.models.ai import WatcherAlert
from app.models.claims import Claim
from app.models.community import Comment, ContentReport, Post, Reaction
from app.models.identity import Identifier
from app.models.system import OutboxJob
from app.models.users import User
from app.services import outbox
from app.services.ai import prompts
from app.services.audit import audit
from app.services.settings import get_setting

KINDS = (
    "claim_spike",
    "vote_ring",
    "sybil_filing",
    "outbox_failing",
    "outbox_stuck",
    "claims_backlog",
    "final_review_backlog",
    "content_backlog",
)
# Conditions that clear by themselves: their open alert resolves when they're gone.
SELF_RESOLVING = {
    "outbox_failing",
    "outbox_stuck",
    "claims_backlog",
    "final_review_backlog",
    "content_backlog",
}
RING_KINDS = ("upvote", "helpful")
# outbox_stuck's hint (hint_code "worker_not_running"): how the worker is started.
WORKER_COMMAND = "uv run arq app.workers.main.WorkerSettings"
# Detail keys that are words for the screens, not numbers (left out of the briefing's data).
HINT_KEYS = ("hint", "hint_code", "hint_params")


@dataclass
class Finding:
    kind: str
    severity: str  # info | attention
    dedup_key: str
    detail: dict[str, Any]
    subject_type: str | None = None  # cluster | carrier | user | store
    subject_id: uuid.UUID | None = None


@dataclass
class RunSummary:
    raised: int = 0
    updated: int = 0
    resolved: int = 0
    findings: list[str] = field(default_factory=list)  # dedup keys seen this run

    def as_dict(self) -> dict[str, Any]:
        return {
            "raised": self.raised,
            "updated": self.updated,
            "resolved": self.resolved,
            "findings": len(self.findings),
        }


def _now() -> datetime:
    return datetime.now(UTC)


# ---------- detectors ----------


async def _displays(session: AsyncSession, identifier_ids: set[uuid.UUID]) -> dict:
    if not identifier_ids:
        return {}
    rows = await session.execute(
        select(Identifier.id, Identifier.display_hint).where(Identifier.id.in_(identifier_ids))
    )
    return dict(rows.all())


async def detect_spikes(session: AsyncSession, now: datetime) -> list[Finding]:
    min_claims = int(await get_setting(session, "ai_watch_spike_min_claims"))
    factor = float(await get_setting(session, "ai_watch_spike_factor"))
    days = int(await get_setting(session, "ai_watch_baseline_days"))
    day_ago = now - timedelta(hours=24)
    base_from = day_ago - timedelta(days=days)
    recent = Claim.created_at >= day_ago
    baseline = (Claim.created_at >= base_from) & (Claim.created_at < day_ago)
    out: list[Finding] = []

    # Per target (identity cluster at filing), delivery-company reports excluded.
    rows = (
        await session.execute(
            select(
                Claim.target_cluster_id,
                func.count().filter(recent),
                func.count().filter(baseline),
                func.min(Claim.target_identifier_id.cast(String)),
            )
            .where(Claim.created_at >= base_from, Claim.carrier_code.is_(None))
            .group_by(Claim.target_cluster_id)
            .having(func.count().filter(recent) >= min_claims)
        )
    ).all()
    displays = await _displays(session, {uuid.UUID(r[3]) for r in rows})
    for cluster_id, last_day, before, ident in rows:
        per_day = before / days
        if last_day >= factor * per_day:
            out.append(
                Finding(
                    "claim_spike",
                    "attention",
                    f"spike:cluster:{cluster_id}",
                    {
                        "claims_24h": last_day,
                        "baseline_per_day": round(per_day, 2),
                        "baseline_days": days,
                        "target": displays.get(uuid.UUID(ident)),
                    },
                    "cluster",
                    cluster_id,
                )
            )
    # Per delivery company (companies are public entities).
    rows = (
        await session.execute(
            select(Claim.carrier_code, func.count().filter(recent), func.count().filter(baseline))
            .where(Claim.created_at >= base_from, Claim.carrier_code.is_not(None))
            .group_by(Claim.carrier_code)
            .having(func.count().filter(recent) >= min_claims)
        )
    ).all()
    for carrier, last_day, before in rows:
        per_day = before / days
        if last_day >= factor * per_day:
            out.append(
                Finding(
                    "claim_spike",
                    "attention",
                    f"spike:carrier:{carrier}",
                    {
                        "claims_24h": last_day,
                        "baseline_per_day": round(per_day, 2),
                        "baseline_days": days,
                        "carrier": carrier,
                    },
                    "carrier",
                )
            )
    return out


async def detect_vote_rings(session: AsyncSession, now: datetime) -> list[Finding]:
    """Accounts whose counted votes go (almost) only to one author or store. Their
    votes on that author's content stop counting; counters and ranking are recomputed."""
    since = now - timedelta(days=int(await get_setting(session, "ai_watch_ring_days")))
    min_accounts = int(await get_setting(session, "ai_watch_ring_min_accounts"))
    min_votes = int(await get_setting(session, "ai_watch_ring_min_votes"))
    share = float(await get_setting(session, "ai_watch_ring_concentration"))

    per_owner: dict[tuple[str, uuid.UUID], Counter] = defaultdict(Counter)
    totals: Counter = Counter()
    for model, target_type in ((Post, "post"), (Comment, "comment")):
        rows = await session.execute(
            select(Reaction.user_id, model.store_profile_id, model.author_user_id, func.count())
            .join(model, model.id == Reaction.target_id)
            .where(
                Reaction.target_type == target_type,
                Reaction.kind.in_(RING_KINDS),
                Reaction.counted.is_(True),
                Reaction.created_at >= since,
            )
            .group_by(Reaction.user_id, model.store_profile_id, model.author_user_id)
        )
        for voter, store_id, author_id, n in rows:
            owner = ("store", store_id) if store_id else ("user", author_id)
            per_owner[owner][voter] += n
            totals[voter] += n

    out: list[Finding] = []
    for (owner_type, owner_id), voters in per_owner.items():
        ring = sorted(
            str(v)
            for v, n in voters.items()
            if n >= min_votes and n / totals[v] >= share and v != owner_id
        )
        if len(ring) < min_accounts:
            continue
        uncounted, recounted = await _uncount(session, owner_type, owner_id, ring)
        out.append(
            Finding(
                "vote_ring",
                "attention",
                f"ring:{owner_type}:{owner_id}",
                {
                    "accounts": ring,
                    "votes": sum(voters[uuid.UUID(v)] for v in ring),
                    "reactions_uncounted": uncounted,
                    "targets_recounted": recounted,
                    "days": int((now - since).days),
                },
                owner_type,
                owner_id,
            )
        )
    return out


async def _uncount(
    session: AsyncSession, owner_type: str, owner_id: uuid.UUID, voters: list[str]
) -> tuple[int, int]:
    from app.services.community.reactions import recount

    voter_ids = [uuid.UUID(v) for v in voters]
    uncounted = recounted = 0
    for model, target_type in ((Post, "post"), (Comment, "comment")):
        owned = model.store_profile_id == owner_id
        if owner_type == "user":
            owned = (model.author_user_id == owner_id) & model.store_profile_id.is_(None)
        target_ids = list(
            await session.scalars(
                update(Reaction)
                .where(
                    Reaction.target_type == target_type,
                    Reaction.user_id.in_(voter_ids),
                    Reaction.kind.in_(RING_KINDS),
                    Reaction.counted.is_(True),
                    Reaction.target_id.in_(select(model.id).where(owned)),
                )
                .values(counted=False)
                .returning(Reaction.target_id)
                .execution_options(synchronize_session=False)
            )
        )
        uncounted += len(target_ids)
        await recount(session, target_type, list(set(target_ids)))
        recounted += len(set(target_ids))
    return uncounted, recounted


async def detect_sybil(session: AsyncSession, now: datetime) -> list[Finding]:
    """New accounts filing on the same target in a short window."""
    young = int(await get_setting(session, "ai_watch_sybil_account_days"))
    hours = int(await get_setting(session, "ai_watch_sybil_window_hours"))
    min_accounts = int(await get_setting(session, "ai_watch_sybil_min_accounts"))
    rows = (
        await session.execute(
            select(
                Claim.target_cluster_id,
                func.count(func.distinct(Claim.claimant_user_id)),
                func.array_agg(Claim.id.cast(String)),
            )
            .join(User, User.id == Claim.claimant_user_id)
            .where(
                Claim.created_at >= now - timedelta(hours=hours),
                User.created_at > Claim.created_at - timedelta(days=young),
            )
            .group_by(Claim.target_cluster_id)
            .having(func.count(func.distinct(Claim.claimant_user_id)) >= min_accounts)
        )
    ).all()
    return [
        Finding(
            "sybil_filing",
            "attention",
            f"sybil:cluster:{cluster_id}",
            {
                "new_accounts": n,
                "account_days": young,
                "window_hours": hours,
                "claim_ids": sorted(claim_ids),
            },
            "cluster",
            cluster_id,
        )
        for cluster_id, n, claim_ids in rows
    ]


async def detect_outbox(session: AsyncSession, now: datetime) -> list[Finding]:
    stuck_minutes = int(await get_setting(session, "ai_watch_stuck_minutes"))
    known = list(outbox.HANDLERS)
    failing = (
        await session.execute(
            select(OutboxJob.job_type, func.count())
            .where(
                OutboxJob.dispatched_at.is_(None),
                OutboxJob.last_error.is_not(None),
                OutboxJob.attempts >= outbox.MAX_ATTEMPTS,
            )
            .group_by(OutboxJob.job_type)
        )
    ).all()
    stuck = (
        await session.execute(
            select(func.count(), func.min(OutboxJob.created_at)).where(
                OutboxJob.dispatched_at.is_(None),
                OutboxJob.job_type.in_(known),
                OutboxJob.attempts < outbox.MAX_ATTEMPTS,
                OutboxJob.created_at < now - timedelta(minutes=stuck_minutes),
            )
        )
    ).one()
    out = []
    if failing:
        out.append(
            Finding(
                "outbox_failing",
                "attention",
                "outbox:failing",
                {"jobs": sum(n for _, n in failing), "by_type": dict(failing)},
            )
        )
    if stuck[0]:
        out.append(
            Finding(
                "outbox_stuck",
                "attention",
                "outbox:stuck",
                {
                    "jobs": stuck[0],
                    "oldest_minutes": int((now - stuck[1]).total_seconds() // 60),
                    "hint": f"is the worker running? ({WORKER_COMMAND})",  # English
                    "hint_code": "worker_not_running",  # the screens word it
                    "hint_params": {"command": WORKER_COMMAND},
                },
            )
        )
    return out


async def detect_backlogs(session: AsyncSession, now: datetime) -> list[Finding]:
    out = []

    async def add(kind: str, key: str, hours_key: str, column, *where) -> None:
        hours = int(await get_setting(session, hours_key))
        n, oldest = (
            await session.execute(
                select(func.count(), func.min(column)).where(
                    *where, column < now - timedelta(hours=hours)
                )
            )
        ).one()
        if n:
            out.append(
                Finding(
                    kind,
                    "attention" if n >= 10 else "info",
                    key,
                    {
                        "waiting": n,
                        "over_hours": hours,
                        "oldest_hours": int((now - oldest).total_seconds() // 3600),
                    },
                )
            )

    await add(
        "claims_backlog",
        "backlog:claims",
        "ai_watch_backlog_hours",
        Claim.created_at,
        Claim.status == "submitted",
        Claim.more_evidence_requested_at.is_(None),
    )
    await add(
        "final_review_backlog",
        "backlog:final_review",
        "ai_watch_final_review_hours",
        Claim.fast_tracked_at,
        Claim.fast_tracked_at.is_not(None),
        Claim.reviewed_by.is_(None),
        Claim.status != "removed_by_moderation",
    )
    await add(
        "content_backlog",
        "backlog:content",
        "ai_watch_content_reports_hours",
        ContentReport.created_at,
        ContentReport.status == "open",
    )
    return out


DETECTORS = (detect_spikes, detect_vote_rings, detect_sybil, detect_outbox, detect_backlogs)


# ---------- run ----------


async def run(session: AsyncSession) -> dict[str, Any]:
    """Run every detector and sync the alerts table. The caller commits."""
    now = _now()
    findings = [f for detector in DETECTORS for f in await detector(session, now)]
    cooldown = now - timedelta(hours=int(await get_setting(session, "ai_watch_cooldown_hours")))
    keys = {f.dedup_key for f in findings}
    open_alerts = {
        a.dedup_key: a
        for a in await session.scalars(
            select(WatcherAlert).where(WatcherAlert.resolved_at.is_(None)).with_for_update()
        )
    }
    recently_resolved = set(
        await session.scalars(
            select(WatcherAlert.dedup_key).where(
                WatcherAlert.dedup_key.in_(keys), WatcherAlert.resolved_at >= cooldown
            )
        )
        if keys
        else []
    )
    summary = RunSummary(findings=sorted(keys))
    for f in findings:
        alert = open_alerts.get(f.dedup_key)
        if alert is not None:
            detail = dict(f.detail)
            if f.kind == "vote_ring":  # keep every account seen in this ring
                detail["accounts"] = sorted(
                    set(alert.detail.get("accounts", [])) | set(detail["accounts"])
                )
            alert.detail = {**detail, "last_seen": now.isoformat()}
            alert.severity = f.severity
            summary.updated += 1
        elif f.dedup_key not in recently_resolved:
            session.add(
                WatcherAlert(
                    kind=f.kind,
                    severity=f.severity,
                    subject_type=f.subject_type,
                    subject_id=f.subject_id,
                    dedup_key=f.dedup_key,
                    detail={**f.detail, "last_seen": now.isoformat()},
                )
            )
            summary.raised += 1
    for key, alert in open_alerts.items():
        if alert.kind in SELF_RESOLVING and key not in keys:
            alert.resolved_at = now
            alert.detail = {**alert.detail, "auto_resolved": True}
            summary.resolved += 1
    await session.flush()
    return summary.as_dict()


# ---------- admin ----------


async def list_alerts(
    session: AsyncSession,
    *,
    status: str = "open",
    kind: str | None = None,
    cursor: str | None = None,
    limit: int = 50,
) -> tuple[list[WatcherAlert], str | None]:
    from app.services.community.present import paginate

    stmt = select(WatcherAlert)
    if status == "open":
        stmt = stmt.where(WatcherAlert.resolved_at.is_(None))
    elif status == "resolved":
        stmt = stmt.where(WatcherAlert.resolved_at.is_not(None))
    if kind:
        stmt = stmt.where(WatcherAlert.kind == kind)
    order = [(WatcherAlert.created_at, True), (WatcherAlert.id, True)]
    return await paginate(
        session, stmt, order, cursor=cursor, limit=limit, key=lambda a: (a.created_at, a.id)
    )


async def resolve(
    session: AsyncSession, admin: User, alert_id: uuid.UUID, note: str | None
) -> WatcherAlert:
    alert = await session.get(WatcherAlert, alert_id, with_for_update=True)
    if alert is None:
        raise NotFoundError("alert not found")
    if alert.resolved_at is not None:
        raise AppError("already resolved", code="already_resolved")
    alert.resolved_at, alert.resolved_by = _now(), admin.id
    if note and note.strip():
        alert.detail = {**alert.detail, "resolution_note": note.strip()}
    audit(session, admin.id, "watcher.resolve", "watcher_alert", alert.id, {"note": note})
    await session.flush()
    return alert


# ---------- briefing ----------

BRIEFING_PROMPT = "watcher_briefing"  # registered in prompts.py
BRIEFING_ALERTS = 20  # open alerts given to the model, attention first


@dataclass
class Briefing:
    text: str
    engine: str  # external | rules
    generated_at: datetime
    stats: dict[str, Any]
    lines: list[str]  # the rules version, line by line (always present)
    first_alert_ids: list[uuid.UUID] = field(default_factory=list)  # look at these first
    items: list[dict[str, Any]] = field(default_factory=list)  # `lines` as codes + values


async def briefing_stats(session: AsyncSession) -> dict[str, Any]:
    now = _now()
    day = now - timedelta(hours=24)
    claims = (
        await session.execute(
            select(
                func.count().filter(Claim.created_at >= day),
                func.count().filter(Claim.fast_tracked_at >= day),
                func.count().filter(
                    Claim.status == "submitted", Claim.more_evidence_requested_at.is_(None)
                ),
                func.count().filter(
                    Claim.fast_tracked_at.is_not(None),
                    Claim.reviewed_by.is_(None),
                    Claim.status != "removed_by_moderation",
                ),
                func.min(Claim.created_at).filter(
                    Claim.status == "submitted", Claim.more_evidence_requested_at.is_(None)
                ),
            )
        )
    ).one()
    posts_24h = await session.scalar(select(func.count()).where(Post.created_at >= day))
    comments_24h = await session.scalar(select(func.count()).where(Comment.created_at >= day))
    open_reports = (
        await session.execute(
            select(ContentReport.source, func.count())
            .where(ContentReport.status == "open")
            .group_by(ContentReport.source)
        )
    ).all()
    alerts = (
        await session.execute(
            select(WatcherAlert.kind, WatcherAlert.severity, func.count())
            .where(WatcherAlert.resolved_at.is_(None))
            .group_by(WatcherAlert.kind, WatcherAlert.severity)
        )
    ).all()
    oldest = claims[4]
    return {
        "claims_filed_24h": claims[0],
        "fast_tracked_24h": claims[1],
        "claims_waiting_review": claims[2],
        "oldest_waiting_hours": int((now - oldest).total_seconds() // 3600) if oldest else None,
        "waiting_final_review": claims[3],
        "posts_24h": posts_24h or 0,
        "comments_24h": comments_24h or 0,
        "open_content_reports": dict(open_reports),
        "open_alerts": {f"{k}:{s}": n for k, s, n in alerts},
        "open_attention_alerts": sum(n for _, s, n in alerts if s == "attention"),
    }


# The briefing's facts as codes + values (the screens word them; rules_lines is the English):
# alerts_attention {n, kinds} | claims_waiting {n, oldest_hours} | final_review_waiting {n} |
# content_reports {n, ai} | calm {} | last_24h {claims, fast_tracked, posts, comments}
BRIEF_CODES = (
    "alerts_attention",
    "claims_waiting",
    "final_review_waiting",
    "content_reports",
    "calm",
    "last_24h",
)


def rules_items(stats: dict[str, Any]) -> list[dict[str, Any]]:
    """What needs attention first, then the last 24 h in numbers ("calm" when nothing does)."""
    items: list[dict[str, Any]] = []

    def add(code: str, **params: Any) -> None:
        items.append({"code": code, "params": params})

    if stats["open_attention_alerts"]:
        kinds = sorted({k.split(":")[0] for k in stats["open_alerts"] if k.endswith("attention")})
        add("alerts_attention", n=stats["open_attention_alerts"], kinds=kinds)
    if waiting := stats["claims_waiting_review"]:
        add("claims_waiting", n=waiting, oldest_hours=stats["oldest_waiting_hours"])
    if stats["waiting_final_review"]:
        add("final_review_waiting", n=stats["waiting_final_review"])
    if reports := sum(stats["open_content_reports"].values()):
        add("content_reports", n=reports, ai=stats["open_content_reports"].get("ai", 0))
    if not items:
        add("calm")
    add(
        "last_24h",
        claims=stats["claims_filed_24h"],
        fast_tracked=stats["fast_tracked_24h"],
        posts=stats["posts_24h"],
        comments=stats["comments_24h"],
    )
    return items


def _english(item: dict[str, Any]) -> str:
    code, p = item["code"], item["params"]
    if code == "alerts_attention":
        kinds = ", ".join(k.replace("_", " ") for k in p["kinds"])
        return f"{p['n']} watcher alert(s) need attention: {kinds}."
    if code == "claims_waiting":
        oldest = p.get("oldest_hours")
        tail = f", the oldest for {oldest} h." if oldest is not None else "."
        return f"{p['n']} claim(s) wait for review{tail}"
    if code == "final_review_waiting":
        return f"{p['n']} fast-tracked claim(s) wait for the final review."
    if code == "content_reports":
        return f"{p['n']} open content report(s) ({p['ai']} from the AI)."
    if code == "last_24h":
        return (
            f"Last 24 h: {p['claims']} claim(s) filed ({p['fast_tracked']} fast-tracked), "
            f"{p['posts']} post(s), {p['comments']} comment(s)."
        )
    return "Nothing needs attention right now."


def rules_lines(stats: dict[str, Any]) -> list[str]:
    """The briefing's facts in English (rules_items, worded)."""
    return [_english(item) for item in rules_items(stats)]


def _alert_summary(a: WatcherAlert) -> dict[str, Any]:
    """Numbers and ids only; long lists are cut to their length."""
    detail = {
        k: (len(v) if isinstance(v, list) else v)
        for k, v in a.detail.items()
        if k != "last_seen" and k not in HINT_KEYS
    }
    return {
        "id": str(a.id),
        "kind": a.kind,
        "severity": a.severity,
        "since": a.created_at.isoformat(timespec="minutes"),
        "detail": detail,
    }


async def briefing(
    session: AsyncSession, redis: Redis | None = None, language: str = "en"
) -> Briefing:
    """`language` (ar | fr | en): the language the external AI writes in; the rules facts
    come as codes + values (`items`) for the screen to word, and in English (`lines`)."""
    from app.services.ai.helpers import LANGUAGE_NAMES

    stats = await briefing_stats(session)
    items = rules_items(stats)
    lines = [_english(item) for item in items]
    alerts = list(
        await session.scalars(
            select(WatcherAlert)
            .where(WatcherAlert.resolved_at.is_(None))
            .order_by(WatcherAlert.severity != "attention", WatcherAlert.created_at)
            .limit(BRIEFING_ALERTS)
        )
    )
    data = {"numbers": stats, "open_alerts": [_alert_summary(a) for a in alerts]}
    result = await prompts.ask(
        session,
        BRIEFING_PROMPT,
        redis=redis,
        alerts=prompts.data_block("platform_watcher", json.dumps(data, sort_keys=True)),
        language=LANGUAGE_NAMES.get(language, LANGUAGE_NAMES["en"]),
    )
    answer = result.data if result is not None and isinstance(result.data, dict) else {}
    text = str(answer.get("briefing") or "").strip()
    known = {str(a.id): a.id for a in alerts}
    first = [known[i] for i in answer.get("first") or [] if isinstance(i, str) and i in known]
    if not text:  # rules: attention alerts first
        first = [a.id for a in alerts if a.severity == "attention"][:3]
    return Briefing(
        text=text or "\n".join(lines),
        engine="external" if text else "rules",
        generated_at=_now(),
        stats=stats,
        lines=lines,
        first_alert_ids=first,
        items=items,
    )
