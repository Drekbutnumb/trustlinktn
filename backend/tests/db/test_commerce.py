import io

import pytest
from PIL import Image
from sqlalchemy import func, select, update

from app.models.commerce import Order, PaymentMethod
from app.models.images import Notification
from app.models.ownership import OwnershipPeriod
from app.models.system import Lookup, Setting
from app.models.users import User
from app.services.trust_cards import _as_identifier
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
    # Facts only: the store confirmed it itself, the buyer never did.
    assert draft["buyer_confirmed"] is False and "non confirmée par l'acheteur" in draft["text"]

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

    # the store's "delivered" alone is not a finished order: the buyer's "reçu" is
    commerce = (await api.post("/api/v1/lookup/store", json={"url": store.url})).json()["commerce"]
    assert commerce["orders_delivered_confirmed"] == 0
    r = await api.post(f"/api/v1/me/orders/{oid}/received", headers=buyer)
    assert r.status_code == 200, r.text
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
        "average": 4.2,  # the one mark: (5 + 4 + 5 + 3) / 4 = 4.25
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
    # The moderator sees which store and can open the receipt photo.
    assert pending["store"]["url"] == store.url and pending["proof_evidence_id"] == ev_id
    r = await api.post(
        f"/api/v1/moderation/ratings/{pending['id']}/decision",
        json={"decision": "publish", "reason": "Receipt matches"},
        headers=mod,
    )
    assert r.json()["status"] == "published"
    kinds = set(await session.scalars(select(Notification.kind)))
    assert {"rating.decided", "rating.new"} <= kinds

    # The same file uploaded again by the same account: refused too.
    r = await upload(api, buyer, kind="purchase_receipt", data=make_image(seed=77))
    r = await api.post(
        "/api/v1/ratings", json={**body, "evidence_id": r.json()["id"]}, headers=buyer
    )
    assert r.json()["error"]["code"] == "receipt_reused"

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
    assert page["badge"] == "owner verified" and page["business_phone"] is None
    assert "owner_phone" not in page and "•••" not in str(page)  # never even masked
    assert page["claims_by_buyers"]["tier"] == "no_reports" and page["views"] == 1
    assert "98765432" not in str(page)

    def check(value):
        return api.post(f"/api/v1/public/cards/{slug}/check", json={"value": value})

    # The owner's phone is linked to the store in real verification; here the fixture
    # store has no phone link, so the store link itself is the positive check.
    assert (await check(store.url)).json() == {"match": True}
    assert (await check("22 999 999")).json() == {"match": False}
    assert (await check("https://www.instagram.com/someone.else/")).json() == {"match": False}
    # Unreadable input: "can't tell", never "not them".
    assert (await check("hello there ???")).json() == {"match": None}

    qr = await api.get(f"/api/v1/public/cards/{slug}/qr.png")
    assert qr.headers["content-type"] == "image/png" and qr.content[:4] == b"\x89PNG"
    assert page["story_url"].endswith(f"/cards/{slug}/story.png") and page["recent_ratings"] == []
    story = await api.get(f"/api/v1/public/cards/{slug}/story.png")
    assert story.headers["content-type"] == "image/png"
    assert Image.open(io.BytesIO(story.content)).size == (1080, 1920)

    # Owner suspended: the card is hidden until the suspension ends.
    owner_id = await session.scalar(
        select(OwnershipPeriod.user_id).where(OwnershipPeriod.profile_id == store.id)
    )
    await session.execute(update(User).where(User.id == owner_id).values(status="suspended"))
    await session.commit()
    assert (await api.get(f"/api/v1/public/cards/{slug}")).status_code == 404
    await session.execute(update(User).where(User.id == owner_id).values(status="active"))
    await session.commit()
    assert (await api.get(f"/api/v1/public/cards/{slug}")).status_code == 200

    # Ownership expired: the card stops working.
    await session.execute(update(OwnershipPeriod).values(valid_until=OwnershipPeriod.started_at))
    await session.commit()
    assert (await api.get(f"/api/v1/public/cards/{slug}")).status_code == 404


def test_check_value_parsing():
    # Pasted from WhatsApp (bidi marks), non-breaking spaces, parentheses, slashes.
    for value in (
        "(+216) 98 100 200",
        "‪+216 98 100 200‬",
        "+216\xa098\xa0100\xa0200",
        "98/100/200",
        "98-100-200",
    ):
        assert _as_identifier(value) == ("phone", "+21698100200"), value


# ---------- payment methods, buyer check, carriers ----------


