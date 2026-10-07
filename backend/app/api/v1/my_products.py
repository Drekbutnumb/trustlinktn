"""A verified store's products: the list, the product window's autosave, the stock grid, photos,
publishing and the history (build map CAT-2…5). Shapes: `product_schemas.py`. Logic:
`app/services/catalogue/` (products, photos). Which store: the account's own verified store
(`app/services/my_store.py`), as every `/me/store/*` route.

Errors every route can answer: `401`, `404 no_store`, `403 store_not_verified`, `404 not_found`
(not a product of this store).
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, Response

from app.api.deps import AppSettings, CurrentUser, DbSession, RedisDep
from app.api.v1.community_schemas import get_presenter
from app.api.v1.product_schemas import (
    ProductCreateIn,
    ProductEventPage,
    ProductOut,
    ProductPage,
    ProductPatchIn,
    ProductPhotoIn,
    ProductPhotoOrderIn,
    ProductPublishIn,
    ProductVariantsIn,
)
from app.services.catalogue.photos import ProductPhotoService
from app.services.catalogue.products import ProductService
from app.services.community.media import MediaService
from app.services.community.present import Presenter

router = APIRouter(prefix="/api/v1/me/store/products", tags=["my products"])

Pres = Annotated[Presenter, Depends(get_presenter)]  # short-lived picture URLs


def get_products(session: DbSession, presenter: Pres) -> ProductService:
    return ProductService(session, presenter)


def get_photos(
    request: Request, session: DbSession, redis: RedisDep, settings: AppSettings
) -> ProductPhotoService:
    state = request.app.state
    media = MediaService(session, redis, state.s3, state.s3_public, settings.s3_bucket_evidence)
    return ProductPhotoService(session, media)


Products = Annotated[ProductService, Depends(get_products)]
Photos = Annotated[ProductPhotoService, Depends(get_photos)]


@router.get("", response_model=ProductPage, summary="My store's products")
async def list_my_products(
    user: CurrentUser,
    svc: Products,
    status: Annotated[
        str | None,
        Query(max_length=32, description="a product status, or `sold_out` (every cell at 0)"),
    ] = None,
    category: Annotated[str | None, Query(max_length=32, description="a category code")] = None,
    q: Annotated[
        str | None, Query(max_length=80, description="part of a name, or a hashtag")
    ] = None,
    cursor: Annotated[str | None, Query(max_length=512)] = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 24,
) -> ProductPage:
    """The store's products, newest first, a page at a time (removed ones only with
    `status=removed`), with the counts of all its products (`counts`).

    Errors: `422 status_invalid`, `422 invalid_cursor`."""
    return await svc.list_products(
        user, status=status, category=category, q=q, cursor=cursor, limit=limit
    )


@router.post("", response_model=ProductOut, status_code=201, summary="Start a product (a draft)")
async def create_my_product(
    body: ProductCreateIn, user: CurrentUser, svc: Products, session: DbSession
) -> ProductOut:
    """A draft in a category, with the form's defaults (parcel size, warranty); any other field
    of PATCH can come with it. Not online until published.

    Errors: `422 category_invalid`, `422 category_forbidden` (medicine, weapons, alcohol, tobacco,
    counterfeits, live animals), and every field error of PATCH."""
    out = await svc.create(user, body)
    await session.commit()
    return out


@router.get("/{product_id}", response_model=ProductOut, summary="One of my products")
async def get_my_product(product_id: uuid.UUID, user: CurrentUser, svc: Products) -> ProductOut:
    """The owner's view: what is missing to publish (`missing`), how complete it is
    (`completeness`), a moderator's words (`review_note`), the latest events."""
    return await svc.get(user, product_id)


@router.patch("/{product_id}", response_model=ProductOut, summary="Change a product")
async def update_my_product(
    product_id: uuid.UUID,
    body: ProductPatchIn,
    user: CurrentUser,
    svc: Products,
    session: DbSession,
) -> ProductOut:
    """Any subset of fields (the window autosaves); every field is checked before anything is
    written; `null` clears one. The price of a published product changes with a `price_changed`
    event; a promotion is `promo_price` + `promo_ends_at`. The category can change only while the
    product is a draft, refused or paused. Changing the axes or the free option drops the cells
    that no longer fit (send the grid again with `PUT …/variants`).

    Errors: `409 product_state_invalid` (removed), `409 category_locked`, `422 <field>_invalid`
    (`category_invalid`, `type_invalid`, `name_invalid`, `description_invalid`, `price_invalid`,
    `promo_invalid`, `condition_invalid`, `parcel_size_invalid`, `option_axes_invalid`,
    `free_option_invalid`, `facts_invalid`, `extra_lines_invalid`, `size_guide_invalid`,
    `excluded_governorates_invalid`, `hashtag_invalid`; each with `field`), `422
    category_forbidden`, `422 too_many_hashtags`, `422 too_many_facts`, `422
    phone_number_not_allowed` / `accusation_not_allowed` (the community rules, with `field` and
    `index` for a hashtag or a line)."""
    out = await svc.update(user, product_id, body)
    await session.commit()
    return out


@router.delete("/{product_id}", status_code=204, summary="Remove a product")
async def delete_my_product(
    product_id: uuid.UUID, user: CurrentUser, svc: Products, session: DbSession
) -> Response:
    """Soft delete (status `removed`, an event); nothing is erased. Already removed: nothing
    happens."""
    await svc.delete(user, product_id)
    await session.commit()
    return Response(status_code=204)


