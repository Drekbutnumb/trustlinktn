"""The lists a product form is built from (CAT-1). Public, no sign-in."""

from fastapi import APIRouter

from app.api.deps import DbSession
from app.api.v1.product_schemas import ProductReferenceOut
from app.services.catalogue.reference import catalogue_reference

router = APIRouter(prefix="/api/v1", tags=["reference"])


@router.get(
    "/reference/catalogue",
    response_model=ProductReferenceOut,
    summary="Categories, forms, options and limits of the catalogue",
)
async def get_catalogue_reference(session: DbSession) -> ProductReferenceOut:
    """Anyone. Categories (with the form each one opens, whether a moderator checks it, its default
    parcel size and warranty), the categories never sold here, the kinds of product of each,
    conditions, parcel sizes, statuses, the axes of the stock grid with their values (colours have
    a hex), the ready lines of the product sheet and the limits. Active rows only, in their order;
    a new colour, size or line is a row, never code."""
    return await catalogue_reference(session)
