"""The lists a product form is built from (CAT-1: `GET /reference/catalogue`): categories with
their form, the kinds of product of each, conditions, parcel sizes, statuses, the axes of the
stock grid with their values, the ready lines of the sheet, and the limits. Every list is a lookup
table (a new colour, size or field is a row, never code): active rows, in their order."""

from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.my_store_schemas import Labels
from app.api.v1.product_schemas import (
    ProductCategoryRef,
    ProductFieldRef,
    ProductForbiddenRef,
    ProductLabelledRef,
    ProductOptionAxisRef,
    ProductOptionValueRef,
    ProductPreparationRef,
    ProductReferenceOut,
    ProductStatusRef,
    ProductTypeRef,
)
from app.models.catalogue import (
    ParcelSize,
    PreparationDelay,
    ProductCondition,
    ProductField,
    ProductOptionAxis,
    ProductOptionValue,
    ProductStatus,
    ProductType,
)
from app.models.stores import Category
from app.services.catalogue.common import PRICE_MIN, settings_limits


def labels_of(row: Any) -> Labels:
    return Labels(fr=row.name_fr, ar=row.name_ar, en=row.name_en)


async def _active(session: AsyncSession, model: Any) -> list[Any]:
    return list(
        await session.scalars(
            select(model).where(model.active.is_(True)).order_by(model.sort, model.code)
        )
    )


async def catalogue_reference(session: AsyncSession) -> ProductReferenceOut:
    categories = list(
        await session.scalars(select(Category).order_by(Category.sort, Category.code))
    )
    values: dict[str, list[ProductOptionValueRef]] = {}
    for v in await session.scalars(
        select(ProductOptionValue)
        .where(ProductOptionValue.active.is_(True))
        .order_by(ProductOptionValue.axis_code, ProductOptionValue.sort, ProductOptionValue.code)
    ):
        values.setdefault(v.axis_code, []).append(
            ProductOptionValueRef(code=v.code, name=labels_of(v), hex=v.hex)
        )
    types = await _active(session, ProductType)
    # a category that is off or forbidden offers nothing (neither does its types)
    live = {c.code for c in categories if c.active and not c.forbidden}
    limits: dict[str, Any] = {**await settings_limits(session), "price_min": float(PRICE_MIN)}
    return ProductReferenceOut(
        categories=[
            ProductCategoryRef(
                code=c.code,
                name=labels_of(c),
                form=c.form,  # a CHECK keeps it to the four forms
                sensitive=c.sensitive,
                default_parcel_size=c.default_parcel_size_code,
                default_warranty_months=c.default_warranty_months,
            )
            for c in categories
            if c.code in live
        ],
        forbidden=[
            ProductForbiddenRef(code=c.code, name=labels_of(c)) for c in categories if c.forbidden
        ],
        types=[
            ProductTypeRef(code=t.code, category_code=t.category_code, name=labels_of(t))
            for t in types
            if t.category_code in live
        ],
        conditions=[
            ProductLabelledRef(code=r.code, name=labels_of(r))
            for r in await _active(session, ProductCondition)
        ],
        parcel_sizes=[
            ProductLabelledRef(code=r.code, name=labels_of(r))
            for r in await _active(session, ParcelSize)
        ],
        preparation_delays=[
            ProductPreparationRef(code=r.code, hours=r.hours, name=labels_of(r))
            for r in await _active(session, PreparationDelay)
        ],
        statuses=[
            ProductStatusRef(code=r.code, name=labels_of(r), public=r.public)
            for r in await _active(session, ProductStatus)
        ],
        option_axes=[
            ProductOptionAxisRef(
                code=a.code,
                name=labels_of(a),
                kind=a.kind,
                category_codes=list(a.category_codes),
                values=values.get(a.code, []),
            )
            for a in await _active(session, ProductOptionAxis)
        ],
        fields=[
            ProductFieldRef(
                code=f.code,
                name=labels_of(f),
                kind=f.kind,
                unit=f.unit,
                category_codes=list(f.category_codes),
                required_forms=list(f.required_forms),
            )
            for f in await _active(session, ProductField)
        ],
        limits=limits,
    )
