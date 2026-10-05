"""Alerts, "me prévenir quand il revient" (CAT-9): a reader waits for a sold-out product (or one
size or colour of it) and is told once when it is back. The store only sees counts, never who."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Body

from app.api.deps import CurrentUser, DbSession
from app.api.v1.market_schemas import MarketAlertCountsOut, MarketAlertIn, MarketAlertsOut
from app.services.catalogue.alerts import AlertService

router = APIRouter(prefix="/api/v1", tags=["market"])


@router.put(
    "/market/products/{product_id}/alert",
    response_model=MarketAlertsOut,
    summary="Warn me when it is back",
)
async def put_market_alert(
    product_id: uuid.UUID,
    user: CurrentUser,
    session: DbSession,
    body: Annotated[MarketAlertIn | None, Body()] = None,
) -> MarketAlertsOut:
    """Signed-in, active member. "Me prévenir quand il revient": for the whole product
    (`options` null) or for one option of it (`{"size_clothes": "xl"}`). You are told once
    (`product.back_in_stock`, payload `product_id` and the `options` that came back). Only for
    what is sold out now. Idempotent. Returns your live alerts on this product.

    Errors: `404 product_not_found`, `409 in_stock` (it can be bought now), `409 own_product`,
    `409 too_many_alerts` (setting `product_alerts_max`), `422 options_invalid` (no such
    option)."""
    out = await AlertService(session).put(user, product_id, body.options if body else None)
    await session.commit()
    return out


@router.delete(
    "/market/products/{product_id}/alert",
    response_model=MarketAlertsOut,
    summary="Stop waiting for it",
)
async def delete_market_alert(
    product_id: uuid.UUID,
    user: CurrentUser,
    session: DbSession,
    body: Annotated[MarketAlertIn | None, Body()] = None,
) -> MarketAlertsOut:
    """Signed-in, active member. Takes your alert back: the one on `options`, or every alert of
    yours on the product when no options are sent. Idempotent. Returns the alerts left."""
    out = await AlertService(session).remove(user, product_id, body.options if body else None)
    await session.commit()
    return out


@router.get(
    "/me/store/products/{product_id}/alerts",
    response_model=MarketAlertCountsOut,
    summary="How many readers wait for this product",
)
async def get_my_product_alerts(
    product_id: uuid.UUID, user: CurrentUser, session: DbSession
) -> MarketAlertCountsOut:
    """The product's own store. How many readers wait for each option to come back: counts only,
    never who (buyers are never listed or ranked).

    Errors: `404 product_not_found` (not your product)."""
    return await AlertService(session).counts_for_store(user, product_id)
