from datetime import timedelta

from sqlalchemy import select, update

from app.core.crypto import get_crypto
from app.models.claims import Claim
from app.models.ownership import OwnershipChallenge, OwnershipPeriod
from app.models.users import User
from app.services.ownership import OwnershipService
from tests.db.test_claims import DIFFERENT_PRODUCT, claim_body, evidence_ids, upload
from tests.images import make_image

OWNER, MOD, OTHER, BUYER = "98765432", "55123456", "22333333", "22111111"
STORE = "https://www.instagram.com/chic.store.tn/"


async def make_staff(signup, session, phone=MOD):
    headers, user_id = await signup(phone)
    await session.execute(update(User).where(User.id == user_id).values(role_code="moderator"))
    await session.commit()
    return headers


async def start(api, headers, url=STORE):
    return await api.post("/api/v1/stores/ownership", json={"url": url}, headers=headers)


async def screenshot(api, headers, challenge_id, kind="profile_screenshot"):
    r = await upload(api, headers, kind=kind, data=make_image())
    return await api.post(
        f"/api/v1/stores/ownership/{challenge_id}/screenshot",
        json={"evidence_id": r.json()["id"]},
        headers=headers,
    )


async def verify_by_screenshot(api, signup, session, owner_headers):
    challenge = (await start(api, owner_headers)).json()["challenge"]
    await screenshot(api, owner_headers, challenge["id"])
    mod = await make_staff(signup, session)
    r = await api.post(
        f"/api/v1/moderation/ownership/{challenge['id']}/decision",
        json={"decision": "approve", "reason": "Code visible in bio"},
        headers=mod,
    )
    assert r.status_code == 200, r.text
    return challenge


async def test_start_gives_one_code_per_store(api, signup):
    owner, _ = await signup(OWNER)
    first = (await start(api, owner)).json()
    assert first["challenge"]["code"].startswith("TL-")
    assert first["store"] == {
        "platform": "instagram",
        "handle": "chic.store.tn",
        "url": STORE,
    }
    again = (await start(api, owner, "instagram.com/CHIC.STORE.TN")).json()
    assert again["challenge"]["id"] == first["challenge"]["id"]


async def test_not_a_store_link(api, signup):
    owner, _ = await signup(OWNER)
    r = await start(api, owner, "https://wa.me/21698765432")
    assert r.json()["error"]["code"] == "not_a_store"


async def test_screenshot_path_and_moderator_approval(api, signup, session):
    owner, _ = await signup(OWNER)
    challenge = (await start(api, owner)).json()["challenge"]
    r = await screenshot(api, owner, challenge["id"], kind="chat_screenshot")
    assert r.json()["error"]["code"] == "evidence_invalid"
    r = await screenshot(api, owner, challenge["id"])
    assert r.json()["status"] == "pending_review"

    mod = await make_staff(signup, session)
    queue = (await api.get("/api/v1/moderation/ownership", headers=mod)).json()
    assert [c["id"] for c in queue] == [challenge["id"]]
    r = await api.post(
        f"/api/v1/moderation/ownership/{challenge['id']}/decision",
        json={"decision": "approve", "reason": "Code visible in bio"},
        headers=mod,
    )
    assert r.json()["status"] == "verified"

    [mine] = (await api.get("/api/v1/stores/mine", headers=owner)).json()
    assert mine["store"]["handle"] == "chic.store.tn" and mine["badge"] == "owner verified"


async def test_rejection(api, signup, session):
    owner, _ = await signup(OWNER)
    challenge = (await start(api, owner)).json()["challenge"]
    await screenshot(api, owner, challenge["id"])
    mod = await make_staff(signup, session)
    r = await api.post(
        f"/api/v1/moderation/ownership/{challenge['id']}/decision",
        json={"decision": "reject", "reason": "Code not visible"},
        headers=mod,
    )
    assert r.json()["status"] == "rejected"
    assert (await api.get("/api/v1/stores/mine", headers=owner)).json() == []


async def test_moderator_cannot_approve_own_store(api, signup, session):
    mod = await make_staff(signup, session)
    challenge = (await start(api, mod)).json()["challenge"]
    await screenshot(api, mod, challenge["id"])
    r = await api.post(
        f"/api/v1/moderation/ownership/{challenge['id']}/decision",
        json={"decision": "approve", "reason": "my own store"},
        headers=mod,
    )
    assert r.json()["error"]["code"] == "conflict_of_interest"


async def test_verified_store_cannot_be_taken(api, signup, session):
    owner, _ = await signup(OWNER)
    await verify_by_screenshot(api, signup, session, owner)
    other, _ = await signup(OTHER)
    r = await start(api, other)
    assert r.status_code == 409 and r.json()["error"]["code"] == "store_already_verified"


