import uuid
from collections.abc import Callable
from dataclasses import asdict, dataclass, field
from datetime import UTC, date, datetime
from decimal import Decimal
from urllib.parse import urlparse

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.models.claims import Claim, ClaimEntry, ClaimType, Evidence
from app.models.commerce import Carrier
from app.models.credibility import ReporterCredibility
from app.models.identity import Identifier, IdentifierLink, Profile, ProfileHandleHistory
from app.models.ownership import OwnershipPeriod
from app.models.users import User
from app.services.ai import injection
from app.services.ai.cites import found_in_lines
from app.services.ai.same_picture import near_copy_elsewhere
from app.services.claims import missing_groups
from app.services.credibility import score_of as credibility_score
from app.services.evidence_kind import PHOTO_KINDS, TAKEN_KINDS, looks_like, taken_on
from app.services.forensics import SIGN_CODES as PICTURE_SIGN_CODES
from app.services.forensics import facts_of as forensic_facts
from app.services.forensics import signs_of
from app.services.identity.service import IdentityService
from app.services.imaging import hamming64
from app.services.moderation import find_label_words
from app.services.ocr import (
    amounts_in_text,
    dates_in_text,
    fold,
    handles_in_text,
    phones_in_text,
    reading_amounts,
    reading_text,
)
from app.services.parties import respondent_user_ids
from app.services.pdf_pages import PDF_MIME
from app.services.sanctions import active_kinds
from app.services.settings import get_setting

CHECKS_VERSION = "checks@v4"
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
    "screenshot_signs",
    "no_instruction_text",
    "filed_after_being_reported",
    "kind_matches",
    "dates_by_file",
)
FACT_ONLY = ("filed_after_being_reported", "dates_by_file")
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
    "screenshot_signs": ("not_looked_at", "picture_signs", "no_picture_signs"),
    "no_instruction_text": ("instruction_text", "no_instruction_text"),
    "type_confident": (
        "no_model",
        "model_agrees",
        "model_reads_other",
        "model_type_unfit",
        "model_unsure",
        "model_reads",
    ),
    "filed_after_being_reported": ("not_store_claim", "reported_before", "not_reported_before"),
    "kind_matches": ("no_item_photo", "kind_mismatch", "kinds_ok"),
    "dates_by_file": ("no_file_dates", "file_dates_far", "file_dates_near"),
}
REPORTER_PROBLEMS = ("young_account", "low_credibility", "strikes", "dismissed", "sanctions")
REUSE_CODES = ("same_file", "same_picture")
SIGN_CODES = ("editor_software", "two_versions")
MIN_HANDLE = 4


@dataclass
class Check:
    code: str
    passed: bool | None
    detail: str
    evidence_ids: list[str] = field(default_factory=list)
    weight: float = 0.0
    data: dict = field(default_factory=dict)
    detail_code: str | None = None
    detail_params: dict = field(default_factory=dict)


@dataclass
class ChecksResult:
    checks: list[Check]
    confidence: float | None
    type_suggestion: dict | None = None
    effective_type: str | None = None
    evidence_pending: int = 0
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
    claim: Claim
    entries: list[ClaimEntry]
    evidence: list[Evidence]

    def cited(
        self, ev_ids: list[uuid.UUID], find: Callable[[str], str | None], kind: str
    ) -> dict[str, dict]:
        files = {e.id: e for e in self.evidence}
        out = {}
        for ev_id in ev_ids:
            if ev_id in files and (hit := found_in_lines(files[ev_id], find, kind)):
                out[str(ev_id)] = hit
        return out

    @property
    def images(self) -> list[Evidence]:
        return [e for e in self.evidence if e.mime.startswith("image/")]

    @property
    def texts(self) -> dict[uuid.UUID, str]:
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
    readable = [e for e in material.evidence if e.mime.startswith("image/") or e.mime == PDF_MIME]
    return sum(1 for e in readable if e.processing_status == "pending")


async def run_checks(session: AsyncSession, claim: Claim, crypto: IdentifierCrypto) -> ChecksResult:
    m = await load_material(session, claim)
    tripwire = await _no_instruction_text(session, m)
    type_check, suggestion, recorded = await _type_confident(
        session, m, tainted=tripwire.passed is False
    )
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
        _screenshot_signs(m),
        tripwire,
        await _filed_after_being_reported(session, claim),
        await _kind_matches(session, m),
        await _dates_by_file(session, m),
    ]
    weights = dict(await get_setting(session, "ai_check_weights"))
    for c in checks:
        c.weight = 0.0 if c.code in FACT_ONLY else float(weights.get(c.code, 1.0))
    ran = [c for c in checks if c.passed is not None]
    total = sum(c.weight for c in ran)
    confidence = round(sum(c.weight for c in ran if c.passed) / total, 3) if total else None
    return ChecksResult(checks, confidence, suggestion, effective, pending_images(m))


