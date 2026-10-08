"""Communities API (core): communities, posts, comments, pictures, reactions, follows,
my saved posts / posts / comments.

Reading needs no account (public talk, no personal data); writing does. Feed, search
and store pages: community_feed.py. Reports and the moderators' queue:
community_moderation.py. Shared response models: community_schemas.py.
"""

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Request, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import AppSettings, Claims, CurrentUser, DbSession, RedisDep, require_role
from app.api.v1.community_schemas import (
    CommentOut,
    CommentReactionsOut,
    CommunityOut,
    CommunityRefOut,
    MediaOut,
    MediaUploadOut,
    MyCommentOut,
    Page,
    PostCardOut,
    PostOut,
    PostReactionsOut,
    PostRefOut,
    ReportReasonOut,
    Viewer,
    get_presenter,
)
from app.api.v1.reference import LookupWords
from app.core.rate_limit import hit
from app.models.community import Community, PostKind, ReactionKind
from app.models.users import User
from app.services.community.animateurs import AnimateurRow, AnimateurService
from app.services.community.comments import MAX_DEPTH, CommentService
from app.services.community.communities import CommunityService
from app.services.community.composer import composer_hints
from app.services.community.feed import community_by_slug
from app.services.community.follows import PostFollowService
from app.services.community.for_you import ForYou, ForYouService
from app.services.community.media import MediaService
from app.services.community.moderation import ContentModerationService
from app.services.community.posts import PostInput, PostService
from app.services.community.present import Presenter, member_name
from app.services.community.proposals import ProposalRow, ProposalService
from app.services.community.reactions import ReactionService
from app.services.community.subjects import SubjectService
from app.services.community.week import WeekService
from app.services.lookup_words import names_of
from app.services.settings import get_setting

router = APIRouter(prefix="/api/v1", tags=["community"])

# ---------- dependencies ----------


def get_media_service(
    request: Request, session: DbSession, redis: RedisDep, settings: AppSettings
) -> MediaService:
    state = request.app.state
    return MediaService(session, redis, state.s3, state.s3_public, settings.s3_bucket_evidence)


MediaSvc = Annotated[MediaService, Depends(get_media_service)]


def get_post_service(session: DbSession, redis: RedisDep, media: MediaSvc) -> PostService:
    return PostService(session, redis, media)


def get_comment_service(session: DbSession, redis: RedisDep, media: MediaSvc) -> CommentService:
    return CommentService(session, redis, media)


def get_follow_service(session: DbSession, redis: RedisDep) -> PostFollowService:
    return PostFollowService(session, redis)


def get_reaction_service(session: DbSession, redis: RedisDep) -> ReactionService:
    return ReactionService(session, redis)


def get_community_service(session: DbSession) -> CommunityService:
    return CommunityService(session)


Posts = Annotated[PostService, Depends(get_post_service)]
Comments = Annotated[CommentService, Depends(get_comment_service)]
Follows = Annotated[PostFollowService, Depends(get_follow_service)]
Reactions = Annotated[ReactionService, Depends(get_reaction_service)]
Communities = Annotated[CommunityService, Depends(get_community_service)]
Pres = Annotated[Presenter, Depends(get_presenter)]
Admin = Annotated[User, Depends(require_role("admin"))]
Cursor = Annotated[str | None, Query(max_length=512, description="next_cursor of the last page")]
Limit = Annotated[int, Query(ge=1, le=50)]

# ---------- reference ----------


class PostKindOut(BaseModel):
    code: str
    label: str  # the older field (the English name); `name` has it in fr / ar / en
    name: LookupWords
    store_only: bool  # needs a verified store (store_profile_id); only these take a price


class ReactionKindOut(BaseModel):
    code: str
    label: str  # the older field (the English name); `name` has it in fr / ar / en
    name: LookupWords
    targets: list[Literal["post", "comment"]]  # what it can be put on


class CommunityLimitsOut(BaseModel):
    max_depth: int  # replies nest up to this depth
    title_max_chars: int
    body_max_chars: int
    comment_max_chars: int
    media_per_post: int
    media_per_comment: int
    media_max_mb: int
    media_mimes: list[str]
    files_per_comment: int  # files (a PDF) in one reply; 0 = none. Posts take none.
    file_mimes: list[str]  # empty when replies take no file
    file_max_mb: int


class CommunityReferenceOut(BaseModel):
    post_kinds: list[PostKindOut]
    reaction_kinds: list[ReactionKindOut]
    report_reasons: list[ReportReasonOut]
    limits: CommunityLimitsOut


@router.get(
    "/community/reference",
    response_model=CommunityReferenceOut,
    summary="Community reference data",
)
async def get_community_reference(session: DbSession) -> CommunityReferenceOut:
    """Public, no sign-in. Everything the composer and the reaction buttons need: post
    kinds (which need a store), reaction kinds per target, report reasons and limits
    (from the lookup tables and settings, never hardcoded in the app)."""
    targets = dict(await get_setting(session, "community_reaction_targets"))
    kinds = await session.scalars(select(PostKind).where(PostKind.active).order_by(PostKind.code))
    reactions = await session.scalars(
        select(ReactionKind).where(ReactionKind.active).order_by(ReactionKind.code)
    )
    reasons = await ContentModerationService(session).reasons()  # "other" last

    async def num(key: str) -> int:
        return int(await get_setting(session, key))

    return CommunityReferenceOut(
        post_kinds=[
            PostKindOut(
                code=k.code,
                label=k.label,
                name=LookupWords(**names_of(k, k.label)),
                store_only=k.store_only,
            )
            for k in kinds
        ],
        reaction_kinds=[
            ReactionKindOut(
                code=r.code,
                label=r.label,
                name=LookupWords(**names_of(r, r.label)),
                targets=[t for t in ("post", "comment") if r.code in targets.get(t, [])],
            )
            for r in reactions
        ],
        report_reasons=[ReportReasonOut.of(r) for r in reasons],
        limits=CommunityLimitsOut(
            max_depth=MAX_DEPTH,
            title_max_chars=await num("community_title_max_chars"),
            body_max_chars=await num("community_body_max_chars"),
            comment_max_chars=await num("community_comment_max_chars"),
            media_per_post=await num("community_media_per_post"),
            media_per_comment=await num("community_media_per_comment"),
            media_max_mb=await num("community_media_max_mb"),
            media_mimes=list(await get_setting(session, "community_media_mimes")),
            files_per_comment=await num("community_files_per_comment"),
            file_mimes=[str(m) for m in await get_setting(session, "community_media_file_mimes")]
            if await num("community_files_per_comment") > 0
            else [],
            file_max_mb=await num("community_media_file_max_mb"),
        ),
    )


# ---------- communities ----------


class CommunityIn(BaseModel):
    slug: str = Field(min_length=2, max_length=48, description="lowercase, digits, dashes")
    name: str = Field(min_length=2, max_length=80)
    description: str = Field(default="", max_length=2000)
    category: str | None = Field(default=None, max_length=32)
    icon: str | None = Field(default=None, max_length=32, description="icon name for the UI")
    product_category_code: str | None = Field(
        default=None,
        max_length=32,
        description="a product category: stores share their products in this community (COM-4)",
    )


