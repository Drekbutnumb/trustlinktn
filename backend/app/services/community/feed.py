"""Community feed: tabs, filters, "for you" personalization, not interested, explain.

Every tab lists visible posts of live (not archived) communities, with keyset
pagination that stays stable while new posts arrive or scores move: the cursor carries
the sort values of the last item, the scope (tab + period + filters) and the window the
first page used (period start, "fresh" cutoff, affinity snapshot).

- latest: newest first.
- hot: posts.hot_score (interactions + time decay, kept by the community core).
- top / most_discussed: most interactions / most comments within a period.
- unanswered: questions without a visible comment: the last N days oldest first (they
  waited longest), then older ones newest first.
- following: posts from the communities and stores you follow, newest first.
- shared ("Litiges partagés"): the posts that share a public dispute, newest first.
- for_you: hot boosted by your affinity to the post's community and store, learned from
  what you follow, post, comment, react to, read and hide. Personalization off
  (users.preferences.personalization = false) or signed out: plain hot.

Posts a signed-in user marked "not interested" never show in their feed tabs.
Affinity only sorts talk: it never touches trust tiers, store facts or ratings.
"""

import base64
import binascii
import hashlib
import json
import math
import secrets
import uuid
from collections import defaultdict
from dataclasses import asdict, dataclass, field
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any

from redis.asyncio import Redis
from sqlalchemy import (
    DateTime,
    Select,
    Uuid,
    and_,
    case,
    cast,
    exists,
    func,
    literal,
    null,
    or_,
    select,
    union_all,
)
from sqlalchemy.dialects.postgresql import distinct_on
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.sql.elements import ColumnElement

from app.core.errors import AppError, NotFoundError, ValidationFailedError
from app.models.ai import AiFeedback
from app.models.claims import Claim
from app.models.community import (
    Comment,
    Community,
    CommunityFollow,
    Media,
    Post,
    PostView,
    Reaction,
    StoreFollow,
)
from app.models.identity import Profile
from app.models.ownership import OwnershipPeriod
from app.models.users import User
from app.services.account_data.hides import not_hidden
from app.services.community.present import keyset_after, order_clauses
from app.services.community.shared_disputes import SHARED_KIND
from app.services.community.subjects import SubjectService
from app.services.public_disputes import listed_sql
from app.services.settings import get_setting

TABS = (
    "for_you",
    "hot",
    "latest",
    "top",
    "most_discussed",
    "unanswered",
    "following",
    "shared",
)
PERIODS: dict[str, timedelta | None] = {
    "day": timedelta(days=1),
    "week": timedelta(days=7),
    "month": timedelta(days=30),
    "all": None,
}
MAX_LIMIT = 50

# ai_feedback signals (the latest of the two wins, so "undo" keeps the history).
NOT_INTERESTED = "not_interested"
NOT_INTERESTED_UNDO = "not_interested_undo"

# Floor of a negative affinity: a post is pushed down, never multiplied by <= 0.
MIN_AFFINITY = -0.9
_EPOCH = datetime(1970, 1, 1, tzinfo=UTC)
_SNAPSHOT_TTL = 1800  # seconds an affinity snapshot keeps "for you" pages stable
_EXPIRED = "this page link expired, reload the list"


class AuthRequiredError(AppError):
    status_code = 401
    code = "auth_required"


class InvalidCursorError(ValidationFailedError):
    code = "invalid_cursor"


# ---------- keyset pagination (reusable by any list) ----------


@dataclass(frozen=True)
class SortKey:
    expr: ColumnElement
    desc: bool
    kind: str  # dt | float | int | uuid | str


def _order(keys: list[SortKey]) -> list[tuple[ColumnElement, bool]]:
    return [(k.expr, k.desc) for k in keys]