async def _filed_after_being_reported(session: AsyncSession, claim: Claim) -> Check:
    code = "filed_after_being_reported"
    if claim.direction != "seller_to_buyer":
        return Check(
            code, None, "only for a store's claim about a buyer", detail_code="not_store_claim"
        )
    buyers = await respondent_user_ids(session, claim)
    store_ids = (
        select(Profile.identifier_id)
        .join(OwnershipPeriod, OwnershipPeriod.profile_id == Profile.id)
        .where(OwnershipPeriod.user_id == claim.claimant_user_id)
    )
    store_clusters = select(IdentifierLink.cluster_id).where(
        IdentifierLink.identifier_id.in_(store_ids), IdentifierLink.removed_at.is_(None)
    )
    earlier = (
        list(
            await session.scalars(
                select(Claim)
                .where(
                    Claim.claimant_user_id.in_(buyers),
                    Claim.direction == "buyer_to_seller",
                    Claim.created_at < claim.created_at,
                    or_(
                        Claim.target_identifier_id.in_(store_ids),
                        Claim.target_cluster_id.in_(store_clusters),
                    ),
                )
                .order_by(Claim.created_at.desc())
                .execution_options(populate_existing=True)
            )
        )
        if buyers
        else []
    )
    if not earlier:
        return Check(
            code,
            True,
            "the buyer filed no claim against this store before",
            detail_code="not_reported_before",
        )
    latest = earlier[0]
    days = (claim.created_at - latest.created_at).days
    case = latest.case_number or f"#{str(latest.id)[:8].upper()}"
    return Check(
        code,
        False,
        f"the buyer filed {len(earlier)} claim(s) against this store before this one; the latest "
        f"({case}) {days} day(s) before",
        data={"claim_ids": [str(c.id) for c in earlier]},
        detail_code="reported_before",
        detail_params={"count": len(earlier), "days": days, "case": case},
    )


