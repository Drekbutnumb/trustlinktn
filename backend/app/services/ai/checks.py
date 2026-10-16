"""Evidence checks for a submitted claim: deterministic rules on the evidence (text read
from it, fingerprints, metadata) + the internal claim-type model.

The text read from a file is the merged reading of evidence processing: the external
vision model's reading (when a provider is configured) and the local OCR's, with the
vision model's lists of phones, handles, links, dates and amounts (ocr.reading_text /
reading_amounts). Without a provider it is the local OCR alone.

Each check: {code, passed: true | false | null (couldn't run), weight, detail,
evidence_ids, data, detail_code, detail_params}. confidence = weight of passed checks /
weight of checks that ran. `detail` is plain English (kept for the clients that read it);
`detail_code` + `detail_params` say the same as a stable code and its values (counts, days,
amounts, types, evidence ids...) so a screen words it in fr / ar / en (codes: DETAIL_CODES).
The checks describe the evidence, never the people. A moderator sees them in the case
view; the fast-track (fasttrack.py) uses them to publish a claim before the final review.
Evidence text is data: it is only searched, never followed.
"""

import uuid
from dataclasses import asdict, dataclass, field
from datetime import UTC, date, datetime
from decimal import Decimal
from urllib.parse import urlparse

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.models.claims import Claim, ClaimEntry, ClaimType, Evidence
from app.models.commerce import Carrier
from app.models.credibility import ReporterCredibility
from app.models.identity import Identifier, Profile, ProfileHandleHistory
from app.models.users import User
from app.services.claims import missing_groups
from app.services.credibility import score_of as credibility_score
from app.services.identity.service import IdentityService
from app.services.imaging import hamming64
from app.services.moderation import find_label_words
from app.services.ocr import (
    dates_in_text,
    fold,
    phones_in_text,
    reading_amounts,
    reading_text,
)
from app.services.sanctions import active_kinds
from app.services.settings import get_setting

# v2: merged reading (vision model + local OCR), amount_in_evidence.
CHECKS_VERSION = "checks@v2"
CODES = (
    "target_in_evidence",
    "required_evidence",
    "evidence_not_reused",
    "reporter_in_good_standing",
    "facts_only_wording",
    "dates_consistent",
    "amount_in_evidence",
    "no_edit_signs",
    "type_confident",
)
# The result codes of each check (`detail_code`), for the screens' own wording. A check with
# no detail_code was stored before the codes (its English `detail` is all there is).
DETAIL_CODES: dict[str, tuple[str, ...]] = {
    "target_in_evidence": (
        "no_text_read",
        "no_handle",
        "target_unsupported",
        "target_found",
        "target_not_found",
    ),
    "required_evidence": ("type_unknown", "type_not_found", "kinds_missing", "kinds_covered"),
    "evidence_not_reused": ("no_evidence", "files_reused", "not_reused"),
    "reporter_in_good_standing": ("reporter_problems", "reporter_ok"),
    "facts_only_wording": ("label_words", "facts_only"),
    "dates_consistent": ("no_dates", "date_near", "dates_far"),
    "amount_in_evidence": (
        "no_claim_amount",
        "no_amounts_read",
        "amount_found",
        "amount_not_found",
    ),
    "no_edit_signs": ("no_processed_image", "edit_signs", "no_edit_signs"),
    "type_confident": (
        "no_model",
        "model_agrees",
        "model_reads_other",
        "model_type_unfit",
        "model_unsure",
        "model_reads",
    ),
}
# The parts of a reporter_problems result (detail_params["problems"]), in the order written.
REPORTER_PROBLEMS = ("young_account", "low_credibility", "strikes", "dismissed", "sanctions")
# How a file was found in another reporter's claim (data["how_code"]) and the kinds of edit
# signs (data["sign_codes"]).
REUSE_CODES = ("same_file", "same_picture")
SIGN_CODES = ("editor_software", "two_versions")
MIN_HANDLE = 4  # folded handle length below which a text match means nothing


@dataclass
class Check:
    code: str
    passed: bool | None  # None = couldn't run (no text read, no model, no type...)
    detail: str  # plain English for the moderator (detail_code + detail_params: the same, coded)
    evidence_ids: list[str] = field(default_factory=list)
    weight: float = 0.0
    data: dict = field(default_factory=dict)
    detail_code: str | None = None  # one of DETAIL_CODES[code]
    detail_params: dict = field(default_factory=dict)  # the values the detail is built from


