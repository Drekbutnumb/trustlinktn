"""Mes données (ACC-7): one zip of JSON files with what TrustLinkTN keeps on her, built by a job
from the outbox, kept for a few days, downloaded through a short link. Hard rules under test: it
holds her own data (account, addresses, devices, disputes, orders, words, saved things, tickets,
who looked at her record, and for a store its products and orders) and never another person's
phone or address, the reporter of a claim against her, or a secret; one copy per day."""

import io
import json
import uuid
import zipfile
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

import httpx
import pytest
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.models.claims import Claim, ClaimEntry, Evidence
from app.models.commerce import Order, OrderContactView
from app.models.images import Notification
from app.models.system import OutboxJob, Setting
from app.models.users import DataExport, User
from app.services import outbox
from app.services.account_data import export as export_module
from app.services.account_data import jobs as account_jobs
from app.storage import create_s3_client
from tests.db.account_data_world import API, Person, code, make_community, make_person, relax_limits
from tests.db.catalogue_factory import make_product
from tests.db.market_world import open_store
from tests.db.store_order_factory import BUYER_ADDRESS, BUYER_PHONE2, make_market_order
from tests.db.test_order_record import file_claim, photo
from tests.db.tickets_world import (
    ACCOUNT_TICKET,
    add_comment,
    add_conversation,
    add_post,
    add_rating,
)

pytestmark = pytest.mark.integration

M = {"colour": "beige", "size_clothes": "m"}
MY_STREET = "5 avenue Habib Bourguiba, Sfax"
FILES = {
    "manifest.json",
    "account.json",
    "addresses.json",
    "notification_choices.json",
    "sessions.json",
    "disputes_filed.json",
    "disputes_answered.json",
    "tickets.json",
    "orders.json",
    "ratings.json",
    "messages.json",
    "posts.json",
    "comments.json",
    "product_comments.json",
    "saved.json",
    "who_looked.json",
    "other_files.json",
}
STORE_FILES = {"store.json", "store_products.json", "store_orders.json"}


@dataclass
class World:
    shop: object
    robe: object
    amira: Person
    leila: Person
    amira_order: Order
    leila_order: Order
    claim_id: str


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)
    await make_community(session)


@pytest.fixture
async def w(api, session, signup, verified_stores) -> World:
    shop = await open_store(session, signup, verified_stores, name="Chic Store")
    robe = await make_product(
        session,
        shop.profile.id,
        shop.user_id,
        name="Robe lin beige",
        stock={("beige", "m"): 10, ("beige", "l"): 10},
    )
    amira = await make_person(session, signup)
    leila = await make_person(session, signup)
    # Orders of both buyers at the store, with their delivery details (the store sees them).
    amira_order = await make_market_order(
        session,
        store_profile_id=shop.profile.id,
        store_user_id=shop.user_id,
        buyer_user_id=amira.user_id,
        lines=[(robe, M, 1)],
        steps=("confirmed", "shipped"),
    )
    leila_order = await make_market_order(
        session,
        store_profile_id=shop.profile.id,
        store_user_id=shop.user_id,
        buyer_user_id=leila.user_id,
        lines=[(robe, M, 2)],
        steps=("confirmed",),
    )
    await add_conversation(
        session,
        amira.user_id,
        shop,
        amira_order,
        [("buyer", "Bonjour, c'est bien expédié ?"), ("store", "Oui, demain matin.")],
    )
    await add_conversation(
        session, leila.user_id, shop, leila_order, [("buyer", "Message privé de Leila")]
    )
    # Her address (the API encrypts it), a hidden account, a ticket, a rating.
    r = await api.post(
        f"{API}/addresses",
        json={
            "label": "Maison",
            "governorate_code": "sfax",
            "city": "Sfax",
            "address": MY_STREET,
            "recipient": "Amira B.",
            "phone2": "+21620111222",
        },
        headers=amira.headers,
    )
    assert r.status_code == 201, r.text
    r = await api.post(
        f"{API}/hidden-accounts", json={"nickname": leila.nickname}, headers=amira.headers
    )
    assert r.status_code == 200, r.text
    r = await api.post(f"{API}/tickets", json=ACCOUNT_TICKET, headers=amira.headers)
    assert r.status_code == 201, r.text
    await add_rating(session, shop, amira.user_id, "Colis conforme, merci.")
    # A claim of hers against the store, with a photo and the store's answer (a row, written
    # directly: the answer needs an approved claim).
    evidence = await photo(api, amira.headers)
    r = await file_claim(api, amira.headers, shop, evidence)
    assert r.status_code == 201, r.text
    claim_id = r.json()["id"]
    answer_id = uuid.uuid4()
    session.add(
        ClaimEntry(
            id=answer_id,
            claim_id=uuid.UUID(claim_id),
            author_user_id=shop.user_id,
            role="respondent",
            entry_type="response",
            round=1,
            text="Nous avons expédié la bonne couleur.",
        )
    )
    await session.flush()
    session.add(  # every entry needs a file (a database rule)
        Evidence(
            uploader_user_id=shop.user_id,
            entry_id=answer_id,
            kind_code="delivery_slip",
            storage_key=f"raw/{shop.user_id}/{uuid.uuid4()}",
            mime="image/jpeg",
            size_bytes=1000,
            status="uploaded",
            uploaded_at=datetime.now(UTC),
        )
    )
    # Her words and saves.
    post = await add_post(session, amira.user_id, "Où acheter une robe en lin ?")
    other_post = await add_post(session, leila.user_id, "Livraison à Sfax ?")
    await add_comment(session, other_post, amira.user_id, "Moi oui, tout est arrivé.")
    await add_comment(session, post, leila.user_id, "Réponse de Leila à Amira")
    r = await api.put(f"/api/v1/market/products/{robe.id}/save", headers=amira.headers)
    assert r.status_code == 200, r.text
    r = await api.put(f"/api/v1/stores/{shop.profile.id}/follow", headers=amira.headers)
    assert r.status_code == 200, r.text
    # The store looked at her address (it shows in "Qui a regardé").
    session.add(
        OrderContactView(order_id=amira_order.id, viewer_user_id=shop.user_id, field="address")
    )
    await session.commit()
    return World(shop, robe, amira, leila, amira_order, leila_order, claim_id)


