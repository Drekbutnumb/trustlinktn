"""Community discovery: feed tabs and filters, search, suggestions, verified-store
directory, store social pages and store follows.

Everything here is readable without signing in (public talk, no personal data); the
signed-in viewer gets their own flags and the personalized "for you" tab. Stores are
public entities; people are never listed, suggested, ranked or searchable.
"""

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, Field

from app.api.deps import CurrentUser, DbSession, RedisDep
from app.api.v1.community_schemas import (
    CommunityOut,
    CommunityRefOut,
    Page,
    PostCardOut,
    Viewer,
    get_presenter,
)
from app.api.v1.lookup import CommerceOut, PhotosOut, RatingsOut, SideOut, StoreFactsOut
from app.api.v1.public import PublicRatingOut, public_ratings
from app.api.v1.store_page_schemas import PageAccountOut, StorePostCardOut
from app.core.config import get_settings
from app.core.crypto import get_crypto
from app.services.catalogue.visibility import owns_store
from app.services.community.animateurs import hidden_lines
from app.services.community.discovery import DiscoveryService, StoreCard, Suggestion
from app.services.community.feed import (
    FeedFilters,
    FeedService,
    Reason,
    community_by_slug,
    personalization_on,
)
from app.services.community.present import Presenter
from app.services.community.search import SearchService
from app.services.community.week import WeekService
from app.services.store_page.owner import owner_numbers

router = APIRouter(prefix="/api/v1", tags=["community"])

Pres = Annotated[Presenter, Depends(get_presenter)]

Tab = Literal[
    "for_you", "hot", "latest", "top", "most_discussed", "unanswered", "following", "shared"
]
Period = Literal["day", "week", "month", "all"]
CursorParam = Annotated[
    str | None, Query(max_length=2048, description="next_cursor of the previous page")
]


def _discovery(session: DbSession, redis: RedisDep) -> DiscoveryService:
    return DiscoveryService(session, redis, get_crypto())


Discovery = Annotated[DiscoveryService, Depends(_discovery)]


# ---------- response models ----------


class FeedReasonOut(BaseModel):
    """Why something is shown. `code` is stable (translate it in the UI); `message` is
    the English default; `params` fill a translated message (community, store...)."""

    code: str
    message: str
    params: dict[str, Any] = Field(default_factory=dict)

    @classmethod
    def of(cls, r: Reason) -> "FeedReasonOut":
        return cls(code=r.code, message=r.message, params=r.params)


class FeedPageOut(Page[PostCardOut]):
    tab: str  # the tab actually served: for_you falls back to hot (signed out / opt-out)
    personalized: bool  # true = ranked with what you follow, read and react to


class NotInterestedIn(BaseModel):
    post_id: uuid.UUID


class NotInterestedOut(BaseModel):
    post_id: uuid.UUID
    hidden: bool  # true = no longer shown in your feed tabs


class ExplainOut(BaseModel):
    post_id: uuid.UUID
    personalized: bool  # your feed uses your activity (signed in, personalization on)
    reasons: list[FeedReasonOut]


class StoreCommunityOut(BaseModel):
    community: CommunityRefOut
    posts: int  # its visible posts there


class StoreCardFactsOut(BaseModel):
    """The same facts as a store lookup, in short. Facts, never a verdict."""

    # Claims filed by buyers: no_reports | under_review | resolved | disputed |
    # single_report | multiple_reports | corroborated (describes the evidence)
    claims_tier: str
    claims_under_review: int
    claims_reviewed: int
    orders_delivered_confirmed: int = Field(
        description="finished orders: delivered and received by the buyer (the facts "
        "record's count, commerce_facts.finished_sql)"
    )
    ratings: RatingsOut  # ratings with proof of purchase


class StoreViewerOut(BaseModel):
    following: bool = False
    is_owner: bool = False


