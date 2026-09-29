import pytest
from sqlalchemy import func, select, update

from app.models.ownership import OwnershipPeriod
from app.models.system import Lookup
from app.models.users import User
from app.storage import create_s3_client
from tests.db.test_claims import evidence_ids, upload
from tests.images import make_image

OWNER, BUYER, OTHER_STORE, MOD = "98765432", "22111111", "55123456", "22000002"


@pytest.fixture
async def shop(api, signup, verified_stores):
    owner, owner_id = await signup(OWNER)
    store = await verified_stores.add(owner_id)  # verified 30 days ago
    return owner, store


def order_body(**extra):
    return {
        "buyer_phone": "22 111 111",
        "items": [
            {
                "name": "Nike Air Max",
                "size": "42",
                "color": "noir",
                "qty": 1,
                "unit_price": "189.500",
            },
            {"name": "Chaussettes", "qty": 2, "unit_price": "5"},
        ],
        "payment_method": "cod",
        "delivery_company": "Aramex",
        "city": "Sfax",
        **extra,
    }


async def new_order(api, headers, **extra):
    r = await api.post("/api/v1/orders", json=order_body(**extra), headers=headers)
    assert r.status_code == 201, r.text
    return r.json()


async def move(api, headers, order_id, *statuses):
    for s in statuses:
        r = await api.post(f"/api/v1/orders/{order_id}/status", json={"status": s}, headers=headers)
        assert r.status_code == 200, r.text
    return r.json()


async def buyer_confirms(api, signup, token):
    buyer, _ = await signup(BUYER)
    r = await api.post(f"/api/v1/public/orders/{token}/confirm", headers=buyer)
    assert r.status_code == 200, r.text
    return buyer


def token_of(created):
    return created["whatsapp_message"].rsplit("/o/", 1)[1].split()[0]


# ---------- order book ----------


async def test_only_verified_stores_record_orders(api, signup):
    user, _ = await signup(OWNER)
    r = await api.post("/api/v1/orders", json=order_body(), headers=user)
    assert r.json()["error"]["code"] == "store_required"


async def test_create_order_runs_buyer_check_and_builds_whatsapp(api, shop, session):
    owner, _ = shop
    created = await new_order(api, owner)
    order = created["order"]
    assert order["total"] == "199.500" and order["status"] == "pending_confirmation"
    assert order["buyer_phone"] == "+216 •••••111"
    assert created["buyer_check"]["buyer_report"]["reported"] is False
    assert created["whatsapp_link"].startswith("https://wa.me/21622111111?text=")
    msg = created["whatsapp_message"]
    assert order["reference"] in msg and "199.500 DT" in msg and "/o/" in msg
    assert await session.scalar(select(func.count()).where(Lookup.purpose == "buyer_check")) == 1


async def test_own_number_refused(api, shop):
    owner, _ = shop
    r = await api.post("/api/v1/orders", json=order_body(buyer_phone=OWNER), headers=owner)
    assert r.json()["error"]["code"] == "own_number"


async def test_status_flow(api, shop):
    owner, _ = shop
    oid = (await new_order(api, owner))["order"]["id"]
    r = await api.post(f"/api/v1/orders/{oid}/status", json={"status": "delivered"}, headers=owner)
    assert r.json()["error"]["code"] == "invalid_transition"
    await move(api, owner, oid, "confirmed", "shipped", "delivered")
    detail = (await api.get(f"/api/v1/orders/{oid}", headers=owner)).json()
    assert [h["status"] for h in detail["history"]] == [
        "pending_confirmation",
        "confirmed",
        "shipped",
        "delivered",
    ]
    assert len((await api.get("/api/v1/orders?status=delivered", headers=owner)).json()) == 1


async def test_buyer_confirmation(api, shop, signup):
    owner, _ = shop
    created = await new_order(api, owner)
    token = token_of(created)
    public = (await api.get(f"/api/v1/public/orders/{token}")).json()
    assert public["store"]["handle"].startswith("store_") and "22111111" not in str(public)

    stranger, _ = await signup(OTHER_STORE)
    r = await api.post(f"/api/v1/public/orders/{token}/confirm", headers=stranger)
    assert r.json()["error"]["code"] == "not_the_buyer"
    await buyer_confirms(api, signup, token)
    order = (await api.get(f"/api/v1/orders/{created['order']['id']}", headers=owner)).json()
    assert order["buyer_confirmed"] is True and order["status"] == "confirmed"