def _pin_keys() -> list[SortKey]:
    """Pinned posts first (the one pinned last on top), then everything else in the tab's
    own order (an unpinned post carries the epoch, so these two keys tie for all of them)."""
    epoch = literal(_EPOCH, DateTime(timezone=True))
    return [
        SortKey(case((Post.pinned_at.is_not(None), 0), else_=1), False, "int"),
        SortKey(func.coalesce(Post.pinned_at, epoch), True, "dt"),
    ]


def _enc(value: Any) -> Any:
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, uuid.UUID):
        return str(value)
    if isinstance(value, Decimal):
        return str(value)
    return value


def _dec(value: Any, kind: str) -> Any:
    if kind == "dt":
        out = datetime.fromisoformat(value)
        if out.tzinfo is None:
            raise ValueError("naive datetime")
        return out
    if kind == "uuid":
        return uuid.UUID(value)
    if kind == "str":
        if not isinstance(value, str):
            raise ValueError("not a string")
        return value
    if isinstance(value, bool) or not isinstance(value, int | float):
        raise ValueError("not a number")
    if kind == "int":
        if not isinstance(value, int):
            raise ValueError("not an int")
        return value
    if kind == "float":
        return float(value)
    raise ValueError(kind)


def encode_cursor(scope: str, values: list[Any], **extra: Any) -> str:
    """Opaque cursor: the scope (tab + filters), the last row's sort values and extras."""
    body = {"k": scope, "v": [_enc(v) for v in values]}
    body.update({k: _enc(v) for k, v in extra.items() if v is not None})
    raw = json.dumps(body, separators=(",", ":")).encode()
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def parse_cursor(raw: str, scope: str) -> dict[str, Any]:
    """The cursor body; a cursor from another list, tab or filter set is refused."""
    try:
        body = json.loads(base64.urlsafe_b64decode(raw + "=" * (-len(raw) % 4)))
    except (ValueError, TypeError, binascii.Error, UnicodeDecodeError) as exc:
        raise InvalidCursorError(_EXPIRED) from exc
    if not isinstance(body, dict) or body.get("k") != scope or not isinstance(body.get("v"), list):
        raise InvalidCursorError(_EXPIRED)
    return body


def cursor_values(body: dict[str, Any], kinds: list[str]) -> list[Any]:
    values = body["v"]
    if len(values) != len(kinds):
        raise InvalidCursorError(_EXPIRED)
    try:
        return [_dec(v, k) for v, k in zip(values, kinds, strict=True)]
    except (ValueError, TypeError) as exc:
        raise InvalidCursorError(_EXPIRED) from exc


def cursor_datetime(body: dict[str, Any] | None, name: str) -> datetime | None:
    if body is None or body.get(name) is None:
        return None
    try:
        return _dec(body[name], "dt")
    except (ValueError, TypeError) as exc:
        raise InvalidCursorError(_EXPIRED) from exc


async def keyset_page(
    session: AsyncSession,
    stmt: Select,
    keys: list[SortKey],
    *,
    limit: int,
    scope: str,
    cursor: str | dict[str, Any] | None,
    extra: dict[str, Any] | None = None,
) -> tuple[list[Any], str | None]:
    """Run `stmt` (one entity) ordered by `keys`, after `cursor`: -> (rows, next cursor).
    `extra` rides along in the cursor (e.g. a window start) so the next pages match.
    One query; fetches limit + 1 rows to know whether there is a next page."""
    limit = max(1, min(limit, MAX_LIMIT))
    if cursor:
        body = cursor if isinstance(cursor, dict) else parse_cursor(cursor, scope)
        stmt = stmt.where(keyset_after(_order(keys), cursor_values(body, [k.kind for k in keys])))
    stmt = (
        stmt.add_columns(*(k.expr for k in keys))
        .order_by(*order_clauses(_order(keys)))
        .limit(limit + 1)
    )
    rows = (await session.execute(stmt)).all()
    more = len(rows) > limit
    rows = rows[:limit]
    next_cursor = None
    if more and rows:
        values = list(rows[-1][1 : 1 + len(keys)])
        next_cursor = encode_cursor(scope, values, **(extra or {}))
    return [r[0] for r in rows], next_cursor


