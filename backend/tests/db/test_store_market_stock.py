"""DSH-8, "Stock" and "Sorties": the cells of each product with the pace they sell at and the days
the stock lasts, the reception of stock ("j'ai reçu du stock": several cells at once, the waiting
list told as the restock alert does), and the releases calendar. Counts only: nobody who waits or
looked is in an answer."""

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select, update

from app.models.catalogue import Product, ProductAlert, ProductEvent, ProductVariant, ProductView
from app.models.community import Reaction
from app.models.system import OutboxJob, Setting
from tests.db.catalogue_api import publish, ready_product
from tests.db.store_market_world import (
    API,
    buyer,
    code,
    drain,
    notices,
    open_store,
    product,
    relax_limits,
)
from tests.db.store_order_factory import make_market_order

pytestmark = pytest.mark.integration

STOCK = f"{API}/me/store/stock"
RELEASES = f"{API}/me/store/releases"
M = {"colour": "beige", "size_clothes": "m"}
L = {"colour": "beige", "size_clothes": "l"}


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def chic(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Chic Store")


@pytest.fixture
async def robe(session, chic):
    return await product(
        session, chic, "Robe lin beige", stock={("beige", "m"): 30, ("beige", "l"): 3}
    )


def reception(item) -> str:
    return f"{API}/me/store/products/{item.id}/reception"


async def get_stock(api, shop) -> list[dict]:
    r = await api.get(STOCK, headers=shop.headers)
    assert r.status_code == 200, r.text
    return r.json()["products"]


def cell(row: dict, options: dict) -> dict:
    return next(c for c in row["cells"] if c["options"] == options)


async def order(session, shop, buyer_id, item, options, quantity=1, **kw):
    return await make_market_order(
        session,
        store_profile_id=shop.profile.id,
        store_user_id=shop.user_id,
        buyer_user_id=buyer_id,
        lines=[(item, options, quantity)],
        **kw,
    )


async def stock_of(session, item, options) -> int:
    return await session.scalar(
        select(ProductVariant.stock).where(
            ProductVariant.product_id == item.id, ProductVariant.options == options
        )
    )


# ---------- stock ----------


async def test_an_empty_store_has_no_stock_to_show(api, chic):
    assert await get_stock(api, chic) == []


async def test_the_cells_with_their_stock_in_the_natural_order_of_sizes(api, session, chic):
    await product(
        session,
        chic,
        "Robe lin beige",
        stock={("beige", "xl"): 1, ("beige", "s"): 2, ("beige", "l"): 3, ("beige", "m"): 4},
    )
    (row,) = await get_stock(api, chic)
    assert [c["options"]["size_clothes"] for c in row["cells"]] == ["s", "m", "l", "xl"]
    assert row["total"] == 10
    assert set(row) == {"product_id", "name", "total", "cells", "forecast_14d"}
    assert set(row["cells"][0]) == {"options", "stock", "sold_14d", "days_left", "waiting"}


async def test_the_pace_and_the_days_left(api, session, signup, chic, robe):
    _, reader = await buyer(session, signup)
    await order(session, chic, reader, robe, M, 2)  # stock 30 -> 28, 2 sold in 14 days
    await order(session, chic, reader, robe, M, 3, created_ago=timedelta(days=5))  # 28 -> 25
    (row,) = await get_stock(api, chic)
    m, large = cell(row, M), cell(row, L)
    assert (m["stock"], m["sold_14d"], m["days_left"]) == (25, 5, 70.0)  # 25 * 14 / 5
    assert (large["stock"], large["sold_14d"], large["days_left"]) == (3, 0, None)
    assert row["forecast_14d"] == 5 and row["total"] == 28


async def test_sales_older_than_14_days_and_closed_orders_are_not_the_pace(
    api, session, signup, chic, robe
):
    _, reader = await buyer(session, signup)
    await order(session, chic, reader, robe, M, 4, created_ago=timedelta(days=20))  # too old
    await order(session, chic, reader, robe, M, 6, steps=("cancelled",))  # not a sale
    await order(session, chic, reader, robe, M, 2, steps=("declined",))  # not a sale
    await order(session, chic, reader, robe, M, 1)  # a sale
    (row,) = await get_stock(api, chic)
    assert cell(row, M)["sold_14d"] == 1


async def test_the_window_is_a_setting(api, session, signup, chic, robe):
    session.add(Setting(key="store_stock_days", value=30))
    await session.commit()
    _, reader = await buyer(session, signup)
    await order(session, chic, reader, robe, M, 3, created_ago=timedelta(days=20))
    (row,) = await get_stock(api, chic)
    m = cell(row, M)
    assert (m["sold_14d"], m["days_left"]) == (3, 270.0)  # 27 * 30 / 3


async def test_the_readers_who_wait_are_counted_per_cell_never_listed(api, session, signup, chic):
    item = await product(
        session, chic, "Robe lin beige", stock={("beige", "m"): 0, ("beige", "l"): 0}
    )
    for options in ({"size_clothes": "m"}, {"size_clothes": "m"}, None):
        _, reader = await buyer(session, signup)
        session.add(ProductAlert(user_id=reader, product_id=item.id, options=options))
    await session.commit()
    (row,) = await get_stock(api, chic)
    assert cell(row, M)["waiting"] == 3  # two for M, one for any
    assert cell(row, L)["waiting"] == 1
    assert "user" not in str(row).lower()


async def test_a_product_that_is_not_online_has_no_stock_row_but_a_scheduled_one_has(
    api, session, chic
):
    await product(session, chic, "Brouillon", status="draft")
    removed = await product(session, chic, "Retirée")
    await session.execute(
        update(Product)
        .where(Product.id == removed.id)
        .values(status="removed", removed_at=datetime.now(UTC))
    )
    await product(session, chic, "Paniers", status="paused")
    await product(
        session,
        chic,
        "Bientôt",
        status="scheduled",
        release_at=datetime.now(UTC) + timedelta(days=3),
    )
    await session.commit()
    assert sorted(r["name"] for r in await get_stock(api, chic)) == ["Bientôt", "Paniers"]


async def test_a_store_reads_only_its_own_stock(api, session, signup, verified_stores, chic, robe):
    other = await open_store(session, signup, verified_stores, name="Maison Lina")
    await product(session, other, "Robe en lin")
    assert [r["name"] for r in await get_stock(api, chic)] == ["Robe lin beige"]


# ---------- reception ----------


async def test_a_reception_adds_the_quantities_of_several_cells(api, session, chic, robe):
    r = await api.post(
        reception(robe),
        json={"cells": [{"options": M, "quantity": 10}, {"options": L, "quantity": 5}]},
        headers=chic.headers,
    )
    assert r.status_code == 200, r.text
    row = r.json()
    assert (cell(row, M)["stock"], cell(row, L)["stock"], row["total"]) == (40, 8, 48)
    assert row["product_id"] == str(robe.id)
    assert await stock_of(session, robe, M) == 40


async def test_the_history_keeps_the_reception(api, session, chic, robe):
    await api.post(
        reception(robe), json={"cells": [{"options": M, "quantity": 10}]}, headers=chic.headers
    )
    event = await session.scalar(
        select(ProductEvent).where(
            ProductEvent.product_id == robe.id, ProductEvent.kind == "stock_received"
        )
    )
    assert event.data == {
        "cells": [{"options": M, "quantity": 10, "stock": 40}],
        "total": 43,
    }


async def test_a_cell_named_twice_adds_up(api, session, chic, robe):
    r = await api.post(
        reception(robe),
        json={"cells": [{"options": M, "quantity": 4}, {"options": M, "quantity": 6}]},
        headers=chic.headers,
    )
    assert r.status_code == 200
    assert cell(r.json(), M)["stock"] == 40


async def test_a_cell_that_was_out_tells_the_readers_who_waited(api, session, engine, signup, chic):
    item = await product(
        session, chic, "Robe lin beige", stock={("beige", "m"): 0, ("beige", "l"): 4}
    )
    _, reader = await buyer(session, signup)
    _, other = await buyer(session, signup)
    session.add(ProductAlert(user_id=reader, product_id=item.id, options={"size_clothes": "m"}))
    session.add(ProductAlert(user_id=other, product_id=item.id, options={"size_clothes": "xl"}))
    await session.commit()
    r = await api.post(
        reception(item),
        json={"cells": [{"options": M, "quantity": 5}, {"options": L, "quantity": 5}]},
        headers=chic.headers,
    )
    assert r.status_code == 200, r.text
    kinds = list(
        await session.scalars(select(ProductEvent.kind).where(ProductEvent.product_id == item.id))
    )
    assert kinds.count("back_in_stock") == 1  # M came back; L was already in stock
    assert "product_back_in_stock_job" in await drain(engine, session)
    (told,) = await notices(session, reader, "product.back_in_stock")
    assert told.payload["product_id"] == str(item.id)
    assert await notices(session, other, "product.back_in_stock") == []
    # Nobody is told twice.
    assert await drain(engine, session) == []
    assert len(await notices(session, reader, "product.back_in_stock")) == 1


async def test_a_cell_that_was_not_out_tells_nobody(api, session, chic, robe):
    await api.post(
        reception(robe), json={"cells": [{"options": M, "quantity": 5}]}, headers=chic.headers
    )
    jobs = await session.scalars(
        select(OutboxJob).where(OutboxJob.job_type == "product.back_in_stock")
    )
    assert list(jobs) == []


async def test_a_draft_receives_stock_without_a_news(api, session, chic):
    item = await product(session, chic, "Brouillon", status="draft", stock={("beige", "m"): 0})
    r = await api.post(
        reception(item), json={"cells": [{"options": M, "quantity": 5}]}, headers=chic.headers
    )
    assert r.status_code == 200
    kinds = set(
        await session.scalars(select(ProductEvent.kind).where(ProductEvent.product_id == item.id))
    )
    assert "back_in_stock" not in kinds and "stock_received" in kinds


async def test_a_cell_that_is_not_in_the_grid_is_refused_and_nothing_changes(
    api, session, chic, robe
):
    bad = [
        {"options": {"colour": "beige", "size_clothes": "xxl"}},  # not a cell of this product
        {"options": {"colour": "beige"}},  # a value missing
        {"options": {**M, "free": "x"}},  # one too many
        {"options": {}},
    ]
    for cell_ in bad:
        r = await api.post(
            reception(robe),
            json={"cells": [{"options": M, "quantity": 5}, {**cell_, "quantity": 5}]},
            headers=chic.headers,
        )
        assert (r.status_code, code(r)) == (422, "invalid_options"), cell_
    assert await stock_of(session, robe, M) == 30  # the good cell was not added either


async def test_a_quantity_is_a_positive_number_and_the_list_is_not_empty(api, chic, robe):
    for body in (
        {"cells": []},
        {"cells": [{"options": M, "quantity": 0}]},
        {"cells": [{"options": M, "quantity": -3}]},
        {"cells": [{"options": M}]},
    ):
        r = await api.post(reception(robe), json=body, headers=chic.headers)
        assert r.status_code == 422, body


async def test_too_many_units_or_cells_are_refused(api, session, chic, robe):
    session.add(Setting(key="store_reception_quantity_max", value=100))
    session.add(Setting(key="store_reception_cells_max", value=1))
    await session.commit()
    r = await api.post(
        reception(robe), json={"cells": [{"options": M, "quantity": 90}]}, headers=chic.headers
    )
    assert (r.status_code, code(r)) == (422, "invalid_options")  # 30 + 90 > 100
    r = await api.post(
        reception(robe),
        json={"cells": [{"options": M, "quantity": 1}, {"options": L, "quantity": 1}]},
        headers=chic.headers,
    )
    assert (r.status_code, code(r)) == (422, "invalid_options")


async def test_a_product_without_options_receives_on_its_one_cell(api, session, chic):
    item = await product(
        session, chic, "Panier osier", axes=(), stock={(): 2}, category="home", type_code=None
    )
    r = await api.post(
        reception(item), json={"cells": [{"options": {}, "quantity": 8}]}, headers=chic.headers
    )
    assert r.status_code == 200 and r.json()["cells"][0]["stock"] == 10


async def test_only_my_own_product_receives_stock(
    api, session, signup, verified_stores, chic, robe
):
    other = await open_store(session, signup, verified_stores, name="Maison Lina")
    theirs = await product(session, other, "Robe en lin")
    body = {"cells": [{"options": M, "quantity": 5}]}
    r = await api.post(reception(theirs), json=body, headers=chic.headers)
    assert (r.status_code, code(r)) == (404, "not_found")
    assert await stock_of(session, theirs, M) == 5  # untouched
    assert (await api.post(reception(robe), json=body)).status_code == 401
    headers, _ = await buyer(session, signup)
    r = await api.post(reception(robe), json=body, headers=headers)
    assert (r.status_code, code(r)) == (404, "no_store")


async def test_a_removed_product_does_not_receive(api, session, chic, robe):
    await session.execute(update(Product).where(Product.id == robe.id).values(status="removed"))
    await session.commit()
    r = await api.post(
        reception(robe), json={"cells": [{"options": M, "quantity": 5}]}, headers=chic.headers
    )
    assert (r.status_code, code(r)) == (409, "product_state_invalid")


async def test_through_the_real_catalogue_routes_the_waiting_list_is_told(
    api, session, engine, signup, chic
):
    """The store's grid, a reader who waits (the real alert route), the reception, the worker."""
    made = await ready_product(
        api,
        chic.headers,
        cells=[
            {"options": M, "stock": 0},
            {"options": L, "stock": 2},
        ],
    )
    assert (await publish(api, chic.headers, made["id"])).status_code == 200
    reader_headers, reader = await buyer(session, signup)
    r = await api.put(
        f"{API}/market/products/{made['id']}/alert",
        json={"options": {"size_clothes": "m"}},
        headers=reader_headers,
    )
    assert r.status_code == 200, r.text
    r = await api.post(
        f"{API}/me/store/products/{made['id']}/reception",
        json={"cells": [{"options": M, "quantity": 6}]},
        headers=chic.headers,
    )
    assert r.status_code == 200, r.text
    assert cell(r.json(), M)["stock"] == 6 and cell(r.json(), M)["waiting"] == 1
    assert "product_back_in_stock_job" in await drain(engine, session)
    assert len(await notices(session, reader, "product.back_in_stock")) == 1


# ---------- releases ----------


async def test_nothing_scheduled_nothing_released(api, chic):
    r = await api.get(RELEASES, headers=chic.headers)
    assert r.status_code == 200 and r.json() == {"upcoming": [], "recent": []}


async def test_the_scheduled_products_soonest_first(api, session, chic):
    soon = datetime.now(UTC) + timedelta(days=2)
    later = datetime.now(UTC) + timedelta(days=9)
    await product(session, chic, "Plus tard", status="scheduled", release_at=later)
    first = await product(session, chic, "Bientôt", status="scheduled", release_at=soon)
    await product(session, chic, "Brouillon", status="draft")
    r = await api.get(RELEASES, headers=chic.headers)
    up = r.json()["upcoming"]
    assert [u["name"] for u in up] == ["Bientôt", "Plus tard"]
    assert up[0]["product_id"] == str(first.id)
    assert datetime.fromisoformat(up[0]["publish_at"]) == soon


async def test_the_products_put_online_in_the_last_30_days_with_their_first_week(
    api, session, signup, chic
):
    new = await product(session, chic, "Robe lin beige")
    await session.execute(
        update(Product)
        .where(Product.id == new.id)
        .values(published_at=datetime.now(UTC) - timedelta(days=5))
    )
    old = await product(session, chic, "Vieille robe")
    await session.execute(
        update(Product)
        .where(Product.id == old.id)
        .values(published_at=datetime.now(UTC) - timedelta(days=40))
    )
    await session.commit()
    _, reader = await buyer(session, signup)
    _, other = await buyer(session, signup)
    now = datetime.now(UTC)
    for days in (0, 1, 2, 9):  # the last one is older than 7 days
        session.add(
            ProductView(
                product_id=new.id,
                store_profile_id=chic.profile.id,
                viewer_key=f"k{days}",
                place="market_feed",
                created_at=now - timedelta(days=days),
            )
        )
    for who in (reader, other):
        session.add(Reaction(user_id=who, target_type="product", target_id=new.id, kind="save"))
    session.add(
        Reaction(user_id=chic.user_id, target_type="product", target_id=new.id, kind="save")
    )
    await session.commit()
    await order(session, chic, reader, new, M, 1)
    await order(session, chic, reader, new, M, 1, steps=("cancelled",))  # not an order
    r = await api.get(RELEASES, headers=chic.headers)
    assert r.status_code == 200, r.text
    (recent,) = r.json()["recent"]
    assert recent["product_id"] == str(new.id)
    assert (recent["views_7d"], recent["orders_7d"], recent["saves_7d"]) == (3, 1, 2)
    assert set(recent) == {
        "product_id",
        "name",
        "published_at",
        "views_7d",
        "orders_7d",
        "saves_7d",
    }


async def test_a_store_reads_only_its_own_releases(api, session, signup, verified_stores, chic):
    other = await open_store(session, signup, verified_stores, name="Maison Lina")
    await product(session, other, "Robe en lin")
    await product(
        session,
        other,
        "Plus tard",
        status="scheduled",
        release_at=datetime.now(UTC) + timedelta(days=2),
    )
    r = await api.get(RELEASES, headers=chic.headers)
    assert r.json() == {"upcoming": [], "recent": []}
