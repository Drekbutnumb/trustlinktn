"""A store owner's details and delivery, the public delivery quote, the store reference lists
(build map section 1: STO-5, DLV-1, DLV-2; drawings `start-desktop`, `settings-desktop`,
`store-desktop`). Shapes: `my_store_schemas.py`. Which store: `app/services/my_store.py`.
Logic: `services/store_details.py` (details, store lists), `services/store_delivery.py`.
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.api.deps import CurrentUser, DbSession
from app.api.v1.community_schemas import get_presenter
from app.api.v1.my_store_schemas import (
    DeliveryQuoteOut,
    StoreDeliveryIn,
    StoreDeliveryOut,
    StoreDetailsIn,
    StoreDetailsOut,
    StoreReferenceOut,
)
from app.services.community.present import Presenter
from app.services.store_delivery import StoreDeliveryService
from app.services.store_details import StoreDetailsService, store_reference

router = APIRouter(prefix="/api/v1", tags=["my store"])

Pres = Annotated[Presenter, Depends(get_presenter)]  # the community's short-lived picture URLs


@router.get("/me/store/details", response_model=StoreDetailsOut, summary="My store's details")
async def get_my_store_details(
    user: CurrentUser, session: DbSession, presenter: Pres
) -> StoreDetailsOut:
    """The store owner (verified or not: the set-up can start before verification). Empty
    fields until saved.

    Errors: `404 no_store`."""
    return await StoreDetailsService(session, presenter).get(user)


@router.patch(
    "/me/store/details", response_model=StoreDetailsOut, summary="Change my store's details"
)
async def update_my_store_details(
    body: StoreDetailsIn, user: CurrentUser, session: DbSession, presenter: Pres
) -> StoreDetailsOut:
    """The store owner. Saves the fields sent (every change is logged).

    Errors: `404 no_store`, `403 store_not_verified` (the store is verified by someone else),
    `422 unknown_code` (with `field`), `422 too_many_hashtags`, `422 hashtag_invalid`,
    `422 phone_number_not_allowed`, `422 accusation_not_allowed` (with `field`, and `index`
    for a hashtag or a FAQ line), `422 maps_link_invalid`, `422 shop_hours_invalid`,
    `422 media_not_found` (not a finished upload of mine), `422 name_too_long`,
    `422 too_many_faq`, `422 return_policy_conflict` (a ready rule and own words together)."""
    out = await StoreDetailsService(session, presenter).update(user, body)
    await session.commit()
    return out


@router.get("/me/store/delivery", response_model=StoreDeliveryOut, summary="My store's delivery")
async def get_my_store_delivery(user: CurrentUser, session: DbSession) -> StoreDeliveryOut:
    """The store owner. Errors: `404 no_store`."""
    return await StoreDeliveryService(session).get(user)


@router.put(
    "/me/store/delivery", response_model=StoreDeliveryOut, summary="Set my store's delivery"
)
async def set_my_store_delivery(
    body: StoreDeliveryIn, user: CurrentUser, session: DbSession
) -> StoreDeliveryOut:
    """The store owner. Replaces the whole delivery set-up (zones included).

    Errors: `404 no_store`, `403 store_not_verified` (the store is verified by someone else),
    `422 unknown_code` (with `field`), `422 fee_required` (the plan needs its fee: `flat` the
    flat fee, `flat_south` both fees, `per_governorate` a zone and a fee for each served
    zone), `422 zone_duplicate`. `parcel_supplements` (what a bigger parcel adds, by `parcel_sizes`
    code) is part of the set-up: sent whole like the zones (left out = none), `422 unknown_code`
    (field `parcel_supplements`) for a size that does not exist."""
    out = await StoreDeliveryService(session).replace(user, body)
    await session.commit()
    return out


@router.get(
    "/stores/{profile_id}/delivery-quote",
    response_model=DeliveryQuoteOut,
    summary="What delivery to a governorate costs",
)
async def get_delivery_quote(
    profile_id: uuid.UUID,
    session: DbSession,
    governorate: str = Query(description="governorates code"),
    parcel_size: str | None = Query(
        default=None,
        description="a product's parcel size (parcel_sizes code): its supplement is added",
    ),
) -> DeliveryQuoteOut:
    """Anyone. The store's delivery to that governorate (served, fee, delay, modes). With
    `parcel_size`, the fee includes the supplement the store set for that size.

    Errors: `404 not_found` (no such store or no delivery set), `422 unknown_code` (with
    `field`: governorate or parcel_size)."""
    return await StoreDeliveryService(session).quote(profile_id, governorate, parcel_size)


@router.get("/reference/stores", response_model=StoreReferenceOut, summary="Store lists")
async def get_store_reference(session: DbSession) -> StoreReferenceOut:
    """Anyone. The lists of the store set-up and pages, active rows only, in their order."""
    return await store_reference(session)
