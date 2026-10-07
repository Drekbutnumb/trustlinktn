"""The thread under a product (CAT-8): comments, questions, the store's answers, "Utile".

Reading needs no account; writing does. The product's own store answers as the store. Same text
rules as communities (no phone numbers, no label words); a store's message that asks to be paid
before delivery keeps its place and gets a warning (`warning: "pay_first"`), never blocked.
Reports: `POST /content-reports` with `target_type` `pcomment` (a comment) or `product`. Comments
never touch a store's level, facts or ratings.
"""

import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Response, status

from app.api.deps import Claims, CurrentUser, DbSession, RedisDep
from app.api.v1.community import MediaSvc
from app.api.v1.community_schemas import Viewer, get_presenter
from app.api.v1.market_schemas import (
    MarketCommentCountsOut,
    MarketCommentIn,
    MarketCommentOut,
    MarketCommentPatchIn,
    MarketCommentReactionOut,
    MarketCommentsOut,
    MarketCommentViewerOut,
)
from app.services.catalogue.comments import MarketCommentPresenter, ProductCommentService
from app.services.community.moderation import reported_by
from app.services.community.present import Presenter

router = APIRouter(prefix="/api/v1", tags=["market"])

Pres = Annotated[Presenter, Depends(get_presenter)]


def get_comment_service(
    session: DbSession, redis: RedisDep, media: MediaSvc
) -> ProductCommentService:
    return ProductCommentService(session, redis, media)


Comments = Annotated[ProductCommentService, Depends(get_comment_service)]


@router.get(
    "/market/products/{product_id}/comments",
    response_model=MarketCommentsOut,
    summary="The thread under a product",
)
async def list_market_comments(
    product_id: uuid.UUID,
    viewer: Viewer,
    svc: Comments,
    pres: Pres,
    filter: Literal["all", "questions", "buyers"] = "all",
    sort: Literal["best", "new"] = "best",
    cursor: Annotated[str | None, Query(max_length=512)] = None,
    limit: Annotated[int | None, Query(ge=1, le=50)] = None,
) -> MarketCommentsOut:
    """Public, no sign-in. Comments and questions under a product, each top-level one with its
    replies (one level). `filter`: `all`, `questions`, `buyers` (the words of people who ordered
    it: empty until orders exist). `sort`: `best` (most "Utile" first) or `new`. `counts` gives the
    three tabs. A removed comment that still has replies is a placeholder. `ordered` is null until
    orders exist. A store's answer has `author.kind` "store"; `warning: "pay_first"` marks a
    store's message that asks to be paid before delivery (the message stays).

    Errors: `404 product_not_found`, `422 invalid_cursor`."""
    roots, replies, next_cursor = await svc.thread(
        product_id, viewer, filter=filter, sort=sort, cursor=cursor, limit=limit
    )
    out = MarketCommentPresenter(pres)
    return MarketCommentsOut(
        items=await out.comments(roots, replies),
        next_cursor=next_cursor,
        counts=await svc.counts(product_id),
    )


@router.post(
    "/market/products/{product_id}/comments",
    response_model=MarketCommentOut,
    status_code=status.HTTP_201_CREATED,
    summary="Comment, ask or answer",
)
async def create_market_comment(
    product_id: uuid.UUID,
    body: MarketCommentIn,
    user: CurrentUser,
    svc: Comments,
    pres: Pres,
) -> MarketCommentOut:
    """Signed-in, active member. A comment, or a question (`kind`), under a product; a reply with
    `parent_id` (a top-level comment of this product; a reply is always a comment, and a reply to
    a reply goes under the same comment). The product's own store answers as the store. A reader's
    picture (`media_ids`, sent first with `createMediaUpload` and `completeMediaUpload`; a picture
    where a phone number is visible is refused until it is masked). Same text rules as
    communities. A store's message that asks to be paid first is flagged (`flags.pay_first`,
    `warning`), never blocked. Tells the product's owner (`product.comment`) or the author of the
    comment answered (`product.reply`).

    Errors: `404 product_not_found`, `comment_not_found` (parent), `422
    phone_number_not_allowed` / `accusation_not_allowed` (+ `suggest`, `field`, `spans`),
    `invalid_body`, `invalid_kind` (a store does not ask), `too_many_media`, `media_invalid`,
    `media_flagged` (+ `media_ids`), `file_not_allowed`; `409 media_in_use` (a picture that is on
    a review); `403 posting_paused`, `403
    public_questions_off` (a question when the store turned public questions off: write to it
    privately); `429 rate_limited`."""
    comment = await svc.create(
        user,
        product_id,
        body.body,
        kind=body.kind,
        parent_id=body.parent_id,
        media_ids=body.media_ids,
    )
    await svc.s.commit()
    return await MarketCommentPresenter(pres).one(comment)


