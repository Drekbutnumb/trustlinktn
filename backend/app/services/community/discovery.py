"""Discovery: community and store suggestions, the verified-store directory, store
social pages and store follows.

Stores are public entities; people are not. Only stores whose owner opted in (an active
trust card of the current verified owner) are listed in the directory or suggested.
Reported people, buyers and delivery agents are never listed, suggested or ranked, and
claims never rank anything: a store card shows the same facts as a store lookup (tier,
buyer-confirmed orders, ratings), whatever they are.
"""

import math
import uuid
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any

from redis.asyncio import Redis
from sqlalchemy import ColumnElement, Select, and_, func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.core.crypto import IdentifierCrypto
from app.core.errors import NotFoundError, ValidationFailedError
from app.core.rate_limit import hit
from app.models.commerce import Order, StoreRating, TrustCard
from app.models.community import Community, CommunityFollow, Post, StoreFollow
from app.models.identity import IdentifierLink, Profile
from app.models.ownership import OwnershipPeriod
from app.models.stores import StoreDetails
from app.models.users import User
from app.services.account_data.hides import not_hidden
from app.services.commerce_facts import StoreCommerce
from app.services.community.feed import (
    Reason,
    SortKey,
    community_by_slug,
    compute_affinity,
    keyset_page,
    personalization_on,
    visible_posts,
)
from app.services.image_match import PhotoFacts, photo_facts
from app.services.lookup import LookupService, SideFacts, StoreFacts
from app.services.my_store import NATIVE_PLATFORM
from app.services.ratings import RatingService, RatingSummary
from app.services.reviews.shape import CRITERIA, mark_sql
from app.services.settings import get_setting
from app.services.trust_cards import card_url

MAX_SUGGESTIONS = 20
DIRECTORY_SORTS = ("name", "followers", "active")
_TOP_COMMUNITIES = 3  # per store card: where it posts most
_EPOCH = datetime(1970, 1, 1, tzinfo=UTC)


# ---------- shared query pieces ----------


def listed_store() -> ColumnElement[bool]:
    """In the directory (opt-in): an active trust card of the store's current verified
    owner, whose account is active. Revoking the card or losing ownership unlists it."""
    return (
        select(TrustCard.id)
        .join(
            OwnershipPeriod,
            and_(
                OwnershipPeriod.profile_id == TrustCard.profile_id,
                OwnershipPeriod.user_id == TrustCard.owner_user_id,
                OwnershipPeriod.ended_at.is_(None),
                OwnershipPeriod.valid_until > func.now(),
            ),
        )
        .join(User, User.id == TrustCard.owner_user_id)
        .where(
            TrustCard.profile_id == Profile.id,
            TrustCard.revoked_at.is_(None),
            User.status == "active",
        )
        .exists()
    )


def _active_period(profile_ids: Any) -> Select:
    return select(
        OwnershipPeriod.profile_id,
        OwnershipPeriod.user_id,
        OwnershipPeriod.started_at,
        OwnershipPeriod.verification_kind,
    ).where(
        OwnershipPeriod.profile_id.in_(profile_ids),
        OwnershipPeriod.ended_at.is_(None),
        OwnershipPeriod.valid_until > func.now(),
    )


def _live_period(period: Any) -> tuple[ColumnElement[bool], ColumnElement[bool]]:
    return (period.ended_at.is_(None), period.valid_until > func.now())


def on_platform(platform: str) -> ColumnElement[bool]:
    """A store is on this platform: its own page is there, or its current verified owner proved
    a page there now (the store page's confirmed accounts, store_page.common.accounts_of). Both
    kinds of store alike: a store born here with a proved Instagram page is on Instagram."""
    store_period, page_period = aliased(OwnershipPeriod), aliased(OwnershipPeriod)
    page = aliased(Profile)
    proved_there = (
        select(page_period.id)
        .join(store_period, store_period.user_id == page_period.user_id)
        .join(page, page.id == page_period.profile_id)
        .where(
            store_period.profile_id == Profile.id,
            *_live_period(store_period),
            *_live_period(page_period),
            page.platform_code == platform,
        )
        .correlate(Profile)
        .exists()
    )
    return or_(Profile.platform_code == platform, proved_there)


