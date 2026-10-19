import uuid
from datetime import date, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import CurrentUser, DbSession, RedisDep
from app.api.v1.community_deps import (
    Admin,
    Communities,
    Pres,
)
from app.api.v1.community_schemas import (
    CommunityOut,
    CommunityRefOut,
    PostRefOut,
    ReportReasonOut,
)
from app.api.v1.reference import LookupWords
from app.models.community import Community, PostKind, ReactionKind
from app.services.community.comments import MAX_DEPTH
from app.services.community.feed import community_by_slug
from app.services.community.for_you import ForYou, ForYouService
from app.services.community.moderation import ContentModerationService
from app.services.community.present import Presenter
from app.services.community.subjects import SubjectService
from app.services.community.week import WeekService
from app.services.lookup_words import names_of
from app.services.settings import get_setting

router = APIRouter(prefix="/api/v1", tags=["community"])


class PostKindOut(BaseModel):
    code: str
    label: str
    name: LookupWords
    store_only: bool


class ReactionKindOut(BaseModel):
    code: str
    label: str
    name: LookupWords
    targets: list[Literal["post", "comment"]]


class CommunityLimitsOut(BaseModel):
    max_depth: int
    title_max_chars: int
    body_max_chars: int
    comment_max_chars: int
    media_per_post: int
    media_per_comment: int
    media_max_mb: int
    media_mimes: list[str]
    files_per_comment: int
    file_mimes: list[str]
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
    reasons = await ContentModerationService(session).reasons()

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
    key: str
    label: str
    posts: int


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
    date: date
    posts: int


class MyCommunityOut(CommunityOut):
    """A community I follow, with what moved there."""

    new_since_visit: int
    unanswered: int
    last_visit_at: datetime | None
    pulse: list[PulseDayOut]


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
    post: PostRefOut
    count: int
    last_at: datetime


class CountedPostsOut(BaseModel):
    count: int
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
    posts: int
    unanswered: int


class NewInMyCommunitiesOut(BaseModel):
    posts: int
    unanswered: int
    communities: list[CommunityNewOut]


class AnimatedOut(BaseModel):
    community: CommunityRefOut
    open_reports: int


class ForYouOut(BaseModel):
    """What moved for you in the communities: counts and ids, the app writes the words. Each
    line opens the feed (`GET /feed?community=slug`) or the post."""

    answers_to_my_posts: CountedPostsOut
    replies_to_my_comments: CountedPostsOut
    accepted: AcceptedAnswersOut
    new_in_my_communities: NewInMyCommunitiesOut
    animated: list[AnimatedOut]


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