async def test_payment_methods_come_from_the_table(api, shop, session):
    owner, _ = shop
    r = await api.post("/api/v1/orders", json=order_body(payment_method="bitcoin"), headers=owner)
    assert r.json()["error"]["code"] == "invalid_payment_method"

    # An admin adds a method: usable right away, with its label in the message.
    await session.merge(PaymentMethod(code="konnect", label="Konnect", active=True))
    await session.commit()
    created = await new_order(api, owner, payment_method="konnect")
    assert created["order"]["payment_method"] == "konnect"
    assert "(Konnect)" in created["whatsapp_message"]

    await session.execute(
        update(PaymentMethod).where(PaymentMethod.code == "konnect").values(active=False)
    )
    await session.commit()
    r = await api.post("/api/v1/orders", json=order_body(payment_method="konnect"), headers=owner)
    assert r.json()["error"]["code"] == "invalid_payment_method"


async def test_order_recorded_when_buyer_check_limit_reached(api, shop, session):
    owner, _ = shop
    session.add(Setting(key="phone_lookups_per_user_per_day", value=0))
    await session.commit()
    created = await new_order(api, owner)
    assert created["buyer_check"] is None
    assert created["buyer_check_unavailable"] == "daily_check_limit"
    assert created["whatsapp_link"].startswith("https://wa.me/")


async def test_carrier_recognized_from_free_text(api, shop):
    owner, _ = shop
    cases = {
        "Intigo Express": "intigo",
        "ARAMEX": "aramex",
        "-": None,
        "?": None,
        "a": None,
        "delivery": None,
    }
    for name, code in cases.items():
        created = await new_order(api, owner, delivery_company=name)
        assert created["order"]["carrier_code"] == code, name
    created = await new_order(api, owner, delivery_company=None, carrier_code=" Intigo ")
    assert created["order"]["carrier_code"] == "intigo"


# ---------- buyer side: my orders, received / not received ----------


async def test_buyer_confirm_refused_on_cancelled_order(api, shop, signup):
    owner, _ = shop
    created = await new_order(api, owner)
    await move(api, owner, created["order"]["id"], "cancelled")
    buyer, _ = await signup(BUYER)
    r = await api.post(f"/api/v1/public/orders/{token_of(created)}/confirm", headers=buyer)
    assert r.json()["error"]["code"] == "order_cancelled"


async def test_my_orders_received_then_rating_by_token(api, shop, signup, session):
    owner, store = shop
    created = await new_order(api, owner)
    oid, token = created["order"]["id"], token_of(created)
    buyer, _ = await signup(BUYER)

    # My orders: orders recorded for my number, even before I confirm.
    [mine] = (await api.get("/api/v1/me/orders", headers=buyer)).json()
    assert mine["id"] == oid and mine["store"]["url"] == store.url
    assert mine["buyer_confirmed"] is False and mine["buyer_answer"] is None
    stranger, _ = await signup(OTHER_STORE)
    assert (await api.get("/api/v1/me/orders", headers=stranger)).json() == []
    r = await api.get(f"/api/v1/me/orders/{oid}", headers=stranger)
    assert r.status_code == 404

    r = await api.post(f"/api/v1/public/orders/{token}/received", headers=buyer)
    assert r.json()["error"]["code"] == "invalid_transition"  # not confirmed yet
    await move(api, owner, oid, "confirmed", "shipped")

    r = await api.post(f"/api/v1/me/orders/{oid}/received", headers=buyer)
    assert r.status_code == 200, r.text
    got = r.json()
    assert got["status"] == "delivered" and got["buyer_answer"] == "received"
    assert got["buyer_confirmed"] is True and got["delivered"] is True
    detail = (await api.get(f"/api/v1/me/orders/{oid}", headers=buyer)).json()
    assert [h["status"] for h in detail["history"]][-1] == "delivered"
    store_view = (await api.get(f"/api/v1/orders/{oid}", headers=owner)).json()
    assert store_view["buyer_answer"] == "received"
    r = await api.post(f"/api/v1/me/orders/{oid}/not-received", headers=buyer)
    assert r.json()["error"]["code"] == "already_received"

    # Rate from the order link's token (the buyer never sees the order id there).
    body = {"order_token": token, **SCORES, "comment": "Colis conforme, merci"}
    r = await api.post("/api/v1/ratings", json=body, headers=buyer)
    assert r.status_code == 201 and r.json()["status"] == "published"
    rating_id = r.json()["id"]
    public = (await api.get(f"/api/v1/public/orders/{token}")).json()
    assert public["rated"] is True and public["buyer_answer"] == "received"

    # The owner finds it and replies; the public list shows both, never who rated.
    [own] = (await api.get("/api/v1/stores/ratings", headers=owner)).json()
    assert own["id"] == rating_id and own["store"]["url"] == store.url
    r = await api.post(
        f"/api/v1/ratings/{rating_id}/reply", json={"text": "Merci beaucoup"}, headers=owner
    )
    assert r.status_code == 200
    page = await api.get("/api/v1/public/stores/ratings", params={"url": store.url})
    [pub] = page.json()["items"]
    assert pub["comment"] == "Colis conforme, merci" and pub["store_reply"] == "Merci beaucoup"
    assert pub["scores"] == SCORES and "rater" not in str(pub)
    kinds = set(await session.scalars(select(Notification.kind)))
    assert {"order.received", "rating.new", "rating.replied"} <= kinds

    card = (await api.post("/api/v1/stores/cards", json={}, headers=owner)).json()
    page = (await api.get(f"/api/v1/public/cards/{card['slug']}")).json()
    assert [x["id"] for x in page["recent_ratings"]] == [rating_id]


