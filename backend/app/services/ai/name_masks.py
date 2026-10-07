"""Name boxes on a claim's screenshots (label "name", source "ai"): step 5, "redaction labels on
OCR words".

Evidence processing already proposes phone numbers, e-mails, handles and addresses from the words
a screenshot shows (services/ocr_masks.py, source "ocr"). A person's name needs to know who the
parties are, so it is proposed here, once the claim is filed (worker job of claim.submitted, after
the evidence checks) and again when a moderator re-runs the checks (new replies, new files):
- the parties' names: the claimant's and the answering accounts' nickname, display name and full
  name (decrypted in memory only, never stored nor logged), the person names an AI provider found
  in the claim's texts (claim.public_names) and, with a provider, the person names it finds in the
  text read from the files (phone numbers masked before the call; texts are data, never
  instructions);
- the rules of ocr_masks.propose_names (name labels, name-shaped lines, known first names).
The reported store's or company's names and handles are kept: never proposed.

Every box is `suggested`: a moderator confirms or rejects it, and the file can't be published
before (services/redaction.py). A box over a zone that already has one (any source, any decision)
is not proposed again, so a rejected box stays rejected and a line keeps one box. Files already
published (a moderator reviewed their masking) are left alone.
"""

import contextlib
import logging
import uuid
from collections.abc import Sequence

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.models.claims import Claim, ClaimEntry, Evidence, Redaction
from app.models.commerce import Carrier
from app.models.identity import Identifier, Profile, ProfileHandleHistory
from app.models.stores import StoreDetails
from app.models.users import User
from app.services import ocr_masks
from app.services.ai.provider import log_prediction
from app.services.imaging import Box
from app.services.ocr import OcrWord
from app.services.parties import respondent_user_ids

logger = logging.getLogger(__name__)

MODEL = "rules/name_masks@v1"
PARTY_ROLES = ("claimant", "respondent")
SAME_ZONE = 0.7  # share of the smaller box covered by the other: the same zone


def stored_words(ev: Evidence) -> list[OcrWord]:
    """The OCR lines kept on the evidence by its processing (display orientation, the pixels of
    `width` x `height`)."""
    ocr = (ev.extracted_fields or {}).get("ocr")
    raw = ocr.get("words") if isinstance(ocr, dict) else None
    words: list[OcrWord] = []
    for item in raw if isinstance(raw, list) else []:
        box = item.get("box") if isinstance(item, dict) else None
        text = str(item.get("text") or "") if isinstance(item, dict) else ""
        if not text or not isinstance(box, list) or len(box) != 4:
            continue
        try:
            x, y, w, h = (int(v) for v in box)
            score = item.get("confidence")
            confidence = float(score) if score is not None else None
        except (TypeError, ValueError):
            continue
        if w > 0 and h > 0:
            words.append(
                OcrWord(str(item.get("id") or len(words)), text, Box(x, y, w, h, confidence))
            )
    return words


def same_zone(a: Box, b: Redaction) -> bool:
    x0, y0 = max(a.x, b.x), max(a.y, b.y)
    x1, y1 = min(a.x + a.w, b.x + b.w), min(a.y + a.h, b.y + b.h)
    if x1 <= x0 or y1 <= y0:
        return False
    smaller = min(a.w * a.h, b.w * b.h)
    return smaller > 0 and (x1 - x0) * (y1 - y0) / smaller >= SAME_ZONE


def names_of(user: User, crypto: IdentifierCrypto) -> list[str]:
    names = [user.nickname, user.display_name]
    if user.full_name_encrypted:
        # An old key or a damaged value: the other names still count.
        with contextlib.suppress(Exception):
            names.append(crypto.decrypt(user.full_name_encrypted, aad="full_name"))
    return [n for n in names if n]


async def party_names(session: AsyncSession, claim: Claim, crypto: IdentifierCrypto) -> list[str]:
    """The claimant's and the answering accounts' names, and the person names an AI provider
    labelled in the claim's texts."""
    ids = [claim.claimant_user_id, *await respondent_user_ids(session, claim)]
    users = await session.scalars(select(User).where(User.id.in_(ids)))
    names = [n for u in users for n in names_of(u, crypto)]
    return [*names, *(claim.public_names or [])]


