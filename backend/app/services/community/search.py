"""Search: posts (title + text), communities and directory stores.

Plain PostgreSQL, no extension: a full-text match with the 'simple' configuration
(prefix match on every word, any language) plus a substring match (catches Arabic,
Arabizi and partial words the tokenizer splits differently). Ranked by match strength,
then interactions / members / followers; keyset pages like the feed.

Lookup-only rule: people are never searchable. A phone number is not searched at all
(the answer says to use the phone lookup); a store link is answered with the matching
directory store, if any, and the hint to run a store lookup.
"""

import re
from dataclasses import dataclass, field
from typing import Any

from redis.asyncio import Redis
from sqlalchemy import ColumnElement, and_, case, func, literal_column, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.core.errors import ValidationFailedError
from app.core.rate_limit import hit
from app.models.community import Community, Post, StoreFollow
from app.models.identity import Profile
from app.models.users import User
from app.services.account_data.hides import not_hidden
from app.services.community.discovery import DiscoveryService, StoreCard, listed_store
from app.services.community.feed import SortKey, community_by_slug, keyset_page, visible_posts
from app.services.identity.normalize import NormalizationError, normalize_phone
from app.services.identity.profile_url import ParsedPhoneLink, parse_profile_url
from app.services.settings import get_setting

SEARCH_TYPES = ("posts", "communities", "stores")
MAX_TERMS = 8
MAX_TERM_CHARS = 40
MAX_QUERY_CHARS = 200
_WORD = re.compile(r"\w+")
_SIMPLE = literal_column("'simple'::regconfig")


def terms(q: str) -> list[str]:
    """Search words: letters/digits (any script), lowercase, at most MAX_TERMS."""
    words = [w.lower()[:MAX_TERM_CHARS] for w in _WORD.findall(q)]
    words = [w for w in words if any(ch.isalnum() for ch in w)]
    return list(dict.fromkeys(words))[:MAX_TERMS]


def tsquery_text(words: list[str]) -> str:
    """'word1:* & word2:*' — words are \\w only, so nothing else reaches the tsquery."""
    return " & ".join(f"{w}:*" for w in words)


def like(text: str) -> str:
    escaped = text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


def prefix_like(text: str) -> str:
    return like(text)[1:]


def lookup_hint(q: str) -> tuple[str | None, str | None]:
    """-> (hint, store handle). "lookup_phone" for a phone number or a WhatsApp link,
    "lookup_store" for a store link (with its handle when it has one)."""
    text = q.strip()
    letters = sum(ch.isalpha() for ch in text)
    digits = sum(ch.isdigit() for ch in text)
    if digits >= 8 and letters == 0:
        try:
            normalize_phone("".join(ch for ch in text if ch.isdigit() or ch == "+"))
            return "lookup_phone", None
        except NormalizationError:
            pass
    if " " not in text and ("/" in text or "." in text):
        try:
            parsed = parse_profile_url(text)
        except (NormalizationError, ValueError):
            return None, None
        if isinstance(parsed, ParsedPhoneLink):
            return "lookup_phone", None
        return "lookup_store", parsed.handle
    return None, None


@dataclass
class Section:
    items: list[Any] = field(default_factory=list)
    next_cursor: str | None = None


@dataclass
class SearchResult:
    query: str
    hint: str | None  # lookup_phone | lookup_store | None
    posts: Section | None = None  # items: Post
    communities: Section | None = None  # items: Community
    stores: Section | None = None  # items: StoreCard


