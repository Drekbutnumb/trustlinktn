"""Section 6 schema (migration 0031): the lookups are there, a product's search words fill
themselves, one live variant per options, Marché reactions use the shared table."""

import uuid

import pytest
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError

from app.models.catalogue import Product, ProductVariant
from app.models.community import Reaction
from app.models.stores import Category
from tests.db.catalogue_factory import make_product

pytestmark = pytest.mark.integration


async def test_lookups_and_forms(session):
    forms = dict((await session.execute(select(Category.code, Category.form))).all())
    assert forms["fashion"] == "fashion"
    assert forms["home"] == "furniture"
    assert forms["electronics"] == "electronics"
    assert forms["sport"] == "general"
    forbidden = await session.scalar(select(Category.forbidden).where(Category.code == "weapons"))
    assert forbidden is True
    sizes = await session.scalar(
        text("SELECT count(*) FROM product_option_values WHERE axis_code = 'size_clothes'")
    )
    assert sizes == 6


async def test_product_search_and_variants(session, signup, verified_stores):
    _, user_id = await signup("+21622000611")
    store = await verified_stores.add(uuid.UUID(user_id))
    product = await make_product(session, store.id, uuid.UUID(user_id), name="Veste en jean")
    found = await session.scalar(
        select(func.count())
        .select_from(Product)
        .where(Product.search.op("@@")(func.plainto_tsquery("simple", "jean")))
    )
    assert found == 1
    variants = (
        await session.scalars(select(ProductVariant).where(ProductVariant.product_id == product.id))
    ).all()
    assert len(variants) == 2
    session.add(ProductVariant(product_id=product.id, options=variants[0].options, stock=1))
    with pytest.raises(IntegrityError):
        await session.flush()
    await session.rollback()


async def test_marche_reactions_share_the_table(session, signup, verified_stores):
    _, user_id = await signup("+21622000612")
    store = await verified_stores.add(uuid.UUID(user_id))
    product = await make_product(session, store.id, uuid.UUID(user_id))
    uid = uuid.UUID(user_id)
    session.add(Reaction(user_id=uid, target_type="product", target_id=product.id, kind="save"))
    await session.commit()