class CommunityPatchIn(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=80)
    description: str | None = Field(default=None, max_length=2000)
    category: str | None = Field(default=None, max_length=32)
    icon: str | None = Field(default=None, max_length=32)
    product_category_code: str | None = Field(
        default=None, max_length=32, description="null makes it a help community again"
    )


class ArchiveIn(BaseModel):
    reason: str | None = Field(default=None, max_length=500)


@router.get("/communities", response_model=list[CommunityOut], summary="List communities")
async def list_communities(
    svc: Communities,
    pres: Pres,
    include_archived: Annotated[
        bool, Query(description="also archived (read-only) ones, listed last")
    ] = False,
) -> list[CommunityOut]:
    """Public, no sign-in (a token fills `viewer.following`). All communities, most
    members first, with member and post counts (a short list: no paging)."""
    return await pres.communities(await svc.list_all(include_archived))


class SubjectOut(BaseModel):
    key: str  # a code: the lexicon's key (translate it), or the word itself for a hashtag
    label: str  # the default text of the subject (French for the keyword lexicon)
    posts: int  # visible posts of the period that carry it


# Before /communities/{slug}: "subjects" would otherwise be read as a slug.
@router.get(
    "/communities/subjects", response_model=list[SubjectOut], summary="Subjects of the week"
)
async def list_community_subjects(
    session: DbSession,
    redis: RedisDep,
    community: Annotated[
        str | None, Query(max_length=48, description="one community's slug (default: all)")
    ] = None,
    days: Annotated[int, Query(ge=1, le=90, description="at most community_subjects_max_days")] = 7,
) -> list[SubjectOut]:
    """Public, no sign-in. What people talk about: short subjects with the number of posts
    that carry them, most talked about first. Found in the text of visible posts (a keyword
    lexicon, #hashtags, AI topics); a subject needs several posts, and a phone number, a
    label word, a store's name or a member's nickname is never one: subjects, never stores or
    people. Click one to filter the feed (the app filters on the subject's posts).

    Errors: `404 community_not_found`."""
    found = None
    if community is not None:
        found = await community_by_slug(session, community, include_archived=True)
    subjects = await SubjectService(session, redis).subjects(found, days)
    return [SubjectOut(key=x.key, label=x.label, posts=x.posts) for x in subjects]


@router.get("/communities/{slug}", response_model=CommunityOut, summary="One community")
async def get_community(slug: str, svc: Communities, pres: Pres) -> CommunityOut:
    """Public, no sign-in. One community by its slug, archived ones too (read-only).
    Its posts: `listFeed` with ?community=slug.

    Errors: `404 community_not_found`."""
    return await pres.community(await svc.get(slug))


@router.post(
    "/communities",
    response_model=CommunityOut,
    status_code=status.HTTP_201_CREATED,
    summary="Create a community",
)
async def create_community(
    body: CommunityIn, admin: Admin, svc: Communities, pres: Pres
) -> CommunityOut:
    """Admin only. Creates a community (audited). `product_category_code` makes it a category
    community: stores may share their products there.

    Errors: `403 forbidden`, `409 slug_taken`, `422 invalid_slug`, `invalid_category`."""
    community = await svc.create(
        admin,
        body.slug,
        body.name,
        description=body.description,
        category=body.category,
        icon=body.icon,
        product_category_code=body.product_category_code,
    )
    await svc.s.commit()
    return await pres.community(community)


@router.patch("/communities/{slug}", response_model=CommunityOut, summary="Edit a community")
async def edit_community(
    slug: str, body: CommunityPatchIn, admin: Admin, svc: Communities, pres: Pres
) -> CommunityOut:
    """Admin only. Edits name, description, category, icon and the product category it is tied to
    (audited; the slug never changes).

    Errors: `403 forbidden`, `404 community_not_found`, `422 invalid_name`,
    `invalid_category`."""
    community = await svc.edit(admin, slug, body.model_dump(exclude_unset=True))
    await svc.s.commit()
    return await pres.community(community)


@router.put(
    "/communities/{slug}/archived", response_model=CommunityOut, summary="Archive a community"
)
async def archive_community(
    slug: str, body: ArchiveIn, admin: Admin, svc: Communities, pres: Pres
) -> CommunityOut:
    """Admin only. Archives it: read only (no new posts, comments or followers) and
    out of the feed tabs; audited. Idempotent.

    Errors: `403 forbidden`, `404 community_not_found`."""
    community = await svc.set_archived(admin, slug, True, body.reason)
    await svc.s.commit()
    return await pres.community(community)


@router.delete(
    "/communities/{slug}/archived", response_model=CommunityOut, summary="Unarchive a community"
)
async def unarchive_community(
    slug: str, admin: Admin, svc: Communities, pres: Pres
) -> CommunityOut:
    """Admin only. Opens an archived community again (audited). Idempotent.

    Errors: `403 forbidden`, `404 community_not_found`."""
    community = await svc.set_archived(admin, slug, False)
    await svc.s.commit()
    return await pres.community(community)


@router.put("/communities/{slug}/follow", response_model=CommunityOut, summary="Follow a community")
async def follow_community(
    slug: str, user: CurrentUser, svc: Communities, pres: Pres
) -> CommunityOut:
    """Signed-in, active member. Its posts show in your "following" tab and weigh
    more in "for you". Idempotent (member_count counts each member once).

    Errors: `404 community_not_found`, `409 community_archived`."""
    community = await svc.follow(user, slug)
    await svc.s.commit()
    return await pres.community(community)


@router.delete(
    "/communities/{slug}/follow", response_model=CommunityOut, summary="Unfollow a community"
)
async def unfollow_community(
    slug: str, user: CurrentUser, svc: Communities, pres: Pres
) -> CommunityOut:
    """Signed-in, active member. Stop following (archived communities too).
    Idempotent. Errors: `404 community_not_found`."""
    community = await svc.unfollow(user, slug)
    await svc.s.commit()
    return await pres.community(community)


class PulseDayOut(BaseModel):
    date: date  # a Tunis day
    posts: int  # visible posts written that day


class MyCommunityOut(CommunityOut):
    """A community I follow, with what moved there."""

    new_since_visit: int  # posts by others since my last visit (since I joined, if never opened)
    unanswered: int  # questions there still without a visible reply
    last_visit_at: datetime | None
    pulse: list[PulseDayOut]  # posts per day, the last 7 Tunis days, oldest first


@router.get("/me/communities", response_model=list[MyCommunityOut], summary="Communities I follow")
async def list_my_communities(
    user: CurrentUser, svc: Communities, pres: Pres, session: DbSession
) -> list[MyCommunityOut]:
    """Signed-in, active member. The communities you follow, by name, each with how many posts
    are new since your last visit (`POST /communities/{slug}/visit` moves it), its questions
    without a reply, and the week's pulse (posts per day) for the little bars."""
    rows = await svc.following(user)
    stats = await WeekService(session).my_stats(user, rows)
    return [
        MyCommunityOut(
            **out.model_dump(),
            new_since_visit=stats[row.id].new_since_visit,
            unanswered=stats[row.id].unanswered,
            last_visit_at=stats[row.id].last_visit_at,
            pulse=[PulseDayOut(date=d.date, posts=d.posts) for d in stats[row.id].pulse],
        )
        for row, out in zip(rows, await pres.communities(rows), strict=True)
    ]