# ---------- running the job and reading the zip ----------


async def drain(engine, session, test_bucket) -> list[str]:
    """The outbox dispatcher, then the worker's data-export functions (each in its own session, as
    the worker does). Like the real worker, a job runs only after the dispatch is committed: run
    inside the dispatch, its writes would wait on the dispatch's open transaction for ever."""
    factory = async_sessionmaker(engine, expire_on_commit=False)
    functions = {f.__name__: f for f in account_jobs.FUNCTIONS}
    calls: list[tuple[str, dict]] = []
    ctx = {"session_factory": factory, "s3": create_s3_client(), "bucket": test_bucket}

    async def enqueue(function, _job_id=None, **kwargs):
        if function in functions:
            calls.append((function, kwargs))

    await outbox.dispatch(session, enqueue)
    await session.commit()
    for function, kwargs in calls:
        await functions[function](ctx, **kwargs)
    return [function for function, _ in calls]


async def ask(api, who: Person, expect: int = 202):
    r = await api.post(f"{API}/data-export", headers=who.headers)
    assert r.status_code == expect, r.text
    return r


async def latest(api, who: Person):
    r = await api.get(f"{API}/data-export", headers=who.headers)
    assert r.status_code == 200, r.text
    return r.json()


async def build(api, engine, session, test_bucket, who: Person) -> dict:
    """Asks, runs the job, and returns the ready export as `GET /me/data-export` shows it."""
    await ask(api, who)
    assert await drain(engine, session, test_bucket) == ["build_data_export_job"]
    out = await latest(api, who)
    assert out["status"] == "ready", out
    return out


async def read_zip(url: str) -> tuple[dict[str, object], str]:
    """(file name -> its JSON, every JSON file's text joined) of the zip behind a download link.
    The originals of her own evidence (`files/`) are not JSON: `read_zip_originals` reads them."""
    async with httpx.AsyncClient() as raw:
        got = await raw.get(url)
    assert got.status_code == 200, got.text
    zf = zipfile.ZipFile(io.BytesIO(got.content))
    names = [n for n in zf.namelist() if not n.startswith("files/")]
    files = {name: json.loads(zf.read(name)) for name in names}
    return files, "\n".join(zf.read(name).decode() for name in names)


async def read_zip_originals(url: str) -> dict[str, bytes]:
    """The originals of her own evidence in the zip: path (`files/<id>.jpg`) -> the bytes."""
    async with httpx.AsyncClient() as raw:
        got = await raw.get(url)
    assert got.status_code == 200, got.text
    zf = zipfile.ZipFile(io.BytesIO(got.content))
    return {n: zf.read(n) for n in zf.namelist() if n.startswith("files/")}


