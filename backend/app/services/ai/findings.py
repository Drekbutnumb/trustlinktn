import hashlib
import json
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import and_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError, ValidationFailedError
from app.models.ai import AiFeedback
from app.models.claims import Claim, ClaimEntry
from app.models.users import User
from app.services.audit import audit
from app.services.auth import ForbiddenError
from app.services.parties import party_role
from app.services.permissions import is_staff
from app.services.settings import get_setting

SIGNAL = "finding_verdict"
VERDICTS = ("right", "wrong")
CLEARED = "cleared"
CHECKS = "checks"
LIST_SECTIONS = ("differences", "missing", "questions")
FILE_GROUPS = ("shows", "does_not_show", "notes")
SECTIONS = (CHECKS, *LIST_SECTIONS, *(f"file.{g}" for g in FILE_GROUPS))
TYPE_CHECK = "type_confident"


class FindingNotFoundError(NotFoundError):
    code = "finding_not_found"


@dataclass(frozen=True)
class Finding:
    source: str
    section: str
    code: str | None
    cites: tuple[str, ...] = ()
    text: str | None = None

    @classmethod
    def of(
        cls,
        section: str,
        code: str | None,
        cites: list[str] | tuple[str, ...] = (),
        text: str | None = None,
    ) -> "Finding":
        return cls(
            "check" if section == CHECKS else "brief",
            section,
            code or None,
            tuple(sorted(str(c) for c in cites)),
            None if code else (text or ""),
        )

    @property
    def key(self) -> str:
        raw = json.dumps([self.section, self.code, list(self.cites), self.text], ensure_ascii=False)
        return hashlib.sha256(raw.encode()).hexdigest()[:32]

    @property
    def kind(self) -> str:
        if self.source == "check":
            return self.code or ""
        return f"{self.section}:{self.code or 'free_text'}"

    def as_json(self) -> dict[str, Any]:
        return {
            "source": self.source,
            "section": self.section,
            "code": self.code,
            "cites": list(self.cites),
            "text": self.text,
        }


@dataclass
class Facts:
    finding: Finding
    state: str | None = None
    detail_code: str | None = None
    by: str = "rules"
    params: dict[str, Any] = field(default_factory=dict)
    version: str | None = None


def _state(passed: Any) -> str:
    return "passed" if passed is True else "not_passed" if passed is False else "not_run"


async def current_findings(session: AsyncSession, claim: Claim) -> dict[str, Facts]:
    from app.services.ai import brief as claim_brief

    out: dict[str, Facts] = {}
    ai = claim.ai_checks or {}
    for c in ai.get("checks") or []:
        f = Finding.of(CHECKS, str(c.get("code") or ""))
        if f.code:
            out[f.key] = Facts(
                f,
                _state(c.get("passed")),
                c.get("detail_code"),
                "rules",
                dict(c.get("detail_params") or {}),
                str(ai.get("version") or ""),
            )
    data = await claim_brief.load_input(session, claim)
    rules = await claim_brief.build_rules(session, data)
    max_items = int(await get_setting(session, "ai_claim_brief_max_items"))
    b = claim_brief.merge(rules, ai.get("brief"), data, max_items)
    for section in LIST_SECTIONS:
        for item in getattr(b, section):
            f = Finding.of(section, item.code, item.cites, item.text)
            out[f.key] = Facts(f, by=item.by, version=b.version)
    for ev in b.evidence:
        for group in FILE_GROUPS:
            for item in getattr(ev, group):
                f = Finding.of(
                    f"file.{group}", item.code, [f"evidence:{ev.evidence_id}"], item.text
                )
                out[f.key] = Facts(f, by=item.by, version=b.version)
    return out


async def _claim_for(session: AsyncSession, staff: User, claim_id: uuid.UUID) -> Claim:
    if not is_staff(staff):
        raise ForbiddenError("not allowed")
    claim = await session.get(Claim, claim_id)
    if claim is None:
        raise NotFoundError("claim not found")
    if await party_role(session, staff, claim):
        raise ForbiddenError("you're a party to this claim", code="conflict_of_interest")
    return claim


@dataclass
class Verdict:
    finding: Finding
    kind: str
    verdict: str
    by_me: bool
    at: datetime


def _latest(rows: list[AiFeedback]) -> dict[tuple[Any, str], AiFeedback]:
    latest: dict[tuple[Any, str], AiFeedback] = {}
    for row in sorted(rows, key=lambda r: (r.created_at, str(r.id))):
        latest[(row.target_id, str((row.detail or {}).get("key")))] = row
    return latest


def _finding_of(detail: dict[str, Any]) -> Finding:
    f = detail.get("finding") or {}
    return Finding.of(str(f.get("section")), f.get("code"), f.get("cites") or [], f.get("text"))