@router.put("/{product_id}/variants", response_model=ProductOut, summary="Set the stock grid")
async def set_my_product_variants(
    product_id: uuid.UUID,
    body: ProductVariantsIn,
    user: CurrentUser,
    svc: Products,
    session: DbSession,
) -> ProductOut:
    """Replaces the grid: one cell for each combination sold (`options`: a value for each axis of
    the product, plus `free` for its free option; `{}` for a product without options). Cells left
    out are removed. A cell that crosses 0 on a product that has been online writes `sold_out` or
    `back_in_stock`.

    Errors: `409 product_state_invalid` (removed), `422 variants_invalid` (a cell that does not use
    the product's axes, an unknown value, a combination twice, too many cells)."""
    out = await svc.set_variants(user, product_id, body.variants)
    await session.commit()
    return out


@router.post("/{product_id}/publish", response_model=ProductOut, summary="Publish a product")
async def publish_my_product(
    product_id: uuid.UUID,
    user: CurrentUser,
    svc: Products,
    session: DbSession,
    body: ProductPublishIn | None = None,
) -> ProductOut:
    """`published`; `scheduled` with a future `release_at` (a job puts it online on the day);
    `review` when the category is sensitive (Beauté, Alimentation: a moderator checks it first).

    Errors: `409 product_state_invalid` (only a draft, a refused or a scheduled product),
    `422 product_incomplete` (with `missing`: name, price, category, photo, stock, the form's
    needed lines such as brand), `422 category_forbidden`, `422 release_at_invalid`."""
    out = await svc.publish(user, product_id, body.release_at if body else None)
    await session.commit()
    return out


@router.post("/{product_id}/pause", response_model=ProductOut, summary="Pause a product")
async def pause_my_product(
    product_id: uuid.UUID, user: CurrentUser, svc: Products, session: DbSession
) -> ProductOut:
    """Takes a published product off the Marché for now.

    Errors: `409 product_state_invalid` (only a published product)."""
    out = await svc.pause(user, product_id)
    await session.commit()
    return out


@router.post("/{product_id}/resume", response_model=ProductOut, summary="Put a product back online")
async def resume_my_product(
    product_id: uuid.UUID, user: CurrentUser, svc: Products, session: DbSession
) -> ProductOut:
    """A paused product goes back online (`review` if its category is sensitive and it was
    never approved).

    Errors: `409 product_state_invalid` (only a paused product), `422 product_incomplete`,
    `422 category_forbidden`."""
    out = await svc.resume(user, product_id)
    await session.commit()
    return out


@router.post(
    "/{product_id}/photos", response_model=ProductOut, status_code=201, summary="Add a photo"
)
async def add_my_product_photo(
    product_id: uuid.UUID,
    body: ProductPhotoIn,
    user: CurrentUser,
    photos: Photos,
    svc: Products,
    session: DbSession,
) -> ProductOut:
    """Attaches a picture of mine (uploaded with `POST /media/uploads` and completed, not used
    anywhere yet) as the last photo. It joins the image index as the store's photo: when another
    store showed or registered it, the photo carries that fact (never a block).

    Errors: `422 media_invalid`, `422 media_flagged` (a phone number is visible: mask it first),
    `422 too_many_photos`, `409 product_state_invalid` (removed), `409 media_in_use` (the picture
    is on a review: a review's photo stays on the review)."""
    product = await photos.add(user, product_id, body.media_id)
    out = await svc.view(product)
    await session.commit()
    return out


@router.put(
    "/{product_id}/photos/order", response_model=ProductOut, summary="Put the photos in order"
)
async def order_my_product_photos(
    product_id: uuid.UUID,
    body: ProductPhotoOrderIn,
    user: CurrentUser,
    photos: Photos,
    svc: Products,
    session: DbSession,
) -> ProductOut:
    """Every photo of the product, each once, in the new order (the first one is the cover).

    Errors: `422 photos_invalid`."""
    product = await photos.reorder(user, product_id, body.media_ids)
    out = await svc.view(product)
    await session.commit()
    return out


@router.delete(
    "/{product_id}/photos/{media_id}", response_model=ProductOut, summary="Remove a photo"
)
async def remove_my_product_photo(
    product_id: uuid.UUID,
    media_id: uuid.UUID,
    user: CurrentUser,
    photos: Photos,
    svc: Products,
    session: DbSession,
) -> ProductOut:
    """Detaches the photo. A product that is online, scheduled or in review keeps at least one.

    Errors: `404 media_not_found` (not a photo of this product), `422 product_incomplete`
    (the last photo of a product that is sent)."""
    product = await photos.remove(user, product_id, media_id)
    out = await svc.view(product)
    await session.commit()
    return out


@router.get(
    "/{product_id}/events", response_model=ProductEventPage, summary="What happened to a product"
)
async def list_my_product_events(
    product_id: uuid.UUID,
    user: CurrentUser,
    svc: Products,
    cursor: Annotated[str | None, Query(max_length=512)] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 30,
) -> ProductEventPage:
    """The product's history, newest first: added, submitted, published, price_changed,
    promo_started, promo_ended, sold_out, back_in_stock, paused, resumed, removed, approved,
    refused. Never edited."""
    return await svc.events(user, product_id, cursor, limit)