class SearchService:
    def __init__(self, session: AsyncSession, redis: Redis, crypto: IdentifierCrypto):
        self.s = session
        self.redis = redis
        self.crypto = crypto

    async def search(
        self,
        viewer: User | None,
        q: str,
        *,
        type: str | None = None,
        community: str | None = None,
        cursor: str | None = None,
        limit: int | None = None,
        rate_key: str | None = None,
    ) -> SearchResult:
        """One section (type=posts|communities|stores, paginated) or a preview of all
        three (first results of each, each with its own next_cursor)."""
        if type is not None and type not in SEARCH_TYPES:
            raise ValidationFailedError(f"unknown search type: {type}", code="invalid_type")
        q = " ".join(q.split())[:MAX_QUERY_CHARS]
        min_chars = int(await get_setting(self.s, "search_min_chars"))
        if len(q) < min_chars:
            raise ValidationFailedError(
                f"type at least {min_chars} characters", code="query_too_short"
            )
        if rate_key:
            per_minute = int(await get_setting(self.s, "search_per_minute"))
            await hit(self.redis, f"search:{rate_key}", per_minute, 60)
        if cursor and type is None:
            raise ValidationFailedError("a cursor needs a type", code="invalid_cursor")
        if limit is None:
            limit = 20 if type else int(await get_setting(self.s, "search_preview_per_section"))

        hint, handle = lookup_hint(q)
        out = SearchResult(query=q, hint=hint)
        wanted = (type,) if type else SEARCH_TYPES
        if hint == "lookup_phone":  # never searched: numbers belong to the phone lookup
            for name in wanted:
                setattr(out, name, Section())
            return out
        if hint == "lookup_store":
            # A store link: only the directory store it points to (if listed).
            for name in wanted:
                setattr(out, name, Section())
            if "stores" in wanted and handle:
                out.stores = await self._stores(viewer, handle, None, limit, exact=True)
            return out

        words = terms(q)
        if "posts" in wanted:
            out.posts = await self._posts(q, words, community, cursor, limit, viewer)
        if "communities" in wanted:
            out.communities = await self._communities(q, words, cursor, limit)
        if "stores" in wanted:
            out.stores = await self._stores(viewer, q, cursor, limit)
        return out

    # ----- sections -----

    async def _posts(
        self,
        q: str,
        words: list[str],
        community: str | None,
        cursor: str | None,
        limit: int,
        viewer: User | None = None,
    ) -> Section:
        doc = func.to_tsvector(_SIMPLE, func.concat_ws(" ", Post.title, Post.body))
        title_hit = Post.title.ilike(like(q), escape="\\")
        body_hit = Post.body.ilike(like(q), escape="\\")
        matches: list[ColumnElement[bool]] = [title_hit, body_hit]
        rank: ColumnElement = case((title_hit, 1.0), else_=0.0) + case((body_hit, 0.3), else_=0.0)
        if words:
            tsq = func.to_tsquery(_SIMPLE, tsquery_text(words))
            matches.append(doc.op("@@")(tsq))
            rank = rank + func.ts_rank_cd(doc, tsq)
        rank = rank + 0.1 * func.ln(1.0 + func.greatest(Post.score, 0.0))
        stmt = visible_posts().where(or_(*matches), not_hidden(Post.author_user_id, viewer))
        scope = f"search:posts:{q.lower()}"
        if community:
            c = await community_by_slug(self.s, community)
            stmt = stmt.where(Post.community_id == c.id)
            scope += f":{c.slug}"
        keys = [SortKey(rank, True, "float"), SortKey(Post.id, True, "uuid")]
        posts, next_cursor = await keyset_page(
            self.s, stmt, keys, limit=limit, scope=scope, cursor=cursor
        )
        return Section(posts, next_cursor)

    async def _communities(
        self, q: str, words: list[str], cursor: str | None, limit: int
    ) -> Section:
        text = func.concat_ws(
            " ", Community.name, Community.slug, Community.description, Community.category
        )
        needed = words or [q.lower()]
        stmt = select(Community).where(
            Community.archived_at.is_(None),
            and_(*(text.ilike(like(w), escape="\\") for w in needed)),
        )
        rank = (
            case((Community.name.ilike(like(q), escape="\\"), 2.0), else_=0.0)
            + case((Community.name.ilike(prefix_like(q), escape="\\"), 1.0), else_=0.0)
            + 0.2 * func.ln(1.0 + Community.member_count)
        )
        keys = [SortKey(rank, True, "float"), SortKey(Community.id, True, "uuid")]
        rows, next_cursor = await keyset_page(
            self.s, stmt, keys, limit=limit, scope=f"search:communities:{q.lower()}", cursor=cursor
        )
        return Section(rows, next_cursor)

    async def _stores(
        self,
        viewer: User | None,
        q: str,
        cursor: str | None,
        limit: int,
        *,
        exact: bool = False,
    ) -> Section:
        """Directory stores (opt-in, verified) by handle or link. Never other profiles."""
        name = q.strip().lstrip("@").replace(" ", "")
        if not name:
            return Section()
        handle = func.coalesce(Profile.current_handle, "")
        if exact:
            match = func.lower(handle) == name.lower()
        else:
            match = or_(
                handle.ilike(like(name), escape="\\"), Profile.url.ilike(like(name), escape="\\")
            )
        followers = (
            select(func.count())
            .where(StoreFollow.profile_id == Profile.id)
            .correlate(Profile)
            .scalar_subquery()
        )
        rank = (
            case((func.lower(handle) == name.lower(), 3.0), else_=0.0)
            + case((handle.ilike(prefix_like(name), escape="\\"), 1.0), else_=0.0)
            + 0.2 * func.ln(1.0 + followers)
        )
        stmt = select(Profile).where(listed_store(), match)
        keys = [SortKey(rank, True, "float"), SortKey(Profile.id, True, "uuid")]
        scope = f"search:stores:{'=' if exact else ''}{name.lower()}"
        profiles, next_cursor = await keyset_page(
            self.s, stmt, keys, limit=limit, scope=scope, cursor=cursor
        )
        cards: list[StoreCard] = await DiscoveryService(
            self.s, self.redis, self.crypto
        ).store_cards(profiles, viewer)
        return Section(cards, next_cursor)
