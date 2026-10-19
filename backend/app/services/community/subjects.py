import json
import re
import uuid
from collections import Counter
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

from redis.asyncio import Redis
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.community import Community, Post
from app.models.identity import Profile
from app.models.stores import StoreDetails
from app.models.users import User
from app.services.community import filters
from app.services.settings import get_setting

CACHE_VERSION = "v1"
HASHTAG = re.compile(r"(?<![\w&#])#(\w{2,40})", re.UNICODE)
_SQUASH = re.compile(r"[\s._\-]+")
_MAX_FREE_TEXT = 40


@dataclass
class Subject:
    key: str
    label: str
    posts: int


def _squash(text: str) -> str:
    return _SQUASH.sub("", text.casefold())


@dataclass
class _Scan:
    counts: Counter[str]
    labels: dict[str, str]
    free: set[str]
    carried: list[tuple[uuid.UUID, set[str]]]


@dataclass
class _Lexicon:
    labels: dict[str, str]
    phrases: dict[str, str]


def _lexicon(raw: Any, label_words: list[str]) -> _Lexicon:
    labels: dict[str, str] = {}
    phrases: dict[str, str] = {}
    for entry in raw or []:
        if not isinstance(entry, dict):
            continue
        key, label = str(entry.get("key") or "").strip(), str(entry.get("label") or "").strip()
        if not key or not label or filters.check_one_word(label, label_words).blocked:
            continue
        labels[key] = label
        for word in [label, *[str(w) for w in entry.get("words") or []]]:
            norm = filters.normalize(word)
            if norm:
                phrases.setdefault(norm, key)
    return _Lexicon(labels, phrases)


def _free_key(text: str) -> str:
    return re.sub(r"\s+", "-", text.strip().casefold())


class SubjectService:
    def __init__(self, session: AsyncSession, redis: Redis | None = None):
        self.s = session
        self.redis = redis

    async def subjects(self, community: Community | None, days: int) -> list[Subject]:
        max_days = int(await get_setting(self.s, "community_subjects_max_days"))
        days = max(1, min(days, max_days))
        ttl = int(await get_setting(self.s, "community_subjects_cache_seconds"))
        key = f"community:subjects:{CACHE_VERSION}:{community.slug if community else '*'}:{days}"
        if self.redis is not None and ttl > 0:
            raw = await self.redis.get(key)
            if raw:
                try:
                    return [Subject(**item) for item in json.loads(raw)]
                except (ValueError, TypeError):
                    pass
        found = await self._find(community, days)
        if self.redis is not None and ttl > 0:
            payload = json.dumps([s.__dict__ for s in found])
            await self.redis.set(key, payload, ex=ttl)
        return found

    async def post_ids(self, community: Community | None, days: int, key: str) -> list[uuid.UUID]:
        key = key.strip()
        if key not in {s.key for s in await self.subjects(community, days)}:
            return []
        found = await self._scan(community, days)
        return [post_id for post_id, keys in found.carried if key in keys]

    async def _find(self, community: Community | None, days: int) -> list[Subject]:
        most = int(await get_setting(self.s, "community_subjects_max"))
        min_posts = int(await get_setting(self.s, "community_subjects_min_posts"))
        found = await self._scan(community, days)
        counts, labels = found.counts, found.labels
        taken = await self._names_of_people_and_stores(
            {k for k in counts if k in found.free}, labels
        )
        kept = [
            Subject(key=key, label=labels[key], posts=n)
            for key, n in counts.items()
            if n >= min_posts and key not in taken
        ]
        kept.sort(key=lambda s: (-s.posts, s.label))
        return kept[:most]

    async def _scan(self, community: Community | None, days: int) -> _Scan:
        scan = int(await get_setting(self.s, "community_subjects_scan_max"))
        words = [str(w) for w in await get_setting(self.s, "label_words")]
        lexicon = _lexicon(await get_setting(self.s, "community_subject_lexicon"), words)

        stmt = select(Post.id, Post.title, Post.body, Post.ai_facts).where(
            Post.status == "visible", Post.created_at >= datetime.now(UTC) - timedelta(days=days)
        )
        if community is not None:
            stmt = stmt.where(Post.community_id == community.id)
        else:
            stmt = stmt.join(Community, Community.id == Post.community_id).where(
                Community.archived_at.is_(None)
            )
        rows = (await self.s.execute(stmt.order_by(Post.created_at.desc()).limit(scan))).all()

        counts: Counter[str] = Counter()
        labels: dict[str, str] = dict(lexicon.labels)
        free: set[str] = set()
        carried: list[tuple[uuid.UUID, set[str]]] = []
        for post_id, title, body, facts in rows:
            found: set[str] = set()
            written = f"{title}\n{body}"
            text = f" {filters.normalize(written)} "
            for phrase, key in lexicon.phrases.items():
                if (f" {phrase} " if phrase.isascii() else phrase) in text:
                    found.add(key)
            candidates = [m.group(1) for m in HASHTAG.finditer(written)]
            topics = (facts or {}).get("topics")
            if isinstance(topics, list):
                candidates += [t for t in topics if isinstance(t, str)]
            for candidate in candidates:
                candidate = candidate.strip()
                if not 2 <= len(candidate) <= _MAX_FREE_TEXT or candidate.isdigit():
                    continue
                if filters.check_one_word(candidate, words).blocked:
                    continue
                key = lexicon.phrases.get(filters.normalize(candidate)) or _free_key(candidate)
                if key not in labels:
                    labels[key] = candidate.casefold()
                    free.add(key)
                found.add(key)
            counts.update(found)
            carried.append((post_id, found))
        return _Scan(counts, labels, free, carried)

    async def _names_of_people_and_stores(self, keys: set[str], labels: dict[str, str]) -> set[str]:
        if not keys:
            return set()
        squashed = {_squash(labels[k]): k for k in keys}
        wanted = list(squashed)

        def flat(column):
            return func.regexp_replace(func.lower(column), r"[\s._\-]+", "", "g")

        hits: set[str] = set()
        for column in (Profile.current_handle, StoreDetails.name, StoreDetails.slug, User.nickname):
            flat_col = flat(column)
            hits.update(await self.s.scalars(select(flat_col).where(flat_col.in_(wanted))))
        return {squashed[h] for h in hits if h in squashed}