async def test_rating_comment_with_label_word_is_hidden(api, shop, signup):
    owner, store = shop
    created = await new_order(api, owner)
    await move(api, owner, created["order"]["id"], "confirmed", "shipped", "delivered")
    buyer = await buyer_confirms(api, signup, token_of(created))
    body = {"order_token": token_of(created), **SCORES, "comment": "Vrai arnaqueur"}
    assert (await api.post("/api/v1/ratings", json=body, headers=buyer)).status_code == 201
    page = await api.get("/api/v1/public/stores/ratings", params={"url": store.url})
    [pub] = page.json()["items"]
    assert pub["comment"] is None and pub["comment_hidden"] is True
    assert pub["scores"] == SCORES


async def test_rating_after_return_still_allowed(api, shop, signup):
    """Delivered then returned: the buyer who got the item can still rate."""
    owner, _ = shop
    created = await new_order(api, owner)
    buyer = await buyer_confirms(api, signup, token_of(created))
    await move(api, owner, created["order"]["id"], "shipped", "delivered", "returned")
    body = {"order_id": created["order"]["id"], **SCORES}
    r = await api.post("/api/v1/ratings", json=body, headers=buyer)
    assert r.status_code == 201, r.text


async def test_not_received_gives_claim_draft(api, shop, signup, session):
    owner, store = shop
    created = await new_order(api, owner, payment_method="d17", tracking_number="IN777")
    oid, token = created["order"]["id"], token_of(created)
    await move(api, owner, oid, "confirmed", "shipped")
    buyer, _ = await signup(BUYER)

    r = await api.post(f"/api/v1/public/orders/{token}/not-received", headers=buyer)
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["order"]["buyer_answer"] == "not_received"
    draft = out["claim_draft"]
    assert draft["type"] == "paid_not_received" and draft["direction"] == "buyer_to_seller"
    assert draft["target"] == {"type": "profile", "value": store.url}
    assert created["order"]["reference"] in draft["text"] and "IN777" in draft["text"]
    assert draft["amount"] == "199.500" and draft["required_evidence"]
    store_view = (await api.get(f"/api/v1/orders/{oid}", headers=owner)).json()
    assert store_view["buyer_answer"] == "not_received"
    order = await session.scalar(select(Order).where(Order.id == oid))
    assert order.buyer_not_received_at is not None and order.status == "shipped"
    assert "order.not_received" in set(await session.scalars(select(Notification.kind)))

    # The draft files as is, once the evidence is added.
    ids = await evidence_ids(api, buyer, "payment_receipt", "chat_screenshot")
    fields = ("title", "type", "direction", "target", "platform", "incident_date", "amount", "text")
    body = {k: draft[k] for k in fields}
    # The buyer's own order links to the claim (proof of purchase); another's doesn't.
    other = await new_order(api, owner, buyer_phone="27 510 999")
    r = await api.post(
        "/api/v1/claims",
        json={**body, "evidence_ids": ids, "order_id": other["order"]["id"]},
        headers=buyer,
    )
    assert r.json()["error"]["code"] == "invalid_order"
    r = await api.post(
        "/api/v1/claims",
        json={**body, "evidence_ids": ids, "order_id": draft["order_id"]},
        headers=buyer,
    )
    assert r.status_code == 201, r.text

    # It arrived after all: the buyer can still say so (history keeps both answers).
    r = await api.post(f"/api/v1/me/orders/{oid}/received", headers=buyer)
    assert r.json()["buyer_answer"] == "received"