def _like(q: str) -> str:
    escaped = q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


def store_name(p: Profile) -> str:
    return f"@{p.current_handle}" if p.current_handle else p.url


# ---------- store cards (batch) ----------


# The store page statuses a card links to (the same as services/store_page/common.PUBLIC_STATUSES)
_PAGE_STATUSES = ("open", "paused", "closed")


@dataclass
class StoreCard:
    """A store as listed (directory, suggestions, follows, store page header)."""

    profile: Profile
    verified: bool
    verified_since: datetime | None
    verification_kind: str | None  # social | native (born on TrustLinkTN); None: not verified
    followers: int
    posts: int  # visible store posts
    communities: list[tuple[Community, int]]  # where it posts most, with post counts
    card_slug: str | None  # active trust card (the owner opted in)
    claims: SideFacts  # claims filed by buyers: same facts as a store lookup
    commerce: StoreCommerce  # buyer-confirmed orders + ratings with proof
    viewer_following: bool = False
    viewer_is_owner: bool = False
    # its page on TrustLinkTN (open, paused or closed): the short name and its own name
    page_slug: str | None = None
    page_name: str | None = None
    # the pages elsewhere its owner proved now (the store page's confirmed accounts): what the
    # directory's platform filter counts too (on_platform)
    accounts: list[Profile] = field(default_factory=list)

    @property
    def card_url(self) -> str | None:
        return card_url(self.card_slug) if self.card_slug else None


@dataclass
class StorePage:
    card: StoreCard
    facts: StoreFacts  # public fact sheet (first seen, name history, response record)
    photos: PhotoFacts
    recent_ratings: list[StoreRating]
    can_follow: bool
    posts: list[Post]  # first page, newest first
    posts_next_cursor: str | None


@dataclass
class Suggestion:
    item: Any  # Community | StoreCard
    reason: Reason
    score: float = 0.0


