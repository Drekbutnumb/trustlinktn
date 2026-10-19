import difflib
import json
import uuid
from collections.abc import Iterable
from dataclasses import dataclass
from functools import cache
from pathlib import Path

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.identity import IdentifierEdge, IdentifierLink, Profile
from app.models.impact import LookalikeCheck
from app.models.ownership import OwnershipPeriod
from app.models.stores import StoreDetails
from app.services.native_store import name_key
from app.services.settings import get_setting

SAME_PAGE_REASONS = ("same_account", "link_resolved")
SOURCES = ("lookup", "card")


@dataclass(frozen=True)
class Rules:
    similarity_min: float
    contains_min: int
    key_min: int
    suffixes: tuple[str, ...]
    prefixes: tuple[str, ...]


@dataclass(frozen=True)
class VerifiedPage:
    profile_id: uuid.UUID
    identifier_id: uuid.UUID
    owner_id: uuid.UUID
    platform: str
    handle: str | None
    url: str
    name: str | None
    slug: str | None
    verification_kind: str


@dataclass(frozen=True)
class LookalikeMatch:
    page: VerifiedPage
    score: float


async def rules_of(session: AsyncSession) -> Rules:
    def words(raw) -> tuple[str, ...]:
        folded = {name_key(str(w)) for w in raw or []}
        return tuple(sorted((w for w in folded if w), key=len, reverse=True))

    return Rules(
        similarity_min=float(await get_setting(session, "lookalike_similarity_min")),
        contains_min=int(await get_setting(session, "lookalike_contains_min")),
        key_min=int(await get_setting(session, "lookalike_key_min_length")),
        suffixes=words(await get_setting(session, "lookalike_strip_suffixes")),
        prefixes=words(await get_setting(session, "lookalike_strip_prefixes")),
    )


@cache
def _glyphs() -> tuple[dict[int, str], tuple[tuple[str, str], ...]]:
    raw = json.loads(Path(__file__).with_name("homoglyphs.json").read_text(encoding="utf-8"))
    return str.maketrans(raw["single"]), tuple(raw["multi"].items())


def _without_digits(text: str) -> str:
    end = len(text)
    while end and text[end - 1].isdigit():
        end -= 1
    return text[:end] if end else text


def _folded(text: str) -> str:
    table, multi = _glyphs()
    text = text.translate(table)
    for seen, means in multi:
        text = text.replace(seen, means)
    return text


def page_key(text: str, rules: Rules) -> str:
    key = _without_digits(name_key(text))
    changed = True
    while changed:
        changed = False
        for suffix in rules.suffixes:
            rest = key[: -len(suffix)]
            if key.endswith(suffix) and len(_folded(_without_digits(rest))) >= rules.key_min:
                key, changed = _without_digits(rest), True
                break
        for prefix in rules.prefixes:
            rest = key[len(prefix) :]
            if key.startswith(prefix) and len(_folded(rest)) >= rules.key_min:
                key, changed = rest, True
                break
    return _folded(key)


def closeness(a: str, b: str, rules: Rules) -> float | None:
    if len(a) < rules.key_min or len(b) < rules.key_min:
        return None
    if a == b:
        return 1.0
    ratio = difflib.SequenceMatcher(None, a, b, autojunk=False).ratio()
    if ratio >= rules.similarity_min:
        return ratio
    short, long = sorted((a, b), key=len)
    if len(short) >= rules.contains_min and short in long:
        return rules.similarity_min
    return None


async def verified_pages(session: AsyncSession) -> list[VerifiedPage]:
    rows = await session.execute(
        select(
            Profile,
            OwnershipPeriod.user_id,
            OwnershipPeriod.verification_kind,
            StoreDetails.name,
            StoreDetails.slug,
        )
        .join(OwnershipPeriod, OwnershipPeriod.profile_id == Profile.id)
        .outerjoin(StoreDetails, StoreDetails.profile_id == Profile.id)
        .where(OwnershipPeriod.ended_at.is_(None), OwnershipPeriod.valid_until > func.now())
        .order_by(Profile.id, OwnershipPeriod.started_at)
    )
    pages: dict[uuid.UUID, VerifiedPage] = {}
    for profile, owner_id, kind, name, slug in rows:
        pages.setdefault(
            profile.id,
            VerifiedPage(
                profile_id=profile.id,
                identifier_id=profile.identifier_id,
                owner_id=owner_id,
                platform=profile.platform_code,
                handle=profile.current_handle,
                url=profile.url,
                name=name,
                slug=slug,
                verification_kind=kind,
            ),
        )
    return list(pages.values())


