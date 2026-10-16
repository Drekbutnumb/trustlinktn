"""Mes litiges (CLM-5, build map section 5): the numbers of the four tiles, what moved since the
reader's last look, and marking as seen. Only the other side and the platform move a claim for you:
what you did yourself never does."""

import uuid

import pytest
from sqlalchemy import func, update

from app.models.claims import Claim
from tests.db.test_claims import DIFFERENT_PRODUCT, claim_body, evidence_ids
from tests.db.test_moderation import staff
from tests.db.test_threads import reply

API = "/api/v1"
BUYER, SELLER, STRANGER, MOD = "22111111", "98765432", "22333444", "22000999"
ZERO = {
    "to_answer": 0,
    "open": 0,
    "finished": 0,
    "drafts": 0,
    "moved_since_visit": 0,
    "followed": 0,
    # the daily filing limit (setting claims_per_user_per_day, default 5)
    "filed_today": 0,
    "claims_per_user_per_day": 5,
    "limit_resets_in_seconds": None,
}


@pytest.fixture
async def parties(api, signup):
    """A buyer's claim against the seller's number (the seller has an account)."""
    buyer, _ = await signup(BUYER)
    ids = await evidence_ids(api, buyer, *DIFFERENT_PRODUCT)
    body = claim_body(ids, target={"type": "phone", "value": SELLER})
    claim_id = (await api.post(f"{API}/claims", json=body, headers=buyer)).json()["id"]
    seller, _ = await signup(SELLER)
    return buyer, seller, claim_id