class PostCountOut(BaseModel):
    post: PostRefOut  # open it, or open the feed of its community
    count: int  # new comments / replies on it
    last_at: datetime


class CountedPostsOut(BaseModel):
    count: int  # every unread one (the lines below are the newest posts)
    posts: list[PostCountOut]


class AcceptedAnswerOut(BaseModel):
    post: PostRefOut
    comment_id: uuid.UUID | None
    at: datetime


class AcceptedAnswersOut(BaseModel):
    count: int
    items: list[AcceptedAnswerOut]


class CommunityNewOut(BaseModel):
    community: CommunityRefOut
    posts: int  # new since your last visit
    unanswered: int  # questions without a reply (not yours)


class NewInMyCommunitiesOut(BaseModel):
    posts: int  # all of them
    unanswered: int
    communities: list[CommunityNewOut]  # those with something new or waiting


class AnimatedOut(BaseModel):
    community: CommunityRefOut
    open_reports: int  # posts and replies reported by members or the AI, no decision yet


class ForYouOut(BaseModel):
    """What moved for you in the communities: counts and ids, the app writes the words. Each
    line opens the feed (`GET /feed?community=slug`) or the post."""

    answers_to_my_posts: CountedPostsOut  # comments on my posts (unread notifications)
    replies_to_my_comments: CountedPostsOut  # replies to my comments (unread notifications)
    accepted: AcceptedAnswersOut  # my answers marked as the best one (unread notifications)
    new_in_my_communities: NewInMyCommunitiesOut
    animated: list[AnimatedOut]  # communities I animate (empty for most members)


def _for_you_out(result: ForYou) -> ForYouOut:
    def ref(post, community: Community) -> PostRefOut:
        return PostRefOut(
            id=post.id,
            title=post.title,
            kind=post.kind,
            community=Presenter.community_ref(community),
        )

    def counted(c) -> CountedPostsOut:
        return CountedPostsOut(
            count=c.count,
            posts=[
                PostCountOut(post=ref(x.post, x.community), count=x.count, last_at=x.last_at)
                for x in c.posts
            ],
        )

    return ForYouOut(
        answers_to_my_posts=counted(result.answers_to_my_posts),
        replies_to_my_comments=counted(result.replies_to_my_comments),
        accepted=AcceptedAnswersOut(
            count=result.accepted_count,
            items=[
                AcceptedAnswerOut(post=ref(x.post, x.community), comment_id=x.comment_id, at=x.at)
                for x in result.accepted
            ],
        ),
        new_in_my_communities=NewInMyCommunitiesOut(
            posts=result.new_posts,
            unanswered=result.unanswered_questions,
            communities=[
                CommunityNewOut(
                    community=Presenter.community_ref(x.community),
                    posts=x.posts,
                    unanswered=x.unanswered,
                )
                for x in result.new_in_my_communities
            ],
        ),
        animated=[
            AnimatedOut(community=Presenter.community_ref(x.community), open_reports=x.open_reports)
            for x in result.animated
        ],
    )


@router.get(
    "/me/communities/for-you",
    response_model=ForYouOut,
    summary="What moved for me in the communities",
)
async def get_my_communities_for_you(user: CurrentUser, session: DbSession) -> ForYouOut:
    """Signed-in, active member. The lines of "for you here": new comments on your posts and
    replies to your comments (your unread notifications), answers of yours marked as the best,
    new posts since your last visit and questions without a reply in the communities you follow,
    and, for an animateur, the content of their communities waiting for a look (a count only).
    Counts and ids: nothing here lists or ranks a person."""
    return _for_you_out(await ForYouService(session).for_you(user))


# ---------- posts ----------


class PostIn(BaseModel):
    community: str = Field(max_length=48, description="community slug")
    kind: str = Field(default="discussion", max_length=24)
    title: str = Field(
        default="",
        max_length=200,
        description="3 to 200 characters; kind shared_dispute may leave it empty (the "
        "dispute's public title is used)",
    )
    case_number: str | None = Field(
        default=None,
        max_length=24,
        description="kind shared_dispute only: the public dispute to share (TL-2026-0143)",
    )
    body: str = Field(default="", max_length=10000)
    media_ids: list[uuid.UUID] = Field(default_factory=list, max_length=20)
    price: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=3)
    store_profile_id: uuid.UUID | None = Field(
        default=None, description="post as this verified store you own (GET /stores/mine)"
    )
    language: str | None = Field(default=None, max_length=8, description="ar|derja|fr|en")
    product_id: uuid.UUID | None = Field(
        default=None,
        description="kind shared_product only: the product to share (a Marché product id)",
    )
    product_card: Literal["big", "mini"] | None = Field(
        default=None, description="kind shared_product only: a big card or a mini line"
    )


class PostPatchIn(BaseModel):
    title: str | None = Field(default=None, min_length=3, max_length=200)
    body: str | None = Field(default=None, max_length=10000)
    price: Decimal | None = Field(
        default=None, ge=0, max_digits=12, decimal_places=3, description="null clears it"
    )


class AcceptIn(BaseModel):
    comment_id: uuid.UUID


@router.post(
    "/posts", response_model=PostOut, status_code=status.HTTP_201_CREATED, summary="Create a post"
)
async def create_post(body: PostIn, user: CurrentUser, svc: Posts, pres: Pres) -> PostOut:
    """Signed-in, active member (store_post kinds: as a verified store you own, via
    `store_profile_id`; the post then shows the store, never you). Pictures: upload
    them first (`createMediaUpload`, PUT, `completeMediaUpload`), then pass media_ids (a
    picture where a phone number is visible must be masked first: `maskMedia`). Text rules:
    no phone numbers, no labels on people (describe facts or file a claim).

    Kind `shared_dispute` (COM-3): shares a public dispute with `case_number` (and your own
    words in `body`; `title` may stay empty). Only a party to the dispute can share it (the
    buyer who filed it, or the reported store / company), always under your own nickname (never
    as a store), once per dispute per community, with no photo of its own: the post shows the
    live public card of the dispute (`shared_dispute`: masked, the buyer is "Acheteur") and
    nothing else. The other side is told (`community.dispute_shared`). A private claim (a
    person, a buyer, a number, a delivery agent), or one pulled back, can't be shared.

    Kind `shared_product` (COM-4): shares a published product of the Marché with `product_id` and
    the shape of its card, `product_card` `big` or `mini` (and your own words in `body`; `title`
    may stay empty: the product's name is used). Anyone may share one, under their own nickname;
    pictures (`media_ids`) are allowed like in any post. The post's card (`shared_product`) is the
    product's live Marché card: today's price and stock, `verified_purchase` false until orders
    exist; `available` false once the product is no longer on the Marché. When the poster owns the
    product's store, the post is the store's ("publication de boutique", shown as the store), only
    in a category community (a community tied to a product category) and at most
    `store_product_posts_per_day` per store per community per day (never a paid boost).

    Errors: `404 community_not_found`, `dispute_not_found`, `product_not_found`, `409
    community_archived`, `not_a_category_community` (a store's product, a help community),
    `already_shared` (+ `post_id`), `media_in_use` (a picture that is on a review),
    `403 store_required`, `not_your_store`, `not_a_party`,
    `posting_paused` (+ `until`), `422 phone_number_not_allowed` / `accusation_not_allowed`
    (+ `suggest`: `file_claim` | `remove_phone`, `field`, `spans`, `label_words`),
    `invalid_kind`, `invalid_title`, `body_too_long`, `price_not_allowed`, `too_many_media`,
    `media_invalid`, `media_flagged` (+ `media_ids`), `file_not_allowed`, `case_number_required`,
    `case_number_not_allowed`, `store_not_allowed`, `media_not_allowed` (shared disputes);
    `product_required`, `product_card_required`, `product_not_allowed` (shared products);
    `429 rate_limited` (+ `action`, `window`, `limit`, `retry_after_seconds`),
    `store_product_post_limit` (a store's second product post in a community today)."""
    post = await svc.create(
        user,
        PostInput(
            community=body.community,
            kind=body.kind,
            title=body.title,
            body=body.body,
            media_ids=body.media_ids,
            price=body.price,
            store_profile_id=body.store_profile_id,
            language=body.language,
            case_number=body.case_number,
            product_id=body.product_id,
            product_card=body.product_card,
        ),
    )
    await svc.s.commit()
    return await pres.post(post)