@dataclass
class ChecksResult:
    checks: list[Check]
    confidence: float | None
    # Internal model's reading of the claim type: {code, confidence, explanation, model}.
    type_suggestion: dict | None = None
    # The claim's type, or for an unclassified claim the type task claim_type_record
    # may record (the teacher's, or a trusted local model's; see _type_confident).
    effective_type: str | None = None
    evidence_pending: int = 0  # images still waiting for processing
    evaluated_at: str = field(default_factory=lambda: datetime.now(UTC).isoformat())

    def get(self, code: str) -> Check | None:
        return next((c for c in self.checks if c.code == code), None)

    def as_json(self) -> dict:
        return {
            "version": CHECKS_VERSION,
            "confidence": self.confidence,
            "checks": [asdict(c) for c in self.checks],
            "type_suggestion": self.type_suggestion,
            "effective_type": self.effective_type,
            "evidence_pending": self.evidence_pending,
            "evaluated_at": self.evaluated_at,
        }


@dataclass
class _Material:
    """What the checks look at: the claimant's own entries and evidence."""

    claim: Claim
    entries: list[ClaimEntry]
    evidence: list[Evidence]

    @property
    def images(self) -> list[Evidence]:
        return [e for e in self.evidence if e.mime.startswith("image/")]

    @property
    def texts(self) -> dict[uuid.UUID, str]:
        """Everything read from each file (merged reading, see the module doc)."""
        read = {e.id: reading_text(e.ocr_text, e.extracted_fields) for e in self.evidence}
        return {ev_id: t for ev_id, t in read.items() if t}


async def load_material(session: AsyncSession, claim: Claim) -> _Material:
    entries = list(
        await session.scalars(
            select(ClaimEntry)
            .where(
                ClaimEntry.claim_id == claim.id,
                ClaimEntry.role == "claimant",
                ClaimEntry.status == "visible",
            )
            .order_by(ClaimEntry.created_at)
        )
    )
    evidence = (
        list(
            await session.scalars(
                select(Evidence)
                .where(
                    Evidence.entry_id.in_([e.id for e in entries]), Evidence.status == "uploaded"
                )
                .order_by(Evidence.created_at)
            )
        )
        if entries
        else []
    )
    return _Material(claim, entries, evidence)


def pending_images(material: _Material) -> int:
    return sum(1 for e in material.images if e.processing_status == "pending")


async def run_checks(session: AsyncSession, claim: Claim, crypto: IdentifierCrypto) -> ChecksResult:
    m = await load_material(session, claim)
    type_check, suggestion, recorded = await _type_confident(session, m)
    effective = claim.claim_type_code or recorded
    checks = [
        await _target_in_evidence(session, m, crypto),
        await _required_evidence(session, m, effective),
        await _evidence_not_reused(session, m),
        await _reporter_in_good_standing(session, claim),
        await _facts_only_wording(session, m),
        await _dates_consistent(session, m),
        await _amount_in_evidence(session, m),
        await _no_edit_signs(session, m),
        type_check,
    ]
    weights = dict(await get_setting(session, "ai_check_weights"))
    for c in checks:
        c.weight = float(weights.get(c.code, 1.0))
    ran = [c for c in checks if c.passed is not None]
    total = sum(c.weight for c in ran)
    confidence = round(sum(c.weight for c in ran if c.passed) / total, 3) if total else None
    return ChecksResult(checks, confidence, suggestion, effective, pending_images(m))


# ---------- the checks ----------