async def linked_identifiers(session: AsyncSession, start: Iterable[uuid.UUID]) -> set[uuid.UUID]:
    seen = set(start)
    todo = set(seen)
    while todo:
        rows = await session.execute(
            select(IdentifierEdge.identifier_a_id, IdentifierEdge.identifier_b_id).where(
                IdentifierEdge.reason_code.in_(SAME_PAGE_REASONS),
                IdentifierEdge.status == "active",
                or_(
                    IdentifierEdge.identifier_a_id.in_(todo),
                    IdentifierEdge.identifier_b_id.in_(todo),
                ),
            )
        )
        todo = {i for pair in rows for i in pair} - seen
        seen |= todo
    return seen


async def _clusters(session: AsyncSession, ids: set[uuid.UUID]) -> dict[uuid.UUID, uuid.UUID]:
    if not ids:
        return {}
    rows = await session.execute(
        select(IdentifierLink.identifier_id, IdentifierLink.cluster_id).where(
            IdentifierLink.identifier_id.in_(ids), IdentifierLink.removed_at.is_(None)
        )
    )
    return {ident: cluster for ident, cluster in rows}


async def find_lookalikes(
    session: AsyncSession,
    texts: Iterable[str | None],
    *,
    identifier_id: uuid.UUID | None = None,
    among: Iterable[VerifiedPage] | None = None,
) -> list[LookalikeMatch]:
    rules = await rules_of(session)
    keys = {page_key(t, rules) for t in texts if t}
    keys = {k for k in keys if len(k) >= rules.key_min}
    if not keys:
        return []
    pages = list(among) if among is not None else await verified_pages(session)
    if not pages:
        return []
    linked: set[uuid.UUID] = set()
    clusters: dict[uuid.UUID, uuid.UUID] = {}
    if identifier_id is not None:
        if any(p.identifier_id == identifier_id for p in pages):
            return []
        linked = await linked_identifiers(session, [identifier_id])
        clusters = await _clusters(session, {identifier_id} | {p.identifier_id for p in pages})
    own_cluster = clusters.get(identifier_id) if identifier_id else None
    best: dict[uuid.UUID, LookalikeMatch] = {}
    for page in pages:
        if page.identifier_id in linked:
            continue
        if own_cluster is not None and clusters.get(page.identifier_id) == own_cluster:
            continue
        targets = {page_key(x, rules) for x in (page.handle, page.name) if x}
        score = max(
            (closeness(a, b, rules) or 0.0 for a in keys for b in targets),
            default=0.0,
        )
        if not score:
            continue
        kept = best.get(page.owner_id)
        if kept is None or score > kept.score:
            best[page.owner_id] = LookalikeMatch(page, score)
    shown = max(int(await get_setting(session, "lookalike_shown_max")), 0)
    ordered = sorted(
        best.values(), key=lambda m: (-m.score, m.page.handle or m.page.name or m.page.url)
    )
    return ordered[:shown]


async def record_checks(
    session: AsyncSession,
    matches: Iterable[LookalikeMatch],
    *,
    page_hmac: bytes,
    page_profile_id: uuid.UUID | None,
    source: str,
) -> int:
    if source not in SOURCES:
        raise ValueError(f"unknown lookalike source: {source}")
    added = 0
    for match in matches:
        session.add(
            LookalikeCheck(
                verified_profile_id=match.page.profile_id,
                page_hmac=page_hmac,
                page_profile_id=page_profile_id,
                source=source,
            )
        )
        added += 1
    if added:
        await session.flush()
    return added
