"""The moderators' side of the catalogue (CAT-10): sensitive categories are checked before a
product goes online; a moderator can take any product down. Shapes: `product_schemas.py`. Logic:
`app/services/catalogue/review.py`. Moderators and admins only."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.api.deps import DbSession, require_role
from app.api.v1.community_schemas import get_presenter
from app.api.v1.product_schemas import (
    ProductDecisionIn,
    ProductDecisionOut,
    ProductRemoveIn,
    ProductReviewPage,
)
from app.models.users import User
from app.services.catalogue.review import ProductReviewService
from app.services.community.present import Presenter

router = APIRouter(prefix="/api/v1/admin/products", tags=["moderation: products"])
Staff = Annotated[User, Depends(require_role("moderator", "admin"))]
Pres = Annotated[Presenter, Depends(get_presenter)]


def get_review(session: DbSession, presenter: Pres) -> ProductReviewService:
    return ProductReviewService(session, presenter)


Review = Annotated[ProductReviewService, Depends(get_review)]


@router.get("/review", response_model=ProductReviewPage, summary="Products waiting for a moderator")
async def list_products_to_review(
    _: Staff, svc: Review, limit: Annotated[int, Query(ge=1, le=100)] = 50
) -> ProductReviewPage:
    """Products of a sensitive category sent for review, oldest first, with their photos and
    sheet. `total` counts the whole queue."""
    return await svc.queue(limit)


@router.post(
    "/{product_id}/decision", response_model=ProductDecisionOut, summary="Approve or refuse"
)
async def decide_product_review(
    product_id: uuid.UUID, body: ProductDecisionIn, staff: Staff, svc: Review, session: DbSession
) -> ProductDecisionOut:
    """`approve`: the product goes `published` (or `scheduled` if its store chose a day). `refuse`
    needs a written `reason`; the store can edit the product and send it again. The store is
    told (`product.approved`, `product.refused`) and the decision is audited.

    Errors: `404 not_found`, `409 product_state_invalid` (not in review), `422 reason_required`."""
    out = await svc.decide(staff, product_id, body.decision, body.reason)
    await session.commit()
    return out


@router.post(
    "/{product_id}/remove", response_model=ProductDecisionOut, summary="Take a product down"
)
async def remove_product_as_staff(
    product_id: uuid.UUID, body: ProductRemoveIn, staff: Staff, svc: Review, session: DbSession
) -> ProductDecisionOut:
    """Any product that is not removed already (status `removed`, history kept). A written
    `reason` is required; the store is told (`product.removed`) and it is audited.

    Errors: `404 not_found`, `409 product_state_invalid` (already removed),
    `422 reason_required`."""
    out = await svc.remove(staff, product_id, body.reason)
    await session.commit()
    return out