async def _target_in_evidence(
    session: AsyncSession, m: _Material, crypto: IdentifierCrypto
) -> Check:
    """The reported number / store / wallet / company appears in the text read from the
    evidence (what a moderator confirms with target_confirmed before approving)."""
    code = "target_in_evidence"
    texts = m.texts
    if not texts:
        return Check(
            code, None, "no text could be read from the evidence", detail_code="no_text_read"
        )
    target = await session.get_one(Identifier, m.claim.target_identifier_id)
    about = {"target": target.type_code}  # phone | payment_handle | profile | carrier | ...
    hits: list[uuid.UUID] = []
    if target.type_code == "phone":
        for ev_id, t in texts.items():
            if any(crypto.hmac("phone", p) == target.value_hmac for p in phones_in_text(t)):
                hits.append(ev_id)
        what = "reported number"
    elif target.type_code == "payment_handle":
        value = IdentityService(session, crypto).reveal(target)
        _, _, handle = value.partition(":")
        for ev_id, t in texts.items():
            if handle.startswith("+"):
                if handle in phones_in_text(t):
                    hits.append(ev_id)
            elif len(fold(handle)) >= MIN_HANDLE and fold(handle) in fold(t):
                hits.append(ev_id)
        what = "reported wallet"
    elif target.type_code in ("profile", "carrier"):
        tokens = await _target_tokens(session, m.claim, target)
        if not tokens:
            return Check(
                code,
                None,
                "the reported store has no handle to look for",
                detail_code="no_handle",
                detail_params=about,
            )
        for ev_id, t in texts.items():
            folded = fold(t)
            if any(tok in folded for tok in tokens):
                hits.append(ev_id)
        what = "reported store" if target.type_code == "profile" else "delivery company"
    else:
        return Check(
            code,
            None,
            f"can't look for a {target.type_code} in the evidence",
            detail_code="target_unsupported",
            detail_params=about,
        )
    if hits:
        n = len(hits)
        return Check(
            code,
            True,
            f"the {what} appears in {n} evidence file{'s' if n > 1 else ''}",
            [str(h) for h in hits],
            detail_code="target_found",
            detail_params={**about, "files": n},
        )
    return Check(
        code,
        False,
        f"the {what} was not found in the text read from the evidence",
        detail_code="target_not_found",
        detail_params=about,
    )


async def _target_tokens(session: AsyncSession, claim: Claim, target: Identifier) -> set[str]:
    """Folded names to look for: a store's handles (current, earlier, from its link),
    or a delivery company's name and code."""
    names: set[str] = set()
    if target.type_code == "carrier":
        carrier = await session.get(Carrier, claim.carrier_code) if claim.carrier_code else None
        if carrier:
            names |= {carrier.name, carrier.code}
    else:
        profile = await session.scalar(select(Profile).where(Profile.identifier_id == target.id))
        if profile:
            names.add(profile.current_handle or "")
            names |= set(
                await session.scalars(
                    select(ProfileHandleHistory.handle).where(
                        ProfileHandleHistory.profile_id == profile.id
                    )
                )
            )
            path = [p for p in urlparse(profile.url).path.split("/") if p]
            if path and not path[-1].isdigit():
                names.add(path[-1].lstrip("@"))
    return {f for f in (fold(n) for n in names if n) if len(f) >= MIN_HANDLE}


async def _required_evidence(session: AsyncSession, m: _Material, type_code: str | None) -> Check:
    code = "required_evidence"
    if type_code is None:
        return Check(code, None, "the claim type isn't known yet", detail_code="type_unknown")
    about = {"type": type_code}
    ctype = await session.get(ClaimType, type_code)
    if ctype is None:
        return Check(
            code,
            None,
            f"unknown claim type: {type_code}",
            detail_code="type_not_found",
            detail_params=about,
        )
    kinds = {e.kind_code for e in m.evidence}
    missing = missing_groups(ctype.required_evidence, kinds)
    if missing:
        needed = "; ".join(" or ".join(g) for g in missing)
        return Check(
            code,
            False,
            f"missing for {type_code}: {needed}",
            data={"missing": missing},
            detail_code="kinds_missing",
            # missing: groups of evidence kind codes, one of each group is needed
            detail_params={**about, "missing": missing},
        )
    return Check(
        code,
        True,
        f"every evidence group of {type_code} is covered",
        [str(e.id) for e in m.evidence],
        detail_code="kinds_covered",
        detail_params=about,
    )