async def test_automatic_check_results(api, signup, session):
    owner, _ = await signup(OWNER)
    challenge_id = (await start(api, owner)).json()["challenge"]["id"]
    svc = OwnershipService(session, get_crypto())
    ch = await session.get(OwnershipChallenge, challenge_id)

    await svc.record_check(ch, "blocked", None)
    assert (ch.status, ch.last_check_result) == ("pending", "blocked")
    await svc.record_check(ch, "ok", "Vêtements femme | livraison partout")
    assert (ch.status, ch.last_check_result) == ("pending", "code_not_found")
    bio = f"Vêtements femme | {ch.code.lower().replace('-', ' ')} | livraison partout"
    await svc.record_check(ch, "ok", bio)
    await session.commit()
    assert (ch.status, ch.method, ch.attempts) == ("verified", "bio_code", 3)


async def test_owner_phone_linked_to_store(api, signup, session):
    owner, _ = await signup(OWNER)
    await verify_by_screenshot(api, signup, session, owner)
    buyer, _ = await signup(BUYER)
    r = await api.post("/api/v1/lookup/phone", json={"phone": OWNER}, headers=buyer)
    assert r.status_code == 200
    # Same cluster now: a claim filed against the store shows up on the owner's number.
    ids = await evidence_ids(api, buyer, *DIFFERENT_PRODUCT)
    await api.post(
        "/api/v1/claims",
        json=claim_body(ids, target={"type": "profile", "value": STORE}),
        headers=buyer,
    )
    await session.execute(update(Claim).values(visibility="pending_public"))
    await session.commit()
    other, _ = await signup(OTHER)
    body = (await api.post("/api/v1/lookup/phone", json={"phone": OWNER}, headers=other)).json()
    assert body["claims_by_buyers"]["under_review"] == 1


async def test_owner_answers_claims_against_the_store(api, signup, session):
    owner, _ = await signup(OWNER)
    await verify_by_screenshot(api, signup, session, owner)
    buyer, _ = await signup(BUYER)
    ids = await evidence_ids(api, buyer, *DIFFERENT_PRODUCT)
    body = claim_body(ids, target={"type": "profile", "value": STORE})
    claim_id = (await api.post("/api/v1/claims", json=body, headers=buyer)).json()["id"]

    against = (await api.get("/api/v1/me/claims-against", headers=owner)).json()
    assert [c["id"] for c in against] == [claim_id]

    await session.execute(
        update(Claim)
        .where(Claim.id == claim_id)
        .values(status="awaiting_response", visibility="public")
    )
    await session.commit()
    proof = await evidence_ids(api, owner, "tracking_screenshot")
    r = await api.post(
        f"/api/v1/claims/{claim_id}/entries",
        json={
            "entry_type": "response",
            "text": "The bag shipped matches the listing.",
            "evidence_ids": proof,
        },
        headers=owner,
    )
    assert r.status_code == 201 and r.json()["viewer_role"] == "respondent"


async def test_verified_store_can_report_buyers(api, signup, session):
    owner, _ = await signup(OWNER)
    await verify_by_screenshot(api, signup, session, owner)
    ids = await evidence_ids(api, owner, "chat_screenshot", "delivery_slip")
    body = claim_body(
        ids,
        type="refused_on_delivery",
        direction="seller_to_buyer",
        target={"type": "phone", "value": BUYER},
    )
    assert (await api.post("/api/v1/claims", json=body, headers=owner)).status_code == 201


async def test_fresh_store_cannot_check_buyers_yet(api, signup, session):
    owner, _ = await signup(OWNER)
    await verify_by_screenshot(api, signup, session, owner)  # verified just now
    r = await api.post("/api/v1/lookup/phone", json={"phone": BUYER}, headers=owner)
    assert r.json()["buyer_report"] is None  # needs 7 days of verified ownership

    await session.execute(
        update(OwnershipPeriod).values(started_at=OwnershipPeriod.started_at - timedelta(days=8))
    )
    await session.commit()
    r = await api.post("/api/v1/lookup/phone", json={"phone": BUYER}, headers=owner)
    assert r.json()["buyer_report"] is not None


async def test_expired_ownership_loses_access(api, signup, session):
    owner, _ = await signup(OWNER)
    await verify_by_screenshot(api, signup, session, owner)
    await session.execute(update(OwnershipPeriod).values(valid_until=OwnershipPeriod.started_at))
    await session.commit()
    assert (await api.get("/api/v1/stores/mine", headers=owner)).json()[0]["valid_until"]
    ids = await evidence_ids(api, owner, "chat_screenshot", "delivery_slip")
    body = claim_body(
        ids,
        type="refused_on_delivery",
        direction="seller_to_buyer",
        target={"type": "phone", "value": BUYER},
    )
    r = await api.post("/api/v1/claims", json=body, headers=owner)
    assert r.json()["error"]["code"] == "store_required"
    assert await session.scalar(select(OwnershipPeriod.id)) is not None


async def test_unused_codes_expire(api, signup, session):
    from app.services import maintenance

    owner, _ = await signup(OWNER)
    challenge_id = (await start(api, owner)).json()["challenge"]["id"]
    await session.execute(
        update(OwnershipChallenge).values(expires_at=OwnershipChallenge.created_at)
    )
    await session.commit()
    assert await maintenance.expire_ownership_challenges(session) == 1
    await session.commit()
    ch = await session.get(OwnershipChallenge, challenge_id)
    await session.refresh(ch)
    assert ch.status == "expired"
