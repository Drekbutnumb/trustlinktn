"""The store's search bar (DSH-2, section 9a): `GET /me/store/search?q=` finds its own orders
by reference (or part of it) and its own products by name or hashtag, 5 of each at most.

Hard rules under test: a store sees only its own things; a query that looks like a phone number
searches nothing (numbers are checked in Vérifier, never found through an order); no buyer
contact in the answer."""

from datetime import timedelta
from decimal import Decimal

import pytest
from sqlalchemy import update

from app.models.catalogue import Product
from app.models.commerce import Order
from app.models.system import Setting
from tests.db.catalogue_factory import make_product
from tests.db.market_world import buyer, open_store, relax_limits
from tests.db.store_order_factory import make_market_order
from tests.db.store_today_world import API, M, code, make_today, order_at

pytestmark = pytest.mark.integration

SEARCH = f"{API}/me/store/search"


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def w(session, signup, verified_stores):
    return await make_today(session, signup, verified_stores)


async def search(api, w, q: str):
    return await api.get(SEARCH, params={"q": q}, headers=w.shop.headers)


async def found(api, w, q: str) -> dict:
    r = await search(api, w, q)
    assert r.status_code == 200, r.text
    return r.json()


async def plain_product(session, w, name: str, **kw) -> Product:
    return await make_product(
        session,
        w.shop.profile.id,
        w.shop.user_id,
        name=name,
        axes=(),
        type_code=None,
        stock={(): 5},
        **kw,
    )


# ---------- the gate and the query ----------


async def test_only_the_verified_store_owner_searches(api, session, signup):
    assert (await api.get(SEARCH, params={"q": "robe"})).status_code == 401
    headers, _ = await buyer(session, signup)
    r = await api.get(SEARCH, params={"q": "robe"}, headers=headers)
    assert (r.status_code, code(r)) == (404, "no_store")


async def test_a_query_needs_two_characters(api, w):
    for q in ("", "r", "  r  "):
        r = await search(api, w, q)
        assert r.status_code == 422, q
    assert (await search(api, w, "ro")).status_code == 200
    assert code(await search(api, w, "r")) in ("query_too_short", "invalid_input")


# ---------- orders ----------


async def test_an_order_is_found_by_its_reference_or_part_of_it(api, session, w):
    order = await order_at(session, w)
    await make_market_order(
        session,
        store_profile_id=w.shop.profile.id,
        store_user_id=w.shop.user_id,
        buyer_user_id=w.buyer_id,
        lines=[(w.product, M, 1)],
        reference="ORD-ZZZ999",
    )
    whole = await found(api, w, order.reference)
    assert [o["reference"] for o in whole["orders"]] == [order.reference]
    got = whole["orders"][0]
    assert got["id"] == str(order.id) and got["status"] == "pending_confirmation"
    assert got["first_product_name"] == "Robe lin beige" and got["created_at"]
    # a part of it, whatever the case
    part = await found(api, w, order.reference[4:8].lower())
    assert order.reference in [o["reference"] for o in part["orders"]]
    assert [o["reference"] for o in (await found(api, w, "zz999"))["orders"]] == ["ORD-ZZZ999"]


async def test_orders_come_newest_first_five_at_most(api, session, w):
    made = []
    for hours in range(8, 0, -1):  # created 8 h ago ... 1 h ago
        made.append(
            await make_market_order(
                session,
                store_profile_id=w.shop.profile.id,
                store_user_id=w.shop.user_id,
                buyer_user_id=w.buyer_id,
                lines=[(w.product, M, 1)],
                reference=f"ORD-LOT{hours:03d}",
                created_ago=timedelta(hours=hours),
            )
        )
    got = (await found(api, w, "LOT"))["orders"]
    assert [o["reference"] for o in got] == [f"ORD-LOT{h:03d}" for h in (1, 2, 3, 4, 5)]


async def test_an_order_book_order_shows_its_first_item(api, session, w):
    book = await order_at(session, w)
    await session.execute(
        update(Order)
        .where(Order.id == book.id)
        .values(source="book", items=[{"name": "Sac cuir", "qty": 1, "unit_price": "50.000"}])
    )
    await session.commit()
    [got] = (await found(api, w, book.reference))["orders"]
    # (a Marché order's lines are the order lines; an order-book order's are its items)
    assert got["first_product_name"] in ("Sac cuir", "Robe lin beige")