# ---------- asking, reading, the link ----------


async def test_nothing_asked_yet_and_signed_out(api, session, signup):
    amira = await make_person(session, signup)
    assert await latest(api, amira) is None
    assert (await api.get(f"{API}/data-export")).status_code == 401
    assert (await api.post(f"{API}/data-export")).status_code == 401


async def test_ask_wait_ready_and_download(api, engine, session, signup, test_bucket):
    amira = await make_person(session, signup)
    r = await ask(api, amira)
    queued = r.json()
    assert set(queued) == {"id", "status", "created_at"} and queued["status"] == "queued"
    # The job is written with the row (one transaction) and waits for the worker.
    job = await session.scalar(select(OutboxJob).where(OutboxJob.job_type == "account.data_export"))
    assert job.payload == {"export_id": queued["id"]}
    waiting = await latest(api, amira)
    assert waiting["status"] == "queued" and waiting["download_url"] is None
    assert waiting["ready_at"] is None and waiting["size_bytes"] is None

    assert await drain(engine, session, test_bucket) == ["build_data_export_job"]
    ready = await latest(api, amira)
    assert ready["id"] == queued["id"] and ready["status"] == "ready"
    assert ready["size_bytes"] > 0 and ready["download_url"]
    ready_at = datetime.fromisoformat(ready["ready_at"])
    assert datetime.fromisoformat(ready["expires_at"]) - ready_at == timedelta(hours=72)
    row = await session.scalar(select(DataExport).execution_options(populate_existing=True))
    assert row.object_key == f"exports/{amira.user_id}/{queued['id']}.zip"
    files, _ = await read_zip(ready["download_url"])
    assert set(files) == FILES  # a buyer: no store files

    # She is told, in the bell, once.
    told = list(
        await session.scalars(
            select(Notification).where(
                Notification.user_id == amira.user_id,
                Notification.kind == "account.data_export_ready",
            )
        )
    )
    assert len(told) == 1 and told[0].payload["export_id"] == queued["id"]
    # Nobody else sees it: another account asks and gets its own.
    leila = await make_person(session, signup)
    assert await latest(api, leila) is None


async def test_one_copy_a_day(api, engine, session, signup, test_bucket):
    amira = await make_person(session, signup)
    first = (await ask(api, amira)).json()
    r = await ask(api, amira, expect=409)
    assert code(r) == "export_too_soon"
    next_at = datetime.fromisoformat(r.json()["error"]["next_at"])
    created = datetime.fromisoformat(first["created_at"])
    assert next_at - created == timedelta(hours=24)
    await drain(engine, session, test_bucket)
    await ask(api, amira, expect=409)  # ready or not, the same day

    await session.execute(
        update(DataExport).values(created_at=datetime.now(UTC) - timedelta(hours=25))
    )
    await session.commit()
    again = (await ask(api, amira)).json()
    assert again["id"] != first["id"]
    assert (await latest(api, amira))["id"] == again["id"]  # the latest one


async def test_the_limit_is_a_setting(api, session, signup):
    amira = await make_person(session, signup)
    session.add(Setting(key="data_export_every_hours", value=1))
    await session.commit()
    await ask(api, amira)
    await session.execute(
        update(DataExport).values(created_at=datetime.now(UTC) - timedelta(hours=2))
    )
    await session.commit()
    await ask(api, amira)


async def test_a_copy_that_cannot_be_built_is_failed_and_does_not_block(
    api, engine, session, signup, test_bucket, monkeypatch
):
    amira = await make_person(session, signup)
    await ask(api, amira)
    real = export_module.ExportService.collect
    broken = {"on": True}

    async def collect(self, user):
        if broken["on"]:
            raise RuntimeError("the store is down")
        return await real(self, user)

    monkeypatch.setattr(export_module.ExportService, "collect", collect)
    await drain(engine, session, test_bucket)
    failed = await latest(api, amira)
    assert failed["status"] == "failed" and failed["download_url"] is None
    row = await session.scalar(select(DataExport).execution_options(populate_existing=True))
    assert row.error and "the store is down" in row.error
    broken["on"] = False
    await ask(api, amira)  # she may ask again at once
    await drain(engine, session, test_bucket)
    assert (await latest(api, amira))["status"] == "ready"