# ---------- shared query pieces ----------


def visible_posts(*, include_archived: bool = False) -> Select:
    """Visible posts of live communities (the base of every list). include_archived:
    also archived communities (read-only; only the community's own list shows them)."""
    stmt = (
        select(Post)
        .join(Community, Community.id == Post.community_id)
        .where(
            Post.status == "visible",
            # A post that shares a dispute leaves every list when the dispute is no longer
            # public (pulled back, dismissed): the card it carries is gone.
            or_(
                Post.shared_claim_id.is_(None),
                exists(select(Claim.id).where(Claim.id == Post.shared_claim_id, listed_sql())),
            ),
        )
    )
    if not include_archived:
        stmt = stmt.where(Community.archived_at.is_(None))
    return stmt


def verified_store_ids() -> Select:
    """Profiles with a currently valid ownership (the "owner verified" badge)."""
    return select(OwnershipPeriod.profile_id).where(
        OwnershipPeriod.ended_at.is_(None), OwnershipPeriod.valid_until > func.now()
    )


async def is_verified_store(session: AsyncSession, profile_id: uuid.UUID) -> bool:
    found = await session.scalar(
        verified_store_ids().where(OwnershipPeriod.profile_id == profile_id).limit(1)
    )
    return found is not None


def hidden_post_ids(user_id: uuid.UUID) -> Select:
    """Posts the user marked "not interested" (and didn't undo)."""
    latest = (
        select(AiFeedback.target_id, AiFeedback.signal)
        .where(
            AiFeedback.user_id == user_id,
            AiFeedback.target_type == "post",
            AiFeedback.target_id.is_not(None),  # NOT IN (... NULL) would hide everything
            AiFeedback.signal.in_((NOT_INTERESTED, NOT_INTERESTED_UNDO)),
        )
        .ext(distinct_on(AiFeedback.target_id))
        .order_by(AiFeedback.target_id, AiFeedback.created_at.desc(), AiFeedback.id.desc())
        .subquery()
    )
    return select(latest.c.target_id).where(latest.c.signal == NOT_INTERESTED)


def has_ready_media() -> ColumnElement:
    return exists(select(Media.id).where(Media.post_id == Post.id, Media.status == "ready"))


def has_visible_comment() -> ColumnElement:
    return exists(select(Comment.id).where(Comment.post_id == Post.id, Comment.status == "visible"))


def personalization_on(user: User | None) -> bool:
    return user is not None and (user.preferences or {}).get("personalization", True) is not False


async def community_by_slug(
    session: AsyncSession, slug: str, *, include_archived: bool = False
) -> Community:
    community = await session.scalar(
        select(Community).where(Community.slug == slug.strip().lower())
    )
    if community is None or (community.archived_at is not None and not include_archived):
        raise NotFoundError("community not found", code="community_not_found")
    return community


async def visible_post(session: AsyncSession, post_id: uuid.UUID) -> Post:
    post = await session.scalar(visible_posts().where(Post.id == post_id))
    if post is None:
        raise NotFoundError("post not found", code="post_not_found")
    return post


# ---------- affinity ("learns from you") ----------


@dataclass
class Affinity:
    """How much a user cares about each community / store, in [MIN_AFFINITY, cap]."""

    communities: dict[uuid.UUID, float] = field(default_factory=dict)
    stores: dict[uuid.UUID, float] = field(default_factory=dict)
    # Raw signal counts for explanations: {("c"|"s", id): {"view": 4, "follow_community": 1}}
    signals: dict[tuple[str, uuid.UUID], dict[str, int]] = field(default_factory=dict)

    def of(self, community_id: uuid.UUID, store_id: uuid.UUID | None, cap: float) -> float:
        value = self.communities.get(community_id, 0.0)
        if store_id is not None:
            value += self.stores.get(store_id, 0.0)
        return max(MIN_AFFINITY, min(cap, value))

    def dump(self) -> str:
        return json.dumps(
            {
                "c": {str(k): v for k, v in self.communities.items()},
                "s": {str(k): v for k, v in self.stores.items()},
            }
        )

    @classmethod
    def load(cls, raw: str | bytes) -> "Affinity":
        body = json.loads(raw)
        return cls(
            communities={uuid.UUID(k): float(v) for k, v in body["c"].items()},
            stores={uuid.UUID(k): float(v) for k, v in body["s"].items()},
        )