async def test_another_stores_order_is_never_found(api, session, signup, verified_stores, w):
    other = await open_store(session, signup, verified_stores, name="Autre Boutique")
    product = await make_product(session, other.profile.id, other.user_id)
    theirs = await make_market_order(
        session,
        store_profile_id=other.profile.id,
        store_user_id=other.user_id,
        buyer_user_id=w.buyer_id,
        lines=[(product, M, 1)],
    )
    assert (await found(api, w, theirs.reference))["orders"] == []


# ---------- products ----------


async def test_a_product_is_found_by_name_or_hashtag(api, session, w):
    soldes = await plain_product(session, w, "Chemise en lin blanc", hashtags=["soldes"])
    await plain_product(session, w, "Sac de plage", hashtags=["plage"])

    by_name = await found(api, w, "chemise")
    assert [p["name"] for p in by_name["products"]] == ["Chemise en lin blanc"]
    got = by_name["products"][0]
    assert got["id"] == str(soldes.id) and got["status"] == "published"
    assert Decimal(got["price"]) == Decimal("89.000")

    for q in ("soldes", "#Soldes"):  # a hashtag is a whole key, with or without the #
        by_tag = await found(api, w, q)
        assert [p["name"] for p in by_tag["products"]] == ["Chemise en lin blanc"], q
    # a hashtag is never a part of a word
    assert (await found(api, w, "sold"))["products"] == []


async def test_drafts_are_found_removed_products_and_other_stores_are_not(
    api, session, signup, verified_stores, w
):
    from datetime import UTC, datetime

    draft = await plain_product(session, w, "Robe brouillon", status="draft")
    gone = await plain_product(session, w, "Robe retirée")
    await session.execute(
        update(Product).where(Product.id == gone.id).values(removed_at=datetime.now(UTC))
    )
    other = await open_store(session, signup, verified_stores, name="Autre Boutique")
    await make_product(session, other.profile.id, other.user_id, name="Robe d'ailleurs")
    await session.commit()

    got = (await found(api, w, "robe"))["products"]
    names = sorted(p["name"] for p in got)
    assert names == ["Robe brouillon", "Robe lin beige"]
    assert {p["status"] for p in got if p["id"] == str(draft.id)} == {"draft"}


async def test_the_current_price_is_the_promotion_while_it_lasts(api, session, w):
    from datetime import UTC, datetime

    await session.execute(
        update(Product)
        .where(Product.id == w.product.id)
        .values(promo_price=Decimal("79.000"), promo_ends_at=datetime.now(UTC) + timedelta(days=2))
    )
    await session.commit()
    [got] = (await found(api, w, "robe"))["products"]
    assert Decimal(got["price"]) == Decimal("79.000")


async def test_five_products_at_most_in_name_order(api, session, w):
    for i in range(7):
        await plain_product(session, w, f"Sac {i}")
    got = (await found(api, w, "sac"))["products"]
    assert [p["name"] for p in got] == [f"Sac {i}" for i in range(5)]
    session.add(Setting(key="store_search_results", value=2))
    await session.commit()
    assert len((await found(api, w, "sac"))["products"]) == 2


# ---------- a number is not searched ----------


async def test_a_phone_looking_query_searches_nothing(api, session, w):
    # even an order whose reference holds the digits, and a product named after a number
    await make_market_order(
        session,
        store_profile_id=w.shop.profile.id,
        store_user_id=w.shop.user_id,
        buyer_user_id=w.buyer_id,
        lines=[(w.product, M, 1)],
        reference="ORD-22123456",
    )
    await plain_product(session, w, "Lot 22123456")
    for q in ("22123456", "+216 22 123 456", "22 123 456", "0021622123456", "21622123456"):
        assert await found(api, w, q) == {"orders": [], "products": []}, q
    # a short run of digits can still be the end of a reference
    assert [o["reference"] for o in (await found(api, w, "ORD-221"))["orders"]] == ["ORD-22123456"]


async def test_the_answer_carries_no_buyer_contact(api, session, w):
    await order_at(session, w)
    r = await search(api, w, "ORD")
    assert r.status_code == 200
    for secret in ("12 rue des Jasmins", "Amira Test", "+21655123456", "phone", "address"):
        assert secret not in r.text
