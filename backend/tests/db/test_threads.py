import uuid

import pytest
from sqlalchemy import update

from app.models.claims import Claim
from app.models.system import Setting
from app.models.users import User
from tests.db.test_claims import DIFFERENT_PRODUCT, claim_body, evidence_ids

BUYER, SELLER, STRANGER, CHECKER = "22111111", "98765432", "22333333", "55123456"


@pytest.fixture
async def thread(api, signup, session):
    buyer, _ = await signup(BUYER)
    ids = await evidence_ids(api, buyer, *DIFFERENT_PRODUCT)
    body = claim_body(ids, target={"type": "phone", "value": SELLER})
    claim_id = (await api.post("/api/v1/claims", json=body, headers=buyer)).json()["id"]
    seller, _ = await signup(SELLER)
    return buyer, seller, claim_id


async def approve(session, claim_id):
    await session.execute(
        update(Claim)
        .where(Claim.id == uuid.UUID(str(claim_id)))
        .values(status="awaiting_response", visibility="public")
    )
    await session.commit()


async def reply(api, headers, claim_id, entry_type, kinds=("tracking_screenshot",)):
    ids = await evidence_ids(api, headers, *kinds)
    return await api.post(
        f"/api/v1/claims/{claim_id}/entries",
        json={
            "entry_type": entry_type,
            "text": "Here is what really happened.",
            "evidence_ids": ids,
        },
        headers=headers,
    )


async def test_no_replies_before_moderation(api, thread):
    _, seller, claim_id = thread
    r = await reply(api, seller, claim_id, "response")
    assert r.json()["error"]["code"] == "claim_not_open"


async def test_response_makes_claim_disputed(api, thread, session):
    buyer, seller, claim_id = thread
    await approve(session, claim_id)
    r = await reply(api, seller, claim_id, "response")
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["status"] == "disputed" and body["viewer_role"] == "respondent"
    response = body["entries"][-1]
    assert (response["role"], response["entry_type"], response["round"]) == (
        "respondent",
        "response",
        1,
    )
    assert len(response["evidence"]) == 1

    seen = (await api.get(f"/api/v1/claims/{claim_id}", headers=buyer)).json()
    assert [e["entry_type"] for e in seen["entries"]] == ["opening", "response"]


async def test_entry_order_rules(api, thread, session):
    buyer, seller, claim_id = thread
    await approve(session, claim_id)
    assert (await reply(api, seller, claim_id, "rebuttal")).json()["error"][
        "code"
    ] == "invalid_entry_type"
    assert (await reply(api, buyer, claim_id, "rebuttal")).json()["error"][
        "code"
    ] == "not_your_turn"  # the reported side writes first
    assert (await reply(api, buyer, claim_id, "correction")).status_code == 201
    assert (await reply(api, seller, claim_id, "response")).status_code == 201
    assert (await reply(api, buyer, claim_id, "rebuttal")).status_code == 201
    assert (await reply(api, seller, claim_id, "rebuttal")).status_code == 201


async def test_rounds_are_capped(api, thread, session):
    session.add(Setting(key="thread_max_rounds_per_side", value=2))
    await session.commit()
    buyer, seller, claim_id = thread
    await approve(session, claim_id)
    # Turns alternate: two replies per side, then every turn is used.
    assert (await reply(api, seller, claim_id, "response")).status_code == 201
    assert (await reply(api, buyer, claim_id, "rebuttal")).status_code == 201
    assert (await reply(api, seller, claim_id, "rebuttal")).status_code == 201
    assert (await reply(api, buyer, claim_id, "rebuttal")).status_code == 201
    r = await reply(api, seller, claim_id, "rebuttal")
    assert r.json()["error"]["code"] == "rounds_exhausted"


async def test_strangers_cannot_post(api, thread, signup, session):
    _, _, claim_id = thread
    await approve(session, claim_id)
    stranger, _ = await signup(STRANGER)
    assert (await reply(api, stranger, claim_id, "response")).status_code == 404