class ComposerIn(BaseModel):
    title: str = Field(max_length=200)
    body: str = Field(default="", max_length=10000)
    post_id: uuid.UUID | None = Field(
        default=None, description="editing this post: leave it out of the similar posts"
    )


class CommunityHintOut(BaseModel):
    community: CommunityRefOut
    score: float  # 0..1, share of the similar posts found there


class ComposerHintsOut(BaseModel):
    communities: list[CommunityHintOut]  # best first (at most 3)
    similar: list[PostCardOut]  # answered ones first (at most 5)
    engine: Literal["local", "rules"]  # rules = no hint (short text or AI off)


@router.post(
    "/community/composer-hints",
    response_model=ComposerHintsOut,
    summary="Hints while writing a post",
)
async def get_composer_hints(
    body: ComposerIn, user: CurrentUser, session: DbSession, redis: RedisDep, pres: Pres
) -> ComposerHintsOut:
    """Signed-in, active member. While writing a post (debounce it: rate-limited like the
    live text check): the communities where similar posts live, and similar posts already
    written, answered ones first ("a similar question was already answered"). Local AI,
    shown at once; hints only, the member decides. Empty lists when the text is short or
    the AI module is off.

    Errors: `429 rate_limited`."""
    limit = int(await get_setting(session, "community_text_checks_per_user_per_hour"))
    await hit(redis, f"community:composer:{user.id}", limit, 3600)
    hints = await composer_hints(session, body.title, body.body, exclude_id=body.post_id)
    cards = await pres.post_cards(hints.similar)
    await session.commit()
    return ComposerHintsOut(
        communities=[
            CommunityHintOut(community=Presenter.community_ref(h.community), score=h.score)
            for h in hints.communities
        ],
        similar=cards,
        engine=hints.engine,
    )


@router.get("/posts/{post_id}", response_model=PostOut, summary="Read a post")
async def get_post(post_id: uuid.UUID, viewer: Viewer, svc: Posts, pres: Pres) -> PostOut:
    """Public, no sign-in. The full post with all its pictures (and their photo facts),
    store mentions and the accepted answer of a question. Counts one view per
    signed-in reader (not the author). Hidden / removed posts: only their author and
    staff (with `removal_reason`).

    Errors: `404 post_not_found`."""
    post = await svc.get(post_id, viewer)
    if await svc.record_view(post, viewer):
        await svc.s.commit()
    return await pres.post(post)


@router.patch("/posts/{post_id}", response_model=PostOut, summary="Edit a post")
async def edit_post(
    post_id: uuid.UUID, body: PostPatchIn, user: CurrentUser, svc: Posts, pres: Pres
) -> PostOut:
    """The author only. Edits title, text or price (store posts; `price: null` clears
    it). Sets edited_at; same text rules as `createPost`.

    Errors: `404 post_not_found`, `409 post_not_editable` (hidden by moderators), `422
    phone_number_not_allowed` / `accusation_not_allowed` (+ `suggest`, `field`,
    `spans`), `invalid_title`, `body_too_long`, `price_not_allowed`."""
    post = await svc.edit(
        user,
        post_id,
        title=body.title,
        body=body.body,
        price=body.price,
        clear_price="price" in body.model_fields_set and body.price is None,
    )
    await svc.s.commit()
    return await pres.post(post)


@router.delete("/posts/{post_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Delete my post")
async def delete_post(post_id: uuid.UUID, user: CurrentUser, svc: Posts) -> Response:
    """The author only. The post disappears (kept with status removed, history over
    overwrite). Idempotent. Errors: `404 post_not_found`."""
    await svc.delete(user, post_id)
    await svc.s.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/posts/{post_id}/comments", response_model=Page[CommentOut], summary="A post's comment tree"
)
async def list_post_comments(
    post_id: uuid.UUID,
    viewer: Viewer,
    posts: Posts,
    comments: Comments,
    pres: Pres,
    sort: Literal["best", "new", "old"] = "best",
    cursor: Cursor = None,
    limit: Limit = 20,
) -> Page[CommentOut]:
    """Public, no sign-in. A page of top-level comments (best sort: the accepted answer
    first), each with its replies nested (up to depth 8). `more_replies` > 0: open
    `getComment` for the rest of that thread. Removed comments that still have replies
    stay as placeholders (no author, empty body).

    Errors: `404 post_not_found`, `422 invalid_cursor`."""
    post = await posts.get(post_id, viewer)
    roots, descendants, next_cursor = await comments.tree(
        post, viewer, sort=sort, cursor=cursor, limit=limit
    )
    items = await pres.comments(roots, descendants, accepted_id=post.accepted_comment_id)
    return Page[CommentOut](items=items, next_cursor=next_cursor)


@router.put("/posts/{post_id}/accepted-answer", response_model=PostOut, summary="Accept an answer")
async def accept_answer(
    post_id: uuid.UUID, body: AcceptIn, user: CurrentUser, svc: Comments, pres: Pres
) -> PostOut:
    """The author of a question post. Marks the best answer (pinned first; the
    commenter is notified: `community.answer_accepted`). Not your own comment.

    Errors: `404 post_not_found`, `comment_not_found`, `403 not_post_author`, `422
    not_a_question`, `own_answer`."""
    post = await svc.accept(user, post_id, body.comment_id)
    await svc.s.commit()
    return await pres.post(post)


@router.delete(
    "/posts/{post_id}/accepted-answer", response_model=PostOut, summary="Remove the accepted answer"
)
async def unaccept_answer(
    post_id: uuid.UUID, user: CurrentUser, svc: Comments, pres: Pres
) -> PostOut:
    """The author of the post. Removes the accepted-answer mark. Idempotent.

    Errors: `404 post_not_found`, `403 not_post_author`."""
    post = await svc.accept(user, post_id, None)
    await svc.s.commit()
    return await pres.post(post)