class StoreCardOut(BaseModel):
    """A store in a list (directory, suggestions, follows, search)."""

    profile_id: uuid.UUID
    platform: str
    handle: str | None
    url: str
    display_name: str  # "@handle" (or the link)
    verified: bool  # ownership currently verified: badge "owner verified" (never "trusted")
    # How: "social" (a code on its page elsewhere) | "native" (a store born on TrustLinkTN,
    # by its owner's e-mail). null = not verified.
    verification_kind: Literal["social", "native"] | None = None
    verified_since: datetime | None
    followers: int
    posts: int  # visible store posts
    communities: list[StoreCommunityOut]  # where it posts most (up to 3)
    trust_card_url: str | None  # its public trust card (the owner opted in)
    # its page on TrustLinkTN (/stores/<slug>) and the name it shows there; null: no page
    page_slug: str | None = None
    page_name: str | None = None
    # The pages elsewhere its owner proved she controls now (the store page's confirmed
    # accounts; never the internal page of a store born here): the directory's platform filter
    # counts them, for both kinds of store.
    accounts: list[PageAccountOut] = []
    facts: StoreCardFactsOut
    viewer: StoreViewerOut

    @classmethod
    def of(cls, card: StoreCard) -> "StoreCardOut":
        p = card.profile
        return cls(
            profile_id=p.id,
            platform=p.platform_code,
            handle=p.current_handle,
            url=p.url,
            display_name=f"@{p.current_handle}" if p.current_handle else p.url,
            verified=card.verified,
            verification_kind=card.verification_kind,
            verified_since=card.verified_since,
            followers=card.followers,
            posts=card.posts,
            communities=[
                StoreCommunityOut(
                    community=CommunityRefOut(id=c.id, slug=c.slug, name=c.name, icon=c.icon),
                    posts=n,
                )
                for c, n in card.communities
            ],
            trust_card_url=card.card_url,
            page_slug=card.page_slug,
            page_name=card.page_name,
            accounts=[
                PageAccountOut(platform=a.platform_code, handle=a.current_handle, url=a.url)
                for a in card.accounts
            ],
            facts=StoreCardFactsOut(
                claims_tier=card.claims.tier,
                claims_under_review=card.claims.under_review,
                claims_reviewed=card.claims.reviewed_total,
                orders_delivered_confirmed=card.commerce.orders_delivered_confirmed,
                ratings=RatingsOut(**card.commerce.ratings.__dict__),
            ),
            viewer=StoreViewerOut(following=card.viewer_following, is_owner=card.viewer_is_owner),
        )


class SuggestedCommunityOut(BaseModel):
    community: CommunityOut
    reason: FeedReasonOut


class SuggestedStoreOut(BaseModel):
    store: StoreCardOut
    reason: FeedReasonOut


class StorePageOut(BaseModel):
    """A store's social page: header, public facts (same as a lookup), photo facts,
    ratings and its first posts (more: GET /stores/{profile_id}/posts)."""

    store: StoreCardOut
    claims_by_buyers: SideOut
    facts: StoreFactsOut  # first seen, name history, response record
    photos: PhotosOut
    commerce: CommerceOut
    recent_ratings: list[PublicRatingOut]  # latest 3 (all: GET /public/stores/ratings)
    can_follow: bool  # signed in, verified store, not your own
    posts: Page[PostCardOut]


class StoreFollowIn(BaseModel):
    """Optional body of `PUT /stores/{profile_id}/follow` (SPG-3)."""

    notify_products: bool | None = Field(
        default=None,
        description="me prévenir des nouveaux produits: true = a notice when the store puts a "
        "product online; false = no notice; left out = unchanged (off for a new follow)",
    )


class StoreFollowOut(BaseModel):
    profile_id: uuid.UUID
    following: bool
    followers: int
    notify_products: bool = False  # the reader asked to hear of new products (while following)


class SearchOut(BaseModel):
    """Sections are null when not asked for (?type=). hint: the query is a phone number
    (lookup_phone: never searched here) or a store link (lookup_store: run a store
    lookup; the matching directory store, if any, is in `stores`)."""

    query: str
    hint: Literal["lookup_phone", "lookup_store"] | None = None
    posts: Page[PostCardOut] | None = None
    communities: Page[CommunityOut] | None = None
    stores: Page[StoreCardOut] | None = None