def saturate(raw: float, scale: float, cap: float) -> float:
    """Signals add up with diminishing returns: 0 -> 0, many -> cap (or the floor)."""
    if raw >= 0:
        return cap * (1 - math.exp(-raw / scale))
    return MIN_AFFINITY * (1 - math.exp(raw / scale))


async def compute_affinity(session: AsyncSession, user: User) -> Affinity:
    """One query: what the user follows, posted, commented, reacted to, read and hid
    recently, per community and per store (store posts). Weights are settings."""
    weights: dict[str, float] = await get_setting(session, "feed_affinity_weights")
    days = int(await get_setting(session, "feed_affinity_days"))
    scale = float(await get_setting(session, "feed_affinity_scale"))
    cap = float(await get_setting(session, "feed_affinity_cap"))
    max_items = int(await get_setting(session, "feed_affinity_max_items"))
    since = datetime.now(UTC) - timedelta(days=days)

    def no_uuid() -> ColumnElement:
        return cast(null(), Uuid)

    def per_post(src: str, stmt: Select, *, with_store: bool = True) -> Select:
        store = Post.store_profile_id if with_store else no_uuid()
        groups = (Post.community_id, Post.store_profile_id) if with_store else (Post.community_id,)
        return stmt.add_columns(
            literal(src).label("src"),
            Post.community_id.label("c"),
            store.label("s"),
            func.count().label("n"),
        ).group_by(*groups)

    hidden = hidden_post_ids(user.id).subquery()
    parts = [
        select(
            literal("follow_community").label("src"),
            CommunityFollow.community_id.label("c"),
            no_uuid().label("s"),
            literal(1).label("n"),
        ).where(CommunityFollow.user_id == user.id),
        select(
            literal("follow_store").label("src"),
            no_uuid().label("c"),
            StoreFollow.profile_id.label("s"),
            literal(1).label("n"),
        ).where(StoreFollow.user_id == user.id),
        # Own posts: interest in the community (never boosts one's own store).
        per_post(
            "post",
            select()
            .select_from(Post)
            .where(Post.author_user_id == user.id, Post.created_at >= since),
            with_store=False,
        ),
        per_post(
            "comment",
            select()
            .select_from(Comment)
            .join(Post, Post.id == Comment.post_id)
            .where(Comment.author_user_id == user.id, Comment.created_at >= since),
        ),
        per_post(
            "reaction",
            select()
            .select_from(Reaction)
            .join(Post, and_(Reaction.target_type == "post", Reaction.target_id == Post.id))
            .where(Reaction.user_id == user.id, Reaction.created_at >= since),
        ),
        per_post(
            "reaction",
            select()
            .select_from(Reaction)
            .join(
                Comment, and_(Reaction.target_type == "comment", Reaction.target_id == Comment.id)
            )
            .join(Post, Post.id == Comment.post_id)
            .where(Reaction.user_id == user.id, Reaction.created_at >= since),
        ),
        per_post(
            "view",
            select()
            .select_from(PostView)
            .join(Post, Post.id == PostView.post_id)
            .where(PostView.user_id == user.id, PostView.created_at >= since),
        ),
        per_post(
            NOT_INTERESTED, select().select_from(Post).join(hidden, hidden.c.target_id == Post.id)
        ),
    ]
    rows = (await session.execute(union_all(*parts))).all()

    raw_c: dict[uuid.UUID, float] = defaultdict(float)
    raw_s: dict[uuid.UUID, float] = defaultdict(float)
    signals: dict[tuple[str, uuid.UUID], dict[str, int]] = defaultdict(lambda: defaultdict(int))
    for src, community_id, store_id, n in rows:
        w = float(weights.get(src, 0)) * n
        if community_id is not None:
            raw_c[community_id] += w
            signals[("c", community_id)][src] += n
        if store_id is not None:
            raw_s[store_id] += w
            signals[("s", store_id)][src] += n

    def strongest(raw: dict[uuid.UUID, float]) -> dict[uuid.UUID, float]:
        values = {k: round(saturate(v, scale, cap), 4) for k, v in raw.items()}
        ranked = sorted(
            ((k, v) for k, v in values.items() if v != 0), key=lambda kv: (-abs(kv[1]), str(kv[0]))
        )
        return dict(ranked[:max_items])

    return Affinity(
        communities=strongest(raw_c),
        stores=strongest(raw_s),
        signals={k: dict(v) for k, v in signals.items()},
    )


