import logging
import uuid

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.models.claims import Claim, ClaimEntry, Evidence
from app.models.identity import Identifier, IdentifierEdge, Profile
from app.models.users import User
from app.services.identity.normalize import NormalizationError
from app.services.identity.service import IdentityService, resolve
from app.services.ocr import reading_facts
from app.services.settings import get_setting

logger = logging.getLogger(__name__)

REASON = "found_in_evidence"
SOURCE = "evidence"
TARGET_TYPES = ("phone", "profile")

HANDLE_URLS = {
    "instagram": "https://www.instagram.com/{handle}/",
    "tiktok": "https://www.tiktok.com/@{handle}",
}


def candidates(
    ocr_text: str | None, fields: dict | None, handle_platform: str | None
) -> list[tuple[str, str]]:
    facts = reading_facts(ocr_text, fields)
    out: list[tuple[str, str]] = [("phone", p) for p in facts["phones"]]
    out += [("profile", link) for link in facts["links"]]
    template = HANDLE_URLS.get(handle_platform or "")
    if template:
        out += [("profile", template.format(handle=h.lstrip("@"))) for h in facts["handles"]]
    return list(dict.fromkeys(out))


async def propose_for_claim(
    session: AsyncSession,
    crypto: IdentifierCrypto,
    claim: Claim,
    files: list[Evidence] | None = None,
) -> int:
    try:
        async with session.begin_nested():
            return await _propose(session, crypto, claim, files)
    except Exception:
        logger.exception("evidence links of claim %s failed", claim.id)
        return 0


async def propose_for_evidence(
    session: AsyncSession, crypto: IdentifierCrypto, ev: Evidence
) -> int:
    if ev.entry_id is None or ev.processing_status != "done":
        return 0
    claim = await session.scalar(
        select(Claim)
        .join(ClaimEntry, ClaimEntry.claim_id == Claim.id)
        .where(ClaimEntry.id == ev.entry_id)
    )
    if claim is None:
        return 0
    return await propose_for_claim(session, crypto, claim, [ev])


async def _claim_files(session: AsyncSession, claim: Claim) -> list[Evidence]:
    return list(
        await session.scalars(
            select(Evidence)
            .join(ClaimEntry, ClaimEntry.id == Evidence.entry_id)
            .where(ClaimEntry.claim_id == claim.id)
            .order_by(Evidence.created_at)
        )
    )


async def _propose(
    session: AsyncSession, crypto: IdentifierCrypto, claim: Claim, files: list[Evidence] | None
) -> int:
    if not await get_setting(session, "identity_evidence_links_enabled"):
        return 0
    target = await session.get(Identifier, claim.target_identifier_id)
    if target is None or target.type_code not in TARGET_TYPES:
        return 0
    all_files = await _claim_files(session, claim)
    pool = files if files is not None else all_files
    mine = [
        f
        for f in pool
        if f.uploader_user_id == claim.claimant_user_id and f.processing_status == "done"
    ]
    if not mine:
        return 0
    limit = int(await get_setting(session, "identity_evidence_links_per_claim"))
    used = await _used(session, [f.id for f in all_files] or [f.id for f in mine])
    if used >= limit:
        return 0

    identity = IdentityService(session, crypto)
    target_cluster = await identity.cluster_id_of(target.id)
    claimant = await session.get(User, claim.claimant_user_id)
    own_cluster = (
        await identity.cluster_id_of(claimant.phone_identifier_id)
        if claimant is not None and claimant.phone_identifier_id
        else None
    )
    platform = await session.scalar(
        select(Profile.platform_code).where(Profile.identifier_id == target.id)
    )
    handle_platforms = set(await get_setting(session, "identity_evidence_handle_platforms") or [])
    handle_platform = platform if platform in handle_platforms else None

    added = 0
    for f in mine:
        for type_code, raw in candidates(f.ocr_text, f.extracted_fields, handle_platform):
            if used + added >= limit:
                return added
            try:
                resolve(type_code, raw)
            except NormalizationError:
                continue
            known = await identity.find(type_code, raw)
            if known is not None:
                if known.id == target.id:
                    continue
                cluster = await identity.cluster_id_of(known.id)
                if cluster == target_cluster or (
                    own_cluster is not None and cluster == own_cluster
                ):
                    continue
                if await _ever_linked(session, target.id, known.id):
                    continue
            try:
                ident, _ = await identity.add(type_code, raw, source=SOURCE)
            except NormalizationError:
                continue
            if ident.id == target.id or await _ever_linked(session, target.id, ident.id):
                continue
            await identity.add_edge(
                target.id, ident.id, REASON, source_type=SOURCE, source_id=str(f.id)
            )
            added += 1
    return added


async def _used(session: AsyncSession, file_ids: list[uuid.UUID]) -> int:
    if not file_ids:
        return 0
    return int(
        await session.scalar(
            select(func.count())
            .select_from(IdentifierEdge)
            .where(
                IdentifierEdge.reason_code == REASON,
                IdentifierEdge.source_type == SOURCE,
                IdentifierEdge.source_id.in_([str(i) for i in file_ids]),
            )
        )
        or 0
    )


async def _ever_linked(session: AsyncSession, a: uuid.UUID, b: uuid.UUID) -> bool:
    x, y = sorted((a, b))
    return (
        await session.scalar(
            select(IdentifierEdge.id)
            .where(
                IdentifierEdge.identifier_a_id == x,
                IdentifierEdge.identifier_b_id == y,
                or_(IdentifierEdge.reason_code == REASON, IdentifierEdge.status == "active"),
            )
            .limit(1)
        )
        is not None
    )