def _ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def _rate_key(viewer, request: Request) -> str:
    if viewer is not None:
        return f"u:{viewer.id}"
    return f"ip:{get_crypto().hmac('ip', _ip(request)).hex()[:32]}"


# ---------- feed ----------


@router.get("/feed", response_model=FeedPageOut, summary="Community feed (tabs + filters)")
async def list_feed(
    session: DbSession,
    redis: RedisDep,
    viewer: Viewer,
    pres: Pres,
    tab: Tab = "for_you",
    period: Annotated[
        Period | None, Query(description="top / most_discussed only (default: week)")
    ] = None,
    community: Annotated[str | None, Query(max_length=48, description="community slug")] = None,
    kind: Annotated[str | None, Query(max_length=24, description="post kind code")] = None,
    platform: Annotated[
        str | None,
        Query(max_length=32, description="store platform: store posts + posts mentioning one"),
    ] = None,
    verified_only: Annotated[bool, Query(description="posted by a verified store")] = False,
    min_price: Annotated[Decimal | None, Query(ge=0)] = None,
    max_price: Annotated[Decimal | None, Query(ge=0)] = None,
    has_media: bool | None = None,
    language: Annotated[str | None, Query(max_length=8)] = None,
    subject: Annotated[
        str | None,
        Query(
            max_length=64,
            description="a `key` of GET /communities/subjects (the subjects of the week): only "
            "the posts of the last `community_subject_feed_days` days that carry it; a key the "
            "week does not list finds nothing",
        ),
    ] = None,
    cursor: CursorParam = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
) -> FeedPageOut:
    """Public, no sign-in (a token adds your flags and personalization; `following`
    needs one). Tabs: for_you (hot boosted by what you follow, read and react to;
    signed out or personalization off: hot, see `tab` / `personalized`), hot, latest,
    top / most_discussed (within ?period=), unanswered (questions without an answer:
    the last 7 days oldest first, then older ones), following, shared ("Litiges partagés":
    the posts that share a public dispute, newest first, each with its live public card).
    A post leaves every list once its dispute is no longer public. Posts you marked "not
    interested" are left out. Pass next_cursor as ?cursor= with the same tab and
    filters for the next page. Authors are display names + badges or stores, never a
    phone number.

    Errors: `401 auth_required` (following, signed out), `404 community_not_found`,
    `422 invalid_cursor` (cursor of another tab / filter set, or damaged: reload),
    `invalid_period`."""
    filters = FeedFilters(
        community=community,
        kind=kind,
        platform=platform,
        verified_only=verified_only,
        min_price=min_price,
        max_price=max_price,
        has_media=has_media,
        language=language,
        subject=(subject or "").strip() or None,
    )
    page = await FeedService(session, redis).feed(
        viewer, tab, period=period, filters=filters, cursor=cursor, limit=limit
    )
    if page.personalized and cursor is None and get_settings().ai_enabled:
        # AI task feed_personalize (low risk): the learned interests ranked this feed.
        from app.services.ai import router as ai_router

        await ai_router.record_local(
            session, "feed_personalize", label=page.tab, model="feed_affinity@v1"
        )
        await session.commit()
    return FeedPageOut(
        items=await pres.post_cards(page.posts),
        next_cursor=page.next_cursor,
        tab=page.tab,
        personalized=page.personalized,
    )


@router.post(
    "/feed/not-interested", response_model=NotInterestedOut, summary="Not interested in a post"
)
async def mark_not_interested(
    body: NotInterestedIn, user: CurrentUser, session: DbSession, redis: RedisDep
) -> NotInterestedOut:
    """Signed-in, active member. The post leaves your feed tabs, and "for you" shows
    less from its community and store (it learns from you; nobody else is affected,
    the post's counters don't change). Idempotent. Undo: `undoNotInterested`.

    Errors: `404 post_not_found`."""
    hidden = await FeedService(session, redis).set_not_interested(user, body.post_id, True)
    await session.commit()
    return NotInterestedOut(post_id=body.post_id, hidden=hidden)


