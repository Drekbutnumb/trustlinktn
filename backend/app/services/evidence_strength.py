"""Evidence strength levels (project-context "Evidence strength levels"), set on each claimant
file from the automatic checks:

1. self-submitted: a file nothing confirms yet;
2. consistent: the checks read the claim's own facts in the file (the reported number, store,
   wallet or company, or the claim's amount), and the file shows no edit sign and was not used
   in another reporter's claim;
3. externally verifiable: the file shows a TrustLinkTN receipt number issued by the reported
   store (the receipt registry, `/r/<number>`), or the server made the file itself (an order's
   record: never lowered here).

A recording filmed in the app (the recorder, `services/proofs/recorder.py`: a capture session
with the server's start and end time, its sha256 kept) is at least level 2 while nothing makes it
suspect: no edit sign, not reused, and the video is no longer than the server's window (a longer
video was filmed before the session opened).

One rule for every store (decided 2026-10-16): a store with a page elsewhere and a store born on
TrustLinkTN reach the same levels the same way (an order-book receipt and a Marché receipt count
the same; a screenshot of either is read by the same checks). The trust score takes the claim's
best level (`trust_score._strength`). Levels follow the latest checks, so a file can go down
when a later check finds it reused; the caller commits.
"""

import re
import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.claims import Claim, ClaimEntry, Evidence
from app.models.commerce import Order
from app.models.identity import Identifier, IdentifierLink, Profile
from app.models.proofs import CaptureSession
from app.services import video_evidence
from app.services.ai.checks import ChecksResult
from app.services.ocr import reading_text
from app.services.proofs.rules import fits_window
from app.services.settings import get_setting

SELF_SUBMITTED, CONSISTENT, VERIFIABLE = 1, 2, 3

# The receipt numbers of `receipts.new_receipt_number` (R-YYYYMM-XXXXXX, no 0/O/1/I/L).
RECEIPT_RE = re.compile(r"\bR-\d{6}-[A-HJKMNP-Z2-9]{6}\b")

# Checks whose passing files carry the claim's own facts / whose failing files are suspect.
_FACT_CHECKS = ("target_in_evidence", "amount_in_evidence")
_SUSPECT_CHECKS = ("no_edit_signs", "evidence_not_reused")


def _ids(result: ChecksResult, code: str, passed: bool) -> set[str]:
    check = result.get(code)
    return set(check.evidence_ids) if check and check.passed is passed else set()


async def _store_profiles(session: AsyncSession, claim: Claim) -> set[uuid.UUID]:
    """The reported store's profiles: the target's own, and the other stores of the same
    identity cluster (the same seller's other pages or its store born here)."""
    target = await session.get(Identifier, claim.target_identifier_id)
    if target is None or target.type_code != "profile":
        return set()
    own = set(await session.scalars(select(Profile.id).where(Profile.identifier_id == target.id)))
    cluster = await session.scalar(
        select(IdentifierLink.cluster_id).where(
            IdentifierLink.identifier_id == target.id, IdentifierLink.removed_at.is_(None)
        )
    )
    if cluster is None:
        return own
    linked = select(IdentifierLink.identifier_id).where(
        IdentifierLink.cluster_id == cluster, IdentifierLink.removed_at.is_(None)
    )
    return own | set(
        await session.scalars(select(Profile.id).where(Profile.identifier_id.in_(linked)))
    )


async def _receipts_of(
    session: AsyncSession, profiles: set[uuid.UUID], numbers: set[str]
) -> set[str]:
    if not profiles or not numbers:
        return set()
    return set(
        await session.scalars(
            select(Order.receipt_number).where(
                Order.receipt_number.in_(numbers), Order.store_profile_id.in_(profiles)
            )
        )
    )


async def _live_recordings(session: AsyncSession, files: list[Evidence]) -> set[uuid.UUID]:
    """The files among `files` recorded in the app whose video fits the server's window (or
    whose length is not read yet)."""
    recorded = {ev.id: ev for ev in files if ev.captured_in_app}
    if not recorded:
        return set()
    grace = int(await get_setting(session, "proof_recording_grace_seconds"))
    out: set[uuid.UUID] = set()
    for cs in await session.scalars(
        select(CaptureSession).where(
            CaptureSession.evidence_id.in_(list(recorded)),
            CaptureSession.completed_at.is_not(None),
        )
    ):
        ev = recorded[cs.evidence_id]
        seen = video_evidence.summary(ev) or {}
        stopped = cs.stopped_at or cs.started_at
        if fits_window(seen.get("duration_seconds"), cs.started_at, stopped, grace) is not False:
            out.add(ev.id)
    return out


async def apply_strength_levels(
    session: AsyncSession, claim: Claim, result: ChecksResult
) -> dict[uuid.UUID, int]:
    """Set each claimant file's level from `result` (the checks just run on `claim`).
    Returns {evidence id: level} for the files looked at."""
    files = list(
        await session.scalars(
            select(Evidence)
            .join(ClaimEntry, ClaimEntry.id == Evidence.entry_id)
            .where(
                ClaimEntry.claim_id == claim.id,
                ClaimEntry.role == "claimant",
                Evidence.status == "uploaded",
            )
        )
    )
    facts = set().union(*(_ids(result, c, True) for c in _FACT_CHECKS))
    suspect = set().union(*(_ids(result, c, False) for c in _SUSPECT_CHECKS))
    read = {
        ev.id: RECEIPT_RE.findall(reading_text(ev.ocr_text, ev.extracted_fields) or "")
        for ev in files
    }
    known = await _receipts_of(
        session, await _store_profiles(session, claim), {n for ns in read.values() for n in ns}
    )
    live = await _live_recordings(session, files)
    levels: dict[uuid.UUID, int] = {}
    for ev in files:
        if ev.captured_in_app and ev.strength_level == VERIFIABLE:
            levels[ev.id] = VERIFIABLE  # made by the server (an order's record): stays
            continue
        key = str(ev.id)
        if key in suspect:
            level = SELF_SUBMITTED
        elif any(n in known for n in read[ev.id]):
            level = VERIFIABLE
        elif key in facts:
            level = CONSISTENT
        else:
            level = SELF_SUBMITTED
        if ev.id in live and key not in suspect:
            level = max(level, CONSISTENT)  # recorded live, with the server's time
        ev.strength_level = level
        levels[ev.id] = level
    await session.flush()
    return levels