class DiscoveryService:
    def __init__(self, session: AsyncSession, redis: Redis, crypto: IdentifierCrypto):
        self.s = session
        self.redis = redis
        self.crypto = crypto

    # ----- store cards -----

    async def store_cards(self, profiles: list[Profile], viewer: User | None) -> list[StoreCard]:
        """Cards for a list of stores, in the given order: a fixed number of queries for
        the whole list (claims facts: one lookup per store, bounded by the page size, so
        tiers are computed by exactly the same rules as lookups and trust cards)."""
        if not profiles:
            return []
        ids = [p.id for p in profiles]
        verified_since: dict[uuid.UUID, datetime] = {}
        kinds: dict[uuid.UUID, str] = {}
        owners: dict[uuid.UUID, set[uuid.UUID]] = defaultdict(set)
        for profile_id, user_id, started, kind in await self.s.execute(_active_period(ids)):
            owners[profile_id].add(user_id)
            if profile_id not in verified_since or started < verified_since[profile_id]:
                verified_since[profile_id] = started
                kinds[profile_id] = kind
        followers = dict(
            (
                await self.s.execute(
                    select(StoreFollow.profile_id, func.count())
                    .where(StoreFollow.profile_id.in_(ids))
                    .group_by(StoreFollow.profile_id)
                )
            ).all()
        )
        per_community: dict[uuid.UUID, list[tuple[uuid.UUID, int]]] = defaultdict(list)
        for profile_id, community_id, n in await self.s.execute(
            visible_posts()
            .with_only_columns(Post.store_profile_id, Post.community_id, func.count())
            .where(Post.store_profile_id.in_(ids))
            .group_by(Post.store_profile_id, Post.community_id)
        ):
            per_community[profile_id].append((community_id, n))
        community_ids = {c for rows in per_community.values() for c, _ in rows}
        communities = (
            {
                c.id: c
                for c in await self.s.scalars(
                    select(Community).where(Community.id.in_(community_ids))
                )
            }
            if community_ids
            else {}
        )
        cards = dict(
            (
                await self.s.execute(
                    select(TrustCard.profile_id, TrustCard.slug)
                    .join(
                        OwnershipPeriod,
                        and_(
                            OwnershipPeriod.profile_id == TrustCard.profile_id,
                            OwnershipPeriod.user_id == TrustCard.owner_user_id,
                            OwnershipPeriod.ended_at.is_(None),
                            OwnershipPeriod.valid_until > func.now(),
                        ),
                    )
                    .join(User, User.id == TrustCard.owner_user_id)
                    .where(
                        TrustCard.profile_id.in_(ids),
                        TrustCard.revoked_at.is_(None),
                        User.status == "active",
                    )
                    .order_by(TrustCard.created_at)
                )
            ).all()
        )
        # the stores' pages (one query for the list): where a card leads
        pages = {
            profile_id: (slug, name)
            for profile_id, slug, name in await self.s.execute(
                select(StoreDetails.profile_id, StoreDetails.slug, StoreDetails.name).where(
                    StoreDetails.profile_id.in_(ids),
                    StoreDetails.status.in_(_PAGE_STATUSES),
                    StoreDetails.slug.is_not(None),
                )
            )
        }
        following: set[uuid.UUID] = set()
        if viewer is not None:
            following = set(
                await self.s.scalars(
                    select(StoreFollow.profile_id).where(
                        StoreFollow.user_id == viewer.id, StoreFollow.profile_id.in_(ids)
                    )
                )
            )
        proved = await self._proved_pages({u for us in owners.values() for u in us})
        clusters = await self._clusters(profiles)
        commerce = await self._commerce(set(clusters.values()))
        claims = await LookupService(self.s, self.redis, self.crypto).side_facts_many(
            clusters.values(), "buyer_to_seller"
        )

        out = []
        for p in profiles:
            rows = sorted(per_community.get(p.id, []), key=lambda r: (-r[1], str(r[0])))
            cluster_id = clusters.get(p.id)
            out.append(
                StoreCard(
                    profile=p,
                    verified=p.id in verified_since,
                    verified_since=verified_since.get(p.id),
                    verification_kind=kinds.get(p.id),
                    followers=followers.get(p.id, 0),
                    posts=sum(n for _, n in rows),
                    communities=[
                        (communities[c], n) for c, n in rows[:_TOP_COMMUNITIES] if c in communities
                    ],
                    card_slug=cards.get(p.id),
                    claims=claims.get(cluster_id) or SideFacts(),
                    commerce=commerce.get(cluster_id, StoreCommerce())
                    if cluster_id
                    else StoreCommerce(),
                    viewer_following=p.id in following,
                    viewer_is_owner=viewer is not None and viewer.id in owners.get(p.id, set()),
                    page_slug=(pages.get(p.id) or (None, None))[0],
                    page_name=(pages.get(p.id) or (None, None))[1],
                    accounts=list(
                        {
                            page.id: page
                            for owner in sorted(owners.get(p.id, set()))
                            for page in proved.get(owner, [])
                        }.values()
                    ),
                )
            )
        return out

    async def _proved_pages(self, owner_ids: set[uuid.UUID]) -> dict[uuid.UUID, list[Profile]]:
        """owner id -> the pages elsewhere she proved she controls now (Instagram, Facebook,
        TikTok, Tayara; never a store's internal page), first proved first (one query)."""
        if not owner_ids:
            return {}
        out: dict[uuid.UUID, list[Profile]] = defaultdict(list)
        for user_id, page in await self.s.execute(
            select(OwnershipPeriod.user_id, Profile)
            .join(Profile, Profile.id == OwnershipPeriod.profile_id)
            .where(
                OwnershipPeriod.user_id.in_(owner_ids),
                *_live_period(OwnershipPeriod),
                Profile.platform_code != NATIVE_PLATFORM,
            )
            .order_by(OwnershipPeriod.started_at, Profile.id)
        ):
            out[user_id].append(page)
        return out

    async def _clusters(self, profiles: list[Profile]) -> dict[uuid.UUID, uuid.UUID]:
        """profile id -> identity cluster id (one query)."""
        by_ident = {p.identifier_id: p.id for p in profiles}
        rows = await self.s.execute(
            select(IdentifierLink.identifier_id, IdentifierLink.cluster_id).where(
                IdentifierLink.identifier_id.in_(by_ident), IdentifierLink.removed_at.is_(None)
            )
        )
        return {by_ident[ident]: cluster for ident, cluster in rows}

    async def _commerce(self, cluster_ids: set[uuid.UUID]) -> dict[uuid.UUID, StoreCommerce]:
        """Positive history per cluster, same rules as commerce_facts.store_commerce
        (buyer-confirmed delivered orders; published ratings), two queries in all."""
        if not cluster_ids:
            return {}
        member = (
            select(IdentifierLink.cluster_id, Profile.id.label("profile_id"))
            .join(Profile, Profile.identifier_id == IdentifierLink.identifier_id)
            .where(IdentifierLink.cluster_id.in_(cluster_ids), IdentifierLink.removed_at.is_(None))
            .subquery()
        )
        out: dict[uuid.UUID, StoreCommerce] = {c: StoreCommerce() for c in cluster_ids}
        for cluster_id, orders, buyers in await self.s.execute(
            select(
                member.c.cluster_id,
                func.count(Order.id),
                func.count(func.distinct(Order.buyer_identifier_id)),
            )
            .join(Order, Order.store_profile_id == member.c.profile_id)
            .where(Order.status == "delivered", Order.buyer_confirmed_at.is_not(None))
            .group_by(member.c.cluster_id)
        ):
            out[cluster_id].orders_delivered_confirmed = orders
            out[cluster_id].distinct_buyers = buyers
        for row in await self.s.execute(
            select(
                member.c.cluster_id,
                func.count(StoreRating.id),
                func.avg(mark_sql()),
                *(func.avg(getattr(StoreRating, c)) for c in CRITERIA),
            )
            .join(StoreRating, StoreRating.profile_id == member.c.profile_id)
            .where(StoreRating.status == "published")
            .group_by(member.c.cluster_id)
        ):
            if row[1]:
                out[row[0]].ratings = RatingSummary.of_row(row[1], row[2], row[3:])
        return out

    # ----- directory -----

    async def directory(
        self,
        viewer: User | None,
        *,
        community: str | None = None,
        platform: str | None = None,
        q: str | None = None,
        sort: str = "name",
        cursor: str | None = None,
        limit: int = 20,
    ) -> tuple[list[StoreCard], str | None]:
        """Opt-in directory of verified stores (active trust card), filterable by the
        community they post in, platform and name. Sorted by name (default), followers
        or latest post; never by claims."""
        if sort not in DIRECTORY_SORTS:
            raise ValidationFailedError(f"unknown sort: {sort}", code="invalid_sort")
        stmt = select(Profile).where(listed_store())
        if community:
            c = await community_by_slug(self.s, community)
            stmt = stmt.where(
                visible_posts()
                .with_only_columns(Post.id)
                .where(Post.store_profile_id == Profile.id, Post.community_id == c.id)
                .exists()
            )
        if platform:
            stmt = stmt.where(on_platform(platform))
        q = (q or "").strip().lstrip("@")
        if q:
            stmt = stmt.where(
                or_(
                    Profile.current_handle.ilike(_like(q), escape="\\"),
                    Profile.url.ilike(_like(q), escape="\\"),
                )
            )
        keys = self._directory_keys(sort)
        scope = f"directory:{sort}:{community or ''}:{platform or ''}:{q.lower()}"
        profiles, next_cursor = await keyset_page(
            self.s, stmt, keys, limit=limit, scope=scope, cursor=cursor
        )
        return await self.store_cards(profiles, viewer), next_cursor

    @staticmethod
    def _directory_keys(sort: str) -> list[SortKey]:
        if sort == "followers":
            followers = (
                select(func.count())
                .where(StoreFollow.profile_id == Profile.id)
                .correlate(Profile)
                .scalar_subquery()
            )
            return [SortKey(followers, True, "int"), SortKey(Profile.id, True, "uuid")]
        if sort == "active":
            last_post = func.coalesce(
                visible_posts()
                .with_only_columns(func.max(Post.created_at))
                .where(Post.store_profile_id == Profile.id)
                .correlate(Profile)
                .scalar_subquery(),
                _EPOCH,
            )
            return [SortKey(last_post, True, "dt"), SortKey(Profile.id, True, "uuid")]
        name = func.lower(func.coalesce(Profile.current_handle, Profile.url))
        return [SortKey(name, False, "str"), SortKey(Profile.id, False, "uuid")]

    # ----- suggestions -----

    async def suggest_communities(self, viewer: User | None, limit: int = 6) -> list[Suggestion]:
        """Communities you don't follow yet: what you read and react to (affinity), what
        members with your follows also follow, and popularity."""
        limit = max(1, min(limit, MAX_SUGGESTIONS))
        days = int(await get_setting(self.s, "suggestions_activity_days"))
        since = datetime.now(UTC) - timedelta(days=days)
        recent = (
            select(func.count())
            .select_from(Post)
            .where(
                Post.community_id == Community.id,
                Post.status == "visible",
                Post.created_at >= since,
            )
            .correlate(Community)
            .scalar_subquery()
        )
        stmt = select(Community, recent).where(Community.archived_at.is_(None))
        aff: dict[uuid.UUID, float] = {}
        co: dict[uuid.UUID, int] = {}
        if viewer is not None:
            mine = select(CommunityFollow.community_id).where(CommunityFollow.user_id == viewer.id)
            stmt = stmt.where(Community.id.not_in(mine))
            if personalization_on(viewer):
                aff = (await compute_affinity(self.s, viewer)).communities
                peers = (
                    select(CommunityFollow.user_id)
                    .where(
                        CommunityFollow.community_id.in_(mine),
                        CommunityFollow.user_id != viewer.id,
                    )
                    .distinct()
                )
                co = dict(
                    (
                        await self.s.execute(
                            select(
                                CommunityFollow.community_id,
                                func.count(func.distinct(CommunityFollow.user_id)),
                            )
                            .where(CommunityFollow.user_id.in_(peers))
                            .group_by(CommunityFollow.community_id)
                        )
                    ).all()
                )
        out: list[Suggestion] = []
        for c, n_recent in await self.s.execute(stmt):
            a = aff.get(c.id, 0.0)
            if a < -0.2:  # the user hides posts from there
                continue
            peers_n = co.get(c.id, 0)
            score = (
                2.0 * max(a, 0.0)
                + 0.7 * math.log1p(peers_n)
                + 0.3 * math.log1p(c.member_count)
                + 0.3 * math.log1p(n_recent)
            )
            params = {"community": c.name, "slug": c.slug}
            if a > 0.05:
                reason = Reason(
                    "interest_community", f"You read and react to posts in {c.name}.", params
                )
            elif peers_n:
                reason = Reason(
                    "followed_by_similar",
                    f"{peers_n} member{'s' if peers_n != 1 else ''} who follow the same "
                    f"communities as you follow {c.name}.",
                    {**params, "members": peers_n},
                )
            else:
                reason = Reason(
                    "popular_community",
                    f"{c.member_count} member{'s' if c.member_count != 1 else ''}, "
                    f"{n_recent} post{'s' if n_recent != 1 else ''} in the last {days} days.",
                    {**params, "members": c.member_count, "recent_posts": n_recent, "days": days},
                )
            out.append(Suggestion(c, reason, round(score, 6)))
        out.sort(key=lambda s: (-s.score, -s.item.member_count, s.item.slug))
        return out[:limit]

    async def suggest_stores(self, viewer: User | None, limit: int = 6) -> list[Suggestion]:
        """Directory stores you don't follow or own, by your affinity to them and to the
        communities they post in, then activity and followers. Never by claims."""
        limit = max(1, min(limit, MAX_SUGGESTIONS))
        days = int(await get_setting(self.s, "suggestions_activity_days"))
        since = datetime.now(UTC) - timedelta(days=days)
        followers = (
            select(func.count())
            .where(StoreFollow.profile_id == Profile.id)
            .correlate(Profile)
            .scalar_subquery()
        )
        stmt = select(Profile.id, followers).where(listed_store())
        if viewer is not None:
            stmt = stmt.where(
                Profile.id.not_in(
                    select(StoreFollow.profile_id).where(StoreFollow.user_id == viewer.id)
                ),
                Profile.id.not_in(
                    select(OwnershipPeriod.profile_id).where(
                        OwnershipPeriod.user_id == viewer.id, OwnershipPeriod.ended_at.is_(None)
                    )
                ),
            )
        candidates = dict((await self.s.execute(stmt)).all())
        if not candidates:
            return []
        recent: dict[uuid.UUID, dict[uuid.UUID, int]] = defaultdict(dict)
        for profile_id, community_id, n in await self.s.execute(
            visible_posts()
            .with_only_columns(Post.store_profile_id, Post.community_id, func.count())
            .where(Post.store_profile_id.in_(candidates), Post.created_at >= since)
            .group_by(Post.store_profile_id, Post.community_id)
        ):
            recent[profile_id][community_id] = n
        aff_c: dict[uuid.UUID, float] = {}
        aff_s: dict[uuid.UUID, float] = {}
        if personalization_on(viewer):
            aff = await compute_affinity(self.s, viewer)
            aff_c, aff_s = aff.communities, aff.stores

        scored: list[tuple[float, uuid.UUID, str, dict[str, Any]]] = []
        for profile_id, n_followers in candidates.items():
            a_store = aff_s.get(profile_id, 0.0)
            if a_store < -0.2:  # the user hides this store's posts
                continue
            posts_in = recent.get(profile_id, {})
            best_c, best_a = None, 0.0
            for community_id in posts_in:
                if aff_c.get(community_id, 0.0) > best_a:
                    best_c, best_a = community_id, aff_c[community_id]
            n_recent = sum(posts_in.values())
            score = (
                2.0 * max(a_store, 0.0)
                + 1.5 * best_a
                + 0.3 * math.log1p(n_followers)
                + 0.2 * math.log1p(n_recent)
            )
            if a_store > 0.05:
                code, extra = "interest_store", {}
            elif best_c is not None and best_a > 0.05:
                code, extra = "posts_in_community", {"community_id": best_c}
            elif n_recent:
                code, extra = "active_store", {"recent_posts": n_recent, "days": days}
            else:
                code, extra = "verified_store", {}
            scored.append((score, profile_id, code, extra))
        scored.sort(key=lambda r: (-r[0], -candidates[r[1]], str(r[1])))
        scored = scored[:limit]

        profiles = {
            p.id: p
            for p in await self.s.scalars(
                select(Profile).where(Profile.id.in_([r[1] for r in scored]))
            )
        }
        cards = {
            c.profile.id: c
            for c in await self.store_cards([profiles[r[1]] for r in scored], viewer)
        }
        community_ids = {r[3]["community_id"] for r in scored if "community_id" in r[3]}
        names = (
            {
                c.id: c
                for c in await self.s.scalars(
                    select(Community).where(Community.id.in_(community_ids))
                )
            }
            if community_ids
            else {}
        )
        out = []
        for score, profile_id, code, extra in scored:
            card = cards[profile_id]
            name = store_name(card.profile)
            params: dict[str, Any] = {"store": name, "platform": card.profile.platform_code}
            if code == "interest_store":
                message = f"You read and react to posts from {name}."
            elif code == "posts_in_community":
                c = names[extra["community_id"]]
                params |= {"community": c.name, "slug": c.slug}
                message = f"Posts in {c.name}, a community you're into."
            elif code == "active_store":
                params |= extra
                n = extra["recent_posts"]
                message = f"Active: {n} post{'s' if n != 1 else ''} in the last {days} days."
            else:
                message = "A verified store in the directory."
            out.append(Suggestion(card, Reason(code, message, params), round(score, 6)))
        return out

    # ----- store social page -----

    async def _page_profile(self, profile_id: uuid.UUID, viewer: User | None) -> Profile:
        """A store has a page once it is public on the site: listed in the directory or
        posting as a store. Its follower / owner still reach it. Otherwise 404 (use a
        store lookup with its link instead)."""
        profile = await self.s.get(Profile, profile_id)
        if profile is not None:
            listed = await self.s.scalar(select(listed_store()).where(Profile.id == profile.id))
            posted = await self.s.scalar(
                visible_posts()
                .with_only_columns(Post.id)
                .where(Post.store_profile_id == profile.id)
                .limit(1)
            )
            if listed or posted or await self._viewer_linked(profile.id, viewer):
                return profile
        raise NotFoundError("store page not found", code="store_page_not_found")

    async def _viewer_linked(self, profile_id: uuid.UUID, viewer: User | None) -> bool:
        if viewer is None:
            return False
        follows = await self.s.scalar(
            select(StoreFollow.id).where(
                StoreFollow.user_id == viewer.id, StoreFollow.profile_id == profile_id
            )
        )
        owns = await self.s.scalar(
            select(OwnershipPeriod.id).where(
                OwnershipPeriod.profile_id == profile_id,
                OwnershipPeriod.user_id == viewer.id,
                OwnershipPeriod.ended_at.is_(None),
            )
        )
        return follows is not None or owns is not None

    async def store_page(
        self, profile_id: uuid.UUID, viewer: User | None, *, posts_limit: int = 10
    ) -> StorePage:
        """Header, public facts (same as a lookup), photo facts, ratings and the first
        page of its posts (next pages: store_posts)."""
        profile = await self._page_profile(profile_id, viewer)
        posts, posts_next = await self._posts_page(profile, None, posts_limit, viewer)
        card = (await self.store_cards([profile], viewer))[0]
        clusters = await self._clusters([profile])
        cluster_id = clusters.get(profile.id)
        lookup = LookupService(self.s, self.redis, self.crypto)
        photos = await photo_facts(self.s, cluster_id)
        facts = await lookup._store_facts(
            profile.identifier_id, cluster_id, card.claims, photos, card.commerce
        )
        ratings = RatingService(self.s, self.crypto)
        recent = await ratings.published_for(await ratings.store_profile_ids(profile), limit=3)
        return StorePage(
            card=card,
            facts=facts,
            photos=photos,
            recent_ratings=recent,
            can_follow=viewer is not None and card.verified and not card.viewer_is_owner,
            posts=posts,
            posts_next_cursor=posts_next,
        )

    async def store_posts(
        self,
        profile_id: uuid.UUID,
        viewer: User | None,
        *,
        cursor: str | None = None,
        limit: int = 20,
    ) -> tuple[list[Post], str | None]:
        """The store's visible posts, newest first."""
        return await self._posts_page(
            await self._page_profile(profile_id, viewer), cursor, limit, viewer
        )

    async def _posts_page(
        self, profile: Profile, cursor: str | None, limit: int, viewer: User | None = None
    ) -> tuple[list[Post], str | None]:
        stmt = visible_posts().where(
            Post.store_profile_id == profile.id, not_hidden(Post.author_user_id, viewer)
        )
        keys = [SortKey(Post.created_at, True, "dt"), SortKey(Post.id, True, "uuid")]
        return await keyset_page(
            self.s, stmt, keys, limit=limit, scope=f"store_posts:{profile.id}", cursor=cursor
        )

    # ----- follows -----

    async def set_follow(
        self,
        user: User,
        profile_id: uuid.UUID,
        follow: bool,
        notify_products: bool | None = None,
    ) -> StoreCard:
        """Follow / unfollow a store (idempotent). Following needs a currently verified
        store, not your own (a page here is not needed: Vérifier follows a store from its
        report); unfollowing always works. `notify_products` (SPG-3): "me prévenir des nouveaux
        produits", kept on the follow; left out, it stays as it was (off for a new follow)."""
        limit = int(await get_setting(self.s, "store_follows_per_hour"))
        await hit(self.redis, f"storefollow:{user.id}", limit, 3600)
        if follow:
            profile = await self.s.get(Profile, profile_id)
            if profile is None:
                raise NotFoundError("store page not found", code="store_page_not_found")
            card = (await self.store_cards([profile], user))[0]
            if card.viewer_is_owner:
                raise ValidationFailedError("you can't follow your own store", code="own_store")
            if not card.verified:
                raise ValidationFailedError(
                    "only verified stores can be followed", code="store_not_verified"
                )
            stmt = insert(StoreFollow).values(
                user_id=user.id, profile_id=profile.id, notify_products=bool(notify_products)
            )
            if notify_products is None:
                stmt = stmt.on_conflict_do_nothing(index_elements=["user_id", "profile_id"])
            else:
                stmt = stmt.on_conflict_do_update(
                    index_elements=["user_id", "profile_id"],
                    set_={"notify_products": notify_products},
                )
            await self.s.execute(stmt)
        else:
            profile = await self.s.get(Profile, profile_id)
            if profile is None:
                raise NotFoundError("store page not found", code="store_page_not_found")
            await self.s.execute(
                StoreFollow.__table__.delete().where(
                    StoreFollow.user_id == user.id, StoreFollow.profile_id == profile.id
                )
            )
        await self.s.flush()
        return (await self.store_cards([profile], user))[0]

    async def notify_flag(self, user: User, profile_id: uuid.UUID) -> bool:
        """The reader asked to hear of this store's new products (and still follows it)."""
        return bool(
            await self.s.scalar(
                select(StoreFollow.notify_products).where(
                    StoreFollow.user_id == user.id, StoreFollow.profile_id == profile_id
                )
            )
        )

    async def followed_stores(
        self, user: User, *, cursor: str | None = None, limit: int = 20
    ) -> tuple[list[StoreCard], str | None]:
        """Stores I follow, most recently followed first (also the ones no longer
        verified, so they can be unfollowed)."""
        stmt = select(StoreFollow).where(StoreFollow.user_id == user.id)
        keys = [SortKey(StoreFollow.created_at, True, "dt"), SortKey(StoreFollow.id, True, "uuid")]
        follows, next_cursor = await keyset_page(
            self.s, stmt, keys, limit=limit, scope="followed_stores", cursor=cursor
        )
        profiles = {
            p.id: p
            for p in await self.s.scalars(
                select(Profile).where(Profile.id.in_([f.profile_id for f in follows]))
            )
        }
        ordered = [profiles[f.profile_id] for f in follows if f.profile_id in profiles]
        return await self.store_cards(ordered, user), next_cursor