def affinity_expr(aff: Affinity, cap: float) -> ColumnElement:
    """SQL value of Affinity.of() for the current post row."""
    parts: list[ColumnElement] = []
    if aff.communities:
        parts.append(case(aff.communities, value=Post.community_id, else_=literal(0.0)))
    if aff.stores:
        parts.append(case(aff.stores, value=Post.store_profile_id, else_=literal(0.0)))
    if not parts:
        return literal(0.0)
    total = parts[0] if len(parts) == 1 else parts[0] + parts[1]
    return func.least(func.greatest(total, MIN_AFFINITY), cap)


def personal_rank(aff: ColumnElement) -> ColumnElement:
    """hot x (1 + affinity). hot_score is log2-scaled (ranking: log2(1 + score) + age
    term), so multiplying the interest by (1 + a) adds log2(1 + a) to the hot score."""
    return Post.hot_score + func.ln(1.0 + aff) / math.log(2)


# ---------- explanations ----------


@dataclass
class Reason:
    code: str  # stable, for the UI to translate
    message: str  # English default
    params: dict[str, Any] = field(default_factory=dict)


_ACTIVITY = ("post", "comment", "reaction", "view")


def _activity_reasons(
    aff: Affinity,
    community: Community,
    store: Profile | None,
    c_params: dict[str, Any],
    s_params: dict[str, Any],
) -> list[Reason]:
    """What the viewer's own activity says about this post's community / store."""
    out = []
    c_sig = aff.signals.get(("c", community.id), {})
    c_aff = aff.communities.get(community.id, 0.0)
    if c_aff > 0 and any(c_sig.get(a) for a in _ACTIVITY):
        out.append(
            Reason(
                "interest_community",
                f"You often read and join in on posts in {community.name}.",
                {**c_params, **{a: c_sig.get(a, 0) for a in _ACTIVITY}},
            )
        )
    if c_aff < 0:
        out.append(
            Reason(
                "less_from_community",
                f"You hid posts from {community.name}: they show lower in your feed.",
                c_params,
            )
        )
    if store is not None:
        s_sig = aff.signals.get(("s", store.id), {})
        if aff.stores.get(store.id, 0.0) > 0 and any(s_sig.get(a) for a in _ACTIVITY):
            name = f"@{store.current_handle}" if store.current_handle else "this store"
            out.append(
                Reason(
                    "interest_store",
                    f"You read and reacted to posts from {name}.",
                    {**s_params, **{a: s_sig.get(a, 0) for a in _ACTIVITY}},
                )
            )
    return out


# ---------- the service ----------


@dataclass(frozen=True)
class FeedFilters:
    community: str | None = None  # slug
    kind: str | None = None  # post kind code (discussion, question, store_post...)
    platform: str | None = None  # the store's platform: store posts + posts mentioning it
    verified_only: bool = False  # posted by a currently verified store
    min_price: Decimal | None = None
    max_price: Decimal | None = None
    has_media: bool | None = None
    language: str | None = None
    subject: str | None = None  # a subject of the week (D2): only the posts that carry it

    def fingerprint(self) -> str:
        raw = json.dumps(asdict(self), default=str, sort_keys=True)
        return hashlib.sha256(raw.encode()).hexdigest()[:12]