class PostFollowOut(BaseModel):
    post_id: uuid.UUID
    following: bool


@router.put(
    "/posts/{post_id}/follow", response_model=PostFollowOut, summary="Follow a post (new replies)"
)
async def follow_post(post_id: uuid.UUID, user: CurrentUser, svc: Follows) -> PostFollowOut:
    """Signed-in, active member. You are told about new replies on this post
    (`community.followed_reply`: one unread notification per post, more replies wait behind
    it). Idempotent; `viewer.following` on the post says whether you follow it. Following
    changes nothing about ranking.

    Errors: `404 post_not_found`, `409 community_archived`, `429 rate_limited`."""
    following = await svc.set_follow(user, post_id, True)
    await svc.s.commit()
    return PostFollowOut(post_id=post_id, following=following)


@router.delete(
    "/posts/{post_id}/follow", response_model=PostFollowOut, summary="Stop following a post"
)
async def unfollow_post(post_id: uuid.UUID, user: CurrentUser, svc: Follows) -> PostFollowOut:
    """Signed-in, active member. Stop following (also a post that was hidden or whose
    community was archived). Idempotent. Errors: `404 post_not_found`, `429 rate_limited`."""
    following = await svc.set_follow(user, post_id, False)
    await svc.s.commit()
    return PostFollowOut(post_id=post_id, following=following)


# ---------- comments ----------


class CommentIn(BaseModel):
    body: str = Field(min_length=1, max_length=5000)
    parent_id: uuid.UUID | None = Field(default=None, description="reply to this comment")
    media_ids: list[uuid.UUID] = Field(default_factory=list, max_length=10)
    store_profile_id: uuid.UUID | None = Field(
        default=None, description="answer as this verified store you own"
    )


class CommentPatchIn(BaseModel):
    body: str = Field(min_length=1, max_length=5000)


@router.post(
    "/posts/{post_id}/comments",
    response_model=CommentOut,
    status_code=status.HTTP_201_CREATED,
    summary="Comment or reply",
)
async def create_comment(
    post_id: uuid.UUID, body: CommentIn, user: CurrentUser, svc: Comments, pres: Pres
) -> CommentOut:
    """Signed-in, active member (optionally as a verified store you own). Comment on a
    post, or reply to a comment (`parent_id`, up to depth 8). Same text rules as
    `createPost`. Notifies the post's author (`community.comment`) or the parent's
    author (`community.reply`), the members it names (`community.mention`) and the
    followers of the post (`community.followed_reply`), each person once.

    Attachments (COM-6): `media_ids` of pictures (at most `limits.media_per_comment`; a picture
    where a phone number is visible is refused until it is masked) and of one file (a PDF,
    `limits.files_per_comment`, 5 MB), all sent first with `createMediaUpload` and
    `completeMediaUpload`.
    Mentions: store links and `@handle` of a verified store, and `@nickname` of an active
    member, are kept on the comment (`mentions`, `member_mentions`); typed by the writer,
    never suggested.

    Errors: `404 post_not_found`, `comment_not_found` (parent), `409
    community_archived`, `media_in_use` (a picture that is on a review), `403 not_your_store`,
    `posting_paused`, `422
    phone_number_not_allowed` / `accusation_not_allowed` (+ `suggest`, `field`,
    `spans`, `label_words`), `thread_too_deep`, `invalid_body`, `too_many_media`,
    `too_many_files`, `file_not_allowed`, `media_invalid`, `media_flagged` (+ `media_ids`);
    `429 rate_limited`."""
    comment = await svc.create(
        user,
        post_id,
        body.body,
        parent_id=body.parent_id,
        media_ids=body.media_ids,
        store_profile_id=body.store_profile_id,
    )
    await svc.s.commit()
    return await pres.comment(comment)


@router.get("/comments/{comment_id}", response_model=CommentOut, summary="A comment thread")
async def get_comment(
    comment_id: uuid.UUID,
    viewer: Viewer,
    svc: Comments,
    pres: Pres,
    sort: Literal["best", "new", "old"] = "best",
) -> CommentOut:
    """Public, no sign-in. One comment with all its replies (the "continue this
    thread" view). A removed comment comes back as a placeholder.

    Errors: `404 comment_not_found`."""
    comment = await svc.get(comment_id, viewer)
    return await pres.comment(comment, await svc.descendants([comment.id], viewer, sort))


@router.patch("/comments/{comment_id}", response_model=CommentOut, summary="Edit a comment")
async def edit_comment(
    comment_id: uuid.UUID, body: CommentPatchIn, user: CurrentUser, svc: Comments, pres: Pres
) -> CommentOut:
    """The author only. Edits the text (sets edited_at); same text rules as posts.

    Errors: `404 comment_not_found`, `409 comment_not_editable` (hidden by moderators),
    `422 phone_number_not_allowed` / `accusation_not_allowed` (+ `suggest`, `spans`),
    `invalid_body`."""
    comment = await svc.edit(user, comment_id, body.body)
    await svc.s.commit()
    return await pres.comment(comment)


@router.delete(
    "/comments/{comment_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Delete my comment"
)
async def delete_comment(comment_id: uuid.UUID, user: CurrentUser, svc: Comments) -> Response:
    """The author only. The comment disappears (kept with status removed; its replies
    stay, under a placeholder). Idempotent. Errors: `404 comment_not_found`."""
    await svc.delete(user, comment_id)
    await svc.s.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------- reactions ----------


@router.put(
    "/posts/{post_id}/reactions/{kind}", response_model=PostReactionsOut, summary="React to a post"
)
async def react_to_post(
    post_id: uuid.UUID, kind: str, user: CurrentUser, claims: Claims, svc: Reactions, pres: Pres
) -> PostReactionsOut:
    """Signed-in, active member. Upvote / save / share a post (kinds per target:
    `getCommunityReference`). Idempotent. Anti-abuse: `counted` false = kept for you
    (your saves, your highlight) but not counted in the counters and ranking (own
    content or your store's, account younger than the setting, another account on the
    same device already counted). Reactions never touch tiers, facts or ratings.

    Errors: `404 post_not_found`, `422 invalid_reaction`, `429 rate_limited`."""
    result = await svc.react(user, "post", post_id, kind, session_id=claims.session_id)
    await svc.s.commit()
    return await pres.post_reactions(result.target, result.counted)


@router.delete(
    "/posts/{post_id}/reactions/{kind}",
    response_model=PostReactionsOut,
    summary="Remove my reaction to a post",
)
async def remove_post_reaction(
    post_id: uuid.UUID, kind: str, user: CurrentUser, svc: Reactions, pres: Pres
) -> PostReactionsOut:
    """Signed-in, active member. Removes your reaction (e.g. unsave). Idempotent.

    Errors: `404 post_not_found`, `422 invalid_reaction`."""
    result = await svc.unreact(user, "post", post_id, kind)
    await svc.s.commit()
    return await pres.post_reactions(result.target, result.counted)


