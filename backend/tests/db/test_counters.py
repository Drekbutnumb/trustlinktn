"""GET /me/counters: the numbers of the app frame (left menu badges, the bell)."""

import uuid
from datetime import UTC, datetime

from sqlalchemy import update

from app.models.claims import Claim
from app.models.images import Notification
from app.models.users import User
from tests.db.test_admin import with_role
from tests.db.test_claims import DIFFERENT_PRODUCT, claim_body, evidence_ids
from tests.db.test_commerce import buyer_confirms, move, new_order
from tests.db.test_outcomes import propose
from tests.db.test_threads import approve, reply

BUYER, SELLER, OWNER, ADMIN = "22111111", "98765432", "55123456", "22000009"
URL = "/api/v1/me/counters"


async def counters(api, headers) -> dict:
    r = await api.get(URL, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


async def file_claim(api, headers, target_phone=SELLER) -> str:
    ids = await evidence_ids(api, headers, *DIFFERENT_PRODUCT)
    body = claim_body(ids, target={"type": "phone", "value": target_phone})
    r = await api.post("/api/v1/claims", json=body, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()["id"]


async def test_signed_out_gets_401(api):
    r = await api.get(URL)
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "unauthorized"


async def test_new_buyer_has_nothing_to_do(api, signup):
    buyer, _ = await signup(BUYER)
    assert await counters(api, buyer) == {
        "notifications_unread": 0,
        "disputes_to_answer": 0,
        "orders_to_act": 0,
        "store_to_do": None,  # not a store account
        "messages_unread": 0,  # conversations with something unread (section 7b)
        "saved_unseen": 0,  # saved things that changed since the last look (section 8c)
    }


async def test_unread_notifications_are_the_bell(api, signup, session):
    buyer, buyer_id = await signup(BUYER)
    for i in range(2):
        session.add(Notification(user_id=uuid.UUID(buyer_id), kind="test.kind", payload={"i": i}))
    await session.commit()
    assert (await counters(api, buyer))["notifications_unread"] == 2
    await api.post("/api/v1/me/notifications/read-all", headers=buyer)
    assert (await counters(api, buyer))["notifications_unread"] == 0


async def test_dispute_turns_move_between_the_two_sides(api, signup, session):
    buyer, _ = await signup(BUYER)
    claim_id = await file_claim(api, buyer)
    seller, _ = await signup(SELLER)

    # Before a moderator approves it, nobody has to answer.
    assert (await counters(api, buyer))["disputes_to_answer"] == 0
    assert (await counters(api, seller))["disputes_to_answer"] == 0

    await approve(session, claim_id)
    assert (await counters(api, seller))["disputes_to_answer"] == 1  # first answer due
    assert (await counters(api, buyer))["disputes_to_answer"] == 0

    assert (await reply(api, seller, claim_id, "response")).status_code == 201
    assert (await counters(api, seller))["disputes_to_answer"] == 0
    assert (await counters(api, buyer))["disputes_to_answer"] == 1  # the buyer's turn

    assert (await reply(api, buyer, claim_id, "rebuttal")).status_code == 201
    assert (await counters(api, buyer))["disputes_to_answer"] == 0
    assert (await counters(api, seller))["disputes_to_answer"] == 1


async def test_a_proposed_outcome_waits_for_the_other_side(api, signup, session):
    buyer, _ = await signup(BUYER)
    claim_id = await file_claim(api, buyer)
    seller, _ = await signup(SELLER)
    await approve(session, claim_id)
    assert (await reply(api, seller, claim_id, "response")).status_code == 201
    assert (await reply(api, buyer, claim_id, "rebuttal")).status_code == 201
    assert (await propose(api, seller, claim_id)).status_code == 201
    # The seller answered last, but proposed: it's the buyer's move (accept or not).
    assert (await counters(api, buyer))["disputes_to_answer"] == 1
    assert (await counters(api, seller))["disputes_to_answer"] == 1  # the buyer's rebuttal


async def test_closed_disputes_are_not_counted(api, signup, session):
    buyer, _ = await signup(BUYER)
    claim_id = await file_claim(api, buyer)
    seller, _ = await signup(SELLER)
    await approve(session, claim_id)
    await session.execute(
        update(Claim).where(Claim.id == uuid.UUID(claim_id)).values(status="resolved_by_agreement")
    )
    await session.commit()
    assert (await counters(api, seller))["disputes_to_answer"] == 0


async def test_a_request_for_more_evidence_is_the_reporters_turn(api, signup, session):
    buyer, _ = await signup(BUYER)
    claim_id = await file_claim(api, buyer)
    await session.execute(
        update(Claim)
        .where(Claim.id == uuid.UUID(claim_id))
        .values(more_evidence_note="Add the receipt.", more_evidence_requested_at=datetime.now(UTC))
    )
    await session.commit()
    assert (await counters(api, buyer))["disputes_to_answer"] == 1

    proof = await evidence_ids(api, buyer, "payment_receipt")
    r = await api.post(
        f"/api/v1/claims/{claim_id}/entries",
        json={"entry_type": "correction", "text": "The D17 receipt.", "evidence_ids": proof},
        headers=buyer,
    )
    assert r.status_code == 201, r.text
    assert (await counters(api, buyer))["disputes_to_answer"] == 0


async def test_a_suspended_account_still_sees_its_disputes(api, signup, session):
    buyer, _ = await signup(BUYER)
    claim_id = await file_claim(api, buyer)
    seller, seller_id = await signup(SELLER)
    await approve(session, claim_id)
    await session.execute(
        update(User).where(User.id == uuid.UUID(seller_id)).values(status="suspended")
    )
    await session.commit()
    assert (await counters(api, seller))["disputes_to_answer"] == 1


async def test_buyer_orders_to_confirm_then_to_mark_received(api, signup, verified_stores, session):
    owner, owner_id = await signup(OWNER)
    await verified_stores.add(owner_id)
    created = await new_order(api, owner)  # for BUYER's number
    token = created["whatsapp_message"].rsplit("/o/", 1)[1].split()[0]
    buyer, _ = await signup(BUYER)
    assert (await counters(api, buyer))["orders_to_act"] == 1  # to confirm

    await buyer_confirms(api, signup, token)
    assert (await counters(api, buyer))["orders_to_act"] == 0  # the store's move now

    await move(api, owner, created["order"]["id"], "shipped")
    assert (await counters(api, buyer))["orders_to_act"] == 1  # received or not?

    r = await api.post(f"/api/v1/me/orders/{created['order']['id']}/received", headers=buyer)
    assert r.status_code == 200, r.text
    assert (await counters(api, buyer))["orders_to_act"] == 0


async def today_tasks(api, headers) -> int:
    """The tasks "Aujourd'hui" lists (every group)."""
    r = await api.get("/api/v1/me/store/today", headers=headers)
    assert r.status_code == 200, r.text
    return sum(len(g["tasks"]) for g in r.json()["groups"])


async def test_store_to_do_verification_first_then_the_tasks_of_today(
    api, signup, verified_stores, session
):
    owner, owner_id = await signup(OWNER)
    await session.execute(
        update(User).where(User.id == uuid.UUID(owner_id)).values(account_type="store")
    )
    await session.commit()
    assert (await counters(api, owner))["store_to_do"] == 1  # verify the store

    await verified_stores.add(owner_id)
    assert (await counters(api, owner))["store_to_do"] == 0 == await today_tasks(api, owner)

    created = await new_order(api, owner)
    token = created["whatsapp_message"].rsplit("/o/", 1)[1].split()[0]
    await buyer_confirms(api, signup, token)
    # confirmed, to ship: the badge of "Ma boutique" is the count of its "Aujourd'hui"
    assert (await counters(api, owner))["store_to_do"] == 1 == await today_tasks(api, owner)

    await move(api, owner, created["order"]["id"], "shipped")
    assert (await counters(api, owner))["store_to_do"] == 0 == await today_tasks(api, owner)


async def test_counters_are_only_mine(api, signup, session):
    buyer, _ = await signup(BUYER)
    claim_id = await file_claim(api, buyer)
    await approve(session, claim_id)
    admin, _ = await with_role(signup, session, ADMIN, "admin")
    # Staff can read every thread, but none of them is theirs to answer.
    assert (await counters(api, admin))["disputes_to_answer"] == 0


async def test_a_verified_store_counts_as_a_store_without_an_account_type(
    api, signup, verified_stores, session
):
    owner, owner_id = await signup(OWNER)
    await session.execute(
        update(User).where(User.id == uuid.UUID(owner_id)).values(account_type=None)
    )
    await session.commit()
    assert (await counters(api, owner))["store_to_do"] is None  # a plain account
    await verified_stores.add(owner_id)
    assert (await counters(api, owner))["store_to_do"] == 0  # a store with nothing to ship
