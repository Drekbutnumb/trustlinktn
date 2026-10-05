"""Products for the tests of section 6 (both sides use it: the store's catalogue and the Marché).

`make_product` writes the rows directly (no service), so a buyer-side test does not depend on the
store-side service. Variants: `stock` maps an options tuple (in the order of `axes`) to its stock;
no axes = one variant with empty options.
"""

import uuid
from datetime import UTC, datetime
from decimal import Decimal

from app.models.catalogue import Product, ProductEvent, ProductVariant


async def make_product(
    session,
    profile_id: uuid.UUID,
    owner_user_id: uuid.UUID,
    *,
    name: str = "Robe lin beige",
    description: str = "Robe en lin lavé, coupe droite, cousue à Sfax.",
    category: str = "fashion",
    type_code: str | None = "dress",
    price: str = "89.000",
    status: str = "published",
    axes: tuple[str, ...] = ("colour", "size_clothes"),
    stock: dict[tuple[str, ...], int] | None = None,
    hashtags: list[str] | None = None,
    condition: str = "new",
    commit: bool = True,
    **fields,
) -> Product:
    if stock is None:
        stock = {("beige", "m"): 3, ("beige", "l"): 1} if axes else {(): 5}
    now = datetime.now(UTC)
    product = Product(
        profile_id=profile_id,
        owner_user_id=owner_user_id,
        name=name,
        description=description,
        category_code=category,
        type_code=type_code,
        price=Decimal(price),
        status=status,
        option_axes=list(axes),
        hashtags=hashtags if hashtags is not None else ["lin"],
        condition_code=condition,
        published_at=now if status == "published" else None,
        **fields,
    )
    session.add(product)
    await session.flush()
    for values, count in stock.items():
        session.add(
            ProductVariant(
                product_id=product.id, options=dict(zip(axes, values, strict=True)), stock=count
            )
        )
    session.add(ProductEvent(product_id=product.id, kind="added", data={}))
    if status == "published":
        session.add(ProductEvent(product_id=product.id, kind="published", data={}))
    if commit:
        await session.commit()
    else:
        await session.flush()
    return product