async def test_a_copy_expires_and_its_file_is_deleted(api, engine, session, signup, test_bucket):
    amira = await make_person(session, signup)
    ready = await build(api, engine, session, test_bucket, amira)
    row = await session.scalar(select(DataExport).execution_options(populate_existing=True))
    key = row.object_key
    s3 = create_s3_client()
    assert s3.head_object(Bucket=test_bucket, Key=key)["ContentLength"] == ready["size_bytes"]

    await session.execute(
        update(DataExport).values(expires_at=datetime.now(UTC) - timedelta(minutes=1))
    )
    await session.commit()
    # Past its date it reads as expired at once, with no link, even before the cleanup runs.
    shown = await latest(api, amira)
    assert shown["status"] == "expired" and shown["download_url"] is None

    ctx = {
        "session_factory": async_sessionmaker(engine, expire_on_commit=False),
        "s3": s3,
        "bucket": test_bucket,
    }
    assert await account_jobs.expire_data_exports(ctx) == 1
    assert await account_jobs.expire_data_exports(ctx) == 0
    with pytest.raises(Exception, match=r"404|Not Found"):
        s3.head_object(Bucket=test_bucket, Key=key)
    row = await session.scalar(select(DataExport).execution_options(populate_existing=True))
    assert row.status == "expired" and row.object_key is None
    assert (await latest(api, amira))["status"] == "expired"


async def test_the_files_are_cut_at_the_row_limit_and_the_manifest_says_so(
    api, engine, session, signup, test_bucket
):
    amira = await make_person(session, signup)
    post = await add_post(session, amira.user_id, "Un post")
    for n in range(3):
        await add_comment(session, post, amira.user_id, f"Commentaire {n}")
    session.add(Setting(key="data_export_rows_max", value=2))
    await session.commit()
    ready = await build(api, engine, session, test_bucket, amira)
    files, _ = await read_zip(ready["download_url"])
    assert len(files["comments.json"]) == 2
    assert files["manifest.json"]["cut_at_rows_max"] == ["comments.json"]
    assert files["manifest.json"]["rows_max_per_file"] == 2


# ---------- what is in it ----------


async def test_her_zip_holds_her_own_data(api, engine, session, signup, test_bucket, w: World):
    ready = await build(api, engine, session, test_bucket, w.amira)
    files, text = await read_zip(ready["download_url"])
    assert set(files) == FILES
    manifest = files["manifest.json"]
    assert manifest["nickname"] == w.amira.nickname and manifest["cut_at_rows_max"] == []
    assert {f["name"] for f in manifest["files"]} == FILES - {"manifest.json"}

    account = files["account.json"]
    amira_user = await session.get(User, w.amira.user_id)
    assert account["nickname"] == w.amira.nickname and account["full_name"] == "Test Member"
    assert account["email"] == f"{w.amira.nickname}@example.test" and account["phone"].startswith(
        "+216"
    )
    assert [h["nickname"] for h in account["hidden_accounts"]] == [w.leila.nickname]
    assert amira_user.password_hash not in text and "password_hash" not in text

    [address] = files["addresses.json"]
    assert address["address"] == MY_STREET and address["recipient"] == "Amira B."
    assert address["second_phone"] == "+21620111222" and address["default"] is True
    assert files["sessions.json"] and "refresh" not in text
    assert set(files["sessions.json"][0]) >= {"browser", "system", "started_at", "last_used_at"}

    [order] = files["orders.json"]
    assert order["reference"] == w.amira_order.reference
    assert order["store"] == {"name": "Chic Store", "slug": w.shop.details.slug}
    assert (
        order["products"][0]["product"] == "Robe lin beige"
        and order["products"][0]["quantity"] == 1
    )
    assert [s["status"] for s in order["steps"]] == ["pending_confirmation", "confirmed", "shipped"]
    assert order["steps"][0]["my_note"] == "placed by the buyer"  # her own word only
    assert "my_note" not in order["steps"][1]  # the store's steps carry no note of the store
    assert order["total"] and order["delivery"]["governorate"] == "ariana"
    assert [r["comment"] for r in files["ratings.json"]] == ["Colis conforme, merci."]

    [conversation] = files["messages.json"]
    assert (
        conversation["about"]["order"] == w.amira_order.reference
        and conversation["my_side"] == "buyer"
    )
    assert [m["text"] for m in conversation["my_messages"]] == ["Bonjour, c'est bien expédié ?"]

    [filed] = files["disputes_filed.json"]
    assert (
        filed["title"] == "Produit pas comme sur la photo"
        and filed["direction"] == "buyer_to_seller"
    )
    assert filed["against"] == {"store": {"name": "Chic Store", "slug": w.shop.details.slug}}
    [entry] = filed["my_entries"]
    assert entry["type"] == "opening" and "couleur" in entry["text"]
    assert [e["kind"] for e in entry["evidence"]] == ["item_photo"]
    assert files["disputes_answered.json"] == []  # she is not the reported side anywhere
    [ticket] = files["tickets.json"]
    assert ticket["subject"] == "account" and ticket["number"].startswith("T-")

    assert [p["title"] for p in files["posts.json"]] == ["Où acheter une robe en lin ?"]
    assert [c["text"] for c in files["comments.json"]] == ["Moi oui, tout est arrivé."]
    assert files["comments.json"][0]["post"] == "Livraison à Sfax ?"
    saved = files["saved.json"]
    assert [i["label"] for i in saved["items"]] == ["Robe lin beige"]
    assert [f["store"]["name"] for f in saved["followed_stores"]] == ["Chic Store"]
    [looked] = files["who_looked.json"]
    assert looked["store"]["name"] == "Chic Store" and looked["what"] == "address"
    assert looked["order"] == w.amira_order.reference

    # Never another person's phone or address, her words, or a reporter's identity; no secret.
    leila_user = await session.get(User, w.leila.user_id)
    for forbidden in (
        BUYER_ADDRESS,  # the address on the buyers' orders (the store sees it, not this zip)
        BUYER_PHONE2,
        "Message privé de Leila",
        "Réponse de Leila à Amira",
        "Oui, demain matin.",  # the store's side of her conversation
        "Nous avons expédié",  # the store's answer to her claim
        w.leila.phone.lstrip("+"),
        w.shop.profile.url,
        "storage_key",
        "ocr_text",
    ):
        assert forbidden not in text, forbidden
    assert leila_user.nickname not in text.replace(f'"nickname": "{w.leila.nickname}"', "")
    assert w.leila.nickname in text  # (only as an account she hides)