async def claim_verdicts(session: AsyncSession, staff: User, claim_id: uuid.UUID) -> list[Verdict]:
    await _claim_for(session, staff, claim_id)
    rows = list(
        await session.scalars(
            select(AiFeedback).where(
                AiFeedback.signal == SIGNAL,
                AiFeedback.target_type == "claim",
                AiFeedback.target_id == claim_id,
            )
        )
    )
    out = []
    for row in _latest(rows).values():
        detail = row.detail or {}
        if detail.get("verdict") not in VERDICTS:
            continue
        out.append(
            Verdict(
                _finding_of(detail),
                str(detail.get("kind")),
                str(detail["verdict"]),
                row.user_id == staff.id,
                row.created_at,
            )
        )
    return sorted(out, key=lambda v: (v.finding.section, v.kind, v.at))


async def set_verdict(
    session: AsyncSession, staff: User, claim_id: uuid.UUID, finding: Finding, verdict: str
) -> Verdict:
    if verdict not in (*VERDICTS, CLEARED):
        raise ValidationFailedError("verdict: right, wrong or cleared", code="invalid_verdict")
    if finding.section not in SECTIONS:
        raise ValidationFailedError("unknown finding section", code="invalid_finding")
    claim = await _claim_for(session, staff, claim_id)
    facts = (await current_findings(session, claim)).get(finding.key)
    if facts is None:
        raise FindingNotFoundError("this finding is not on the claim any more")
    detail = {
        "key": finding.key,
        "finding": finding.as_json(),
        "kind": finding.kind,
        "verdict": verdict,
        "state": facts.state,
        "detail_code": facts.detail_code,
        "by": facts.by,
        "version": facts.version,
    }
    if finding.code == TYPE_CHECK and isinstance(facts.params.get("type"), str):
        detail["model_type"] = facts.params["type"]
    row = AiFeedback(
        user_id=staff.id, signal=SIGNAL, target_type="claim", target_id=claim.id, detail=detail
    )
    session.add(row)
    await session.flush()
    audit(
        session,
        staff.id,
        "ai_finding.verdict",
        "claim",
        claim.id,
        {"kind": finding.kind, "verdict": verdict},
    )
    return Verdict(finding, finding.kind, verdict, True, row.created_at)


@dataclass
class KindPrecision:
    kind: str
    source: str
    section: str
    code: str | None
    state: str | None
    right: int
    wrong: int

    @property
    def precision(self) -> float | None:
        judged = self.right + self.wrong
        return round(self.right / judged, 3) if judged else None


@dataclass
class Precision:
    days: int
    claims: int
    right: int
    wrong: int
    kinds: list[KindPrecision]

    @property
    def precision(self) -> float | None:
        judged = self.right + self.wrong
        return round(self.right / judged, 3) if judged else None


async def _final_verdicts(session: AsyncSession, since: datetime | None) -> list[AiFeedback]:
    where = [AiFeedback.signal == SIGNAL]
    if since is not None:
        where.append(AiFeedback.created_at >= since)
    rows = list(await session.scalars(select(AiFeedback).where(and_(*where))))
    return [r for r in _latest(rows).values() if (r.detail or {}).get("verdict") in VERDICTS]


async def precision(session: AsyncSession, days: int) -> Precision:
    rows = await _final_verdicts(session, datetime.now(UTC) - timedelta(days=days))
    tally: dict[tuple[str, str | None], KindPrecision] = {}
    for row in rows:
        d = row.detail or {}
        f = _finding_of(d)
        state = d.get("state") if f.source == "check" else None
        k = (f.kind, state)
        if k not in tally:
            tally[k] = KindPrecision(f.kind, f.source, f.section, f.code, state, 0, 0)
        if d["verdict"] == "right":
            tally[k].right += 1
        else:
            tally[k].wrong += 1
    kinds = sorted(tally.values(), key=lambda p: (p.source != "check", p.kind, p.state or ""))
    return Precision(
        days,
        len({r.target_id for r in rows}),
        sum(p.right for p in kinds),
        sum(p.wrong for p in kinds),
        kinds,
    )


async def type_labels(session: AsyncSession) -> list[tuple[uuid.UUID, str, str]]:
    rows = [
        r
        for r in await _final_verdicts(session, None)
        if (r.detail or {}).get("kind") == TYPE_CHECK
        and (r.detail or {}).get("verdict") == "right"
        and isinstance((r.detail or {}).get("model_type"), str)
        and r.target_id is not None
    ]
    if not rows:
        return []
    type_of = {r.target_id: str(r.detail["model_type"]) for r in rows}
    texts = (
        await session.execute(
            select(Claim.id, Claim.title, ClaimEntry.text)
            .join(
                ClaimEntry,
                and_(ClaimEntry.claim_id == Claim.id, ClaimEntry.entry_type == "opening"),
            )
            .where(Claim.id.in_(list(type_of)))
        )
    ).all()
    return [(cid, f"{title}\n{body}", type_of[cid]) for cid, title, body in texts]