async def _evidence_not_reused(session: AsyncSession, m: _Material) -> Check:
    """No file (same bytes) or same picture (pHash) in another reporter's claim."""
    code = "evidence_not_reused"
    if not m.evidence:
        return Check(code, None, "no evidence", detail_code="no_evidence")
    claimant = m.claim.claimant_user_id
    reused: dict[uuid.UUID, str] = {}
    how_code: dict[uuid.UUID, str] = {}  # same_file | same_picture (REUSE_CODES)
    shas = {e.sha256: e.id for e in m.evidence if e.sha256}
    if shas:
        rows = await session.execute(
            select(Evidence.sha256)
            .join(ClaimEntry, ClaimEntry.id == Evidence.entry_id)
            .where(
                Evidence.sha256.in_(list(shas)),
                Evidence.uploader_user_id != claimant,
                ClaimEntry.role == "claimant",
            )
        )
        for (sha,) in rows:
            reused[shas[sha]] = "same file"
            how_code[shas[sha]] = "same_file"
    max_bits = int(await get_setting(session, "image_phash_max_distance"))
    for ev in m.images:
        if ev.phash is None or ev.id in reused:
            continue
        hit = await session.scalar(
            text(
                "SELECT e.id FROM evidence e JOIN claim_entries ce ON ce.id = e.entry_id "
                "WHERE e.phash IS NOT NULL AND e.uploader_user_id <> :me "
                "AND ce.role = 'claimant' AND bit_count((e.phash # :p)::bit(64)) <= :max "
                "LIMIT 1"
            ),
            {"p": ev.phash, "me": claimant, "max": max_bits},
        )
        if hit:
            reused[ev.id] = "same picture"
            how_code[ev.id] = "same_picture"
    if reused:
        codes = list(how_code.values())
        return Check(
            code,
            False,
            f"{len(reused)} file(s) already used in another reporter's claim",
            [str(i) for i in reused],
            data={
                "how": {str(k): v for k, v in reused.items()},
                "how_code": {str(k): v for k, v in how_code.items()},
            },
            detail_code="files_reused",
            detail_params={
                "count": len(reused),
                "same_file": codes.count("same_file"),
                "same_picture": codes.count("same_picture"),
            },
        )
    return Check(
        code, True, "no file was used in another reporter's claim", detail_code="not_reused"
    )


async def _reporter_in_good_standing(session: AsyncSession, claim: Claim) -> Check:
    return await reporter_standing(session, claim.claimant_user_id)


async def reporter_standing(session: AsyncSession, user_id: uuid.UUID) -> Check:
    """The check "reporter_in_good_standing" for an account (passed: an established account,
    credibility at the fast-track level, no strikes, no dismissed claims, no restriction)."""
    code = "reporter_in_good_standing"
    user = await session.get_one(User, user_id)
    problems: list[str] = []
    found: list[str] = []  # REPORTER_PROBLEMS, in this order
    params: dict = {}
    min_days = int(await get_setting(session, "reporter_established_min_account_days"))
    age = (datetime.now(UTC) - user.created_at).days
    if age < min_days:
        problems.append(f"account is {age} days old (under {min_days})")
        found.append("young_account")
        params |= {"account_days": age, "min_days": min_days}
    score = await credibility_score(session, user.id)
    min_score = float(await get_setting(session, "ai_min_reporter_credibility"))
    if score < min_score:
        problems.append("reporter credibility below the fast-track level")
        found.append("low_credibility")
    row = await session.get(ReporterCredibility, user.id)
    if row and row.strikes:
        problems.append(f"{row.strikes} strike(s) on earlier claims")
        found.append("strikes")
        params["strikes"] = row.strikes
    if row and row.dismissed:
        problems.append(f"{row.dismissed} earlier claim(s) dismissed")
        found.append("dismissed")
        params["dismissed"] = row.dismissed
    sanctions = sorted(await active_kinds(session, user.id))
    if sanctions:
        problems.append("active restriction: " + ", ".join(sanctions))
        found.append("sanctions")
        params["sanctions"] = sanctions
    if problems:
        return Check(
            code,
            False,
            "; ".join(problems),
            detail_code="reporter_problems",
            detail_params={"problems": found, **params},
        )
    return Check(
        code, True, "established reporter, no strikes or restrictions", detail_code="reporter_ok"
    )


async def _facts_only_wording(session: AsyncSession, m: _Material) -> Check:
    """Label words ("scammer"...) in the claim: a moderator asks for a rewording."""
    code = "facts_only_wording"
    words = list(await get_setting(session, "label_words"))
    events = [str(e.get("event", "")) for e in (m.claim.timeline or [])]
    found = find_label_words([m.claim.title, *(e.text for e in m.entries), *events], words)
    if found:
        return Check(
            code,
            False,
            "label words used: " + ", ".join(found),
            data={"words": found},
            detail_code="label_words",
            detail_params={"words": found, "count": len(found)},
        )
    return Check(code, True, "the claim describes facts (no label words)", detail_code="facts_only")


async def _dates_consistent(session: AsyncSession, m: _Material) -> Check:
    code = "dates_consistent"
    incident: date = m.claim.incident_date
    window = int(await get_setting(session, "ai_dates_window_days"))
    found: dict[uuid.UUID, list[date]] = {}
    for ev_id, t in m.texts.items():
        if dates := dates_in_text(t, default_year=incident.year):
            found[ev_id] = dates
    if not found:
        return Check(code, None, "no dates found in the evidence", detail_code="no_dates")
    gaps = {ev_id: min(abs((d - incident).days) for d in ds) for ev_id, ds in found.items()}
    near = [ev_id for ev_id, gap in gaps.items() if gap <= window]
    nearest = min(gaps.values())
    data = {"nearest_days": nearest, "window_days": window}
    params = {**data, "incident_date": incident.isoformat()}
    if near:
        return Check(
            code,
            True,
            f"a date in the evidence is {nearest} day(s) from the incident date",
            [str(i) for i in near],
            data=data,
            detail_code="date_near",
            detail_params={**params, "files": len(near)},
        )
    return Check(
        code,
        False,
        f"dates in the evidence are {nearest} days or more from the incident",
        data=data,
        detail_code="dates_far",
        detail_params=params,
    )


