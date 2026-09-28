from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select, update

from app.core.crypto import get_crypto
from app.models.claims import Claim
from app.models.system import Lookup, Setting
from app.models.users import User
from app.services.identity.service import IdentityService
from tests.db.test_claims import DIFFERENT_PRODUCT, claim_body, evidence_ids

STORE = "https://www.facebook.com/fake.store.tn"
BUYER, SELLER, OTHER = "22111111", "98765432", "55123456"


async def age(session, user_id, days=30):
    await session.execute(
        update(User)
        .where(User.id == user_id)
        .values(created_at=datetime.now(UTC) - timedelta(days=days))
    )
    await session.commit()


async def file(api, headers, target, type_="different_product", kinds=DIFFERENT_PRODUCT):
    ids = await evidence_ids(api, headers, *kinds)
    r = await api.post(
        "/api/v1/claims", json=claim_body(ids, target=target, type=type_), headers=headers
    )
    assert r.status_code == 201, r.text
    return r.json()["id"]


async def store_lookup(api, url=STORE):
    r = await api.post("/api/v1/lookup/store", json={"url": url})
    assert r.status_code == 200, r.text
    return r.json()


async def test_unknown_store_is_all_zeros(api):
    body = await store_lookup(api, "instagram.com/never_reported")
    assert body["claims_by_buyers"] == {
        "under_review": 0,
        "reviewed_total": 0,
        "by_type": {},
        "by_status": {},
    }
    assert body["claims_by_sellers"] is None


async def test_private_claim_is_invisible(api, signup):
    headers, _ = await signup(BUYER)  # new account -> private claim
    await file(api, headers, {"type": "profile", "value": STORE})
    assert (await store_lookup(api))["claims_by_buyers"]["under_review"] == 0


async def test_under_review_then_reviewed(api, signup, session):
    headers, user_id = await signup(BUYER)
    await age(session, user_id)
    claim_id = await file(api, headers, {"type": "profile", "value": STORE})

    body = await store_lookup(api, "fb.com/FAKE.STORE.TN")  # other format, same store
    assert body["claims_by_buyers"]["under_review"] == 1
    assert body["claims_by_buyers"]["by_type"] == {}  # no details before review

    # Moderator approves (step 9 will do this through the dashboard).
    await session.execute(
        update(Claim)
        .where(Claim.id == claim_id)
        .values(visibility="public", status="awaiting_response")
    )
    await session.commit()
    side = (await store_lookup(api))["claims_by_buyers"]
    assert side == {
        "under_review": 0,
        "reviewed_total": 1,
        "by_type": {"different_product": 1},
        "by_status": {"awaiting_response": 1},
    }


async def test_claim_on_linked_number_shows_on_store(api, signup, session):
    headers, user_id = await signup(BUYER)
    await age(session, user_id)
    await file(api, headers, {"type": "phone", "value": SELLER})
    identity = IdentityService(session, get_crypto())
    phone = await identity.find("phone", SELLER)
    store, _ = await identity.add("profile", STORE)
    await identity.add_edge(phone.id, store.id, "same_claim")
    await session.commit()
    assert (await store_lookup(api))["claims_by_buyers"]["under_review"] == 1


async def test_store_lookup_rejects_phone_links(api):
    r = await api.post("/api/v1/lookup/store", json={"url": "https://wa.me/21698765432"})
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "auth_required"


async def test_phone_lookup_needs_account(api):
    r = await api.post("/api/v1/lookup/phone", json={"phone": SELLER})
    assert r.status_code == 401


async def store_reports_buyer(api, signup, session, verified_stores) -> str:
    seller, seller_id = await signup(SELLER)
    verified_stores.add(seller_id)
    await age(session, seller_id)
    ids = await evidence_ids(api, seller, "chat_screenshot", "delivery_slip")
    body = claim_body(
        ids,
        type="refused_on_delivery",
        direction="seller_to_buyer",
        target={"type": "phone", "value": BUYER},
    )
    r = await api.post("/api/v1/claims", json=body, headers=seller)
    assert r.status_code == 201, r.text
    return r.json()["id"]


