"""Conversations (build map MSG-1…6): a buyer and a store talk only around a product (a question
before ordering) or an order. Shapes: `conversation_schemas.py`. Logic in
`app/services/conversations/`. These routes only translate.

Rules that bite: nobody but the two sides reads a conversation (`404 not_found` for anyone else);
label words are refused (`422 accusation_not_allowed`), phone numbers are masked before saving,
a store's message that asks to be paid first is flagged (`pay_first`), never blocked; a question
stays anonymous for the store (no nickname) until an order exists; a conversation never carries the
buyer's phone or address (those stay on the order, logged).

Reporting a message is a ticket (`POST /me/tickets`, subject `message`); translating a message is
`POST /ai/translate`; a photo is a `POST /media/uploads` first.
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, Response, status

from app.api.deps import AppSettings, CurrentUser, DbSession, RedisDep
from app.api.v1.conversation_schemas import (
    ConversationOpenIn,
    ConversationOut,
    ConversationPageOut,
    ConversationStreamOut,
    Filter,
    MessageIn,
    MessageItemOut,
    ReadyRepliesOut,
    ReadyReplyIn,
    ReadyReplyOut,
    ReadyReplyPatchIn,
)
from app.services.conversations.ready_replies import ReadyReplyService
from app.services.conversations.service import PAGE, STREAM_PAGE, ConversationService
from app.services.my_store import require_my_verified_store

router = APIRouter(prefix="/api/v1", tags=["conversations"])


def get_conversations(
    request: Request, session: DbSession, settings: AppSettings, redis: RedisDep
) -> ConversationService:
    return ConversationService(
        session, redis, s3_public=request.app.state.s3_public, bucket=settings.s3_bucket_evidence
    )


Conversations = Annotated[ConversationService, Depends(get_conversations)]


# ---------- opening and writing (MSG-1) ----------


@router.post(
    "/me/conversations",
    response_model=ConversationOut,
    status_code=status.HTTP_201_CREATED,
    responses={200: {"model": ConversationOut, "description": "the conversation already existed"}},
    summary="Open a conversation about a product or an order",
)
async def open_conversation(
    body: ConversationOpenIn,
    response: Response,
    user: CurrentUser,
    svc: Conversations,
    session: DbSession,
) -> ConversationOut:
    """Signed-in. Give a `product_id` (a question before ordering: one conversation per buyer and
    product) or an `order_id` (the conversation of that order: only its buyer or its store, an
    order-book order needs a buyer with an account). `201` when it is new, `200` when it already
    existed. With a `body` and / or a `media_id` the first message is sent too (checked before
    anything is written).

    A question is anonymous for the store: it never sees the buyer's nickname until an order exists.

    Errors: `422 target_required` (neither or both), `404 product_not_found` (not on the Marché
    now), `403 own_product`, `404 not_found` (an order that is not yours), `403 store_not_verified`
    (the store side without its verified store), `409 buyer_without_account`, and the errors of
    sending a message: `409 conversation_closed`, `422 invalid_body` / `accusation_not_allowed` /
    `media_invalid` / `media_flagged`, `429 rate_limited`."""
    conv, created = await svc.open(
        user,
        product_id=body.product_id,
        order_id=body.order_id,
        body=body.body,
        media_id=body.media_id,
    )
    side = "buyer" if conv.buyer_user_id == user.id else "store"
    out = await svc.conversation_out(user, conv, side)
    await session.commit()
    if not created:
        response.status_code = status.HTTP_200_OK
    return out


@router.post(
    "/me/conversations/{conversation_id}/messages",
    response_model=MessageItemOut,
    status_code=status.HTTP_201_CREATED,
    summary="Write a message",
)
async def send_message(
    conversation_id: uuid.UUID,
    body: MessageIn,
    user: CurrentUser,
    svc: Conversations,
    session: DbSession,
) -> MessageItemOut:
    """A side of the conversation. `body` (1 to `message_max_chars` characters) and / or one photo
    (`media_id`: a ready image you uploaded, used nowhere else). Label words are refused; phone
    numbers are replaced by a mask (`masked: true`); a store's message that asks to be paid before
    delivery is saved with `pay_first: true` (the buyer sees a warning). Your last read moves to
    now; the other side gets `message.new` only if it had nothing unread. Returns the new stream
    item.

    Errors: `404 not_found` (not your conversation), `403 store_not_verified`, `409
    conversation_closed`, `422 empty_message` / `invalid_body` / `accusation_not_allowed` (`field`
    `body`, the `spans`, `suggest: file_claim`) / `media_invalid` / `media_flagged`, `429
    rate_limited` (`messages_per_minute`)."""
    conv, side, message = await svc.send(user, conversation_id, body.body, body.media_id)
    out = await svc.message_out(conv, side, message)
    await session.commit()
    return out


@router.post(
    "/me/conversations/{conversation_id}/read",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Mark a conversation read",
)
async def read_conversation(
    conversation_id: uuid.UUID, user: CurrentUser, svc: Conversations, session: DbSession
) -> Response:
    """A side of the conversation. Your last read moves to now (opening a conversation does not do
    it: call this once the messages are on screen). The bell's lines for this conversation are read
    too. Idempotent.

    Errors: `404 not_found`."""
    await svc.mark_read(user, conversation_id)
    await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------- reading (MSG-2, MSG-4) ----------


@router.get(
    "/me/conversations",
    response_model=ConversationPageOut,
    summary="My conversations",
)
async def my_conversations(
    user: CurrentUser,
    svc: Conversations,
    filter: Annotated[
        Filter,
        Query(
            description="all | orders | questions | unread | todo (a store: the buyer wrote last)"
        ),
    ] = "all",
    q: Annotated[
        str | None,
        Query(max_length=80, description="a product, an order reference, the other side's name"),
    ] = None,
    cursor: Annotated[str | None, Query(max_length=512)] = None,
    limit: Annotated[int, Query(ge=1, le=50)] = PAGE,
) -> ConversationPageOut:
    """Newest activity first. A verified store sees both the conversations of its store and the ones
    where it is a buyer. Each row: my `side`, the `other` side (a store's public line; a buyer's
    nickname on an order, null on a question), what it is `about` (the product or the order with
    its lines), the `last` message (at most 120 characters), `unread` (the other side's messages
    after my last read), `to_answer` (store side: the buyer wrote last), `closed` / `closes_at`.
    `counts` cover all my conversations, whatever the tab or the search.

    Errors: `422 invalid_cursor`."""
    return await svc.my_conversations(user, tab=filter, q=q, cursor=cursor, limit=limit)


@router.get(
    "/me/conversations/{conversation_id}",
    response_model=ConversationStreamOut,
    summary="One conversation and its stream",
)
async def get_conversation(
    conversation_id: uuid.UUID,
    user: CurrentUser,
    svc: Conversations,
    session: DbSession,
    before: Annotated[
        str | None, Query(max_length=512, description="`next_before` of the page after")
    ] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = STREAM_PAGE,
) -> ConversationStreamOut:
    """A side of the conversation. `conversation` is the head and the context column: the order
    slip (lines, steps, totals, how it is delivered: never the buyer's phone or address) or the
    product, `store_facts` (buyer side: how the store is verified, its reply time, orders finished),
    `buyer_record` (store side, an order conversation, once the order is confirmed: counts over the
    buyer's other orders; each read is logged for the buyer), `ready_replies` (store side), whether
    I `can_write`. `items` are the newest messages of the page with the order's own state changes
    merged in by time, oldest first; pass `next_before` as `before` for the older ones. Opening
    does not mark the conversation read (`POST …/read`).

    Errors: `404 not_found` (not your conversation), `422 invalid_cursor`."""
    out = await svc.stream(user, conversation_id, before=before, limit=limit)
    await session.commit()  # the buyer's record is logged, the store's first ready replies written
    return out


# ---------- a store's ready replies (MSG-5) ----------


@router.get(
    "/me/store/ready-replies",
    response_model=ReadyRepliesOut,
    summary="My store's ready replies",
)
async def list_ready_replies(user: CurrentUser, session: DbSession) -> ReadyRepliesOut:
    """The store's replies, in its order. A store that never had one starts with the defaults (in
    the owner's language, kept as its own rows so each can be changed or removed). `{pseudo}`,
    `{commande}` and `{jour}` stay as written: the page fills them in.

    Errors: `404 no_store`, `403 store_not_verified`."""
    ref = await require_my_verified_store(session, user)
    rows = await ReadyReplyService(session).listing(user, ref.profile.id)
    await session.commit()
    return ReadyRepliesOut(items=[ReadyReplyOut(id=r.id, title=r.title, body=r.body) for r in rows])


@router.post(
    "/me/store/ready-replies",
    response_model=ReadyReplyOut,
    status_code=status.HTTP_201_CREATED,
    summary="Add a ready reply",
)
async def add_ready_reply(
    body: ReadyReplyIn, user: CurrentUser, session: DbSession
) -> ReadyReplyOut:
    """A title (1 to 64 characters) and a text (1 to `message_max_chars`). A label word is refused
    here too (it could never be sent).

    Errors: `404 no_store`, `403 store_not_verified`, `422 invalid_ready_reply` /
    `accusation_not_allowed`, `409 ready_replies_full` (`ready_replies_max`)."""
    ref = await require_my_verified_store(session, user)
    service = ReadyReplyService(session)
    await service.listing(user, ref.profile.id)  # a first reply keeps the defaults beside it
    reply = await service.create(ref.profile.id, body.title, body.body)
    await session.commit()
    return ReadyReplyOut(id=reply.id, title=reply.title, body=reply.body)


@router.patch(
    "/me/store/ready-replies/{reply_id}",
    response_model=ReadyReplyOut,
    summary="Change a ready reply",
)
async def change_ready_reply(
    reply_id: uuid.UUID, body: ReadyReplyPatchIn, user: CurrentUser, session: DbSession
) -> ReadyReplyOut:
    """Errors: `404 no_store`, `403 store_not_verified`, `404 not_found` (not one of my replies),
    `422 invalid_ready_reply` / `accusation_not_allowed`."""
    ref = await require_my_verified_store(session, user)
    reply = await ReadyReplyService(session).update(ref.profile.id, reply_id, body.title, body.body)
    await session.commit()
    return ReadyReplyOut(id=reply.id, title=reply.title, body=reply.body)


@router.delete(
    "/me/store/ready-replies/{reply_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Remove a ready reply",
)
async def remove_ready_reply(
    reply_id: uuid.UUID, user: CurrentUser, session: DbSession
) -> Response:
    """Soft: the reply leaves the list (kept in the history).

    Errors: `404 no_store`, `403 store_not_verified`, `404 not_found`."""
    ref = await require_my_verified_store(session, user)
    await ReadyReplyService(session).remove(ref.profile.id, reply_id)
    await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