async def _amount_in_evidence(session: AsyncSession, m: _Material) -> Check:
    """The amount given in the claim matches an amount read in the evidence (a listing
    price, a payment proof, a receipt), within setting ai_amount_tolerance_pct."""
    code = "amount_in_evidence"
    claim = m.claim
    if claim.amount is None:
        return Check(code, None, "the claim gives no amount", detail_code="no_claim_amount")
    read = {e.id: reading_amounts(e.ocr_text, e.extracted_fields) for e in m.evidence}
    read = {ev_id: amounts for ev_id, amounts in read.items() if amounts}
    if not read:
        return Check(code, None, "no amounts found in the evidence", detail_code="no_amounts_read")
    pct = Decimal(str(await get_setting(session, "ai_amount_tolerance_pct")))
    tolerance = abs(claim.amount) * pct / 100
    hits = [
        ev_id
        for ev_id, amounts in read.items()
        if any(
            a.currency in (None, claim.currency) and abs(a.value - claim.amount) <= tolerance
            for a in amounts
        )
    ]
    written = list(dict.fromkeys(a.as_written for amounts in read.values() for a in amounts))
    claimed = f"{claim.amount:f} {claim.currency}"
    data = {"claim_amount": f"{claim.amount:f}", "currency": claim.currency, "read": written[:10]}
    # amount + currency: the claim's (a decimal string); read: the amounts as the files write them
    params = {"amount": f"{claim.amount:f}", "currency": claim.currency}
    if hits:
        n = len(hits)
        return Check(
            code,
            True,
            f"the claim's amount ({claimed}) appears in {n} evidence file{'s' if n > 1 else ''}",
            [str(h) for h in hits],
            data=data,
            detail_code="amount_found",
            detail_params={**params, "files": n},
        )
    return Check(
        code,
        False,
        f"the claim's amount ({claimed}) is not among the amounts read: {', '.join(written[:5])}",
        data=data,
        detail_code="amount_not_found",
        detail_params={**params, "read": written[:5]},
    )


async def _no_edit_signs(session: AsyncSession, m: _Material) -> Check:
    """Signs only (never a proof): an image editor in the metadata, or two versions of
    the same picture with different content among the claimant's files."""
    code = "no_edit_signs"
    images = [e for e in m.images if e.processing_status == "done"]
    if not images:
        return Check(code, None, "no processed image to look at", detail_code="no_processed_image")
    editors = [str(s).lower() for s in await get_setting(session, "ai_edit_software")]
    signs: dict[str, str] = {}
    sign_codes: dict[str, str] = {}  # editor_software | two_versions (SIGN_CODES)
    software_of: dict[str, str] = {}  # the editor named in a file's metadata
    for ev in images:
        software = str(((ev.exif or {}).get("exif") or {}).get("Software", "")).lower()
        if software and any(name in software for name in editors):
            signs[str(ev.id)] = f"edited with {software[:40]}"
            sign_codes[str(ev.id)] = "editor_software"
            software_of[str(ev.id)] = software[:40]
    max_bits = int(await get_setting(session, "image_phash_max_distance"))
    for i, a in enumerate(images):
        for b in images[i + 1 :]:
            if (
                a.phash is not None
                and b.phash is not None
                and a.sha256 != b.sha256
                and (a.width, a.height) == (b.width, b.height)  # the same screenshot
                and 0 < hamming64(a.phash, b.phash) <= max_bits
            ):
                for ev_id in (str(a.id), str(b.id)):
                    signs.setdefault(ev_id, "two versions of the same picture")
                    sign_codes.setdefault(ev_id, "two_versions")
    if signs:
        kinds = list(sign_codes.values())
        return Check(
            code,
            False,
            f"{len(signs)} file(s) with edit signs",
            list(signs),
            data={"signs": signs, "sign_codes": sign_codes, "software": software_of},
            detail_code="edit_signs",
            detail_params={
                "count": len(signs),
                "editor_software": kinds.count("editor_software"),
                "two_versions": kinds.count("two_versions"),
            },
        )
    return Check(code, True, "no edit signs in the image metadata", detail_code="no_edit_signs")


