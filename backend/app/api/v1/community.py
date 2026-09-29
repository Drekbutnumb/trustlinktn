"""Communities API (core): communities, posts, comments, pictures, reactions, follows,
my saved posts / posts / comments.

Reading needs no account (public talk, no personal data); writing does. Feed, search
and store pages: community_feed.py. Reports and the moderators' queue:
community_moderation.py. Shared response models: community_schemas.py.
"""

import uuid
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
    ReportReasonOut,
    Viewer,
    get_presenter,
)
from app.core.rate_limit import hit
from app.models.community import PostKind, ReactionKind
from app.models.users import User
from app.services.community.comments import MAX_DEPTH, CommentService
from app.services.community.communities import CommunityService
from app.services.community.composer import composer_hints
from app.services.community.media import MediaService
from app.services.community.moderation import ContentModerationService
from app.services.community.posts import PostInput, PostService
from app.services.community.present import Presenter
from app.services.community.reactions import ReactionService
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


def get_reaction_service(session: DbSession, redis: RedisDep) -> ReactionService:
    return ReactionService(session, redis)


def get_community_service(session: DbSession) -> CommunityService:
    return CommunityService(session)


Posts = Annotated[PostService, Depends(get_post_service)]
Comments = Annotated[CommentService, Depends(get_comment_service)]
Reactions = Annotated[ReactionService, Depends(get_reaction_service)]
Communities = Annotated[CommunityService, Depends(get_community_service)]
Pres = Annotated[Presenter, Depends(get_presenter)]
Admin = Annotated[User, Depends(require_role("admin"))]
Cursor = Annotated[str | None, Query(max_length=512, description="next_cursor of the last page")]
Limit = Annotated[int, Query(ge=1, le=50)]

# ---------- reference ----------


class PostKindOut(BaseModel):
    code: str
    label: str
    store_only: bool  # needs a verified store (store_profile_id); only these take a price


class ReactionKindOut(BaseModel):
    code: str
    label: str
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
            PostKindOut(code=k.code, label=k.label, store_only=k.store_only) for k in kinds
        ],
        reaction_kinds=[
            ReactionKindOut(
                code=r.code,
                label=r.label,
                targets=[t for t in ("post", "comment") if r.code in targets.get(t, [])],
            )
            for r in reactions
        ],
        report_reasons=[ReportReasonOut(code=r.code, label=r.label) for r in reasons],
        limits=CommunityLimitsOut(
            max_depth=MAX_DEPTH,
            title_max_chars=await num("community_title_max_chars"),
            body_max_chars=await num("community_body_max_chars"),
            comment_max_chars=await num("community_comment_max_chars"),
            media_per_post=await num("community_media_per_post"),
            media_per_comment=await num("community_media_per_comment"),
            media_max_mb=await num("community_media_max_mb"),
            media_mimes=list(await get_setting(session, "community_media_mimes")),
        ),
    )


# ---------- communities ----------


class CommunityIn(BaseModel):
    slug: str = Field(min_length=2, max_length=48, description="lowercase, digits, dashes")
    name: str = Field(min_length=2, max_length=80)
    description: str = Field(default="", max_length=2000)
    category: str | None = Field(default=None, max_length=32)
    icon: str | None = Field(default=None, max_length=32, description="icon name for the UI")


class CommunityPatchIn(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=80)
    description: str | None = Field(default=None, max_length=2000)
    category: str | None = Field(default=None, max_length=32)
    icon: str | None = Field(default=None, max_length=32)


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
    """Admin only. Creates a community (audited).

    Errors: `403 forbidden`, `409 slug_taken`, `422 invalid_slug`."""
    community = await svc.create(
        admin,
        body.slug,
        body.name,
        description=body.description,
        category=body.category,
        icon=body.icon,
    )
    await svc.s.commit()
    return await pres.community(community)


@router.patch("/communities/{slug}", response_model=CommunityOut, summary="Edit a community")
async def edit_community(
    slug: str, body: CommunityPatchIn, admin: Admin, svc: Communities, pres: Pres
) -> CommunityOut:
    """Admin only. Edits name, description, category, icon (audited; the slug never
    changes).

    Errors: `403 forbidden`, `404 community_not_found`, `422 invalid_name`."""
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


@router.get("/me/communities", response_model=list[CommunityOut], summary="Communities I follow")
async def list_my_communities(
    user: CurrentUser, svc: Communities, pres: Pres
) -> list[CommunityOut]:
    """Signed-in, active member. The communities you follow, by name."""
    return await pres.communities(await svc.following(user))


# ---------- posts ----------


class PostIn(BaseModel):
    community: str = Field(max_length=48, description="community slug")
    kind: str = Field(default="discussion", max_length=24)
    title: str = Field(min_length=3, max_length=200)
    body: str = Field(default="", max_length=10000)
    media_ids: list[uuid.UUID] = Field(default_factory=list, max_length=20)
    price: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=3)
    store_profile_id: uuid.UUID | None = Field(
        default=None, description="post as this verified store you own (GET /stores/mine)"
    )
    language: str | None = Field(default=None, max_length=8, description="ar|derja|fr|en")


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
    them first (`createMediaUpload`, PUT, `completeMediaUpload`), then pass media_ids.
    Text rules: no phone numbers, no labels on people (describe facts or file a claim).

    Errors: `404 community_not_found`, `409 community_archived`, `403 store_required`,
    `not_your_store`, `posting_paused` (+ `until`), `422 phone_number_not_allowed` /
    `accusation_not_allowed` (+ `suggest`: `file_claim` | `remove_phone`, `field`,
    `spans`, `label_words`), `invalid_kind`, `invalid_title`, `body_too_long`,
    `price_not_allowed`, `too_many_media`, `media_invalid`; `429 rate_limited` (+
    `action`, `window`, `limit`, `retry_after_seconds`)."""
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
    author (`community.reply`).

    Errors: `404 post_not_found`, `comment_not_found` (parent), `409
    community_archived`, `403 not_your_store`, `posting_paused`, `422
    phone_number_not_allowed` / `accusation_not_allowed` (+ `suggest`, `field`,
    `spans`, `label_words`), `thread_too_deep`, `invalid_body`, `too_many_media`,
    `media_invalid`; `429 rate_limited`."""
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
    mime: str = Field(max_length=64, description="image/jpeg, image/png, image/webp, image/heic")
    size_bytes: int = Field(gt=0)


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
    then call `completeMediaUpload`. Types and size: `getCommunityReference` limits.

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
    (`status: ready`). Then pass the id in `media_ids` of a post or comment (once).
    Idempotent once ready.

    Errors: `404 media_not_found`, `400 upload_missing` (PUT not done yet: retry),
    `media_rejected` (upload again), `422 upload_mismatch`, `invalid_file_type`,
    `invalid_image`."""
    media = await svc.complete(user, media_id)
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