@router.delete(
    "/feed/not-interested/{post_id}",
    response_model=NotInterestedOut,
    summary="Undo not interested",
)
async def undo_not_interested(
    post_id: uuid.UUID, user: CurrentUser, session: DbSession, redis: RedisDep
) -> NotInterestedOut:
    """Signed-in, active member. The post can show in your feed again (history kept).
    Idempotent. Errors: `404 post_not_found`."""
    hidden = await FeedService(session, redis).set_not_interested(user, post_id, False)
    await session.commit()
    return NotInterestedOut(post_id=post_id, hidden=hidden)


@router.get(
    "/feed/explain/{post_id}", response_model=ExplainOut, summary="Why is this post in my feed"
)
async def explain_feed_post(
    post_id: uuid.UUID, session: DbSession, redis: RedisDep, viewer: Viewer
) -> ExplainOut:
    """Public (signed out: facts about the post only). Reasons such as "You follow
    Fashion", "You often read posts in TikTok shops", "Popular in Fashion", "A question
    still waiting for answers": facts about your own follows and activity and about
    the post, never about people. Translate `code`, fill it with `params`.

    Errors: `404 post_not_found`."""
    _, reasons = await FeedService(session, redis).explain(viewer, post_id)
    return ExplainOut(
        post_id=post_id,
        personalized=personalization_on(viewer),
        reasons=[FeedReasonOut.of(r) for r in reasons],
    )


# ---------- one community: its week and its last visit; the feed's hidden posts ----------


class CommunityWeekDayOut(BaseModel):
    date: date  # a Tunis day
    posts: int
    replies: int


class CommunitySinceVisitOut(BaseModel):
    posts: int  # written by others since your last visit (since you joined, if never opened)
    replies: int


class CommunityQuestionsOut(BaseModel):
    posted: int  # questions written this week
    answered: int  # of those, with at least one visible reply
    open: int  # every question without a visible reply now, whatever its age


class CommunityWeekOut(BaseModel):
    """A community's last 7 Tunis days, today included (counts of visible content)."""

    posts: int
    replies: int  # visible comments, replies included
    new_members: int
    days: list[CommunityWeekDayOut]  # 7 entries, oldest first (the last one is today)
    questions: CommunityQuestionsOut
    since_last_visit: CommunitySinceVisitOut | None  # null: signed out or not a member of it


class CommunityVisitOut(BaseModel):
    following: bool  # false: not a member, nothing was kept
    last_visit_at: datetime | None  # now
    # What was written after this time is new to you (your previous visit, or the day you
    # joined when you had never opened it). Null when not a member.
    new_since: datetime | None


class HiddenPostOut(BaseModel):
    """A line "waiting for a moderator" in the feed: no text, no author."""

    post_id: uuid.UUID
    community: CommunityRefOut
    created_at: datetime  # when the post was written (to place the line in the feed)
    hidden_at: datetime | None
    hidden_by: Literal["reports", "animateur"]  # member reports | the community's animateur
    can_restore: bool  # you are the animateur who hid it, and no moderator has decided yet


@router.get(
    "/communities/{slug}/week", response_model=CommunityWeekOut, summary="A community's week"
)
async def get_community_week(slug: str, session: DbSession, viewer: Viewer) -> CommunityWeekOut:
    """Public, no sign-in (a token adds `since_last_visit` for a member). The last 7 Tunis days
    of one community: posts, replies and new members, per day, and how its questions went.
    Facts about talk; nothing lists a person.

    Errors: `404 community_not_found`."""
    community = await community_by_slug(session, slug, include_archived=True)
    week = await WeekService(session).week(community, viewer)
    since = week.since_last_visit
    return CommunityWeekOut(
        posts=week.posts,
        replies=week.replies,
        new_members=week.new_members,
        days=[
            CommunityWeekDayOut(date=d.date, posts=d.posts, replies=d.replies) for d in week.days
        ],
        questions=CommunityQuestionsOut(
            posted=week.questions.posted, answered=week.questions.answered, open=week.questions.open
        ),
        since_last_visit=CommunitySinceVisitOut(posts=since.posts, replies=since.replies)
        if since
        else None,
    )