@router.put(
    "/comments/{comment_id}/reactions/{kind}",
    response_model=CommentReactionsOut,
    summary="React to a comment",
)
async def react_to_comment(
    comment_id: uuid.UUID,
    kind: str,
    user: CurrentUser,
    claims: Claims,
    svc: Reactions,
    pres: Pres,
) -> CommentReactionsOut:
    """Signed-in, active member. Upvote / mark helpful a comment. Idempotent; same
    anti-abuse rules as `reactToPost` (`counted`).

    Errors: `404 comment_not_found`, `422 invalid_reaction`, `429 rate_limited`."""
    result = await svc.react(user, "comment", comment_id, kind, session_id=claims.session_id)
    await svc.s.commit()
    return await pres.comment_reactions(result.target, result.counted)


@router.delete(
    "/comments/{comment_id}/reactions/{kind}",
    response_model=CommentReactionsOut,
    summary="Remove my reaction to a comment",
)
async def remove_comment_reaction(
    comment_id: uuid.UUID, kind: str, user: CurrentUser, svc: Reactions, pres: Pres
) -> CommentReactionsOut:
    """Signed-in, active member. Removes your reaction. Idempotent.

    Errors: `404 comment_not_found`, `422 invalid_reaction`."""
    result = await svc.unreact(user, "comment", comment_id, kind)
    await svc.s.commit()
    return await pres.comment_reactions(result.target, result.counted)


# ---------- media ----------


class MediaUploadIn(BaseModel):
    mime: str = Field(
        max_length=64,
        description="image/jpeg, image/png, image/webp, image/heic; application/pdf for a "
        "file in a reply (GET /community/reference: limits.file_mimes)",
    )
    size_bytes: int = Field(gt=0)


class MediaMaskIn(BaseModel):
    kinds: list[Literal["phone", "face"]] = Field(
        default=["phone", "face"],
        max_length=2,
        description="what to cover: the lines with a phone number, the faces (as found by the "
        "automatic check: `check.phones`, `check.faces`)",
    )


@router.post(
    "/media/uploads",
    response_model=MediaUploadOut,
    status_code=status.HTTP_201_CREATED,
    summary="Start a picture upload",
)
async def create_media_upload(
    body: MediaUploadIn, user: CurrentUser, svc: MediaSvc, pres: Pres
) -> MediaUploadOut:
    """Signed-in, active member. Step 1 of a post / comment picture: returns an upload
    URL; PUT the exact bytes to it with exactly `headers` (no Authorization header),
    then call `completeMediaUpload`. Types and size: `getCommunityReference` limits (a PDF
    is only for a reply, 5 MB at most).

    Errors: `422 invalid_file_type`, `file_too_large`; `429 rate_limited` (uploads per
    day)."""
    ticket = await svc.create_upload(user, body.mime, body.size_bytes)
    await svc.s.commit()
    return MediaUploadOut(
        media=(await pres.media([ticket.media]))[0],
        upload_url=ticket.upload_url,
        headers=ticket.headers,
        expires_in=ticket.expires_in,
    )


@router.post(
    "/media/{media_id}/complete", response_model=MediaOut, summary="Finish a picture upload"
)
async def complete_media_upload(
    media_id: uuid.UUID, user: CurrentUser, svc: MediaSvc, pres: Pres
) -> MediaOut:
    """The uploader. Step 2, after the PUT: the server checks the real type (magic
    bytes) and size, and makes a clean JPEG copy (no EXIF/GPS) + thumbnail
    (`status: ready`); a PDF is kept as sent, from a frozen copy. A picture also goes through
    the automatic check (`check`: a phone number visible on it = `state: flag`, with the boxes;
    faces are shown too). Then pass the id in `media_ids` of a post or comment (once).
    Idempotent once ready.

    Errors: `404 media_not_found`, `400 upload_missing` (PUT not done yet: retry),
    `media_rejected` (upload again), `422 upload_mismatch`, `invalid_file_type`,
    `invalid_image`."""
    media = await svc.complete(user, media_id)
    await svc.s.commit()
    return (await pres.media([media]))[0]


@router.post(
    "/media/{media_id}/mask", response_model=MediaOut, summary="Cover the numbers and faces"
)
async def mask_media(
    media_id: uuid.UUID,
    user: CurrentUser,
    svc: MediaSvc,
    pres: Pres,
    body: MediaMaskIn | None = None,
) -> MediaOut:
    """The uploader, on a picture not published yet. Covers with solid boxes what the
    automatic check found (`kinds`: the lines with a phone number, the faces; default both)
    and replaces the clean copy and its thumbnail (the unmasked copy is gone); `check.state`
    becomes `masked` once nothing blocking is left. Then the picture can join a post or reply.

    Errors: `404 media_not_found`, `409 media_attached`, `422 not_maskable` (a file, or the
    check did not run), `nothing_to_mask`."""
    kinds = (body or MediaMaskIn()).kinds
    media = await svc.mask(user, media_id, kinds)
    await svc.s.commit()
    return (await pres.media([media]))[0]


# ---------- me ----------


@router.get("/me/saved", response_model=Page[PostCardOut], summary="My saved posts")
async def list_my_saved_posts(
    user: CurrentUser, svc: Posts, pres: Pres, cursor: Cursor = None, limit: Limit = 20
) -> Page[PostCardOut]:
    """Signed-in, active member. Posts you saved (reaction `save`, still visible), last
    saved first. Errors: `422 invalid_cursor`."""
    posts, next_cursor = await svc.saved(user, cursor, limit)
    return Page[PostCardOut](items=await pres.post_cards(posts), next_cursor=next_cursor)


@router.get("/me/posts", response_model=Page[PostCardOut], summary="My posts")
async def list_my_posts(
    user: CurrentUser, svc: Posts, pres: Pres, cursor: Cursor = None, limit: Limit = 20
) -> Page[PostCardOut]:
    """Signed-in, active member. Your posts, newest first (with their status if a
    moderator hid or removed one; the ones you deleted are left out).

    Errors: `422 invalid_cursor`."""
    posts, next_cursor = await svc.my_posts(user, cursor, limit)
    return Page[PostCardOut](items=await pres.post_cards(posts), next_cursor=next_cursor)


@router.get("/me/comments", response_model=Page[MyCommentOut], summary="My comments")
async def list_my_comments(
    user: CurrentUser, svc: Comments, pres: Pres, cursor: Cursor = None, limit: Limit = 20
) -> Page[MyCommentOut]:
    """Signed-in, active member. Your comments, newest first, each with its post (the
    ones you deleted are left out). Errors: `422 invalid_cursor`."""
    rows, next_cursor = await svc.mine(user, cursor, limit)
    return Page[MyCommentOut](items=await pres.my_comments(rows), next_cursor=next_cursor)


# ---------- proposals: "a community is missing?" (COM-1) ----------


class ProposalIn(BaseModel):
    name: str = Field(max_length=80, description="its name, e.g. Électroménager")
    description: str = Field(
        default="", max_length=2000, description="what people talk about there"
    )
    reason: str = Field(default="", max_length=1000, description="why it is missing (optional)")