@router.patch(
    "/market/comments/{comment_id}",
    response_model=MarketCommentOut,
    summary="Edit my comment under a product",
)
async def edit_market_comment(
    comment_id: uuid.UUID,
    body: MarketCommentPatchIn,
    user: CurrentUser,
    svc: Comments,
    pres: Pres,
) -> MarketCommentOut:
    """The author only. Edits the text (sets `edited_at`); same text rules as when writing.

    Errors: `404 comment_not_found`, `409 comment_not_editable` (hidden), `422
    phone_number_not_allowed` / `accusation_not_allowed`, `invalid_body`."""
    comment = await svc.edit(user, comment_id, body.body)
    await svc.s.commit()
    return await MarketCommentPresenter(pres).one(comment)


@router.delete(
    "/market/comments/{comment_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete my comment under a product",
)
async def delete_market_comment(
    comment_id: uuid.UUID, user: CurrentUser, svc: Comments
) -> Response:
    """The author only. Deletes it (the row stays, its replies stay under a placeholder).
    Idempotent. Errors: `404 comment_not_found`."""
    await svc.delete(user, comment_id)
    await svc.s.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


async def _reaction_out(
    svc: ProductCommentService, user, comment, on: bool, counted: bool
) -> MarketCommentReactionOut:
    reported = await reported_by(svc.s, user.id, "pcomment", [comment.id])
    return MarketCommentReactionOut(
        comment_id=comment.id,
        counts=MarketCommentCountsOut(upvotes=comment.upvote_count, replies=comment.reply_count),
        viewer=MarketCommentViewerOut(
            upvoted=on,
            is_author=comment.author_user_id == user.id,
            reported=comment.id in reported,
        ),
        counted=counted,
    )


@router.put(
    "/market/comments/{comment_id}/reactions/upvote",
    response_model=MarketCommentReactionOut,
    summary="Mark a comment under a product useful",
)
async def upvote_market_comment(
    comment_id: uuid.UUID, user: CurrentUser, claims: Claims, svc: Comments
) -> MarketCommentReactionOut:
    """Signed-in, active member. "Utile". Idempotent. `counted` false = kept for you but not
    counted (your own comment or your store's, an account younger than the setting, another
    account on the same device already counted). Sorts the thread only: it never touches a
    store's level, facts or ratings.

    Errors: `404 comment_not_found`, `429 rate_limited`."""
    comment, counted = await svc.upvote(user, comment_id, True, session_id=claims.session_id)
    await svc.s.commit()
    return await _reaction_out(svc, user, comment, True, counted)


@router.delete(
    "/market/comments/{comment_id}/reactions/upvote",
    response_model=MarketCommentReactionOut,
    summary="Take back my 'useful' on a comment",
)
async def remove_market_comment_upvote(
    comment_id: uuid.UUID, user: CurrentUser, svc: Comments
) -> MarketCommentReactionOut:
    """Signed-in, active member. Idempotent. Errors: `404 comment_not_found`."""
    comment, counted = await svc.upvote(user, comment_id, False)
    await svc.s.commit()
    return await _reaction_out(svc, user, comment, False, counted)