@router.post(
    "/communities/{slug}/visit", response_model=CommunityVisitOut, summary="I opened a community"
)
async def visit_community(slug: str, user: CurrentUser, session: DbSession) -> CommunityVisitOut:
    """Signed-in, active member. Call it when the community's feed is opened, after reading
    `getCommunityWeek` (which counts what is new since the previous visit): your last visit
    moves to now. Not a member: nothing is kept (`following` false).

    Errors: `404 community_not_found`."""
    community = await community_by_slug(session, slug, include_archived=True)
    visit = await WeekService(session).visit(user, community)
    await session.commit()
    return CommunityVisitOut(
        following=visit.following, last_visit_at=visit.last_visit_at, new_since=visit.new_since
    )


@router.get(
    "/feed/hidden-posts",
    response_model=list[HiddenPostOut],
    summary="Posts waiting for a moderator",
)
async def list_feed_hidden_posts(
    session: DbSession,
    viewer: Viewer,
    community: Annotated[
        str | None,
        Query(max_length=48, description="one community's slug (default: all live ones)"),
    ] = None,
) -> list[HiddenPostOut]:
    """Public, no sign-in. The lines "a post is hidden, a moderator decides" of the feed (of one
    community with `?community=`, else of the live ones): posts hidden by several member reports
    or by the community's animateur, newest hidden first (at most `community_hidden_lines_max`).
    No text, no author: only where, when, and who hid it (`reports` | `animateur`);
    `can_restore` is true for the animateur who hid it. Place a line with `created_at`. Once a
    moderator decides, the post is visible again (back in the feed) or gone (no line).

    Errors: `404 community_not_found`."""
    found = None
    if community is not None:
        found = await community_by_slug(session, community, include_archived=True)
    return [
        HiddenPostOut(
            post_id=x.post_id,
            community=CommunityRefOut(
                id=x.community.id,
                slug=x.community.slug,
                name=x.community.name,
                icon=x.community.icon,
            ),
            created_at=x.created_at,
            hidden_at=x.hidden_at,
            hidden_by=x.hidden_by,  # type: ignore[arg-type]
            can_restore=x.can_restore,
        )
        for x in await hidden_lines(session, found, viewer)
    ]


# ---------- suggestions ----------


@router.get(
    "/suggestions/communities",
    response_model=list[SuggestedCommunityOut],
    summary="Communities to follow",
)
async def list_suggested_communities(
    svc: Discovery, viewer: Viewer, pres: Pres, limit: Annotated[int, Query(ge=1, le=20)] = 6
) -> list[SuggestedCommunityOut]:
    """Public (signed out: by popularity). Communities you don't follow yet, from what
    you read and react to, what members with the same follows follow, and popularity;
    each with the reason it is suggested."""
    found: list[Suggestion] = await svc.suggest_communities(viewer, limit)
    outs = await pres.communities([s.item for s in found])
    return [
        SuggestedCommunityOut(community=o, reason=FeedReasonOut.of(s.reason))
        for o, s in zip(outs, found, strict=True)
    ]


@router.get(
    "/suggestions/stores", response_model=list[SuggestedStoreOut], summary="Stores to follow"
)
async def list_suggested_stores(
    svc: Discovery, viewer: Viewer, limit: Annotated[int, Query(ge=1, le=20)] = 6
) -> list[SuggestedStoreOut]:
    """Public. Verified stores from the opt-in directory (active trust card) you don't
    follow or own, by your interest in them and in the communities they post in, then
    activity. Never ranked by claims; each card shows the store's facts as they are.
    People (buyers, reported numbers, delivery agents) are never suggested."""
    found = await svc.suggest_stores(viewer, limit)
    return [
        SuggestedStoreOut(store=StoreCardOut.of(s.item), reason=FeedReasonOut.of(s.reason))
        for s in found
    ]


# ---------- directory, store pages, follows ----------