class ProposalOut(BaseModel):
    id: uuid.UUID
    name: str
    description: str
    reason: str
    status: Literal["pending", "accepted", "refused"]
    created_at: datetime
    decided_at: datetime | None
    decision_reason: str | None  # the admin's written reason
    community: CommunityRefOut | None  # accepted: the community that was created


class ProposerOut(BaseModel):
    user_id: uuid.UUID
    display_name: str  # the nickname; never a phone number


class AdminProposalOut(ProposalOut):
    proposer: ProposerOut


class ProposalDecisionIn(BaseModel):
    decision: Literal["accept", "refuse"]
    reason: str = Field(max_length=2000, description="the written reason, the member is told")
    slug: str | None = Field(
        default=None,
        max_length=48,
        description="accept only: the community's slug (default: made from the name)",
    )
    category: str | None = Field(default=None, max_length=32, description="accept only")


def _proposal_out(row: ProposalRow) -> ProposalOut:
    p = row.proposal
    return ProposalOut(
        id=p.id,
        name=p.name,
        description=p.description,
        reason=p.reason,
        status=p.status,  # type: ignore[arg-type]
        created_at=p.created_at,
        decided_at=p.decided_at,
        decision_reason=p.decision_reason,
        community=Presenter.community_ref(row.community) if row.community else None,
    )


def _admin_proposal_out(row: ProposalRow) -> AdminProposalOut:
    return AdminProposalOut(
        **_proposal_out(row).model_dump(),
        proposer=ProposerOut(user_id=row.proposer.id, display_name=member_name(row.proposer)),
    )


@router.post(
    "/communities/proposals",
    response_model=ProposalOut,
    status_code=status.HTTP_201_CREATED,
    summary="Propose a community",
)
async def propose_community(body: ProposalIn, user: CurrentUser, session: DbSession) -> ProposalOut:
    """Signed-in, active member. "A community is missing?": propose a name, what it is about
    and (optionally) why. An admin decides, with a written reason, and you are told
    (`community.proposal_decided`). The texts follow the community rules (no phone number, no
    label word, no store named). At most `community_proposals_per_week` a week.

    Errors: `422 invalid_name`, `invalid_description`, `invalid_reason`,
    `phone_number_not_allowed` / `accusation_not_allowed` (+ `suggest`, `field`, `spans`),
    `mention_not_allowed`; `409 community_exists` (+ `slug`), `proposal_exists`; `429
    rate_limited` (+ `retry_after_seconds`, `limit`, `window`)."""
    proposal = await ProposalService(session).propose(
        user, body.name, body.description, body.reason
    )
    await session.commit()
    return _proposal_out(ProposalRow(proposal, user, None))


@router.get(
    "/me/community-proposals",
    response_model=list[ProposalOut],
    summary="My community proposals",
)
async def list_my_community_proposals(user: CurrentUser, session: DbSession) -> list[ProposalOut]:
    """Signed-in, active member. Your proposals, newest first (at most 50), each with its
    status and, once decided, the admin's reason and the community that was created."""
    return [_proposal_out(r) for r in await ProposalService(session).mine(user)]


@router.get(
    "/admin/community-proposals",
    response_model=Page[AdminProposalOut],
    summary="Community proposals to decide",
)
async def list_community_proposals(
    admin: Admin,
    session: DbSession,
    status_: Annotated[
        Literal["pending", "accepted", "refused", "all"], Query(alias="status")
    ] = "pending",
    cursor: Cursor = None,
    limit: Limit = 20,
) -> Page[AdminProposalOut]:
    """Admin only. Proposals with the member's nickname (never a phone number). Pending ones
    oldest first (the one waiting longest), decided ones and `all` newest first.

    Errors: `403 forbidden`, `422 invalid_cursor`."""
    rows, next_cursor = await ProposalService(session).queue(status_, cursor, limit)
    return Page[AdminProposalOut](
        items=[_admin_proposal_out(r) for r in rows], next_cursor=next_cursor
    )


@router.post(
    "/admin/community-proposals/{proposal_id}/decision",
    response_model=AdminProposalOut,
    summary="Decide on a community proposal",
)
async def decide_community_proposal(
    proposal_id: uuid.UUID, body: ProposalDecisionIn, admin: Admin, session: DbSession
) -> AdminProposalOut:
    """Admin only, never on your own proposal. `accept` creates the community (through the
    same service as `createCommunity`; slug from the name unless given) and links it;
    `refuse` keeps the proposal. A written reason is required either way; the member is told
    (`community.proposal_decided`) and reads the reason in `listMyCommunityProposals`.

    Errors: `403 forbidden`, `403 own_proposal`, `404 proposal_not_found`, `409
    already_decided`, `slug_taken`; `422 reason_required`, `invalid_slug`, `slug_needed` (the
    name has no Latin letter: give a slug)."""
    row = await ProposalService(session).decide(
        admin, proposal_id, body.decision, body.reason, body.slug, body.category
    )
    await session.commit()
    return _admin_proposal_out(row)


# ---------- animateurs: named by an admin, pin and hide in one community (COM-2) ----------


def get_animateur_service(session: DbSession, redis: RedisDep) -> AnimateurService:
    return AnimateurService(session, redis)


Animateurs = Annotated[AnimateurService, Depends(get_animateur_service)]


class AnimateurIn(BaseModel):
    nickname: str = Field(
        min_length=1, max_length=40, description="the member's nickname (a leading @ is fine)"
    )


class AnimateurRowOut(BaseModel):
    user_id: uuid.UUID
    nickname: str | None
    named_at: datetime
    removed_at: datetime | None  # set: no longer an animateur (history kept)


def _animateur_row_out(row: AnimateurRow) -> AnimateurRowOut:
    return AnimateurRowOut(
        user_id=row.entry.user_id,
        nickname=row.nickname,
        named_at=row.entry.created_at,
        removed_at=row.entry.removed_at,
    )


@router.get(
    "/admin/communities/{community_id}/animateurs",
    response_model=list[AnimateurRowOut],
    summary="A community's animateurs, with history",
)
async def list_community_animateurs(
    community_id: uuid.UUID, admin: Admin, svc: Animateurs
) -> list[AnimateurRowOut]:
    """Admin only. Current animateurs first, then the ones who were taken off (history).

    Errors: `403 forbidden`, `404 community_not_found`."""
    return [_animateur_row_out(r) for r in await svc.roster(community_id)]


@router.post(
    "/admin/communities/{community_id}/animateurs",
    response_model=AnimateurRowOut,
    status_code=status.HTTP_201_CREATED,
    summary="Name an animateur",
)
async def name_community_animateur(
    community_id: uuid.UUID, body: AnimateurIn, admin: Admin, svc: Animateurs
) -> AnimateurRowOut:
    """Admin only. Names a member (by nickname) animateur of this community: they can pin
    posts and replies and hide content until a moderator decides, there only. They are told
    (`community.animateur_named`); audited. At most `community_animateurs_max` per community.

    Errors: `403 forbidden`, `404 community_not_found`, `user_not_found`; `409
    already_animateur`, `animateurs_full` (+ `limit`), `user_not_active`, `community_archived`."""
    row = await svc.name(admin, community_id, body.nickname)
    await svc.s.commit()
    return _animateur_row_out(row)