@dataclass
class FeedPage:
    posts: list[Post]
    next_cursor: str | None
    tab: str  # the tab actually served ("for_you" falls back to "hot")
    personalized: bool  # ranked with the viewer's affinity


class FeedService:
    def __init__(self, session: AsyncSession, redis: Redis | None = None):
        self.s = session
        self.redis = redis

    async def feed(
        self,
        viewer: User | None,
        tab: str = "hot",
        *,
        period: str | None = None,
        filters: FeedFilters | None = None,
        cursor: str | None = None,
        limit: int = 20,
    ) -> FeedPage:
        if tab not in TABS:
            raise ValidationFailedError(f"unknown tab: {tab}", code="invalid_tab")
        filters = filters or FeedFilters()
        if tab == "following" and viewer is None:
            raise AuthRequiredError("sign in to see the communities and stores you follow")
        served = tab
        if tab == "for_you" and not personalization_on(viewer):
            served = "hot"
        if served in ("top", "most_discussed"):
            period = period or await get_setting(self.s, "feed_top_default_period")
            if period not in PERIODS:
                raise ValidationFailedError(f"unknown period: {period}", code="invalid_period")
        else:
            period = None
        scope = f"feed:{served}:{period or '-'}:{filters.fingerprint()}"
        body = parse_cursor(cursor, scope) if cursor else None

        stmt = await self._filtered(viewer, filters)
        extra: dict[str, Any] = {}
        now = datetime.now(UTC)
        if served in ("latest", "following", "shared"):
            keys = [SortKey(Post.created_at, True, "dt"), SortKey(Post.id, True, "uuid")]
            if served == "following":
                stmt = stmt.where(self._followed(viewer.id))
            elif served == "shared":
                stmt = stmt.where(Post.kind == SHARED_KIND)
        elif served == "hot":
            keys = [SortKey(Post.hot_score, True, "float"), SortKey(Post.id, True, "uuid")]
        elif served in ("top", "most_discussed"):
            keys = (
                [SortKey(Post.score, True, "float"), SortKey(Post.id, True, "uuid")]
                if served == "top"
                else [
                    SortKey(Post.comment_count, True, "int"),
                    SortKey(Post.score, True, "float"),
                    SortKey(Post.id, True, "uuid"),
                ]
            )
            span = PERIODS[period]
            if span is not None:
                since = cursor_datetime(body, "since") or now - span
                in_window = Post.created_at >= since
                if filters.community:  # a pinned post stays on top whatever its age
                    in_window = or_(in_window, Post.pinned_at.is_not(None))
                stmt = stmt.where(in_window)
                extra["since"] = since
        elif served == "unanswered":
            days = int(await get_setting(self.s, "feed_unanswered_fresh_days"))
            cutoff = cursor_datetime(body, "cutoff") or now - timedelta(days=days)
            extra["cutoff"] = cutoff
            fresh = Post.created_at >= cutoff
            epoch = literal(_EPOCH, DateTime(timezone=True))
            keys = [
                SortKey(case((fresh, 0), else_=1), False, "int"),
                SortKey(case((fresh, Post.created_at), else_=epoch), False, "dt"),
                SortKey(case((fresh, epoch), else_=Post.created_at), True, "dt"),
                SortKey(Post.id, False, "uuid"),
            ]
            stmt = stmt.where(Post.kind == "question", ~has_visible_comment())
        else:  # for_you
            cap = float(await get_setting(self.s, "feed_affinity_cap"))
            aff, snap = await self._snapshot(viewer, body)
            extra["snap"] = snap
            keys = [
                SortKey(personal_rank(affinity_expr(aff, cap)), True, "float"),
                SortKey(Post.id, True, "uuid"),
            ]

        if filters.community:
            # One community's own feed: what its animateur pinned comes first, on every tab.
            keys = [*_pin_keys(), *keys]
        posts, next_cursor = await keyset_page(
            self.s, stmt, keys, limit=limit, scope=scope, cursor=body, extra=extra
        )
        return FeedPage(
            posts=posts, next_cursor=next_cursor, tab=served, personalized=served == "for_you"
        )

    # ----- not interested -----

    async def set_not_interested(self, user: User, post_id: uuid.UUID, hidden: bool) -> bool:
        """Hide a post from the user's feeds (or undo it). Stored as an ai_feedback
        signal the feed learns from; history kept (undo is a new row). Idempotent."""
        post = await visible_post(self.s, post_id)
        currently = await self._hidden(user.id, post.id)
        if currently != hidden:
            self.s.add(
                AiFeedback(
                    user_id=user.id,
                    signal=NOT_INTERESTED if hidden else NOT_INTERESTED_UNDO,
                    target_type="post",
                    target_id=post.id,
                    detail={
                        "community_id": str(post.community_id),
                        "store_profile_id": str(post.store_profile_id)
                        if post.store_profile_id
                        else None,
                        "kind": post.kind,
                    },
                )
            )
            await self.s.flush()
        return hidden

    async def _hidden(self, user_id: uuid.UUID, post_id: uuid.UUID) -> bool:
        sub = hidden_post_ids(user_id).subquery()
        found = await self.s.scalar(select(sub.c.target_id).where(sub.c.target_id == post_id))
        return found is not None

    # ----- why this post -----

    async def explain(self, viewer: User | None, post_id: uuid.UUID) -> tuple[Post, list[Reason]]:
        """Why this post shows in your feed: facts about your follows and activity and
        about the post (popular, new, unanswered). Never about the people in it."""
        post = await visible_post(self.s, post_id)
        community = await self.s.get_one(Community, post.community_id)
        store = await self.s.get(Profile, post.store_profile_id) if post.store_profile_id else None
        c_params = {"community": community.name, "slug": community.slug}
        s_params = (
            {"platform": store.platform_code, "handle": store.current_handle, "url": store.url}
            if store
            else {}
        )
        store_name = f"@{store.current_handle}" if store and store.current_handle else "this store"
        reasons: list[Reason] = []
        now = datetime.now(UTC)

        if viewer is not None:
            if await self._hidden(viewer.id, post.id):
                reasons.append(
                    Reason(
                        "not_interested",
                        "You marked this post as not interested: it no longer shows in your feed.",
                    )
                )
            if post.author_user_id == viewer.id:
                reasons.append(Reason("your_post", "You posted this."))
            if await self.s.scalar(
                select(CommunityFollow.id).where(
                    CommunityFollow.user_id == viewer.id,
                    CommunityFollow.community_id == community.id,
                )
            ):
                reasons.append(
                    Reason("follow_community", f"You follow {community.name}.", c_params)
                )
            if store and await self.s.scalar(
                select(StoreFollow.id).where(
                    StoreFollow.user_id == viewer.id, StoreFollow.profile_id == store.id
                )
            ):
                reasons.append(Reason("follow_store", f"You follow {store_name}.", s_params))
            if personalization_on(viewer):
                aff = await compute_affinity(self.s, viewer)
                reasons += _activity_reasons(aff, community, store, c_params, s_params)
            else:
                reasons.append(
                    Reason(
                        "personalization_off",
                        "Personalization is off: your feed is sorted by popularity, not by your "
                        "activity.",
                    )
                )

        popular_rank = int(await get_setting(self.s, "feed_popular_rank"))
        if post.score > 0 and post.created_at >= now - timedelta(days=7):
            above = await self.s.scalar(
                select(func.count())
                .select_from(Post)
                .where(
                    Post.community_id == community.id,
                    Post.status == "visible",
                    Post.created_at >= now - timedelta(days=7),
                    Post.hot_score > post.hot_score,
                )
            )
            if (above or 0) < popular_rank:
                reasons.append(
                    Reason("popular_in_community", f"Popular in {community.name}.", c_params)
                )
        if post.created_at >= now - timedelta(hours=24):
            reasons.append(Reason("new_in_community", f"New in {community.name}.", c_params))
        if post.kind == "question" and not await self.s.scalar(
            select(has_visible_comment()).select_from(Post).where(Post.id == post.id)
        ):
            reasons.append(
                Reason("unanswered_question", "A question still waiting for answers.", c_params)
            )
        if store and await is_verified_store(self.s, store.id):
            reasons.append(Reason("verified_store_post", "Posted by a verified store.", s_params))
        if not reasons:
            reasons.append(Reason("trending", "Popular on TrustLinkTN right now."))
        return post, reasons

    # ----- pieces -----

    async def _filtered(self, viewer: User | None, f: FeedFilters) -> Select:
        stmt = visible_posts()
        community = None
        if f.community:
            # An archived community stays readable: its own list still shows its posts
            # (the other tabs and lists leave them out).
            community = await community_by_slug(self.s, f.community, include_archived=True)
            stmt = visible_posts(include_archived=True).where(Post.community_id == community.id)
        if f.subject:
            # The posts of the week that carry the subject the home lists (found the same way).
            days = int(await get_setting(self.s, "community_subject_feed_days"))
            ids = await SubjectService(self.s, self.redis).post_ids(community, days, f.subject)
            stmt = stmt.where(Post.id.in_(ids))
        if viewer is not None:
            stmt = stmt.where(Post.id.not_in(hidden_post_ids(viewer.id)))
            # What an account she hides wrote is not shown (ACC-7).
            stmt = stmt.where(not_hidden(Post.author_user_id, viewer))
        if f.kind:
            stmt = stmt.where(Post.kind == f.kind)
        if f.platform:
            stmt = stmt.where(
                or_(
                    Post.store_profile_id.in_(
                        select(Profile.id).where(Profile.platform_code == f.platform)
                    ),
                    Post.mentions.contains([{"platform": f.platform}]),
                )
            )
        if f.verified_only:
            stmt = stmt.where(Post.store_profile_id.in_(verified_store_ids()))
        if f.min_price is not None:
            stmt = stmt.where(Post.price >= f.min_price)
        if f.max_price is not None:
            stmt = stmt.where(Post.price <= f.max_price)
        if f.has_media is True:
            stmt = stmt.where(has_ready_media())
        elif f.has_media is False:
            stmt = stmt.where(~has_ready_media())
        if f.language:
            stmt = stmt.where(Post.language == f.language)
        return stmt

    @staticmethod
    def _followed(user_id: uuid.UUID) -> ColumnElement:
        return or_(
            Post.community_id.in_(
                select(CommunityFollow.community_id).where(CommunityFollow.user_id == user_id)
            ),
            Post.store_profile_id.in_(
                select(StoreFollow.profile_id).where(StoreFollow.user_id == user_id)
            ),
        )

    async def _snapshot(self, viewer: User, body: dict[str, Any] | None) -> tuple[Affinity, str]:
        """The viewer's affinity, frozen for the pages of one "for you" session (Redis,
        keyed by user) so reading a post doesn't reshuffle the next page."""
        snap = body.get("snap") if body else None
        if not (isinstance(snap, str) and snap.isalnum() and len(snap) <= 32):
            snap = None
        if snap and self.redis is not None:
            raw = await self.redis.get(f"feed:aff:{viewer.id}:{snap}")
            if raw:
                try:
                    return Affinity.load(raw), snap
                except (ValueError, KeyError, TypeError, AttributeError):
                    pass
        aff = await compute_affinity(self.s, viewer)
        snap = snap or secrets.token_hex(8)
        if self.redis is not None:
            await self.redis.set(f"feed:aff:{viewer.id}:{snap}", aff.dump(), ex=_SNAPSHOT_TTL)
        return aff, snap
