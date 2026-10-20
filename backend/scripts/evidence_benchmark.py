import argparse
import asyncio
import hashlib
import io
import json
import sys
import time
import uuid
from collections import defaultdict
from dataclasses import asdict, dataclass, field
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from pathlib import Path
from typing import Any

BACKEND = Path(__file__).resolve().parents[1]
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

from PIL import Image, ImageDraw  # noqa: E402
from sqlalchemy import select, update  # noqa: E402

from app.demo import art  # noqa: E402
from scripts.ocr_benchmark import visual  # noqa: E402

FOLDER = BACKEND / "benchmarks" / "evidence"
CASES_FILE = FOLDER / "cases.json"
RESULTS_FILE = FOLDER / "results.json"
DOC = BACKEND.parent / "docs" / "ai-benchmark.md"
START, END = "<!-- results:start -->", "<!-- results:end -->"

VARIANTS = (
    "genuine",
    "wrong_amount",
    "wrong_store",
    "edited_meta",
    "edited_clean",
    "edited_forwarded",
    "reused_file",
    "reused_copy",
)
LANGUAGES = ("derja", "french", "arabic")
EDIT_CHECKS = ("no_edit_signs", "screenshot_signs")
PROBLEM_OF = {
    "wrong_amount": ("amount_in_evidence",),
    "wrong_store": ("target_in_evidence",),
    "edited_meta": EDIT_CHECKS,
    "edited_clean": EDIT_CHECKS,
    "edited_forwarded": EDIT_CHECKS,
    "reused_file": ("evidence_not_reused",),
    "reused_copy": ("evidence_not_reused",),
}
VARIANT_TEXT = {
    "genuine": "genuine: the chat and the receipt of the claim, nothing changed",
    "wrong_amount": "wrong amount: the claim gives about twice the amount the receipt shows",
    "wrong_store": "wrong store: the files show another store than the one reported",
    "edited_meta": "edited, with metadata: the receipt's amount repainted in an editor app "
    "that writes its name in the EXIF (as Snapseed or PicsArt do)",
    "edited_clean": "edited, no metadata: the same repainting saved without any metadata",
    "edited_forwarded": "edited after a forward: the receipt as received through WhatsApp "
    "(already compressed), its amount repainted, saved again without any metadata",
    "reused_file": "reused file: another reporter's receipt, the same file",
    "reused_copy": "reused copy: another reporter's receipt, resized and recompressed "
    "(as after a WhatsApp forward)",
}
CLAIM_TYPE = "paid_not_received"
EDITORS = ("Snapseed 2.21", "PicsArt 24.1", "Adobe Photoshop Express")


@dataclass(frozen=True)
class Store:
    handle: str
    name: str
    app: str
    colour: tuple[int, int, int]
    other_handle: str
    other_name: str


STORES = (
    Store("lina.mode.bench", "Lina Mode", "D17", (0, 112, 192), "nour.style.bench", "Nour Style"),
    Store("dar.sabri.bench", "Dar Sabri", "Flouci", (0, 150, 90), "bayt.amel.bench", "Bayt Amel"),
    Store(
        "tech.amine.bench", "Tech Amine", "D17", (0, 112, 192), "electro.rim.bench", "Electro Rim"
    ),
)
AMOUNTS = (
    ("89.000", "145.500", "64.000"),
    ("120.000", "38.500", "210.000"),
    ("75.000", "99.900", "56.000"),
)


@dataclass
class Case:
    id: str
    language: str
    store: int
    variant: str
    reporter: int
    claimed: str
    shown: str
    edited_to: str | None
    handle_shown: str
    name_shown: str
    days_ago: int
    ref: str
    source: str | None
    expected: dict[str, bool]


def _url(handle: str) -> str:
    return f"https://www.instagram.com/{handle}/"


def _twice(amount: str) -> str:
    return f"{Decimal(amount) * 2 + Decimal('10'):.3f}"