@router.delete(
    "/admin/communities/{community_id}/animateurs/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Take an animateur off",
)
async def remove_community_animateur(
    community_id: uuid.UUID, user_id: uuid.UUID, admin: Admin, svc: Animateurs
) -> Response:
    """Admin only. Takes the role back (the line stays in the history; what they pinned or
    hid stays as it is). They are told (`community.animateur_removed`); audited.

    Errors: `403 forbidden`, `404 community_not_found`, `animateur_not_found`."""
    await svc.remove(admin, community_id, user_id)
    await svc.s.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


class AnimateurHideIn(BaseModel):
    reason_code: str = Field(
        min_length=2, max_length=24, description="a code from GET /content-reports/reasons"
    )
    note: str | None = Field(
        default=None, max_length=1000, description='for the moderators; required for "other"'
    )


class AnimateurHideOut(BaseModel):
    target_type: Literal["post", "comment"]
    target_id: uuid.UUID
    post_id: uuid.UUID
    # hidden: waiting for a moderator (an open report with source "animateur" is in the
    # moderators' queue) | visible: the animateur took the hide back.
    status: str


def _hide_out(target_type: Literal["post", "comment"], target) -> AnimateurHideOut:
    return AnimateurHideOut(
        target_type=target_type,
        target_id=target.id,
        post_id=target.id if target_type == "post" else target.post_id,
        status=target.status,
    )


@router.post("/posts/{post_id}/pin", response_model=PostOut, summary="Pin a post")
async def pin_post(post_id: uuid.UUID, user: CurrentUser, svc: Animateurs, pres: Pres) -> PostOut:
    """Signed-in animateur of the post's community. The post comes first in that community's
    feed (at most `community_pins_per_community`; pinned ones, the last pinned first).
    Idempotent. Audited. Pinning never touches tiers, facts or ratings.

    Errors: `403 not_animateur`, `404 post_not_found`, `409 not_visible`, `pin_limit` (+
    `limit`), `community_archived`."""
    post = await svc.pin_post(user, post_id)
    await svc.s.commit()
    return await pres.post(post)


@router.delete("/posts/{post_id}/pin", response_model=PostOut, summary="Unpin a post")
async def unpin_post(post_id: uuid.UUID, user: CurrentUser, svc: Animateurs, pres: Pres) -> PostOut:
    """Signed-in animateur of the post's community. Idempotent.

    Errors: `403 not_animateur`, `404 post_not_found`, `409 community_archived`."""
    post = await svc.unpin_post(user, post_id)
    await svc.s.commit()
    return await pres.post(post)


@router.post("/comments/{comment_id}/pin", response_model=CommentOut, summary="Pin a reply")
async def pin_comment(
    comment_id: uuid.UUID, user: CurrentUser, svc: Animateurs, pres: Pres
) -> CommentOut:
    """Signed-in animateur of the community the comment's post belongs to. The reply comes
    first under its post; one per post (a new pin takes the place of the old one). A reply
    directly under the post only. Idempotent. Audited.

    Errors: `403 not_animateur`, `404 comment_not_found`, `409 not_visible`,
    `community_archived`; `422 not_top_level`."""
    comment = await svc.pin_comment(user, comment_id)
    await svc.s.commit()
    return await pres.comment(comment)


@router.delete("/comments/{comment_id}/pin", response_model=CommentOut, summary="Unpin a reply")
async def unpin_comment(
    comment_id: uuid.UUID, user: CurrentUser, svc: Animateurs, pres: Pres
) -> CommentOut:
    """Signed-in animateur of the community the comment's post belongs to. Idempotent.

    Errors: `403 not_animateur`, `404 comment_not_found`, `409 community_archived`."""
    comment = await svc.unpin_comment(user, comment_id)
    await svc.s.commit()
    return await pres.comment(comment)


@router.post(
    "/posts/{post_id}/animateur-hide",
    response_model=AnimateurHideOut,
    summary="Hide a post until a moderator decides",
)
async def animateur_hide_post(
    post_id: uuid.UUID, body: AnimateurHideIn, user: CurrentUser, svc: Animateurs
) -> AnimateurHideOut:
    """Signed-in animateur of the post's community, not on your own post. The post becomes
    hidden (a line "waiting for a moderator" in the community's feed, see
    `listFeedHiddenPosts`) and an open report with source `animateur` goes to the
    moderators' queue; they restore, dismiss or remove it, with a written reason. The author is
    told (`content.hidden`). Take it back yourself with `animateurRestorePost` while no
    moderator has decided. Audited; at most `community_animateur_hides_per_day` a day.

    Errors: `403 not_animateur`, `own_content`; `404 post_not_found`; `409 not_visible`,
    `community_archived`; `422 invalid_reason`, `note_required`, `note_too_long`; `429
    rate_limited`."""
    post = await svc.hide(user, "post", post_id, body.reason_code, body.note)
    await svc.s.commit()
    return _hide_out("post", post)


@router.delete(
    "/posts/{post_id}/animateur-hide",
    response_model=AnimateurHideOut,
    summary="Take a hide back",
)
async def animateur_restore_post(
    post_id: uuid.UUID, user: CurrentUser, svc: Animateurs
) -> AnimateurHideOut:
    """Signed-in animateur who hid the post, while no moderator has decided: the post is
    visible again, the report is closed (note `undone_by_animateur`) and the author is told
    (`content.restored`). Member reports that came in meanwhile still count.

    Errors: `403 not_animateur`, `404 post_not_found`, `409 not_hidden_by_you`,
    `community_archived`."""
    post = await svc.undo_hide(user, "post", post_id)
    await svc.s.commit()
    return _hide_out("post", post)


@router.post(
    "/comments/{comment_id}/animateur-hide",
    response_model=AnimateurHideOut,
    summary="Hide a reply until a moderator decides",
)
async def animateur_hide_comment(
    comment_id: uuid.UUID, body: AnimateurHideIn, user: CurrentUser, svc: Animateurs
) -> AnimateurHideOut:
    """Signed-in animateur of the community the comment's post belongs to, not on your own
    reply. Same as `animateurHidePost`, for a comment or reply (a pin on it is dropped).

    Errors: `403 not_animateur`, `own_content`; `404 comment_not_found`; `409 not_visible`,
    `community_archived`; `422 invalid_reason`, `note_required`, `note_too_long`; `429
    rate_limited`."""
    comment = await svc.hide(user, "comment", comment_id, body.reason_code, body.note)
    await svc.s.commit()
    return _hide_out("comment", comment)


@router.delete(
    "/comments/{comment_id}/animateur-hide",
    response_model=AnimateurHideOut,
    summary="Take a reply hide back",
)
async def animateur_restore_comment(
    comment_id: uuid.UUID, user: CurrentUser, svc: Animateurs
) -> AnimateurHideOut:
    """Signed-in animateur who hid the reply, while no moderator has decided. Same as
    `animateurRestorePost`.

    Errors: `403 not_animateur`, `404 comment_not_found`, `409 not_hidden_by_you`,
    `community_archived`."""
    comment = await svc.undo_hide(user, "comment", comment_id)
    await svc.s.commit()
    return _hide_out("comment", comment)
