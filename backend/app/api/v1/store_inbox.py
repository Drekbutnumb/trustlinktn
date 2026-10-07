"""A store's one inbox, "Ma boutique", tab Messages (section 9c part J; drawing
`dashboard-desktop`). Shapes: `store_inbox_schemas.py`. Logic: `app/services/store_inbox/`.

It gathers the order conversations and private questions (messaging), the public questions and
comments under the store's products, and the reviews of the store, and answers each one through its
own service, with its own guards. Every route is the verified store owner's (`404 no_store`, `403
store_not_verified`). A buyer's phone and address are never here (they stay inside one order,
logged); a private message stays between the store and the buyer; a question stays anonymous for
the store until an order exists.
"""

from typing import Annotated

from fastapi import APIRouter, Depends, Query, status

from app.api.deps import CurrentUser, DbSession, RedisDep
from app.api.v1.community_schemas import get_presenter
from app.api.v1.conversations import Conversations
from app.api.v1.market_comments import Comments
from app.api.v1.store_inbox_schemas import (
    Filter,
    InboxAnswerIn,
    InboxDraftOut,
    InboxPageOut,
    InboxThreadOut,
)
from app.services.community.present import Presenter
from app.services.store_inbox.service import StoreInboxService

router = APIRouter(prefix="/api/v1", tags=["my store"])

Pres = Annotated[Presenter, Depends(get_presenter)]


def get_inbox(
    session: DbSession,
    conversations: Conversations,
    comments: Comments,
    pres: Pres,
    redis: RedisDep,
) -> StoreInboxService:
    return StoreInboxService(session, conversations, comments, pres, redis)


Inbox = Annotated[StoreInboxService, Depends(get_inbox)]


@router.get("/me/store/inbox", response_model=InboxPageOut, summary="My store's inbox")
async def get_my_store_inbox(
    user: CurrentUser,
    svc: Inbox,
    filter: Filter = "all",
    cursor: Annotated[str | None, Query(max_length=512)] = None,
    limit: Annotated[int | None, Query(ge=1, le=50)] = None,
) -> InboxPageOut:
    """The verified store owner. One list of what buyers say to the store: its order conversations
    and private questions, the public questions and comments under its products (not its own words,
    not from accounts it hides), and its published reviews. Waiting threads first (the last word is
    not the store's and it can still be answered), then the newest activity first. `filter`: `all`,
    `todo` (waiting), `order`, `question` (questions and comments, public or private), `review`;
    `counts` give every filter whatever is on. `who` is a nickname, never a phone; a private
    question has none. `excerpt` is the last word, numbers masked. `limit`: `store_inbox_page_size`
    by default, `store_inbox_page_max` at most.

    Errors: `404 no_store`, `403 store_not_verified`, `422 invalid_cursor`."""
    return await svc.inbox(user, filter_name=filter, cursor=cursor, limit=limit)


@router.get(
    "/me/store/inbox/{key}", response_model=InboxThreadOut, summary="One thread of my store's inbox"
)
async def get_my_store_inbox_thread(key: str, user: CurrentUser, svc: Inbox) -> InboxThreadOut:
    """The verified store owner. One thread by its `key` (`conversation:<id>`, `comment:<id>` or
    `review:<id>`, as the list gives it): its messages oldest first (a conversation's newest
    `store_inbox_thread_messages`, `truncated` says there were more), and the context: the product
    (name, price, photo) and the order slip (never the buyer's phone or address). `can_answer` and
    `blocked_code` say whether the store can answer now (`conversation_closed`, `already_replied`,
    `product_not_found`). Opening a thread does not mark a conversation read: use
    `POST /me/conversations/{id}/read` with `refs.conversation_id`.

    Errors: `404 no_store`, `403 store_not_verified`, `404 thread_not_found` (a key that is not one,
    or a thread that is not in this store's inbox)."""
    return await svc.thread(user, key)


@router.post(
    "/me/store/inbox/{key}/answer",
    response_model=InboxThreadOut,
    status_code=status.HTTP_201_CREATED,
    summary="Answer a thread of my store's inbox",
)
async def answer_my_store_inbox_thread(
    key: str, body: InboxAnswerIn, user: CurrentUser, svc: Inbox, session: DbSession
) -> InboxThreadOut:
    """The verified store owner. Answers where the thread lives, with that place's own rules: a
    message in the conversation (private: only the store and the buyer), the store's reply under
    the comment or question (public), the store's one answer under the review (public). Returns
    the thread as it stands.

    Errors: `404 no_store`, `403 store_not_verified`, `404 thread_not_found`, `409
    conversation_closed`, `409 already_replied` (a review is answered once), `404
    product_not_found` (the product is not on the Marché now), `422 empty_message` /
    `invalid_body` / `accusation_not_allowed` / `phone_number_not_allowed` (the text rules of the
    place; a conversation masks a number instead), `429 rate_limited`."""
    thread = await svc.answer(user, key, body.text)
    await session.commit()
    return thread


@router.post(
    "/me/store/inbox/{key}/draft",
    response_model=InboxDraftOut,
    summary="Propose an answer to a thread of my store's inbox",
)
async def draft_my_store_inbox_answer(key: str, user: CurrentUser, svc: Inbox) -> InboxDraftOut:
    """The verified store owner. A proposed answer to the last thing the buyer wrote, never sent by
    itself and never written anywhere: the store's own FAQ line or ready reply that shares the most
    words with it (Derja and Arabizi words read like the Marché search), or for a delivery question
    ("livraison", a governorate with "combien") a sentence from the store's zones and fees ("La
    livraison à Gabès coûte 8 DT et prend 2 jours. Vous payez au livreur."), or, when an AI provider
    answers, its text (`engine: external`). `text` is null when there is nothing to propose.

    Errors: `404 no_store`, `403 store_not_verified`, `404 thread_not_found`."""
    return await svc.draft(user, key)
