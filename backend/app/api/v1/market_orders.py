"""Orders on the Marché, the buyer's side (build map ORD-1, ORD-2, ORD-4, REV-2 buyer part): the
basket, placing an order, and the moves only the buyer makes (cancel, "comme sur la photo ?",
contest). The lists and the reading of one order stay with the other `/me/orders` routes
(commerce.py). Logic lives in app.services.market_orders.{basket, checkout, buyer}; these routes
only translate.

No money passes through the site: a total is the lines plus the delivery fee, given to the courier
(paid at delivery, or at pickup). One store = one order.
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, status

from app.api.deps import AppSettings, CurrentUser, DbSession, RedisDep
from app.api.v1.market_order_schemas import (
    AsPicturedIn,
    AsPicturedOut,
    BasketLineIn,
    BasketLinePatchIn,
    BasketOut,
    ContestIn,
    MarketOrderIn,
    MarketOrderOut,
)
from app.core.crypto import get_crypto
from app.models.users import User
from app.services.catalogue.cards import MarketCards
from app.services.market_orders.basket import BasketService
from app.services.market_orders.buyer import BuyerOrders
from app.services.market_orders.checkout import CheckoutService, DeliveryRequest, LineRequest

router = APIRouter(prefix="/api/v1", tags=["marché orders"])

GovernorateQ = Annotated[
    str | None,
    Query(
        max_length=32,
        description="a governorate code: delivery is computed for it (default: the one kept with "
        "PUT /me/market/governorate, else none)",
    ),
]


def _cards(request: Request, session, settings, user: User, redis) -> MarketCards:
    return MarketCards(
        session,
        user,
        s3_public=request.app.state.s3_public,
        bucket=settings.s3_bucket_evidence,
        redis=redis,
    )


def get_buyer_orders(
    request: Request, session: DbSession, settings: AppSettings, user: CurrentUser, redis: RedisDep
) -> BuyerOrders:
    return BuyerOrders(session, get_crypto(), _cards(request, session, settings, user, redis))


def get_basket(
    request: Request, session: DbSession, settings: AppSettings, user: CurrentUser, redis: RedisDep
) -> BasketService:
    return BasketService(session, get_crypto(), _cards(request, session, settings, user, redis))


def get_checkout(
    request: Request, session: DbSession, settings: AppSettings, user: CurrentUser, redis: RedisDep
) -> CheckoutService:
    return CheckoutService(session, get_crypto(), _cards(request, session, settings, user, redis))


Buyer = Annotated[BuyerOrders, Depends(get_buyer_orders)]
Basket = Annotated[BasketService, Depends(get_basket)]
Checkout = Annotated[CheckoutService, Depends(get_checkout)]


# ---------- the basket (ORD-1) ----------


@router.get("/me/basket", response_model=BasketOut, summary="My basket, grouped by store")
async def get_my_basket(
    user: CurrentUser, svc: Basket, governorate: GovernorateQ = None
) -> BasketOut:
    """Signed-in. The basket's live lines grouped by store (in the order the stores were first
    added). Each group has its subtotal, `delivery` to the governorate (null without one: the
    total is `subtotal + fee`, what is given to the delivery person), the `modes` the store offers
    (`carrier`, `own`, `pickup`: pickup is free and always possible), where it ships from, the
    shop's address for a pickup, `can_order` and, when not, `blocked`: `first_order_pending` (an
    account with no finished order has one open order, or two missed deliveries without a contest
    put it back to one at a time: only the first group that could be ordered is not blocked),
    `not_delivered` (a store that brings the parcel does not serve the governorate),
    `options_missing`, `out_of_stock`, `store_paused` (the store takes no new order for now),
    `store_closed`. `phone_masked` is the account's confirmed number, the one that goes with the
    order.

    Errors: `422 unknown_governorate`."""
    return await svc.view(user, governorate)


@router.put("/me/basket/lines", response_model=BasketOut, summary="Add a product to the basket")
async def add_to_basket(
    body: BasketLineIn,
    user: CurrentUser,
    svc: Basket,
    session: DbSession,
    governorate: GovernorateQ = None,
) -> BasketOut:
    """Signed-in. Adds a product with the options chosen so far (they may be empty: chosen when
    ordering), or adds the quantity to the line that has the same product and options. Returns the
    basket. Nothing is reserved: stock is taken when the order is placed.

    Errors: `404 product_not_found` (not on the Marché now), `403 own_store`, `422
    invalid_options`, `409 out_of_stock` (nothing left for this choice), `409
    quantity_exceeds_stock`, `409 basket_full`, `409 store_paused` (the store takes no new order for
    now), `409 store_closed`, `422 unknown_governorate`."""
    await svc.add(user, body.product_id, body.options, body.quantity)
    view = await svc.view(user, governorate)
    await session.commit()
    return view


@router.patch(
    "/me/basket/lines/{line_id}", response_model=BasketOut, summary="Change a basket line"
)
async def change_basket_line(
    line_id: uuid.UUID,
    body: BasketLinePatchIn,
    user: CurrentUser,
    svc: Basket,
    session: DbSession,
    governorate: GovernorateQ = None,
) -> BasketOut:
    """Signed-in. Changes the options and / or the quantity of one of your lines. Options that
    make it the same as another line merge the two (the quantities add up). Returns the basket.

    Errors: `404 not_found`, `404 product_not_found`, `422 invalid_options`, `409 out_of_stock` /
    `quantity_exceeds_stock`, `422 unknown_governorate`."""
    await svc.change(user, line_id, options=body.options, quantity=body.quantity)
    view = await svc.view(user, governorate)
    await session.commit()
    return view


@router.delete(
    "/me/basket/lines/{line_id}", response_model=BasketOut, summary="Take a line out of the basket"
)
async def remove_basket_line(
    line_id: uuid.UUID,
    user: CurrentUser,
    svc: Basket,
    session: DbSession,
    governorate: GovernorateQ = None,
) -> BasketOut:
    """Signed-in. Takes the line out (kept in the history). Returns the basket.

    Errors: `404 not_found`, `422 unknown_governorate`."""
    await svc.remove(user, line_id)
    view = await svc.view(user, governorate)
    await session.commit()
    return view


# ---------- placing an order (ORD-2) ----------


@router.post(
    "/me/orders/market",
    response_model=MarketOrderOut,
    status_code=status.HTTP_201_CREATED,
    summary="Place an order on the Marché",
)
async def place_market_order(
    body: MarketOrderIn,
    user: CurrentUser,
    svc: Checkout,
    buyer: Buyer,
    session: DbSession,
) -> MarketOrderOut:
    """Signed-in. Places an order with one store: the products with their complete options, how to
    get the parcel (`delivery.mode`: one the store offers; `pickup` is free and takes no address),
    and the two boxes (`consent`: the store sees the confirmed number, the name and the address for
    this order only, 14 days after delivery; `commitment`: the buyer will be reachable). Nothing is
    paid here: the total (the lines at today's price, a running promotion included, plus the
    delivery fee) is given to the courier. The stock is taken, the basket lines used
    (`basket_line_ids`) leave the basket, the store is told. The store has 24 hours to confirm.
    Returns the order as its buyer sees it.

    Errors: `422 consent_required`, `404 store_not_found`, `404 product_not_found`, `403
    own_store`, `422 one_store_per_order`, `422 invalid_options`, `422 options_missing`, `422
    unknown_mode`, `422 mode_not_offered`, `422 unknown_governorate`, `422 not_delivered`, `422
    governorate_required`, `422 city_required`, `422 address_required`, `422 recipient_required`,
    `422 phone2_invalid`, `422 phone_number_not_allowed` (a number in the note), `409
    out_of_stock`, `409 quantity_exceeds_stock`, `409 first_order_pending` (`reason`:
    `first_order` or `missed_deliveries`; `order` is the open one), `409 new_store_order_limit`,
    `409 store_paused` (the store takes no new order for now), `409 store_closed`."""
    order = await svc.place(
        user,
        store_profile_id=body.store_profile_id,
        lines=[
            LineRequest(line.product_id, dict(line.options), line.quantity) for line in body.lines
        ],
        delivery=DeliveryRequest(**body.delivery.model_dump()),
        consent=body.consent,
        commitment=body.commitment,
        basket_line_ids=body.basket_line_ids,
    )
    out = await buyer.detail(order)
    await session.commit()
    return out


# ---------- what only the buyer does (ORD-4, REV-2) ----------


@router.post(
    "/me/orders/{order_id}/cancel", response_model=MarketOrderOut, summary="Cancel my order"
)
async def cancel_my_order(
    order_id: uuid.UUID, user: CurrentUser, buyer: Buyer, session: DbSession
) -> MarketOrderOut:
    """The buyer. Cancels a Marché order until the store confirms it (free: the stock goes back on
    sale and the store is told).

    Errors: `404 not_found`, `400 invalid_transition` (the store already confirmed it, or it is
    not a Marché order)."""
    order = await buyer.cancel(user, order_id)
    out = await buyer.detail(order)
    await session.commit()
    return out


@router.post(
    "/me/orders/{order_id}/as-pictured",
    response_model=AsPicturedOut,
    summary='"Is it as pictured?"',
)
async def answer_as_pictured(
    order_id: uuid.UUID, body: AsPicturedIn, user: CurrentUser, buyer: Buyer, session: DbSession
) -> AsPicturedOut:
    """The buyer, once the order is received (say it with `/received` first). Yes or no, with an
    optional photo of the parcel (`media_id`: a ready upload of yours). The store does not see the
    answer before it has answered too (or 7 days passed): then both show together. "No" returns a
    pre-filled claim about the store (add the photos, then `POST /claims`: the order's record is
    attached by the server); nothing is counted against anyone.

    Errors: `404 not_found`, `400 not_a_market_order`, `409 not_received_yet`, `409
    already_answered`, `422 media_invalid`."""
    order, draft = await buyer.answer_as_pictured(user, order_id, body.yes, body.media_id)
    out = await buyer.detail(order)
    await session.commit()
    return AsPicturedOut(order=out, claim_draft=draft)


@router.post(
    "/me/orders/{order_id}/contest",
    response_model=MarketOrderOut,
    summary="Say a missed delivery did not go as written",
)
async def contest_my_order(
    order_id: uuid.UUID, body: ContestIn, user: CurrentUser, buyer: Buyer, session: DbSession
) -> MarketOrderOut:
    """The buyer, on an order that came back (returned, refused, not picked up). Your reason is
    written on the order (the store reads it); a contested miss does not count for the "one open
    order at a time" rule.

    Errors: `404 not_found`, `400 invalid_transition` (not one of those states), `409
    already_contested`, `422 phone_number_not_allowed` / `accusation_not_allowed` (the usual
    guard)."""
    order = await buyer.contest(user, order_id, body.reason)
    out = await buyer.detail(order)
    await session.commit()
    return out