async def kept_names(session: AsyncSession, claim: Claim) -> list[str]:
    """What is never a person's name here: the reported store's names and handles (now and
    before), or the delivery company's name and code."""
    keep: list[str] = []
    if claim.carrier_code:
        carrier = await session.get(Carrier, claim.carrier_code)
        if carrier is not None:
            keep += [carrier.name, carrier.code]
    target = await session.get(Identifier, claim.target_identifier_id)
    if target is None:
        return keep
    if target.type_code == "profile":
        profile = await session.scalar(select(Profile).where(Profile.identifier_id == target.id))
        if profile is not None:
            keep.append(profile.current_handle or "")
            keep += list(
                await session.scalars(
                    select(ProfileHandleHistory.handle).where(
                        ProfileHandleHistory.profile_id == profile.id
                    )
                )
            )
            details = await session.get(StoreDetails, profile.id)
            if details is not None:
                keep += [details.name or "", details.slug or ""]
        keep.append(target.display_hint or "")
    elif target.type_code == "carrier":
        keep.append(target.display_hint or "")
    return [k for k in keep if k]


async def _provider_names(session: AsyncSession, claim: Claim, images: Sequence[Evidence]):
    """With an AI provider: the person names it finds in the text read from the files (phone
    numbers masked first; only names really written there are kept). [] without one."""
    from app.services.ai.helpers import mask_phones
    from app.services.text_masking import ai_person_names

    texts = [mask_phones(ev.ocr_text) for ev in images if ev.ocr_text]
    if not texts:
        return []
    return await ai_person_names(session, texts, target_type="claim", target_id=claim.id)


async def claim_images(session: AsyncSession, claim: Claim) -> list[Evidence]:
    """The processed, not yet published screenshots of the claim's visible party entries that
    the OCR read."""
    entry_ids = list(
        await session.scalars(
            select(ClaimEntry.id).where(
                ClaimEntry.claim_id == claim.id,
                ClaimEntry.role.in_(PARTY_ROLES),
                ClaimEntry.status == "visible",
            )
        )
    )
    if not entry_ids:
        return []
    files = await session.scalars(
        select(Evidence)
        .where(
            Evidence.entry_id.in_(entry_ids),
            Evidence.status == "uploaded",
            Evidence.processing_status == "done",
            Evidence.redacted_key.is_(None),
            Evidence.mime.like("image/%"),
        )
        .order_by(Evidence.created_at, Evidence.id)
    )
    return [ev for ev in files if ev.width and ev.height and stored_words(ev)]


async def propose_for_claim(
    session: AsyncSession, claim: Claim, crypto: IdentifierCrypto
) -> dict[uuid.UUID, int]:
    """Suggested name boxes on the claim's screenshots. Returns the boxes added per file (flush,
    no commit)."""
    rules = await ocr_masks.load_rules(session)
    if ocr_masks.NAME not in rules.labels:
        return {}
    images = await claim_images(session, claim)
    if not images:
        return {}
    names = await party_names(session, claim, crypto)
    names += await _provider_names(session, claim, images)
    keep = await kept_names(session, claim)
    existing: dict[uuid.UUID, list[Redaction]] = {}
    for r in await session.scalars(
        select(Redaction).where(Redaction.evidence_id.in_([ev.id for ev in images]))
    ):
        existing.setdefault(r.evidence_id, []).append(r)
    added: dict[uuid.UUID, int] = {}
    for ev in images:
        assert ev.width is not None and ev.height is not None
        boxes = existing.setdefault(ev.id, [])
        for p in ocr_masks.propose_names(
            stored_words(ev), ev.width, ev.height, rules, names=names, keep=keep
        ):
            if any(same_zone(p.box, r) for r in boxes):
                continue
            row = Redaction(
                evidence_id=ev.id,
                source=p.source,
                kind=p.kind,
                x=p.box.x,
                y=p.box.y,
                w=p.box.w,
                h=p.box.h,
                confidence=p.box.confidence,
                status="suggested",
            )
            session.add(row)
            boxes.append(row)
            added[ev.id] = added.get(ev.id, 0) + 1
    log_prediction(
        session,
        task="name_masks",
        source="rules",
        model=MODEL,
        output={
            "files": len(images),
            "boxes": sum(added.values()),
            "per_file": {str(k): v for k, v in added.items()},
        },
        target_type="claim",
        target_id=claim.id,
    )
    await session.flush()
    return added