@router.get(
    "/directory/stores", response_model=Page[StoreCardOut], summary="Verified store directory"
)
async def list_store_directory(
    svc: Discovery,
    viewer: Viewer,
    community: Annotated[str | None, Query(max_length=48, description="community slug")] = None,
    platform: Annotated[
        str | None,
        Query(
            max_length=32,
            description="instagram | facebook | tiktok | tayara | trustlinktn: the store's own "
            "page is there, or its owner proved a page there now (its `accounts`)",
        ),
    ] = None,
    q: Annotated[str | None, Query(max_length=128, description="handle or link part")] = None,
    sort: Literal["name", "followers", "active"] = "name",
    cursor: CursorParam = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
) -> Page[StoreCardOut]:
    """Public. Opt-in: verified stores whose owner published a trust card. Filter by
    the community they post in, platform (its own page, or a page there its owner proved:
    a store born here with a proved Instagram page is under Instagram too), or name. Never
    sorted by claims.

    Errors: `404 community_not_found`, `422 invalid_cursor`, `invalid_sort`."""
    cards, next_cursor = await svc.directory(
        viewer,
        community=community,
        platform=platform,
        q=q,
        sort=sort,
        cursor=cursor,
        limit=limit,
    )
    return Page[StoreCardOut](items=[StoreCardOut.of(c) for c in cards], next_cursor=next_cursor)


@router.get("/stores/{profile_id}/page", response_model=StorePageOut, summary="Store social page")
async def get_store_page(
    profile_id: uuid.UUID,
    svc: Discovery,
    session: DbSession,
    viewer: Viewer,
    pres: Pres,
    posts_limit: Annotated[int, Query(ge=1, le=50)] = 10,
) -> StorePageOut:
    """Public. For stores that are public on the site (in the directory or posting as
    a store); their followers and owner also reach it. Facts are the same as a store
    lookup (tier, counts, first seen, name history), never a verdict; the owner is
    never shown.

    Errors: `404 store_page_not_found` (not public here: use `POST /lookup/store` with
    the link)."""
    page = await svc.store_page(profile_id, viewer, posts_limit=posts_limit)
    commerce = page.card.commerce
    return StorePageOut(
        store=StoreCardOut.of(page.card),
        claims_by_buyers=SideOut.of(page.card.claims),
        facts=StoreFactsOut.of(page.facts),
        photos=PhotosOut.of(page.photos),
        commerce=CommerceOut(
            orders_delivered_confirmed=commerce.orders_delivered_confirmed,
            distinct_buyers=commerce.distinct_buyers,
            ratings=RatingsOut(**commerce.ratings.__dict__),
        ),
        recent_ratings=await public_ratings(session, page.recent_ratings),
        can_follow=page.can_follow,
        posts=Page[PostCardOut](
            items=await pres.post_cards(page.posts), next_cursor=page.posts_next_cursor
        ),
    )


@router.get(
    "/stores/{profile_id}/posts",
    response_model=Page[StorePostCardOut],
    summary="A store's posts",
)
async def list_store_posts(
    profile_id: uuid.UUID,
    svc: Discovery,
    session: DbSession,
    viewer: Viewer,
    pres: Pres,
    cursor: CursorParam = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
) -> Page[StorePostCardOut]:
    """Public. The store's visible posts, newest first (same access as the store page). The
    store's owner (signed in) also gets `owner_numbers` under each post: the raw numbers of
    readers, reactions and comments that only they see.

    Errors: `404 store_page_not_found`, `422 invalid_cursor`."""
    posts, next_cursor = await svc.store_posts(profile_id, viewer, cursor=cursor, limit=limit)
    numbers = (
        await owner_numbers(session, posts) if await owns_store(session, viewer, profile_id) else {}
    )
    return Page[StorePostCardOut](
        items=[
            StorePostCardOut(**card.model_dump(), owner_numbers=numbers.get(post.id))
            for card, post in zip(await pres.post_cards(posts), posts, strict=True)
        ],
        next_cursor=next_cursor,
    )


async def _follow(
    svc: DiscoveryService,
    session,
    user,
    profile_id,
    follow: bool,
    notify_products: bool | None = None,
):
    card = await svc.set_follow(user, profile_id, follow, notify_products)
    notify = await svc.notify_flag(user, profile_id) if follow else False
    await session.commit()
    return StoreFollowOut(
        profile_id=card.profile.id,
        following=card.viewer_following,
        followers=card.followers,
        notify_products=notify,
    )