async def _type_confident(
    session: AsyncSession, m: _Material
) -> tuple[Check, dict | None, str | None]:
    """The internal claim-type model agrees with the reporter's type, or reads a type
    confidently for an unclassified claim.

    Returns (check, the local model's reading, the type that may be recorded on an
    unclassified claim). Recording a type is task claim_type_record (medium risk,
    router.py): the external AI teacher's type (prompt classify_text), or the local
    model's only when the router trusts it (confident + high recent agreement with the
    teacher). No teacher: nothing is recorded from the local model alone; the type stays
    empty (required_evidence can't run) and a moderator classifies the claim."""
    from app.services.ai import internal, router, teacher  # the AI modules (separate)

    claim = m.claim
    text = teacher.claim_text(claim, m.entries)
    target = {"target_type": "claim", "target_id": claim.id}
    kinds = {"direction": claim.direction, "reporter_role": claim.reporter_role}
    routed = None
    if claim.claim_type_code:  # the reporter's type: the model only agrees or not
        pred = await internal.classify_claim_type(session, text, **kinds, **target)
    else:
        routed = await router.run_task(
            session,
            "claim_type_record",
            local=lambda: internal.classify_claim_type(session, text, **kinds, **target),
            teacher=teacher.asker(
                session,
                internal.CLAIM_TYPE,
                text,
                context=teacher.claim_context(claim.direction),
                **kinds,
                **target,
            ),
            model=internal.CLAIM_TYPE,
            text=text,
            **target,
        )
        pred = routed.local
    check, suggestion = await _type_check(session, claim, pred)
    if routed is None:
        return check, suggestion, None
    recorded = None
    if routed.engine == "teacher":
        recorded = routed.label if await _type_fits(session, claim, routed.label) else None
        shown = recorded or routed.label or "none of the types"
        check.detail += f"; the external AI reads {shown}"
        # teacher_type null: the external AI read none of the types
        check.detail_params |= {"teacher": True, "teacher_type": recorded or routed.label}
    elif routed.engine == "local" and routed.reason == "local_trusted":
        recorded = suggestion["code"] if suggestion and check.passed else None
    elif suggestion:
        check.detail += "; not recorded without the external AI (a moderator classifies it)"
        check.detail_params |= {"not_recorded": True}
    check.data = {
        **check.data,
        "route": {"engine": routed.engine, "reason": routed.reason, "recorded": recorded},
    }
    return check, suggestion, recorded


async def _type_fits(session: AsyncSession, claim: Claim, code: str | None) -> bool:
    ctype = await session.get(ClaimType, code) if code else None
    return bool(ctype and ctype.active and ctype.direction in (claim.direction, "either"))


async def _type_check(session: AsyncSession, claim: Claim, pred) -> tuple[Check, dict | None]:
    """The local model's reading as a check (it weighs in the confidence)."""
    code = "type_confident"
    if pred is None:
        return Check(code, None, "no claim-type model available yet", detail_code="no_model"), None
    suggestion = {
        "code": pred.label,
        "confidence": round(float(pred.confidence), 3),
        "explanation": list(pred.explanation or [])[:8],
        "model": pred.model,
    }
    reading = f"{pred.label} ({suggestion['confidence']:.2f})"
    params = {"type": pred.label, "confidence": suggestion["confidence"]}

    def result(passed: bool, detail: str, detail_code: str, **more) -> Check:
        return Check(
            code,
            passed,
            detail,
            data=suggestion,
            detail_code=detail_code,
            detail_params={**params, **more},
        )

    if claim.claim_type_code:
        if pred.label == claim.claim_type_code:
            return result(True, f"the model agrees: {reading}", "model_agrees"), suggestion
        return result(
            False,
            f"the model reads {reading}",
            "model_reads_other",
            reporter_type=claim.claim_type_code,
        ), suggestion
    if not await _type_fits(session, claim, pred.label):
        detail = f"the model reads {reading}, which doesn't fit this claim"
        return result(False, detail, "model_type_unfit"), suggestion
    min_conf = float(await get_setting(session, "ai_type_confidence_min"))
    if pred.confidence < min_conf:
        return result(False, f"the model is unsure: {reading}", "model_unsure"), suggestion
    return result(True, f"the model reads {reading}", "model_reads"), suggestion