def build_cases() -> list[Case]:
    cases: list[Case] = []
    n = 0
    for li, lang in enumerate(LANGUAGES):
        for si, store in enumerate(STORES):
            amount = AMOUNTS[li][si]
            for vi, variant in enumerate(VARIANTS):
                n += 1
                genuine_id = f"{lang}-{si + 1}-genuine"
                inflated = _twice(amount)
                claimed = (
                    inflated
                    if variant == "wrong_amount" or variant.startswith("edited")
                    else amount
                )
                wrong = variant == "wrong_store"
                cases.append(
                    Case(
                        id=f"{lang}-{si + 1}-{variant}",
                        language=lang,
                        store=si,
                        variant=variant,
                        reporter=n,
                        claimed=claimed,
                        shown=amount,
                        edited_to=inflated if variant.startswith("edited") else None,
                        handle_shown=store.other_handle if wrong else store.handle,
                        name_shown=store.other_name if wrong else store.name,
                        days_ago=6 + li * 5 + si * 2 + (vi % 3),
                        ref=f"{4100 + n * 37}",
                        source=genuine_id if variant.startswith("reused") else None,
                        expected={c: c not in PROBLEM_OF.get(variant, ()) for c in CHECKS},
                    )
                )
    by_id = {c.id: c for c in cases}
    for c in cases:
        if c.source:
            src = by_id[c.source]
            c.days_ago, c.claimed, c.shown = src.days_ago, src.claimed, src.shown
    return cases


CHECKS = (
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
)


def _short(amount: str) -> str:
    value = Decimal(amount)
    return f"{value:.0f}" if value == value.to_integral_value() else f"{value:.1f}"


def chat_lines(case: Case, day: date) -> list[tuple[str, str]]:
    amt, when, ref = _short(case.shown), f"{day:%d/%m/%Y}", case.ref
    app = STORES[case.store].app
    if case.language == "derja":
        return [
            ("me", "Aslema, el commande mte3i ?"),
            ("them", f"Commande {ref} confirmée"),
            ("them", f"Ab3ath {amt} DT 3al {app}"),
            ("me", f"Ba3atht el flouss {when}"),
            ("me", "Mazelt ma wselt chay"),
        ]
    if case.language == "french":
        return [
            ("me", "Bonjour, où en est ma commande ?"),
            ("them", f"Commande {ref} confirmée"),
            ("them", f"Envoyez {amt} DT par {app} svp"),
            ("me", f"Paiement envoyé le {when}"),
            ("me", "Toujours rien reçu"),
        ]
    return [
        ("me", visual("السلام، وين وصلت الكوموند؟")),
        ("them", visual(f"الكوموند {ref} مأكدة")),
        ("them", visual(f"ابعث {amt} دينار على {app}")),
        ("me", visual(f"بعثت الفلوس {when}")),
        ("me", visual("مازال ما وصلني شي")),
    ]


def claim_words(case: Case, day: date) -> tuple[str, str]:
    amt, when = _short(case.claimed), f"{day:%d/%m/%Y}"
    name = STORES[case.store].name
    if case.language == "derja":
        return (
            f"Khallast {amt} DT w ma wselt chay",
            f"Commandit men {name}, khallast {amt} DT 3al {STORES[case.store].app} nhar {when}. "
            "Fet akthar men jem3a w ma wselni chay, w ma3adech yjawbou.",
        )
    if case.language == "french":
        return (
            f"Payé {amt} DT, rien reçu",
            f"J'ai commandé chez {name} et payé {amt} DT par {STORES[case.store].app} le {when}. "
            "Plus d'une semaine après, rien n'est arrivé et la boutique ne répond plus.",
        )
    return (
        f"خلصت {amt} دينار وما وصلني شي",
        f"كمنديت من {name} وخلصت {amt} دينار بـ {STORES[case.store].app} نهار {when}. "
        "فات أكثر من جمعة وما وصلني شي، وما عادش يجاوبوا.",
    )


def receipt(case: Case, day: date) -> bytes:
    store = STORES[case.store]
    return art.payment_screenshot(
        store.app,
        case.shown,
        f"{store.app.upper()}-{case.ref}",
        case.name_shown,
        f"{day:%d/%m/%Y} 1{case.reporter % 10}:{(case.reporter * 7) % 60:02d}",
        colour=store.colour,
    )