async def test_buyer_side_hidden_from_regular_users(api, signup, session, verified_stores):
    await store_reports_buyer(api, signup, session, verified_stores)
    someone, _ = await signup(OTHER)
    body = (await api.post("/api/v1/lookup/phone", json={"phone": BUYER}, headers=someone)).json()
    assert body["claims_by_sellers"] is None
    assert body["buyer_reported"] is None
    assert body["claims_by_buyers"]["under_review"] == 0


async def test_store_gets_only_reported_or_not_found(api, signup, session, verified_stores):
    claim_id = await store_reports_buyer(api, signup, session, verified_stores)
    other_store, other_id = await signup(OTHER)
    verified_stores.add(other_id)

    async def check(phone):
        r = await api.post("/api/v1/lookup/phone", json={"phone": phone}, headers=other_store)
        return r.json()

    # Not reviewed yet -> not found. Never any counts or details.
    body = await check(BUYER)
    assert body["buyer_reported"] is False and body["claims_by_sellers"] is None

    await session.execute(
        update(Claim).where(Claim.id == claim_id).values(visibility="public", status="unanswered")
    )
    await session.commit()
    assert (await check("+216 22 111 111"))["buyer_reported"] is True
    assert (await check("22111112"))["buyer_reported"] is False


async def test_self_check_sees_both_sides(api, signup, session, verified_stores):
    await store_reports_buyer(api, signup, session, verified_stores)
    buyer, _ = await signup(BUYER)
    r = await api.post("/api/v1/lookup/phone", json={"phone": "+216 22 111 111"}, headers=buyer)
    body = r.json()
    assert body["is_self"] is True
    assert body["claims_by_sellers"]["under_review"] == 1
    assert body["display"] == "+216 •••••111"


async def test_staff_sees_buyer_side(api, signup, session, verified_stores):
    await store_reports_buyer(api, signup, session, verified_stores)
    mod, mod_id = await signup(OTHER)
    await session.execute(update(User).where(User.id == mod_id).values(role_code="moderator"))
    await session.commit()
    body = (await api.post("/api/v1/lookup/phone", json={"phone": BUYER}, headers=mod)).json()
    assert body["claims_by_sellers"]["under_review"] == 1


async def test_lookups_are_logged(api, signup, session):
    headers, _ = await signup(BUYER)
    await store_lookup(api)
    await api.post("/api/v1/lookup/phone", json={"phone": SELLER}, headers=headers)
    rows = (await session.execute(select(Lookup.query_type, Lookup.purpose))).all()
    assert sorted(rows) == [("phone", "seller_check"), ("store", "seller_check")]


async def test_phone_lookup_rate_limit(api, signup, session):
    session.add(Setting(key="phone_lookups_per_user_per_day", value=2))
    await session.commit()
    headers, _ = await signup(BUYER)
    for _ in range(2):
        r = await api.post("/api/v1/lookup/phone", json={"phone": SELLER}, headers=headers)
        assert r.status_code == 200
    r = await api.post("/api/v1/lookup/phone", json={"phone": SELLER}, headers=headers)
    assert r.status_code == 429
    # Checking your own number is never limited.
    r = await api.post("/api/v1/lookup/phone", json={"phone": BUYER}, headers=headers)
    assert r.status_code == 200


async def test_store_lookup_rate_limit(api, session):
    session.add(Setting(key="store_lookups_per_ip_per_hour", value=2))
    await session.commit()
    for _ in range(2):
        await store_lookup(api)
    r = await api.post("/api/v1/lookup/store", json={"url": STORE})
    assert r.status_code == 429
    assert await session.scalar(select(func.count()).select_from(Lookup)) == 2
