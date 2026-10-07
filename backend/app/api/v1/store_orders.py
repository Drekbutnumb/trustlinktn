"""The store's orders: one list for the order book and the Marché orders, one order, the moves a
store makes (confirm, decline, ship, delivered, returned, not picked up), its private note, how it
went, the packing list and the logged display of the buyer's contact (build map ORD-5, ORD-6, ORD-7,
REV-2 store side). Shapes: `store_order_schemas.py`. Logic: `app/services/market_orders/store.py`.
Which store: the account's own verified store (`app/services/my_store.py`).

Errors every route can answer: `401`, `404 no_store`, `403 store_not_verified`, `404 not_found` (not
an order of this store).
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request

from app.api.deps import AppSettings, CurrentUser, DbSession
from app.api.v1.store_order_schemas import (
    BoardSource,
    StoreBoardOut,
    StoreOrderBulkIn,
    StoreOrderBulkOut,
    StoreOrderContactIn,
    StoreOrderContactOut,
    StoreOrderDeclineIn,
    StoreOrderDetailOut,
    StoreOrderItemOut,
    StoreOrderNoteIn,
    StoreOrderPackingOut,
    StoreOrderPageOut,
    StoreOrderParcelPhotoIn,
    StoreOrderReturnedIn,
    StoreOrderShipIn,
    StoreOrderTrackingIn,
    StoreOrderWentWellIn,
    StoreOrderWentWellOut,
    Tab,
)
from app.core.crypto import get_crypto
from app.services.market_orders.board import StoreBoardService
from app.services.market_orders.store import StoreOrderService

router = APIRouter(prefix="/api/v1/me/store/orders", tags=["store orders"])


def get_store_orders(
    request: Request, session: DbSession, settings: AppSettings
) -> StoreOrderService:
    return StoreOrderService(
        session,
        get_crypto(),
        s3_public=request.app.state.s3_public,
        bucket=settings.s3_bucket_evidence,
    )


Orders = Annotated[StoreOrderService, Depends(get_store_orders)]


@router.get("", response_model=StoreOrderPageOut, summary="My store's orders")
async def list_store_orders(
    user: CurrentUser,
    svc: Orders,
    tab: Annotated[Tab, Query(description="where the order sits")] = "all",
    q: Annotated[
        str | None, Query(max_length=80, description="an order number, a product, a buyer")
    ] = None,
    cursor: Annotated[str | None, Query(max_length=512)] = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
) -> StoreOrderPageOut:
    """The order book and the Marché orders of the store, newest first, a page at a time. Tabs:
    `to_do` (something waits for the store), `on_the_way` (the courier or the buyer has the turn),
    `done`. `counts` and `to_collect` cover all the store's orders, whatever the tab or the search.

    Errors: `422 invalid_cursor`."""
    return await svc.list_orders(user, tab=tab, q=q, cursor=cursor, limit=limit)


@router.get("/packing", response_model=StoreOrderPackingOut, summary="What to prepare")
async def get_store_orders_packing(user: CurrentUser, svc: Orders) -> StoreOrderPackingOut:
    """The confirmed orders as one packing list: each product with its options, the quantity and the
    order references it serves."""
    return await svc.packing(user)


@router.get("/board", response_model=StoreBoardOut, summary="The orders board")
async def get_store_orders_board(
    user: CurrentUser,
    svc: Orders,
    source: Annotated[
        BoardSource | None, Query(description="only Marché orders, or only the order book's")
    ] = None,
    governorate: Annotated[
        str | None, Query(max_length=32, description="only orders to this governorate (a code)")
    ] = None,
) -> StoreBoardOut:
    """The store's orders in five columns, the way a parcel moves: `to_confirm` (Marché orders not
    confirmed yet, and order-book orders waiting for the buyer's WhatsApp confirmation),
    `to_prepare` (confirmed), `with_carrier` (shipped), `awaiting_buyer` (delivered, the buyer has
    not said "reçu"), `done` (finished: the newest few; `count` is all of the last 30 days). Each
    `count` is the whole column; the first four show up to `orders_board_column_max` cards, the
    oldest first. A card is the order's row plus its governorate and city, its channel (order book),
    whether the parcel photo is taken, "how it went" on a finished Marché order (the buyer's answer
    only once both show) and, for an order-book order only, the last 3 digits of the number the
    store typed. No buyer record on the board: it is read inside one confirmed order, and logged.

    `sources` (how many Marché and order-book orders, the governorate filter applied) and
    `governorates` (where the open orders go, most first, the source filter applied) feed the
    filter chips.

    Errors: `422 unknown_governorate`."""
    return await StoreBoardService(svc).board(user, source=source, governorate=governorate)


@router.post("/confirm", response_model=StoreOrderBulkOut, summary="Confirm several orders")
async def confirm_store_orders(
    body: StoreOrderBulkIn, user: CurrentUser, svc: Orders, session: DbSession
) -> StoreOrderBulkOut:
    """Placed Marché orders confirmed in one go. An order that cannot be confirmed is listed in
    `skipped` with its code (`not_found`, `not_a_market_order`, `invalid_transition`); the others go
    through. The buyers are told.

    Errors: `422 too_many_orders` (`store_orders_bulk_max`)."""
    out = await svc.confirm_many(user, body.ids)
    await session.commit()
    return out


@router.get("/{order_id}", response_model=StoreOrderDetailOut, summary="One order")
async def get_store_order(
    order_id: uuid.UUID, user: CurrentUser, svc: Orders, session: DbSession
) -> StoreOrderDetailOut:
    """Lines, delivery (without the buyer's contact), steps, the private note, the tracking, how it
    went (the buyer's answer only once both are in), `contact_open`. `buyer_record` (counts over the
    buyer's other orders) comes only once the order is confirmed and while the contact is open:
    each read is logged and the buyer sees it."""
    out = await svc.detail(user, order_id)
    await session.commit()
    return out


@router.post("/{order_id}/confirm", response_model=StoreOrderItemOut, summary="Confirm an order")
async def confirm_store_order(
    order_id: uuid.UUID, user: CurrentUser, svc: Orders, session: DbSession
) -> StoreOrderItemOut:
    """A placed Marché order: the store takes it. The buyer is told (`order.confirmed`).

    Errors: `422 not_a_market_order`, `400 invalid_transition`."""
    out = await svc.confirm(user, order_id)
    await session.commit()
    return out


@router.post("/{order_id}/decline", response_model=StoreOrderItemOut, summary="Decline an order")
async def decline_store_order(
    order_id: uuid.UUID,
    body: StoreOrderDeclineIn,
    user: CurrentUser,
    svc: Orders,
    session: DbSession,
) -> StoreOrderItemOut:
    """A placed Marché order the store cannot serve: the stock goes back on sale and the buyer is
    told with the reason's code (`order.declined`).

    Errors: `422 not_a_market_order`, `422 reason_invalid`, `400 invalid_transition`."""
    out = await svc.decline(user, order_id, body.reason)
    await session.commit()
    return out


@router.post("/{order_id}/ship", response_model=StoreOrderItemOut, summary="Hand to the courier")
async def ship_store_order(
    order_id: uuid.UUID, body: StoreOrderShipIn, user: CurrentUser, svc: Orders, session: DbSession
) -> StoreOrderItemOut:
    """A confirmed order is handed to the courier (or on its way, for the store's own delivery). The
    tracking is typed here: a number and the company (no carrier connection). The buyer is told
    (`order.shipped`).

    Errors: `409 pickup_order`, `422 invalid_carrier`, `400 invalid_transition`."""
    out = await svc.ship(user, order_id, body.tracking_number, body.carrier_code)
    await session.commit()
    return out


@router.post("/{order_id}/delivered", response_model=StoreOrderItemOut, summary="Mark delivered")
async def deliver_store_order(
    order_id: uuid.UUID, user: CurrentUser, svc: Orders, session: DbSession
) -> StoreOrderItemOut:
    """The parcel reached the buyer: the store's own delivery, a pickup handed over, or the courier
    said so. The buyer is told and asked "reçue ?" (`order.delivered`); the store's access to her
    contact runs `order_contact_access_days` from now.

    Errors: `400 invalid_transition` (also: a carrier order that was never handed over)."""
    out = await svc.delivered(user, order_id)
    await session.commit()
    return out


@router.post("/{order_id}/returned", response_model=StoreOrderItemOut, summary="Parcel came back")
async def return_store_order(
    order_id: uuid.UUID,
    body: StoreOrderReturnedIn,
    user: CurrentUser,
    svc: Orders,
    session: DbSession,
) -> StoreOrderItemOut:
    """The parcel came back to the store: the stock goes back on sale, the fact stays on the buyer's
    account (she may contest it) and she is told (`order.returned`).

    Errors: `400 invalid_transition`."""
    out = await svc.returned(user, order_id, body.note)
    await session.commit()
    return out


@router.post(
    "/{order_id}/not-picked-up", response_model=StoreOrderItemOut, summary="Nobody came for it"
)
async def not_picked_up_store_order(
    order_id: uuid.UUID, user: CurrentUser, svc: Orders, session: DbSession
) -> StoreOrderItemOut:
    """A pickup order nobody came for, once `pickup_hold_days` have passed since its confirmation
    (the timer closes it too). The stock goes back on sale; the buyer is told
    (`order.not_picked_up`).

    Errors: `422 not_a_market_order`, `409 not_a_pickup_order`, `409 pickup_hold_not_over`, `400
    invalid_transition`."""
    out = await svc.not_picked_up(user, order_id)
    await session.commit()
    return out


@router.put("/{order_id}/note", response_model=StoreOrderItemOut, summary="Private note")
async def put_store_order_note(
    order_id: uuid.UUID, body: StoreOrderNoteIn, user: CurrentUser, svc: Orders, session: DbSession
) -> StoreOrderItemOut:
    """The store's private note on the order (the buyer never sees it); an empty text clears it."""
    out = await svc.set_note(user, order_id, body.text)
    await session.commit()
    return out


@router.put(
    "/{order_id}/parcel-photo",
    response_model=StoreOrderDetailOut,
    summary="Keep a photo of the packed parcel",
)
async def put_store_order_parcel_photo(
    order_id: uuid.UUID,
    body: StoreOrderParcelPhotoIn,
    user: CurrentUser,
    svc: Orders,
    session: DbSession,
) -> StoreOrderDetailOut:
    """The photo of the packed parcel and its label, taken before it leaves (the store's rule
    `photo_before_ship`): an image you uploaded (`POST /evidence/uploads`, then complete). It stays
    with the order as your private evidence: the buyer never sees it on her order, and (like any
    evidence) only you and the staff open the file. A new photo replaces the last one. The order's
    history gets a `parcel_photo` event (no file name, no link) that the buyer's history leaves
    out. Answers the order as `GET /me/store/orders/{id}` does, without the buyer's record.

    Errors: `409 order_state_invalid` (only a confirmed or shipped order), `404 evidence_not_found`
    (not an upload of yours), `409 evidence_not_uploaded`, `409 evidence_in_use` (already part of a
    claim), `422 evidence_not_an_image`."""
    out = await svc.set_parcel_photo(user, order_id, body.evidence_id)
    await session.commit()
    return out


@router.patch(
    "/{order_id}/tracking",
    response_model=StoreOrderDetailOut,
    summary="Correct the tracking number",
)
async def patch_store_order_tracking(
    order_id: uuid.UUID,
    body: StoreOrderTrackingIn,
    user: CurrentUser,
    svc: Orders,
    session: DbSession,
) -> StoreOrderDetailOut:
    """Corrects the tracking number of a shipped order. The order's history gets a
    `tracking_changed` event whose note holds the old and the new number (JSON). The same number
    again changes nothing. Answers the order as `GET /me/store/orders/{id}` does, without the
    buyer's record.

    Errors: `409 order_state_invalid` (only while the order is shipped), `422 tracking_invalid`
    (empty)."""
    out = await svc.set_tracking(user, order_id, body.tracking)
    await session.commit()
    return out


@router.post(
    "/{order_id}/went-well", response_model=StoreOrderWentWellOut, summary="How it went (store)"
)
async def answer_store_order_went_well(
    order_id: uuid.UUID,
    body: StoreOrderWentWellIn,
    user: CurrentUser,
    svc: Orders,
    session: DbSession,
) -> StoreOrderWentWellOut:
    """ "Tout s'est bien passé avec cet acheteur ?", once, after the buyer received the parcel. Both
    answers show at the same time (`shown`). `yes: false` is not a mark: it comes with a
    seller-to-buyer claim draft (`claim_draft`, while the contact is open) the store completes with
    its proof.

    Errors: `422 not_a_market_order`, `409 not_received_yet`, `409 already_answered`."""
    out = await svc.went_well(user, order_id, body.yes)
    await session.commit()
    return out


@router.post(
    "/{order_id}/contact",
    response_model=StoreOrderContactOut,
    summary="Display the buyer's contact",
)
async def display_store_order_contact(
    order_id: uuid.UUID,
    body: StoreOrderContactIn,
    user: CurrentUser,
    svc: Orders,
    session: DbSession,
) -> StoreOrderContactOut:
    """The buyer's confirmed number (`phone`, with the second number for the courier) or her address
    and the name on the parcel (`address`). Only the store of the order, once it is confirmed, until
    `access_until`. Each display is logged and the buyer sees it.

    Errors: `422 not_a_market_order`, `403 contact_closed`."""
    out = await svc.contact(user, order_id, body.field)
    await session.commit()
    return out
