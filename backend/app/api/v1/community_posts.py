import uuid
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Response, status
from pydantic import BaseModel, Field

from app.api.deps import Claims, CurrentUser, DbSession, RedisDep
from app.api.v1.community_deps import (
    Comments,
    Cursor,
    Follows,
    Limit,
    MediaSvc,
    Posts,
    Pres,
    Reactions,
)
from app.api.v1.community_schemas import (
    CommentOut,
    CommentReactionsOut,
    CommunityRefOut,
    MediaOut,
    MediaUploadOut,
    MyCommentOut,
    Page,
    PostCardOut,
    PostOut,
    PostReactionsOut,
    Viewer,
)
from app.core.rate_limit import hit
from app.services.community.composer import composer_hints
from app.services.community.posts import PostInput
from app.services.community.present import Presenter
from app.services.settings import get_setting

router = APIRouter(prefix="/api/v1", tags=["community"])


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
    score: float


class ComposerHintsOut(BaseModel):
    communities: list[CommunityHintOut]
    similar: list[PostCardOut]
    engine: Literal["local", "rules"]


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