# ---------- receipts ----------


async def test_receipt_pdf_and_public_verification(api, shop, test_bucket):
    owner, _ = shop
    oid = (await new_order(api, owner))["order"]["id"]
    r = await api.post(f"/api/v1/orders/{oid}/receipt", headers=owner)
    assert r.json()["error"]["code"] == "order_not_confirmed"
    await move(api, owner, oid, "confirmed")
    receipt = (await api.post(f"/api/v1/orders/{oid}/receipt", headers=owner)).json()
    number = receipt["receipt_number"]
    assert number.startswith("R-") and receipt["verify_url"].endswith(f"/r/{number}")
    pdf = (
        create_s3_client().get_object(Bucket=test_bucket, Key=f"receipts/{oid}.pdf")["Body"].read()
    )
    assert pdf.startswith(b"%PDF")

    again = (await api.post(f"/api/v1/orders/{oid}/receipt", headers=owner)).json()
    assert again["receipt_number"] == number  # an order keeps one receipt
    check = (await api.get(f"/api/v1/public/receipts/{number}")).json()
    assert check["valid"] is True and check["total"] == "199.500" and check["items"] == 3
    assert (await api.get("/api/v1/public/receipts/R-000000-FAKE00")).json()["valid"] is False


# ---------- claim from an order ----------


async def test_refused_parcel_claim_draft(api, shop):
    owner, _ = shop
    oid = (await new_order(api, owner, tracking_number="AR123456"))["order"]["id"]
    r = await api.get(f"/api/v1/orders/{oid}/claim-draft", headers=owner)
    assert r.json()["error"]["code"] == "not_claimable"
    await move(api, owner, oid, "confirmed", "shipped", "refused")
    draft = (await api.get(f"/api/v1/orders/{oid}/claim-draft", headers=owner)).json()
    assert draft["type"] == "refused_on_delivery" and draft["direction"] == "seller_to_buyer"
    assert "AR123456" in draft["text"] and draft["amount"] == "199.500"

    ids = await evidence_ids(api, owner, "chat_screenshot", "delivery_slip")
    body = {
        k: draft[k]
        for k in (
            "title",
            "type",
            "direction",
            "target",
            "incident_date",
            "amount",
            "text",
            "order_id",
        )
    }
    r = await api.post("/api/v1/claims", json={**body, "evidence_ids": ids}, headers=owner)
    assert r.status_code == 201, r.text

    ids = await evidence_ids(api, owner, "chat_screenshot", "delivery_slip")
    wrong = {**body, "target": {"type": "phone", "value": "22999999"}, "evidence_ids": ids}
    r = await api.post("/api/v1/claims", json=wrong, headers=owner)
    assert r.json()["error"]["code"] == "invalid_order"


# ---------- ratings + positive history ----------


SCORES = {"matches_photos": 5, "delivery_time": 4, "communication": 5, "packaging": 3}


async def test_rating_from_confirmed_order_and_public_facts(api, shop, signup, verified_stores):
    owner, store = shop
    created = await new_order(api, owner)
    oid = created["order"]["id"]
    buyer = await buyer_confirms(api, signup, token_of(created))

    r = await api.post("/api/v1/ratings", json={"order_id": oid, **SCORES}, headers=buyer)
    assert r.json()["error"]["code"] == "not_delivered"
    await move(api, owner, oid, "shipped", "delivered")
    r = await api.post(
        "/api/v1/ratings", json={"order_id": oid, **SCORES, "comment": "Top"}, headers=buyer
    )
    assert r.status_code == 201 and r.json()["status"] == "published"
    rating_id = r.json()["id"]
    r = await api.post("/api/v1/ratings", json={"order_id": oid, **SCORES}, headers=buyer)
    assert r.json()["error"]["code"] == "already_rated"

    r = await api.post(
        f"/api/v1/ratings/{rating_id}/reply", json={"text": "Merci !"}, headers=owner
    )
    assert r.json()["store_reply"] == "Merci !"
    r = await api.post(f"/api/v1/ratings/{rating_id}/reply", json={"text": "Encore"}, headers=owner)
    assert r.json()["error"]["code"] == "already_replied"

    commerce = (await api.post("/api/v1/lookup/store", json={"url": store.url})).json()["commerce"]
    assert commerce["orders_delivered_confirmed"] == 1 and commerce["distinct_buyers"] == 1
    assert commerce["ratings"] == {
        "count": 1,
        "averages": {
            "matches_photos": 5.0,
            "delivery_time": 4.0,
            "communication": 5.0,
            "packaging": 3.0,
        },
    }

    # Another store checking this buyer also sees the positive history.
    other, other_id = await signup(OTHER_STORE)
    await verified_stores.add(other_id)
    report = (await api.post("/api/v1/lookup/phone", json={"phone": BUYER}, headers=other)).json()
    assert report["buyer_report"]["orders_delivered_confirmed"] == 1