async def test_entry_needs_own_evidence(api, thread, session):
    buyer, seller, claim_id = thread
    await approve(session, claim_id)
    r = await api.post(
        f"/api/v1/claims/{claim_id}/entries",
        json={"entry_type": "response", "text": "No proof attached here.", "evidence_ids": []},
        headers=seller,
    )
    assert r.status_code == 422
    buyers_file = await evidence_ids(api, buyer, "chat_screenshot")
    r = await api.post(
        f"/api/v1/claims/{claim_id}/entries",
        json={
            "entry_type": "response",
            "text": "Using someone else's file.",
            "evidence_ids": buyers_file,
        },
        headers=seller,
    )
    assert r.json()["error"]["code"] == "evidence_invalid"


async def test_closed_claim_takes_no_replies(api, thread, session):
    _, seller, claim_id = thread
    await session.execute(
        update(Claim)
        .where(Claim.id == uuid.UUID(str(claim_id)))
        .values(status="resolved_by_agreement", outcome_code="refunded", visibility="public")
    )
    await session.commit()
    assert (await reply(api, seller, claim_id, "response")).json()["error"][
        "code"
    ] == "claim_not_open"


async def test_buyer_reply_shows_in_store_buyer_report(api, signup, session, verified_stores):
    store, store_id = await signup(SELLER)
    await verified_stores.add(store_id)
    ids = await evidence_ids(api, store, "chat_screenshot", "delivery_slip")
    body = claim_body(
        ids,
        type="refused_on_delivery",
        direction="seller_to_buyer",
        target={"type": "phone", "value": BUYER},
    )
    claim_id = (await api.post("/api/v1/claims", json=body, headers=store)).json()["id"]
    await approve(session, claim_id)
    buyer, _ = await signup(BUYER)
    assert (await reply(api, buyer, claim_id, "response", kinds=("call_log",))).status_code == 201

    checker, checker_id = await signup(CHECKER)
    await verified_stores.add(checker_id)
    r = await api.post("/api/v1/lookup/phone", json={"phone": BUYER}, headers=checker)
    [item] = r.json()["buyer_report"]["items"]
    assert item["buyer_replied"] is True and item["status"] == "disputed"


async def suspend(session, user_id):
    await session.execute(update(User).where(User.id == user_id).values(status="suspended"))
    await session.commit()


async def test_suspended_respondent_keeps_right_of_reply(api, signup, session):
    buyer, buyer_id = await signup(BUYER)
    ids = await evidence_ids(api, buyer, *DIFFERENT_PRODUCT)
    body = claim_body(ids, target={"type": "phone", "value": SELLER})
    claim_id = (await api.post("/api/v1/claims", json=body, headers=buyer)).json()["id"]
    await approve(session, claim_id)
    seller, seller_id = await signup(SELLER)
    await suspend(session, seller_id)

    # Upload (the reply needs its own evidence), post the response, open own file.
    r = await reply(api, seller, claim_id, "response")
    assert r.status_code == 201, r.text
    assert r.json()["status"] == "disputed"
    own = r.json()["entries"][-1]["evidence"][0]["id"]
    assert (await api.get(f"/api/v1/evidence/{own}/view", headers=seller)).status_code == 200
    # Everything else stays closed to a suspended account.
    r = await api.post("/api/v1/claims", json=body, headers=seller)
    assert r.status_code == 403 and r.json()["error"]["code"] == "account_inactive"

    # A suspended claimant still sees the claims they filed, but can't add to them.
    await suspend(session, buyer_id)
    r = await api.get("/api/v1/me/claims", headers=buyer)
    assert r.status_code == 200 and [c["id"] for c in r.json()] == [claim_id]
    r = await reply(api, buyer, claim_id, "rebuttal")
    assert r.status_code == 403 and r.json()["error"]["code"] == "account_inactive"