async def test_the_stores_zip_has_its_products_and_orders_without_any_buyer(
    api, engine, session, signup, test_bucket, w: World
):
    # The store was reported by Amira and answered (a row written in the fixture).
    shop = w.shop
    owner = Person("", shop.headers, shop.user_id, "")
    ready = await build(api, engine, session, test_bucket, owner)
    files, text = await read_zip(ready["download_url"])
    assert set(files) == FILES | STORE_FILES

    [store] = files["store.json"]
    assert store["store"]["name"] == "Chic Store" and store["state"] == "open"
    assert store["delivery"]["modes"] == ["carrier"]
    [product] = files["store_products.json"]
    assert product["name"] == "Robe lin beige" and product["status"] == "published"
    assert sum(s["stock"] for s in product["stock"]) == 17  # 20 minus the 3 ordered
    orders = {o["reference"]: o for o in files["store_orders.json"]}
    assert set(orders) == {w.amira_order.reference, w.leila_order.reference}
    assert orders[w.amira_order.reference]["products"][0]["product"] == "Robe lin beige"
    assert orders[w.leila_order.reference]["products"][0]["quantity"] == 2
    assert all("buyer" not in key for o in orders.values() for key in o)

    # The answer it wrote as the reported side, with nobody who reported it.
    [answered] = files["disputes_answered.json"]
    assert [a["text"] for a in answered["my_answers"]] == ["Nous avons expédié la bonne couleur."]
    assert answered["direction"] == "buyer_to_seller"
    amira_user = await session.get(User, w.amira.user_id)
    claim = await session.get(Claim, uuid.UUID(w.claim_id))
    for forbidden in (
        BUYER_ADDRESS,
        BUYER_PHONE2,
        w.amira.phone.lstrip("+"),
        w.leila.phone.lstrip("+"),
        w.amira.nickname,
        w.leila.nickname,
        amira_user.nickname,
        "Produit pas comme sur la photo",  # the reporter's title
        "couleur de l'annonce",  # the reporter's text
        "Message privé de Leila",
        "Bonjour, c'est bien expédié ?",
        str(w.amira.user_id),
        str(w.leila.user_id),
        str(claim.id),
    ):
        assert forbidden not in text, forbidden
    # Its conversations: only its own messages.
    assert {m["text"] for c in files["messages.json"] for m in c["my_messages"]} == {
        "Oui, demain matin."
    }