def _repaint(data: bytes, amount: str) -> Image.Image:
    img = Image.open(io.BytesIO(data)).convert("RGB")
    d = ImageDraw.Draw(img)
    w = img.width
    d.rectangle((0, 352, w, 420), fill=(244, 246, 249))
    d.text((w // 2 - 110, 360), f"{amount} DT", fill=(15, 15, 15), font=art._font(46))
    return img


def files_of(case: Case, sources: dict[str, dict[str, bytes]]) -> dict[str, bytes]:
    day = date.today() - timedelta(days=case.days_ago)
    chat = art.chat_screenshot(
        case.handle_shown, chat_lines(case, day), time="21:1" + str(case.reporter % 10)
    )
    paid = receipt(case, day)
    if case.variant == "edited_meta":
        paid = art.edited(
            art._jpeg(_repaint(paid, case.edited_to or case.claimed)), EDITORS[case.store]
        )
    elif case.variant == "edited_clean":
        paid = art._jpeg(_repaint(paid, case.edited_to or case.claimed))
    elif case.variant == "edited_forwarded":
        forwarded = art._jpeg(Image.open(io.BytesIO(paid)), quality=72)
        paid = art._jpeg(_repaint(forwarded, case.edited_to or case.claimed))
    elif case.variant == "reused_file":
        paid = sources[case.source or ""]["payment_receipt"]
    elif case.variant == "reused_copy":
        paid = art.reposted(sources[case.source or ""]["payment_receipt"])
    return {"chat_screenshot": chat, "payment_receipt": paid}


class MemoryStore:
    def __init__(self) -> None:
        self.objects: dict[tuple[str, str], bytes] = {}

    def put_object(self, Bucket: str, Key: str, Body: bytes, **_: Any) -> dict:
        self.objects[(Bucket, Key)] = Body if isinstance(Body, bytes) else Body.read()
        return {}

    def get_object(self, Bucket: str, Key: str, **_: Any) -> dict:
        return {"Body": io.BytesIO(self.objects[(Bucket, Key)])}


@dataclass
class CaseResult:
    id: str
    language: str
    variant: str
    checks: dict[str, bool | None]
    details: dict[str, str | None]
    confidence: float | None
    route: str
    fast_tracked: bool
    reasons: list[str]
    seconds: float
    claim_id: str = ""
    read: dict[str, str] = field(default_factory=dict)
    levels: dict[str, dict[str, float]] = field(default_factory=dict)


async def _reporter(session, crypto, n: int):
    from app.models.users import User
    from app.services.identity.service import IdentityService

    ident, _ = await IdentityService(session, crypto).add(
        "phone", f"+2165{n:07d}", source="benchmark"
    )
    user = User(phone_identifier_id=ident.id, role_code="user", nickname=f"bench{n}")
    session.add(user)
    await session.flush()
    await session.execute(
        update(User)
        .where(User.id == user.id)
        .values(created_at=datetime.now(UTC) - timedelta(days=120))
    )
    await session.refresh(user)
    return user


async def _evidence(session, s3, bucket: str, owner, kind: str, data: bytes) -> uuid.UUID:
    from app.models.claims import Evidence
    from app.services.evidence_processing import process_evidence

    ev_id = uuid.uuid4()
    key = f"raw/{owner.id}/{ev_id}"
    s3.put_object(Bucket=bucket, Key=key, Body=data, ContentType="image/jpeg")
    session.add(
        Evidence(
            id=ev_id,
            uploader_user_id=owner.id,
            kind_code=kind,
            storage_key=key,
            mime="image/jpeg",
            size_bytes=len(data),
            sha256=hashlib.sha256(data).digest(),
            status="uploaded",
            uploaded_at=datetime.now(UTC),
        )
    )
    await session.flush()
    status = await process_evidence(session, s3, bucket, ev_id)
    if status != "done":
        raise RuntimeError(f"evidence processing ended as {status}")
    return ev_id


async def run_case(session, redis, s3, bucket: str, crypto, case: Case, files: dict[str, bytes]):
    from app.models.claims import Claim, Evidence
    from app.services.ai import fasttrack
    from app.services.claims import ClaimsService

    started = time.perf_counter()
    reporter = await _reporter(session, crypto, case.reporter)
    ids = [await _evidence(session, s3, bucket, reporter, k, d) for k, d in files.items()]
    day = date.today() - timedelta(days=case.days_ago)
    title, story = claim_words(case, day)
    claim = await ClaimsService(session, redis, crypto).file_claim(
        reporter,
        title=title,
        type_code=CLAIM_TYPE,
        direction=None,
        target_type="profile",
        target_value=_url(STORES[case.store].handle),
        target_provider=None,
        platform=None,
        incident_date=day,
        amount=Decimal(case.claimed),
        text=story,
        evidence_ids=ids,
    )
    await session.flush()
    route = await fasttrack.analyze_claim(session, claim.id, crypto, wait=False)
    await session.commit()
    claim = await session.get_one(Claim, claim.id, populate_existing=True)
    ai = claim.ai_checks or {}
    checks = {c["code"]: c["passed"] for c in ai.get("checks", [])}
    details = {c["code"]: c.get("detail_code") for c in ai.get("checks", [])}
    files = list(await session.scalars(select(Evidence).where(Evidence.id.in_(ids))))
    texts = {ev.kind_code: (ev.ocr_text or "")[:400] for ev in files}
    levels = {
        ev.kind_code: {
            str(line["id"]): float(line["level"])
            for line in ((ev.extracted_fields or {}).get("forensics") or {}).get("lines") or []
        }
        for ev in files
    }
    return CaseResult(
        id=case.id,
        language=case.language,
        variant=case.variant,
        checks=checks,
        details=details,
        confidence=claim.ai_confidence,
        route=route,
        fast_tracked=claim.fast_tracked_at is not None,
        reasons=[str(r.get("code")) for r in ai.get("reason_codes") or []],
        seconds=round(time.perf_counter() - started, 2),
        claim_id=str(claim.id),
        read=texts,
        levels=levels,
    )


async def run_cases(session, redis, s3, bucket: str, cases: list[Case], log=print):
    from app.core.crypto import get_crypto
    from app.services.ai import registry

    registry.use_store(s3, bucket)
    crypto = get_crypto()
    sources: dict[str, dict[str, bytes]] = {}
    results: list[CaseResult] = []
    ordered = sorted(cases, key=lambda c: (c.variant != "genuine", c.reporter))
    for i, case in enumerate(ordered, 1):
        files = files_of(case, sources)
        if case.variant == "genuine":
            sources[case.id] = files
        result = await run_case(session, redis, s3, bucket, crypto, case, files)
        results.append(result)
        log(
            f"[{i:>2}/{len(ordered)}] {case.id:28} {result.route:22} "
            f"conf={result.confidence} {result.seconds}s"
        )
    return sorted(results, key=lambda r: [c.id for c in cases].index(r.id))


WHAT_IFS: dict[str, dict[str, Any]] = {
    "today's settings": {},
    "no blocking checks (the rule before this benchmark)": {"ai_fast_track_blocking_checks": []},
    "threshold 0.95, no blocking checks": {
        "ai_fast_track_threshold": 0.95,
        "ai_fast_track_blocking_checks": [],
    },
}


async def what_ifs(session, results: list[CaseResult]) -> dict[str, dict[str, int]]:
    from app.models.claims import Claim
    from app.models.system import Setting
    from app.services.ai import fasttrack
    from app.services.ai.checks import Check, ChecksResult

    variant = {uuid.UUID(r.claim_id): r.variant for r in results}
    claims = list(await session.scalars(select(Claim).where(Claim.id.in_(list(variant)))))
    out: dict[str, dict[str, int]] = {}
    for name, values in WHAT_IFS.items():
        tally = {"genuine": 0, "forged": 0}
        async with session.begin_nested() as nested:
            for key, value in values.items():
                await session.merge(Setting(key=key, value=value))
            await session.flush()
            for claim in claims:
                ai = claim.ai_checks
                result = ChecksResult(
                    [Check(**{k: v for k, v in c.items()}) for c in ai["checks"]],
                    ai.get("confidence"),
                    evidence_pending=0,
                )
                decision = await fasttrack.decide(session, claim, result)
                if decision.eligible:
                    tally["genuine" if variant[claim.id] == "genuine" else "forged"] += 1
            await nested.rollback()
        out[name] = tally
    return out


def confusion(cases: list[Case], results: list[CaseResult]) -> dict[str, dict[str, int]]:
    by_id = {c.id: c for c in cases}
    table: dict[str, dict[str, int]] = {}
    for check in CHECKS:
        row = defaultdict(int)
        for r in results:
            problem = not by_id[r.id].expected[check]
            got = r.checks.get(check)
            if got is None:
                row["problem_not_run" if problem else "clean_not_run"] += 1
            elif problem:
                row["tp" if got is False else "fn"] += 1
            else:
                row["fp" if got is False else "tn"] += 1
        table[check] = {
            k: row.get(k, 0) for k in ("tp", "fn", "fp", "tn", "problem_not_run", "clean_not_run")
        }
    return table


def rates(row: dict[str, int]) -> dict[str, float | None]:
    tp, fn, fp, tn = row["tp"], row["fn"], row["fp"], row["tn"]
    ran = tp + fn + fp + tn
    return {
        "precision": tp / (tp + fp) if tp + fp else None,
        "recall": tp / (tp + fn) if tp + fn else None,
        "clean_pass": tn / (tn + fp) if tn + fp else None,
        "accuracy": (tp + tn) / ran if ran else None,
    }


def by_language(
    cases: list[Case], results: list[CaseResult]
) -> dict[str, dict[str, tuple[int, int]]]:
    by_id = {c.id: c for c in cases}
    out: dict[str, dict[str, tuple[int, int]]] = {}
    for check in CHECKS:
        out[check] = {}
        for lang in LANGUAGES:
            rows = [r for r in results if r.language == lang and r.checks.get(check) is not None]
            right = sum(1 for r in rows if r.checks[check] == by_id[r.id].expected[check])
            out[check][lang] = (right, len(rows))
    return out


def routes(results: list[CaseResult]) -> dict[str, dict[str, int]]:
    out: dict[str, dict[str, int]] = {}
    for variant in VARIANTS:
        rows = [r for r in results if r.variant == variant]
        out[variant] = {
            "cases": len(rows),
            "fast_tracked": sum(1 for r in rows if r.route == "fast_tracked"),
            "published_unverified": sum(1 for r in rows if r.route == "published_unverified"),
            "left_for_moderator": sum(1 for r in rows if r.route == "checked"),
        }
    return out


ELA_FACTORS = (2.5, 2.0, 1.8, 1.5)


def ela_what_ifs(results: list[CaseResult]) -> list[dict[str, Any]]:
    from dataclasses import replace

    from app.services import forensics
    from app.services.ai.settings import DEFAULTS

    base = forensics.Params(
        status_bar_share=DEFAULTS["forensics_status_bar_share"],
        clock_tolerance_minutes=DEFAULTS["forensics_clock_tolerance_minutes"],
        day_words=tuple(DEFAULTS["forensics_day_words"]),
        ela_qualities=tuple(DEFAULTS["forensics_ela_qualities"]),
        ela_factor=DEFAULTS["forensics_ela_factor"],
        ela_min_level=DEFAULTS["forensics_ela_min_level"],
        ela_min_lines=DEFAULTS["forensics_ela_min_lines"],
        ela_heat_gain=DEFAULTS["forensics_ela_heat_gain"],
        screen_ratios=tuple(DEFAULTS["forensics_screen_ratios"]),
        ratio_tolerance=DEFAULTS["forensics_ratio_tolerance"],
        screenshot_kinds=tuple(DEFAULTS["forensics_screenshot_kinds"]),
    )
    rows = []
    for factor in ELA_FACTORS:
        p = replace(base, ela_factor=factor)
        row: dict[str, Any] = {"factor": factor, "today": factor == base.ela_factor}
        flagged = {
            r.id: any(forensics.ela_sign(lv, p) for lv in r.levels.values()) for r in results
        }
        for variant in [v for v in VARIANTS if v.startswith("edited")]:
            row[variant] = sum(flagged[r.id] for r in results if r.variant == variant)
        row["false_alarms"] = sum(
            flagged[r.id] for r in results if not r.variant.startswith("edited")
        )
        row["clean"] = sum(1 for r in results if not r.variant.startswith("edited"))
        rows.append(row)
    return rows


def fast_track_numbers(results: list[CaseResult]) -> dict[str, Any]:
    fast = [r for r in results if r.fast_tracked]
    genuine = [r for r in results if r.variant == "genuine"]
    forged = [r for r in results if r.variant != "genuine"]
    right = sum(1 for r in fast if r.variant == "genuine")
    return {
        "fast_tracked": len(fast),
        "genuine_fast_tracked": right,
        "genuine": len(genuine),
        "forged": len(forged),
        "forged_fast_tracked": sum(1 for r in forged if r.fast_tracked),
        "precision": right / len(fast) if fast else None,
        "forged_kept_from_public": sum(1 for r in forged if r.route == "checked"),
    }


def _pct(value: float | None) -> str:
    return "-" if value is None else f"{value * 100:.0f}%"


def markdown(cases: list[Case], results: list[CaseResult], meta: dict[str, Any], ifs: dict) -> str:
    lines: list[str] = [START, ""]
    lines += [
        f"*Run of {meta['date']}: {len(results)} cases, OCR engine `{meta['ocr']}`, "
        f"checks `{meta['checks']}`, external AI {meta['external']}, "
        f"{meta['seconds']:.0f} s in all ({meta['seconds'] / max(len(results), 1):.1f} s per case: "
        "drawing, the full evidence processing, filing, checks and the fast-track rule).*",
        "",
        "### Confusion per check",
        "",
        "A *problem* is what the case was built with (the wrong amount, another store, an edit, "
        "a reused file). **caught** = the check failed on a case with that problem, "
        "**missed** = it passed; **false alarm** = it failed on a case without that problem, "
        "**clean pass** = it passed. *not run* = the check could not run (it gives no opinion).",
        "",
        "| check | caught | missed | false alarm | clean pass | not run | precision | recall | "
        "clean cases passed |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ]
    table = confusion(cases, results)
    for check, row in table.items():
        r = rates(row)
        lines.append(
            f"| `{check}` | {row['tp']} | {row['fn']} | {row['fp']} | {row['tn']} | "
            f"{row['problem_not_run'] + row['clean_not_run']} | {_pct(r['precision'])} | "
            f"{_pct(r['recall'])} | {_pct(r['clean_pass'])} |"
        )
    lines += [
        "",
        "### Right answers per language",
        "",
        "Share of cases where the check gave the expected answer (cases where it ran).",
        "",
        "| check | Derja (Arabizi) | French | Arabic script |",
        "| --- | --- | --- | --- |",
    ]
    for check, langs in by_language(cases, results).items():
        cells = [f"{right}/{n}" if n else "-" for right, n in langs.values()]
        lines.append(f"| `{check}` | " + " | ".join(cells) + " |")
    ft = fast_track_numbers(results)
    lines += [
        "",
        "### Where each case went (fast-track rule)",
        "",
        "| case | cases | Revue finale (fast-tracked) | Non vérifié (published) | "
        "left for a moderator |",
        "| --- | --- | --- | --- | --- |",
    ]
    for variant, row in routes(results).items():
        lines.append(
            f"| {variant} | {row['cases']} | {row['fast_tracked']} | "
            f"{row['published_unverified']} | {row['left_for_moderator']} |"
        )
    lines += [
        "",
        f"**Fast-track precision: {_pct(ft['precision'])}** ({ft['genuine_fast_tracked']} of the "
        f"{ft['fast_tracked']} fast-tracked cases are genuine). "
        f"**{ft['forged_fast_tracked']} of the "
        f"{ft['forged']} forged cases reached Revue finale**; {ft['genuine_fast_tracked']} of the "
        f"{ft['genuine']} genuine cases did. {ft['forged_kept_from_public']} forged cases were "
        "kept for a moderator (not published at all).",
        "",
        "### The same cases under other settings (the fast-track rule run again, nothing saved)",
        "",
        "| settings | genuine fast-tracked | forged fast-tracked |",
        "| --- | --- | --- |",
    ]
    for name, tally in ifs.items():
        lines.append(f"| {name} | {tally['genuine']} | {tally['forged']} |")
    edits = [v for v in VARIANTS if v.startswith("edited")]
    lines += [
        "",
        '### The sign "line compressed differently" under other factors (nothing saved)',
        "",
        "The same error levels of every line read in the files, the rule run again with another "
        "`forensics_ela_factor` (a line is odd when its level is over the factor times the "
        "median of its file, and over `forensics_ela_min_level`).",
        "",
        "| factor | " + " | ".join(f"{v} caught" for v in edits) + " | false alarms |",
        "| --- | " + " | ".join("---" for _ in edits) + " | --- |",
    ]
    for row in ela_what_ifs(results):
        name = f"{row['factor']}" + (" (today)" if row["today"] else "")
        per = [f"{row[v]}/{sum(1 for r in results if r.variant == v)}" for v in edits]
        lines.append(
            f"| {name} | " + " | ".join(per) + f" | {row['false_alarms']}/{row['clean']} |"
        )
    lines += ["", END]
    return "\n".join(lines)


def write_doc(block: str) -> None:
    text = DOC.read_text(encoding="utf-8") if DOC.exists() else f"{START}\n{END}\n"
    head, _, rest = text.partition(START)
    _, _, tail = rest.partition(END)
    DOC.write_text(head + block + tail, encoding="utf-8")


def write_cases(cases: list[Case]) -> None:
    FOLDER.mkdir(parents=True, exist_ok=True)
    rows = [
        {
            "id": c.id,
            "language": c.language,
            "variant": c.variant,
            "store": STORES[c.store].handle,
            "claimed": c.claimed,
            "receipt_shows": c.edited_to or c.shown,
            "files_show_store": c.handle_shown,
            "reuses": c.source,
            "expected": c.expected,
        }
        for c in cases
    ]
    CASES_FILE.write_text(json.dumps(rows, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def _providers_set() -> bool:
    from app.core.config import get_settings

    s = get_settings()
    keys = (s.gemini_api_key, s.groq_api_key, s.openrouter_api_key)
    return any(k.get_secret_value() for k in keys)


async def _database(name: str):
    import asyncpg
    from alembic.config import Config
    from sqlalchemy.ext.asyncio import create_async_engine
    from sqlalchemy.pool import NullPool

    from alembic import command
    from app.core.config import get_settings

    s = get_settings()
    conn = await asyncpg.connect(
        host=s.postgres_host,
        port=s.postgres_port,
        user=s.postgres_user,
        password=s.postgres_password.get_secret_value(),
        database="postgres",
    )
    try:
        await conn.execute(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)')
        await conn.execute(f'CREATE DATABASE "{name}"')
    finally:
        await conn.close()
    url = s.database_url.set(database=name)
    cfg = Config(str(BACKEND / "alembic.ini"))
    cfg.attributes["database_url"] = url
    await asyncio.to_thread(command.upgrade, cfg, "head")
    return create_async_engine(url, poolclass=NullPool)


async def main(args) -> None:
    from sqlalchemy.ext.asyncio import AsyncSession

    from app.core.config import get_settings
    from app.redis_client import create_redis
    from app.services.ai.checks import CHECKS_VERSION

    cases = build_cases()
    if args.only:
        cases = [c for c in cases if any(part in c.id for part in args.only.split(","))]
    write_cases(build_cases())
    name = args.db or f"{get_settings().postgres_db}_bench"
    engine = await _database(name)
    redis = create_redis(db=args.redis_db)
    await redis.flushdb()
    s3 = MemoryStore()
    started = time.perf_counter()
    try:
        async with AsyncSession(engine, expire_on_commit=False) as session:
            results = await run_cases(session, redis, s3, "bench", cases)
            ifs = await what_ifs(session, results)
    finally:
        await redis.flushdb()
        await redis.aclose()
        await engine.dispose()
    meta = {
        "date": date.today().isoformat(),
        "ocr": get_settings().ocr_engine,
        "checks": CHECKS_VERSION,
        "external": "on" if _providers_set() else "off (no provider key)",
        "seconds": time.perf_counter() - started,
    }
    RESULTS_FILE.write_text(
        json.dumps(
            {"meta": meta, "what_ifs": ifs, "results": [asdict(r) for r in results]},
            ensure_ascii=False,
            indent=1,
        )
        + "\n",
        encoding="utf-8",
    )
    block = markdown(cases, results, meta, ifs)
    if not args.only:
        write_doc(block)
    print(block)


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    parser = argparse.ArgumentParser(prog="evidence_benchmark")
    parser.add_argument("--db", help="database to (re)create for the run (default <db>_bench)")
    parser.add_argument("--redis-db", type=int, default=13, help="Redis database (wiped)")
    parser.add_argument("--only", help="comma-separated parts of case ids (no doc written)")
    asyncio.run(main(parser.parse_args()))