async def counts(api, headers) -> dict:
    r = await api.get(f"{API}/me/claims/counts", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


async def mine(api, headers, claim_id, against=False) -> dict:
    path = "me/claims-against" if against else "me/claims"
    [item] = [
        c for c in (await api.get(f"{API}/{path}", headers=headers)).json() if c["id"] == claim_id
    ]
    return item


async def approve(api, mod, claim_id):
    r = await api.post(
        f"{API}/moderation/claims/{claim_id}/approve", json={"target_confirmed": True}, headers=mod
    )
    assert r.status_code == 200, r.text


# ---------- the four numbers ----------


async def test_the_numbers_cover_every_claim_once(api, parties, session):
    buyer, seller, claim_id = parties
    # a claim in review: open for the reporter; the reported side only knows it exists
    mine = await counts(api, buyer)
    assert mine["limit_resets_in_seconds"] > 0  # the buyer filed one: the window runs
    assert mine == {
        **ZERO,
        "open": 1,
        "filed_today": 1,
        "limit_resets_in_seconds": mine["limit_resets_in_seconds"],
    }
    assert await counts(api, seller) == {**ZERO, "open": 1, "moved_since_visit": 1}

    await session.execute(
        update(Claim)
        .where(Claim.id == uuid.UUID(claim_id))
        .values(status="awaiting_response", visibility="public")
    )
    await session.commit()
    c = await counts(api, seller)  # the first answer is theirs
    assert (c["to_answer"], c["open"], c["finished"]) == (1, 0, 0)
    c = await counts(api, buyer)
    assert (c["to_answer"], c["open"], c["finished"]) == (0, 1, 0)

    assert (await reply(api, seller, claim_id, "response")).status_code == 201
    c = await counts(api, buyer)  # now it is the reporter's turn
    assert (c["to_answer"], c["open"]) == (1, 0)
    c = await counts(api, seller)
    assert (c["to_answer"], c["open"]) == (0, 1)
    # the menu badge and the tile say the same
    assert (await api.get(f"{API}/me/counters", headers=buyer)).json()["disputes_to_answer"] == 1

    await session.execute(
        update(Claim)
        .where(Claim.id == uuid.UUID(claim_id))
        .values(status="resolved_by_agreement", outcome_code="refunded")
    )
    await session.commit()
    for headers in (buyer, seller):
        c = await counts(api, headers)
        assert (c["to_answer"], c["open"], c["finished"]) == (0, 0, 1)


async def test_drafts_are_counted_and_the_numbers_are_private(api, signup):
    headers, _ = await signup(BUYER)
    other, _ = await signup(STRANGER)
    for _ in range(2):
        r = await api.put(
            f"{API}/me/claim-drafts/{uuid.uuid4()}", json={"data": {}}, headers=headers
        )
        assert r.status_code == 200
    assert await counts(api, headers) == {**ZERO, "drafts": 2}
    assert await counts(api, other) == ZERO
    assert (await api.get(f"{API}/me/claims/counts")).status_code == 401


# ---------- moved since the last look ----------


async def test_a_claim_about_you_is_new_until_you_look(api, parties):
    buyer, seller, claim_id = parties
    own = await mine(api, buyer, claim_id)
    assert (own["moved"], own["seen_at"]) == (False, None)  # your own filing is not news
    about = await mine(api, seller, claim_id, against=True)
    assert (about["moved"], about["seen_at"]) == (True, None)
    # reading the thread does not mark it seen: the page says so with POST .../seen
    thread = (await api.get(f"{API}/claims/{claim_id}", headers=seller)).json()
    assert (thread["moved"], thread["seen_at"]) == (True, None)
    r = await api.post(f"{API}/claims/{claim_id}/seen", headers=seller)
    assert r.status_code == 200 and r.json()["claim_id"] == claim_id
    thread = (await api.get(f"{API}/claims/{claim_id}", headers=seller)).json()
    assert thread["moved"] is False and thread["seen_at"] == r.json()["seen_at"]
    assert (await mine(api, seller, claim_id, against=True))["moved"] is False
    assert (await counts(api, seller))["moved_since_visit"] == 0


async def test_the_other_sides_moves_count_and_your_own_do_not(api, parties, session, signup):
    buyer, seller, claim_id = parties
    mod, _ = await staff(signup, session, MOD)
    await api.post(f"{API}/claims/{claim_id}/seen", headers=buyer)
    await api.post(f"{API}/claims/{claim_id}/seen", headers=seller)
    assert (await mine(api, buyer, claim_id))["moved"] is False

    await approve(api, mod, claim_id)  # the platform: the claim is open for replies
    assert (await mine(api, buyer, claim_id))["moved"] is True
    assert (await mine(api, seller, claim_id, against=True))["moved"] is True
    await api.post(f"{API}/claims/{claim_id}/seen", headers=buyer)
    await api.post(f"{API}/claims/{claim_id}/seen", headers=seller)

    assert (await reply(api, seller, claim_id, "response")).status_code == 201
    assert (await mine(api, seller, claim_id, against=True))["moved"] is False  # their own entry
    assert (await mine(api, buyer, claim_id))["moved"] is True  # the other side's
    assert (await counts(api, buyer))["moved_since_visit"] == 1
    await api.post(f"{API}/claims/{claim_id}/seen", headers=buyer)
    assert (await mine(api, buyer, claim_id))["moved"] is False

    # a settlement: proposed by the seller (news for the buyer); once the buyer accepts it,
    # the buyer did it themselves, the seller hears
    r = await api.post(
        f"{API}/claims/{claim_id}/resolutions",
        json={"outcome": "refunded", "note": "Refund sent on D17"},
        headers=seller,
    )
    assert r.status_code == 201, r.text
    assert (await mine(api, buyer, claim_id))["moved"] is True
    await api.post(f"{API}/claims/{claim_id}/seen", headers=buyer)
    await api.post(f"{API}/claims/{claim_id}/seen", headers=seller)
    r = await api.post(
        f"{API}/claims/{claim_id}/resolutions/{r.json()['id']}/accept", headers=buyer
    )
    assert r.status_code == 200, r.text
    assert (await mine(api, buyer, claim_id))["moved"] is False
    assert (await mine(api, seller, claim_id, against=True))["moved"] is True


async def test_an_outcome_set_by_the_platform_is_news_for_both(api, parties, session):
    buyer, seller, claim_id = parties
    await api.post(f"{API}/claims/{claim_id}/seen", headers=buyer)
    await api.post(f"{API}/claims/{claim_id}/seen", headers=seller)
    assert (await mine(api, buyer, claim_id))["moved"] is False
    # public, then closed as "not answered" by the system
    await session.execute(
        update(Claim)
        .where(Claim.id == uuid.UUID(claim_id))
        .values(
            status="unanswered",
            visibility="public",
            outcome_code="unanswered",
            outcome_set_at=func.now(),
        )
    )
    await session.commit()
    assert (await mine(api, buyer, claim_id))["moved"] is True
    assert (await mine(api, seller, claim_id, against=True))["moved"] is True
    await api.post(f"{API}/me/claims/seen", headers=buyer)
    assert (await mine(api, buyer, claim_id))["moved"] is False


async def test_mark_everything_as_seen(api, parties, signup):
    _, seller, claim_id = parties
    assert (await counts(api, seller))["moved_since_visit"] == 1
    r = await api.post(f"{API}/me/claims/seen", headers=seller)
    assert r.status_code == 200 and r.json()["marked"] == 1
    assert (await counts(api, seller))["moved_since_visit"] == 0
    assert (await mine(api, seller, claim_id, against=True))["moved"] is False
    # nothing about the claim itself changed
    assert (await mine(api, seller, claim_id, against=True))["status"] == "submitted"
    # nothing to mark: fine
    stranger, _ = await signup(STRANGER)
    assert (await api.post(f"{API}/me/claims/seen", headers=stranger)).json()["marked"] == 0
    assert (await api.post(f"{API}/me/claims/seen")).status_code == 401


async def test_only_a_party_has_a_last_look(api, parties, signup):
    _, _, claim_id = parties
    stranger, _ = await signup(STRANGER)
    r = await api.post(f"{API}/claims/{claim_id}/seen", headers=stranger)
    assert r.status_code == 404
    assert (
        await api.post(f"{API}/claims/{uuid.uuid4()}/seen", headers=stranger)
    ).status_code == 404
    assert (await api.post(f"{API}/claims/{claim_id}/seen")).status_code == 401