@router.put("/stores/{profile_id}/follow", response_model=StoreFollowOut, summary="Follow a store")
async def follow_store(
    profile_id: uuid.UUID,
    svc: Discovery,
    user: CurrentUser,
    session: DbSession,
    body: StoreFollowIn | None = None,
) -> StoreFollowOut:
    """Signed-in, active member. Its posts show in your "following" tab and weigh more
    in "for you". Verified stores only, not your own. Idempotent. The body is optional:
    `{notify_products}` switches "me prévenir des nouveaux produits" on or off (a notice
    `store.new_product` when the store puts a product online, once per product); sending the
    request again without it leaves the choice as it is.

    Errors: `404 store_page_not_found`, `422 own_store`, `store_not_verified`, `429
    rate_limited`."""
    notify = body.notify_products if body is not None else None
    return await _follow(svc, session, user, profile_id, True, notify)


@router.delete(
    "/stores/{profile_id}/follow", response_model=StoreFollowOut, summary="Unfollow a store"
)
async def unfollow_store(
    profile_id: uuid.UUID, svc: Discovery, user: CurrentUser, session: DbSession
) -> StoreFollowOut:
    """Signed-in, active member. Idempotent (also for stores no longer verified).

    Errors: `404 store_page_not_found` (unknown store), `429 rate_limited`."""
    return await _follow(svc, session, user, profile_id, False)


@router.get("/me/following/stores", response_model=Page[StoreCardOut], summary="Stores I follow")
async def list_followed_stores(
    svc: Discovery,
    user: CurrentUser,
    cursor: CursorParam = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
) -> Page[StoreCardOut]:
    """Signed-in, active member. Most recently followed first (also stores no longer
    verified, to unfollow them). Errors: `422 invalid_cursor`."""
    cards, next_cursor = await svc.followed_stores(user, cursor=cursor, limit=limit)
    return Page[StoreCardOut](items=[StoreCardOut.of(c) for c in cards], next_cursor=next_cursor)


# ---------- search ----------


@router.get("/search", response_model=SearchOut, summary="Search posts, communities, stores")
async def search_community(
    request: Request,
    session: DbSession,
    redis: RedisDep,
    viewer: Viewer,
    pres: Pres,
    q: Annotated[str, Query(min_length=1, max_length=200)],
    type: Literal["posts", "communities", "stores"] | None = None,
    community: Annotated[
        str | None, Query(max_length=48, description="posts in this community only")
    ] = None,
    cursor: CursorParam = None,
    limit: Annotated[int | None, Query(ge=1, le=50)] = None,
) -> SearchOut:
    """Public. Without ?type=: the first results of each section (each with its own
    next_cursor; continue one with ?type=&cursor=). Stores = the verified directory
    only; people are never searchable. Phone numbers are never searched (hint
    lookup_phone: send the user to the phone lookup); a store link returns the matching
    directory store and hint lookup_store.

    Errors: `404 community_not_found`, `422 query_too_short`, `invalid_cursor` (a
    cursor needs ?type=), `429 rate_limited`."""
    result = await SearchService(session, redis, get_crypto()).search(
        viewer,
        q,
        type=type,
        community=community,
        cursor=cursor,
        limit=limit,
        rate_key=_rate_key(viewer, request),
    )
    out = SearchOut(query=result.query, hint=result.hint)
    if result.posts is not None:
        out.posts = Page[PostCardOut](
            items=await pres.post_cards(result.posts.items),
            next_cursor=result.posts.next_cursor,
        )
    if result.communities is not None:
        out.communities = Page[CommunityOut](
            items=await pres.communities(result.communities.items),
            next_cursor=result.communities.next_cursor,
        )
    if result.stores is not None:
        out.stores = Page[StoreCardOut](
            items=[StoreCardOut.of(c) for c in result.stores.items],
            next_cursor=result.stores.next_cursor,
        )
    return out