async def _target_in_evidence(
    session: AsyncSession, m: _Material, crypto: IdentifierCrypto
) -> Check:
    code = "target_in_evidence"
    texts = m.texts
    if not texts:
        return Check(
            code, None, "no text could be read from the evidence", detail_code="no_text_read"
        )
    target = await session.get_one(Identifier, m.claim.target_identifier_id)
    about = {"target": target.type_code}
    hits: list[uuid.UUID] = []
    kind = "store"

    def has_phone(t: str) -> bool:
        return any(crypto.hmac("phone", p) == target.value_hmac for p in phones_in_text(t))

    def find(t: str) -> str | None:
        return "" if has_phone(t) else None

    if target.type_code == "phone":
        hits = [ev_id for ev_id, t in texts.items() if has_phone(t)]
        what, kind = "reported number", "phone"
    elif target.type_code == "payment_handle":
        value = IdentityService(session, crypto).reveal(target)
        _, _, handle = value.partition(":")

        def has_handle(t: str) -> bool:
            if handle.startswith("+"):
                return handle in phones_in_text(t)
            return len(fold(handle)) >= MIN_HANDLE and fold(handle) in fold(t)

        def find(t: str) -> str | None:
            return ("" if handle.startswith("+") else t) if has_handle(t) else None

        hits = [ev_id for ev_id, t in texts.items() if has_handle(t)]
        what, kind = "reported wallet", "phone" if handle.startswith("+") else "wallet"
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

        def find(t: str) -> str | None:
            if not any(tok in fold(t) for tok in tokens):
                return None
            named = [h for h in handles_in_text(t) if any(tok in fold(h) for tok in tokens)]
            return named[0] if named else t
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
            data={"cited": m.cited(hits, find, kind)},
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
    code = "evidence_not_reused"
    if not m.evidence:
        return Check(code, None, "no evidence", detail_code="no_evidence")
    claimant = m.claim.claimant_user_id
    reused: dict[uuid.UUID, str] = {}
    how_code: dict[uuid.UUID, str] = {}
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
    overlap = float(await get_setting(session, "ai_reuse_min_number_overlap"))
    numbers = int(await get_setting(session, "ai_reuse_min_numbers"))
    for ev in m.images:
        if ev.phash is None or ev.id in reused:
            continue
        if await near_copy_elsewhere(
            session,
            ev.phash,
            claimant,
            reading_text(ev.ocr_text, ev.extracted_fields),
            max_bits=max_bits,
            min_overlap=overlap,
            min_numbers=numbers,
        ):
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
    code = "reporter_in_good_standing"
    user = await session.get_one(User, user_id)
    problems: list[str] = []
    found: list[str] = []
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

        def find(t: str) -> str | None:
            days = {d: abs((d - incident).days) for d in dates_in_text(t, incident.year)}
            close = sorted((gap, d) for d, gap in days.items() if gap <= window)
            return close[0][1].isoformat() if close else None

        return Check(
            code,
            True,
            f"a date in the evidence is {nearest} day(s) from the incident date",
            [str(i) for i in near],
            data={**data, "cited": m.cited(near, find, "date")},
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


async def _kind_matches(session: AsyncSession, m: _Material) -> Check:
    code = "kind_matches"
    photos = [e for e in m.evidence if e.kind_code in PHOTO_KINDS]
    if not photos:
        return Check(
            code, None, "no photo of the item among the files", detail_code="no_item_photo"
        )
    ratios = tuple(float(r) for r in await get_setting(session, "forensics_screen_ratios"))
    tolerance = float(await get_setting(session, "forensics_ratio_tolerance"))
    shapes = {str(e.id): looks_like(e, ratios, tolerance) for e in photos}
    screenshots = [ev_id for ev_id, shape in shapes.items() if shape == "screenshot"]
    seen: dict[str, Evidence] = {}
    twice: list[str] = []
    for e in m.evidence:
        if not e.sha256:
            continue
        first = seen.setdefault(e.sha256, e)
        if first is not e:
            twice += [str(first.id), str(e.id)]
    flagged = list(dict.fromkeys(screenshots + twice))
    if all(s is None for s in shapes.values()) and not twice:
        return Check(code, None, "the photos are still being read", detail_code="no_item_photo")
    if flagged:
        return Check(
            code,
            False,
            f"{len(screenshots)} item photo(s) look like screenshots; "
            f"{len(twice) // 2} file(s) added twice",
            flagged,
            data={"screenshots": screenshots, "same_file": twice},
            detail_code="kind_mismatch",
            detail_params={"screenshots": len(screenshots), "twice": len(twice) // 2},
        )
    return Check(
        code,
        True,
        "every photo of the item looks like a photo",
        detail_code="kinds_ok",
        detail_params={"photos": len(photos)},
    )


async def _dates_by_file(session: AsyncSession, m: _Material) -> Check:
    code = "dates_by_file"
    incident: date = m.claim.incident_date
    window = int(await get_setting(session, "ai_dates_window_days"))
    texts = m.texts
    files: list[dict] = []
    for e in m.evidence:
        read = sorted(dates_in_text(texts.get(e.id, ""), default_year=incident.year))
        taken = taken_on(e) if e.kind_code in TAKEN_KINDS else None
        if not read and taken is None:
            continue
        near = min(read, key=lambda d: abs((d - incident).days)) if read else None
        files.append(
            {
                "evidence_id": str(e.id),
                "kind": e.kind_code,
                "read": near.isoformat() if near else None,
                "read_gap_days": (near - incident).days if near else None,
                "taken": taken.isoformat() if taken else None,
                "taken_gap_days": (taken - incident).days if taken else None,
            }
        )
    if not files:
        return Check(
            code, None, "no date read or recorded in the files", detail_code="no_file_dates"
        )

    def far(f: dict) -> bool:
        gaps = [g for g in (f["read_gap_days"], f["taken_gap_days"]) if g is not None]
        if f["taken_gap_days"] is not None and f["taken_gap_days"] < -window:
            return True
        return bool(gaps) and min(abs(g) for g in gaps) > window

    odd = [f["evidence_id"] for f in files if far(f)]
    params = {"incident_date": incident.isoformat(), "window_days": window, "files": len(files)}
    data = {"files": files, "window_days": window, "incident_date": incident.isoformat()}
    if odd:
        return Check(
            code,
            False,
            f"{len(odd)} file(s) carry a date far from the incident, or a photo taken before it",
            odd,
            data=data,
            detail_code="file_dates_far",
            detail_params={**params, "odd": len(odd)},
        )
    return Check(
        code,
        True,
        "every date found in the files is close to the incident",
        [f["evidence_id"] for f in files],
        data=data,
        detail_code="file_dates_near",
        detail_params=params,
    )


async def _amount_in_evidence(session: AsyncSession, m: _Material) -> Check:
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
    params = {"amount": f"{claim.amount:f}", "currency": claim.currency}
    if hits:
        n = len(hits)

        def find(t: str) -> str | None:
            same = [
                a
                for a in amounts_in_text(t)
                if a.currency in (None, claim.currency) and abs(a.value - claim.amount) <= tolerance
            ]
            return same[0].as_written if same else None

        return Check(
            code,
            True,
            f"the claim's amount ({claimed}) appears in {n} evidence file{'s' if n > 1 else ''}",
            [str(h) for h in hits],
            data={**data, "cited": m.cited(hits, find, "amount")},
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
    code = "no_edit_signs"
    images = [e for e in m.images if e.processing_status == "done"]
    if not images:
        return Check(code, None, "no processed image to look at", detail_code="no_processed_image")
    editors = [str(s).lower() for s in await get_setting(session, "ai_edit_software")]
    signs: dict[str, str] = {}
    sign_codes: dict[str, str] = {}
    software_of: dict[str, str] = {}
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
                and (a.width, a.height) == (b.width, b.height)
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


def _screenshot_signs(m: _Material) -> Check:
    code = "screenshot_signs"
    looked = [
        e
        for e in m.images
        if e.processing_status == "done" and forensic_facts(e.extracted_fields) is not None
    ]
    if not looked:
        return Check(
            code, None, "no picture was looked at for signs yet", detail_code="not_looked_at"
        )
    found = {str(e.id): signs_of(e.extracted_fields) for e in looked}
    found = {ev_id: signs for ev_id, signs in found.items() if signs}
    if not found:
        return Check(
            code,
            True,
            "no sign inside the pictures (clock, compression, screen size)",
            detail_code="no_picture_signs",
        )
    codes = [s["code"] for signs in found.values() for s in signs]
    return Check(
        code,
        False,
        f"{len(found)} file(s) with signs inside the picture: {', '.join(sorted(set(codes)))}",
        list(found),
        data={"signs": {ev_id: [s["code"] for s in signs] for ev_id, signs in found.items()}},
        detail_code="picture_signs",
        detail_params={"count": len(found), **{c: codes.count(c) for c in PICTURE_SIGN_CODES}},
    )


def instruction_texts(m: _Material) -> list[tuple[str, str | None]]:
    events = " ".join(str(e.get("event", "")) for e in (m.claim.timeline or []))
    out: list[tuple[str, str | None]] = [("claim", f"{m.claim.title}\n{events}")]
    out += [(f"entry:{e.id}", e.text) for e in m.entries]
    for ev in m.evidence:
        reading = (ev.extracted_fields or {}).get("reading") or {}
        external = reading.get("external") if isinstance(reading, dict) else None
        description = external.get("description") if isinstance(external, dict) else None
        out.append((f"evidence:{ev.id}", reading_text(ev.ocr_text, ev.extracted_fields)))
        out.append((f"evidence:{ev.id}", str(description) if description else None))
    return out


async def _no_instruction_text(session: AsyncSession, m: _Material) -> Check:
    code = "no_instruction_text"
    found = injection.scan_all(instruction_texts(m))
    if not found:
        return Check(
            code,
            True,
            "no text written to steer an AI in the claim or its files",
            detail_code="no_instruction_text",
        )
    files = [k.removeprefix("evidence:") for k in found if k.startswith("evidence:")]
    texts = [k for k in found if not k.startswith("evidence:")]
    for key, phrases in found.items():
        kind, _, raw = key.partition(":")
        where = kind if raw else "claim"
        target_type = "evidence" if kind == "evidence" else "claim"
        target_id = uuid.UUID(raw) if kind == "evidence" else m.claim.id
        await injection.record(session, where, target_type, target_id, phrases)
    phrases = list(dict.fromkeys(p for ps in found.values() for p in ps))[:5]
    return Check(
        code,
        False,
        f"text written to steer an AI: {', '.join(phrases)} (the external AI was not asked)",
        files,
        data={"found": found},
        detail_code="instruction_text",
        detail_params={"files": len(files), "texts": len(texts), "phrases": phrases},
    )


async def _type_confident(
    session: AsyncSession, m: _Material, *, tainted: bool = False
) -> tuple[Check, dict | None, str | None]:
    from app.services.ai import internal, router, teacher

    claim = m.claim
    text = teacher.claim_text(claim, m.entries)
    target = {"target_type": "claim", "target_id": claim.id}
    kinds = {"direction": claim.direction, "reporter_role": claim.reporter_role}
    routed = None
    if claim.claim_type_code:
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
            tainted=tainted,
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
