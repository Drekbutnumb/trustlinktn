"""Alerts, "me prévenir quand il revient" (CAT-9): a reader waits for a sold-out product or one
option of it; the outbox job `product.back_in_stock` tells the matching alerts once; the store sees
counts, never who. Hard rules: buyers are never listed, an alert is the reader's own."""

import uuid

import pytest
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.models.catalogue import Product, ProductAlert, ProductVariant
from app.models.images import Notification
from app.models.system import OutboxJob, Setting
from app.services import outbox
from app.services.catalogue import jobs as catalogue_jobs
from app.services.catalogue.alerts import AlertService
from app.workers import main as worker
from tests.db.catalogue_factory import make_product
from tests.db.market_world import API, buyer, code, open_store, relax_limits

pytestmark = pytest.mark.integration


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def shop(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Chic Store")


@pytest.fixture
async def robe(session, shop):
    """A dress: M is sold out, L and a beige XS are in stock, the terracotta is all gone."""
    return await make_product(
        session,
        shop.profile.id,
        shop.user_id,
        name="Robe lin beige",
        stock={
            ("beige", "m"): 0,
            ("beige", "l"): 2,
            ("terracotta", "m"): 0,
            ("terracotta", "l"): 0,
        },
    )


@pytest.fixture
async def epuise(session, shop):
    return await make_product(
        session,
        shop.profile.id,
        shop.user_id,
        name="Panier osier",
        category="home",
        type_code=None,
        axes=(),
        stock={(): 0},
    )


def url(product) -> str:
    return f"{API}/market/products/{product.id}/alert"


async def restock(session, product, options: dict[str, str], stock: int) -> None:
    cells = await session.scalars(
        select(ProductVariant).where(ProductVariant.product_id == product.id)
    )
    for cell in cells:
        if cell.options == options:
            cell.stock = stock
    await session.commit()


async def told(session, user_id) -> list[Notification]:
    return list(
        await session.scalars(
            select(Notification)
            .where(Notification.user_id == uuid.UUID(str(user_id)))
            .order_by(Notification.created_at)
        )
    )


# ---------- waiting ----------


async def test_a_reader_waits_for_a_sold_out_product(api, session, signup, epuise):
    headers, _ = await buyer(session, signup)
    r = await api.put(url(epuise), headers=headers)  # no body: any option
    assert r.status_code == 200, r.text
    assert r.json()["product_id"] == str(epuise.id)
    assert [a["options"] for a in r.json()["alerts"]] == [None] and r.json()["alerts"][0][
        "created_at"
    ]
    # Idempotent: the same alert is not made twice.
    r = await api.put(url(epuise), json={"options": None}, headers=headers)
    assert len(r.json()["alerts"]) == 1
    # The card knows the reader waits for it.
    page = (await api.get(f"{API}/market/products", headers=headers)).json()
    assert page["items"][0]["viewer"]["alert"] is True
    assert page["items"][0]["sold_out"] is True
    r = await api.delete(url(epuise), headers=headers)
    assert r.status_code == 200 and r.json()["alerts"] == []
    assert (await api.delete(url(epuise), headers=headers)).json()["alerts"] == []  # idempotent
    page = (await api.get(f"{API}/market/products", headers=headers)).json()
    assert page["items"][0]["viewer"]["alert"] is False


async def test_an_alert_is_for_one_option_or_all(api, session, signup, robe):
    headers, _ = await buyer(session, signup)
    r = await api.put(url(robe), json={"options": {"size_clothes": "m"}}, headers=headers)
    assert r.status_code == 200, r.text
    assert r.json()["alerts"][0]["options"] == {"size_clothes": "m"}
    r = await api.put(
        url(robe), json={"options": {"colour": "terracotta", "size_clothes": "l"}}, headers=headers
    )
    assert len(r.json()["alerts"]) == 2
    # Taking one back keeps the other; with no options, every alert on the product goes.
    r = await api.request(
        "DELETE", url(robe), json={"options": {"size_clothes": "m"}}, headers=headers
    )
    assert [a["options"] for a in r.json()["alerts"]] == [
        {"colour": "terracotta", "size_clothes": "l"}
    ]
    r = await api.delete(url(robe), headers=headers)
    assert r.json()["alerts"] == []


async def test_what_is_in_stock_needs_no_alert(api, session, signup, robe):
    headers, _ = await buyer(session, signup)
    r = await api.put(url(robe), json={"options": {"size_clothes": "l"}}, headers=headers)
    assert r.status_code == 409 and code(r) == "in_stock"  # the beige L is in stock
    r = await api.put(url(robe), headers=headers)  # the product as a whole: L is in stock
    assert r.status_code == 409 and code(r) == "in_stock"
    r = await api.put(url(robe), json={"options": {"size_clothes": "xxl"}}, headers=headers)
    assert r.status_code == 422 and code(r) == "options_invalid"  # no such cell
    r = await api.put(url(robe), json={"options": {"nonsense": "x"}}, headers=headers)
    assert r.status_code == 422 and code(r) == "options_invalid"


async def test_the_rules_around_an_alert(api, session, signup, shop, epuise):
    headers, _ = await buyer(session, signup)
    assert (await api.put(url(epuise))).status_code == 401
    r = await api.put(url(epuise), headers=shop.headers)
    assert r.status_code == 409 and code(r) == "own_product"  # a store does not wait for its own
    other = await make_product(
        session,
        shop.profile.id,
        shop.user_id,
        name="Pas en ligne",
        status="draft",
        stock={("beige", "m"): 0},
    )
    r = await api.put(url(other), headers=headers)
    assert r.status_code == 404 and code(r) == "product_not_found"
    session.add(Setting(key="product_alerts_max", value=1))
    await session.commit()
    second = await make_product(
        session,
        shop.profile.id,
        shop.user_id,
        name="Aussi épuisé",
        category="home",
        type_code=None,
        axes=(),
        stock={(): 0},
    )
    assert (await api.put(url(epuise), headers=headers)).status_code == 200
    r = await api.put(url(second), headers=headers)
    assert r.status_code == 409 and code(r) == "too_many_alerts"
    assert (await api.put(url(epuise), headers=headers)).status_code == 200  # not counted twice


# ---------- the store sees counts ----------


async def test_the_store_sees_how_many_wait_never_who(api, session, signup, shop, robe):
    sizes = {"size_clothes": "m"}
    for _ in range(2):
        headers, _ = await buyer(session, signup)
        await api.put(url(robe), json={"options": sizes}, headers=headers)
    headers, _ = await buyer(session, signup)
    await api.put(
        url(robe), json={"options": {"colour": "terracotta", "size_clothes": "l"}}, headers=headers
    )
    r = await api.get(f"{API}/me/store/products/{robe.id}/alerts", headers=shop.headers)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["product_id"] == str(robe.id) and body["total"] == 3
    assert body["by_options"] == [
        {"options": sizes, "count": 2},
        {"options": {"colour": "terracotta", "size_clothes": "l"}, "count": 1},
    ]
    assert "user" not in str(body)  # counts only
    # Not the product's own store: a 404, like any product that is not yours.
    r = await api.get(f"{API}/me/store/products/{robe.id}/alerts", headers=headers)
    assert r.status_code == 404 and code(r) == "product_not_found"
    assert (await api.get(f"{API}/me/store/products/{robe.id}/alerts")).status_code == 401


# ---------- the job ----------


async def test_the_back_in_stock_job_tells_the_matching_alerts_once(api, session, signup, robe):
    m_fan, m_id = await buyer(session, signup)
    l_fan, l_id = await buyer(session, signup)
    any_fan, any_id = await buyer(session, signup)
    await api.put(url(robe), json={"options": {"size_clothes": "m"}}, headers=m_fan)
    await api.put(
        url(robe), json={"options": {"colour": "terracotta", "size_clothes": "l"}}, headers=l_fan
    )
    # "Any" waits for the whole product: it can only be made once everything is sold out.
    await session.execute(
        update(ProductVariant).where(ProductVariant.product_id == robe.id).values(stock=0)
    )
    await session.commit()
    await api.put(url(robe), headers=any_fan)

    await restock(session, robe, {"colour": "beige", "size_clothes": "m"}, 4)
    told_now = await AlertService(session).notify_back_in_stock(
        robe.id, {"colour": "beige", "size_clothes": "m"}
    )
    await session.commit()
    assert told_now == 2  # the M alert (any colour) and the "any" alert; not the terracotta L
    for user_id in (m_id, any_id):
        (n,) = await told(session, user_id)
        assert n.kind == "product.back_in_stock" and n.payload["product_id"] == str(robe.id)
    assert await told(session, l_id) == []
    # The same job again tells nobody twice, and the alerts that were told are spent.
    again = await AlertService(session).notify_back_in_stock(
        robe.id, {"colour": "beige", "size_clothes": "m"}
    )
    assert again == 0 and len(await told(session, m_id)) == 1
    spent = await session.scalars(select(ProductAlert).where(ProductAlert.notified_at.is_not(None)))
    assert len(list(spent)) == 2
    # The reader can wait again afterwards (the alert was spent, not kept).
    await restock(session, robe, {"colour": "beige", "size_clothes": "m"}, 0)
    r = await api.put(url(robe), json={"options": {"size_clothes": "m"}}, headers=m_fan)
    assert r.status_code == 200 and len(r.json()["alerts"]) == 1
    # The terracotta L comes back: its alert is told.
    await restock(session, robe, {"colour": "terracotta", "size_clothes": "l"}, 1)
    n = await AlertService(session).notify_back_in_stock(
        robe.id, {"colour": "terracotta", "size_clothes": "l"}
    )
    await session.commit()
    assert n == 1 and [x.kind for x in await told(session, l_id)] == ["product.back_in_stock"]


async def test_a_product_the_marche_does_not_show_tells_nobody_yet(api, session, signup, epuise):
    headers, user_id = await buyer(session, signup)
    await api.put(url(epuise), headers=headers)
    await session.execute(update(Product).where(Product.id == epuise.id).values(status="paused"))
    await session.commit()
    assert await AlertService(session).notify_back_in_stock(epuise.id, {}) == 0
    assert await told(session, user_id) == []
    await session.execute(update(Product).where(Product.id == epuise.id).values(status="published"))
    await session.commit()
    assert await AlertService(session).notify_back_in_stock(epuise.id, None) == 1  # still waiting


async def test_the_outbox_hands_the_job_to_the_worker(engine, session, signup, epuise):
    """The catalogue writes `product.back_in_stock`; the outbox dispatches it to the worker
    function, which opens its own session and tells the readers."""
    _, user_id = await buyer(session, signup)
    session.add(ProductAlert(user_id=user_id, product_id=epuise.id, options=None))
    await restock(session, epuise, {}, 3)
    session.add(
        OutboxJob(
            job_type="product.back_in_stock", payload={"product_id": str(epuise.id), "options": {}}
        )
    )
    await session.commit()
    sent: list[tuple[str, dict]] = []

    async def enqueue(function, _job_id=None, **kwargs):
        sent.append((function, kwargs))

    assert await outbox.dispatch(session, enqueue) >= 1
    await session.commit()
    assert ("product_back_in_stock_job", {"product_id": str(epuise.id), "options": {}}) in sent
    assert catalogue_jobs.product_back_in_stock_job in worker.WorkerSettings.functions
    factory = async_sessionmaker(engine, expire_on_commit=False)
    function, kwargs = next(x for x in sent if x[0] == "product_back_in_stock_job")
    assert function == "product_back_in_stock_job"
    assert (
        await catalogue_jobs.product_back_in_stock_job({"session_factory": factory}, **kwargs) == 1
    )
    assert [n.kind for n in await told(session, user_id)] == ["product.back_in_stock"]
