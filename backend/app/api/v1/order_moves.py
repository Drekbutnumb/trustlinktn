"""Four order moves the drawings show (section 9c, D4 to D6 and K2): the buyer's "Je ne serai pas
là", the store's "Annuler la commande" (a confirmed order, with a reason), "Refusé par l'acheteur"
(a shipped order) and the expected day it sets (which answers the buyer's proposed day). Logic:
`app/services/market_orders/order_moves.py`; the order lists and details stay in
`market_orders.py`, `commerce.py` and `store_orders.py`.

Every route answers `409 order_state_invalid` (with the order's `status`) when the order is in
another state, `404 not_found` for an order that is not the caller's.
"""

import uuid
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field

from app.api.deps import AppSettings, CurrentUser, DbSession, RedisDep
from app.api.v1.market_order_schemas import MarketOrderOut
from app.api.v1.market_orders import Buyer
from app.api.v1.store_order_schemas import (
    StoreOrderDetailOut,
    StoreOrderItemOut,
    StoreOrderReturnedIn,
)
from app.core.crypto import get_crypto
from app.services.market_orders.order_moves import StoreOrderMoves, another_day

router = APIRouter(prefix="/api/v1", tags=["marché orders"])


def get_store_moves(request: Request, session: DbSession, settings: AppSettings) -> StoreOrderMoves:
    return StoreOrderMoves(
        session,
        get_crypto(),
        s3_public=request.app.state.s3_public,
        bucket=settings.s3_bucket_evidence,
    )


StoreMoves = Annotated[StoreOrderMoves, Depends(get_store_moves)]


class AnotherDayIn(BaseModel):
    day: date = Field(
        description="the day she can receive the order: from today on, at most "
        "`order_another_day_max_days` days ahead"
    )
    note: str | None = Field(
        default=None,
        max_length=500,
        description="a few words for the store (at most `order_another_day_note_max_chars`; the "
        "usual message rules: no label word, numbers masked)",
    )


class AnotherDayOut(BaseModel):
    order: MarketOrderOut
    day: date
    conversation_id: uuid.UUID = Field(
        description="the order's conversation, where her message to the store was written"
    )


class StoreOrderCancelIn(BaseModel):
    reason: str = Field(
        min_length=2,
        max_length=40,
        description="a code of the setting `order_store_cancel_reasons`",
    )


class StoreOrderExpectedIn(BaseModel):
    day: date = Field(
        description="the day the store expects to deliver: from today on, at most "
        "`order_expected_max_days` days ahead"
    )


@router.post(
    "/me/orders/{order_id}/another-day",
    response_model=AnotherDayOut,
    summary="Ask for another delivery day",
)
async def ask_another_day(
    order_id: uuid.UUID,
    body: AnotherDayIn,
    user: CurrentUser,
    buyer: Buyer,
    session: DbSession,
    redis: RedisDep,
) -> AnotherDayOut:
    """The buyer, on a confirmed or shipped order: "Je ne serai pas là". Gives another day. It is
    written on the order (an event with the day), said to the store as a message from her in the
    order's conversation (opened if there is none), and the store is told (`order.another_day`).
    The expected day of the order does not change: the store confirms a new one by its own move.

    Errors: `404 not_found`, `409 order_state_invalid`, `422 day_invalid` (before today),
    `422 day_too_far` (beyond `order_another_day_max_days`), `422 note_too_long`, `422
    accusation_not_allowed` (a label word in the note), `409 conversation_closed`, `429
    rate_limited` (the message limit)."""
    order, conversation = await another_day(buyer, user, order_id, body.day, body.note, redis)
    out = await buyer.detail(order)
    await session.commit()
    return AnotherDayOut(order=out, day=body.day, conversation_id=conversation.id)


@router.post(
    "/me/store/orders/{order_id}/cancel",
    response_model=StoreOrderItemOut,
    summary="Cancel a confirmed order",
)
async def cancel_store_order(
    order_id: uuid.UUID,
    body: StoreOrderCancelIn,
    user: CurrentUser,
    svc: StoreMoves,
    session: DbSession,
) -> StoreOrderItemOut:
    """The store cancels a confirmed order that has not been shipped. Its reason is a code (the
    setting `order_store_cancel_reasons`); the order becomes `cancelled`, the stock goes back on
    sale and the buyer is told with the code (`order.cancelled_by_store`). The fact "cancelled by
    the store" is kept on the order, apart from the buyer's own cancel.

    Errors: `404 no_store`, `403 store_not_verified`, `404 not_found`, `409 order_state_invalid`,
    `422 reason_invalid`."""
    out = await svc.cancel(user, order_id, body.reason)
    await session.commit()
    return out


@router.post(
    "/me/store/orders/{order_id}/refused",
    response_model=StoreOrderItemOut,
    summary="The buyer refused the parcel",
)
async def refuse_store_order(
    order_id: uuid.UUID,
    body: StoreOrderReturnedIn,
    user: CurrentUser,
    svc: StoreMoves,
    session: DbSession,
) -> StoreOrderItemOut:
    """The courier (or the store) says the buyer refused the parcel at the door: the shipped order
    becomes `refused`, the stock goes back on sale as for a return, the fact stays on the buyer's
    account (she may contest it) and she is told (`order.refused`). The returns count it with the
    parcels that came back.

    Errors: `404 no_store`, `403 store_not_verified`, `404 not_found`, `409 order_state_invalid`."""
    out = await svc.refused(user, order_id, body.note)
    await session.commit()
    return out


@router.patch(
    "/me/store/orders/{order_id}/expected",
    response_model=StoreOrderDetailOut,
    summary="Set the expected delivery day",
)
async def set_store_order_expected(
    order_id: uuid.UUID,
    body: StoreOrderExpectedIn,
    user: CurrentUser,
    svc: StoreMoves,
    session: DbSession,
) -> StoreOrderDetailOut:
    """The store sets the day it expects to deliver a confirmed or shipped order, for example the
    day the buyer proposed with "Je ne serai pas là". It becomes the order's `expected_on`, an
    order event `expected_changed` keeps the old and the new day, the buyer's proposal is answered
    (`another_day` is null from then on) and the buyer is told (`order.expected_changed`). The same
    day again, with no proposal waiting, changes nothing. Answers with the order as the store sees
    it (the buyer's contact and record are not read here).

    Errors: `404 no_store`, `403 store_not_verified`, `404 not_found`, `409 order_state_invalid`
    (only a confirmed or shipped order), `422 day_invalid` (before today), `422 day_too_far`
    (beyond `order_expected_max_days`)."""
    out = await svc.set_expected(user, order_id, body.day)
    await session.commit()
    return out