async def test_rating_with_receipt_photo_needs_moderator(api, shop, signup, session):
    owner, store = shop
    buyer, _ = await signup(BUYER)
    r = await upload(api, buyer, kind="purchase_receipt", data=make_image(seed=77))
    ev_id = r.json()["id"]
    body = {"store_url": store.url, "evidence_id": ev_id, **SCORES}
    rating = (await api.post("/api/v1/ratings", json=body, headers=buyer)).json()
    assert rating["status"] == "pending"

    r = await api.post("/api/v1/ratings", json={**body, "evidence_id": ev_id}, headers=owner)
    assert r.json()["error"]["code"] in ("evidence_invalid", "own_store")

    _, mod_id = await signup(MOD)
    await session.execute(update(User).where(User.id == mod_id).values(role_code="moderator"))
    await session.commit()
    mod, _ = await signup(MOD)
    [pending] = (await api.get("/api/v1/moderation/ratings", headers=mod)).json()
    r = await api.post(
        f"/api/v1/moderation/ratings/{pending['id']}/decision",
        json={"decision": "publish", "reason": "Receipt matches"},
        headers=mod,
    )
    assert r.json()["status"] == "published"

    # Same receipt file from another account: refused.
    other, _ = await signup(OTHER_STORE)
    r = await upload(api, other, kind="purchase_receipt", data=make_image(seed=77))
    r = await api.post(
        "/api/v1/ratings", json={**body, "evidence_id": r.json()["id"]}, headers=other
    )
    assert r.json()["error"]["code"] == "receipt_reused"


async def test_cannot_rate_own_store(api, shop, test_bucket):
    owner, store = shop
    r = await upload(api, owner, kind="purchase_receipt", data=make_image(seed=5))
    body = {"store_url": store.url, "evidence_id": r.json()["id"], **SCORES}
    r = await api.post("/api/v1/ratings", json=body, headers=owner)
    assert r.json()["error"]["code"] == "own_store"


# ---------- trust card ----------


async def test_trust_card(api, shop, signup, session):
    owner, store = shop
    user, _ = await signup(BUYER)
    r = await api.post("/api/v1/stores/cards", json={}, headers=user)
    assert r.json()["error"]["code"] == "store_required"

    card = (await api.post("/api/v1/stores/cards", json={}, headers=owner)).json()
    slug = card["slug"]
    assert card["url"].endswith(f"/c/{slug}")
    again = (await api.post("/api/v1/stores/cards", json={}, headers=owner)).json()
    assert again["slug"] == slug  # one card per store

    page = (await api.get(f"/api/v1/public/cards/{slug}")).json()
    assert page["badge"] == "owner verified" and page["owner_phone"] == "+216 •••••432"
    assert page["claims_by_buyers"]["tier"] == "no_reports" and page["views"] == 1
    assert "98765432" not in str(page)

    def check(value):
        return api.post(f"/api/v1/public/cards/{slug}/check", json={"value": value})

    # The owner's phone is linked to the store in real verification; here the fixture
    # store has no phone link, so the store link itself is the positive check.
    assert (await check(store.url)).json() == {"match": True}
    assert (await check("22 999 999")).json() == {"match": False}
    assert (await check("https://www.instagram.com/someone.else/")).json() == {"match": False}

    qr = await api.get(f"/api/v1/public/cards/{slug}/qr.png")
    assert qr.headers["content-type"] == "image/png" and qr.content[:4] == b"\x89PNG"

    # Ownership expired: the card stops working.
    await session.execute(update(OwnershipPeriod).values(valid_until=OwnershipPeriod.started_at))
    await session.commit()
    assert (await api.get(f"/api/v1/public/cards/{slug}")).status_code == 404
