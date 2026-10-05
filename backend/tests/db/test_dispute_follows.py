"""Following a public dispute (THR-5, build map section 5): a reader who is not a party follows a
dispute against a store, finds it in their list and hears when it moves, at most once a day. Only
public disputes can be followed: a person, a number, a buyer or an agent is never public."""

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update

from app.models.claims import Claim, DisputeFollow
from app.models.images import Notification
from app.models.system import Setting
from tests.db.test_claims import DIFFERENT_PRODUCT, claim_body, evidence_ids
from tests.db.test_moderation import staff
from tests.db.test_public_disputes import published_unverified
from tests.db.test_threads import reply

API = "/api/v1"
OWNER, BUYER, READER, READER_B, MOD = "98765432", "22111111", "23456777", "22444222", "22000999"


class World:
    def __init__(self, owner, buyer, reader, reader_id, mod, claim_id, case, store):
        self.owner, self.buyer, self.reader, self.mod = owner, buyer, reader, mod
        self.reader_id, self.claim_id, self.case, self.store = reader_id, claim_id, case, store


async def world(api, signup, session, verified_stores) -> World:
    owner, owner_id = await signup(OWNER)
    store = await verified_stores.add(uuid.UUID(owner_id))
    buyer, _ = await signup(BUYER)
    reader, reader_id = await signup(READER)
    mod, _ = await staff(signup, session, MOD)
    ids = await evidence_ids(api, buyer, *DIFFERENT_PRODUCT)
    body = claim_body(ids, target={"type": "profile", "value": store.url})
    claim_id = (await api.post(f"{API}/claims", json=body, headers=buyer)).json()["id"]
    r = await api.post(
        f"{API}/moderation/claims/{claim_id}/approve", json={"target_confirmed": True}, headers=mod
    )
    assert r.status_code == 200, r.text
    return World(owner, buyer, reader, reader_id, mod, claim_id, r.json()["case_number"], store)


def follow_url(case: str) -> str:
    return f"{API}/public/disputes/{case}/follow"


async def moved_notices(session) -> list[Notification]:
    return list(
        await session.scalars(
            select(Notification)
            .where(Notification.kind == "dispute.moved")
            .order_by(Notification.created_at)
        )
    )


async def followed(api, headers) -> list[dict]:
    r = await api.get(f"{API}/me/followed-disputes", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()["items"]


async def test_follow_list_and_unfollow(api, signup, session, verified_stores):
    w = await world(api, signup, session, verified_stores)
    assert await followed(api, w.reader) == []
    r = await api.put(follow_url(w.case), headers=w.reader)
    assert r.status_code == 200 and r.json() == {"case_number": w.case, "following": True}
    assert (await api.put(follow_url(w.case), headers=w.reader)).status_code == 200  # idempotent

    [item] = await followed(api, w.reader)
    assert item["case_number"] == w.case and item["moved"] is False and item["seen_at"] is None
    assert item["followed_at"] and item["respondent"]["kind"] == "store"
    assert (
        item["claimant"]["kind"] == "buyer" and "claim_id" not in item
    )  # the buyer stays anonymous
    c = (await api.get(f"{API}/me/claims/counts", headers=w.reader)).json()
    assert c["followed"] == 1 and c["moved_since_visit"] == 0

    r = await api.delete(follow_url(w.case), headers=w.reader)
    assert r.json() == {"case_number": w.case, "following": False}
    assert (
        await api.delete(follow_url(w.case), headers=w.reader)
    ).status_code == 200  # twice: fine
    assert await followed(api, w.reader) == []
    rows = (await session.scalars(select(DisputeFollow))).all()
    assert len(rows) == 1 and rows[0].removed_at is not None  # the history stays
    assert (await api.put(follow_url(w.case), headers=w.reader)).status_code == 200  # again
    assert len(await followed(api, w.reader)) == 1


async def test_only_a_public_dispute_and_not_a_party(api, signup, session, verified_stores):
    w = await world(api, signup, session, verified_stores)
    for headers in (w.buyer, w.owner):  # the reporter, the store: it is already theirs
        r = await api.put(follow_url(w.case), headers=headers)
        assert r.status_code == 409 and r.json()["error"]["code"] == "party_cannot_follow"
    assert (await api.put(follow_url("TL-2026-9999"), headers=w.reader)).status_code == 404
    assert (await api.put(follow_url(w.case))).status_code == 401
    assert (await api.get(f"{API}/me/followed-disputes")).status_code == 401
    # a private claim has no case number, so there is nothing to follow
    ids = await evidence_ids(api, w.buyer, *DIFFERENT_PRODUCT)
    phone = claim_body(ids, target={"type": "phone", "value": "55123123"})
    private = (await api.post(f"{API}/claims", json=phone, headers=w.buyer)).json()
    assert private["case_number"] is None
    # a dispute pulled back from the public list leaves "Suivis", and can still be unfollowed
    await api.put(follow_url(w.case), headers=w.reader)
    await session.execute(
        update(Claim).where(Claim.id == uuid.UUID(w.claim_id)).values(visibility="private")
    )
    await session.commit()
    assert await followed(api, w.reader) == []
    assert (await api.put(follow_url(w.case), headers=w.reader)).status_code == 404
    assert (await api.delete(follow_url(w.case), headers=w.reader)).status_code == 200


async def test_followers_hear_when_it_moves_at_most_once_a_day(
    api, signup, session, verified_stores
):
    w = await world(api, signup, session, verified_stores)
    reader_b, _ = await signup(READER_B)
    await api.put(follow_url(w.case), headers=w.reader)
    await api.put(follow_url(w.case), headers=reader_b)
    await api.delete(follow_url(w.case), headers=reader_b)  # B stopped following: hears nothing
    assert await moved_notices(session) == []

    assert (await reply(api, w.owner, w.claim_id, "response")).status_code == 201
    [notice] = await moved_notices(session)
    assert notice.payload == {"case_number": w.case, "move": "response"}  # a code, no text, no id
    assert (await followed(api, w.reader))[0]["moved"] is True

    # the buyer answers at once: a second move the same day, no second notice
    assert (await reply(api, w.buyer, w.claim_id, "rebuttal")).status_code == 201
    assert len(await moved_notices(session)) == 1
    assert (await followed(api, w.reader))[0]["moved"] is True  # but the list shows it

    # a day later the next move is told
    await session.execute(
        update(DisputeFollow).values(last_notified_at=datetime.now(UTC) - timedelta(hours=25))
    )
    await session.commit()
    assert (await reply(api, w.owner, w.claim_id, "rebuttal")).status_code == 201
    assert [n.payload["move"] for n in await moved_notices(session)] == ["response", "rebuttal"]
    assert {n.user_id for n in await moved_notices(session)} == {uuid.UUID(w.reader_id)}


async def test_the_quiet_period_is_a_setting(api, signup, session, verified_stores):
    session.add(Setting(key="dispute_moved_notice_hours", value=1))
    await session.commit()
    w = await world(api, signup, session, verified_stores)
    await api.put(follow_url(w.case), headers=w.reader)
    assert (await reply(api, w.owner, w.claim_id, "response")).status_code == 201
    assert len(await moved_notices(session)) == 1
    await session.execute(
        update(DisputeFollow).values(last_notified_at=datetime.now(UTC) - timedelta(minutes=61))
    )
    await session.commit()
    assert (await reply(api, w.buyer, w.claim_id, "rebuttal")).status_code == 201
    assert len(await moved_notices(session)) == 2


async def test_an_outcome_is_a_move_a_proposal_is_not(api, signup, session, verified_stores):
    w = await world(api, signup, session, verified_stores)
    await api.put(follow_url(w.case), headers=w.reader)
    assert (await reply(api, w.owner, w.claim_id, "response")).status_code == 201
    await session.execute(
        update(DisputeFollow).values(last_notified_at=datetime.now(UTC) - timedelta(hours=30))
    )
    await session.commit()
    r = await api.post(
        f"{API}/claims/{w.claim_id}/resolutions",
        json={"outcome": "refunded", "note": "Refund sent on D17"},
        headers=w.owner,
    )
    assert r.status_code == 201, r.text
    assert len(await moved_notices(session)) == 1  # a proposal is not an outcome yet
    accepted = await api.post(
        f"{API}/claims/{w.claim_id}/resolutions/{r.json()['id']}/accept", headers=w.buyer
    )
    assert accepted.status_code == 200, accepted.text
    assert [n.payload["move"] for n in await moved_notices(session)] == ["response", "outcome"]
    [item] = await followed(api, w.reader)
    assert item["status"] == "resolved_by_agreement" and item["outcome"]["code"] == "refunded"
    assert item["moved"] is True


async def test_the_moderators_final_review_is_a_move(api, signup, session, verified_stores):
    w = await world(api, signup, session, verified_stores)
    # a second claim, published by the automatic checks ("Non vérifié"), waiting for a moderator
    other, _ = await signup(READER_B)
    ids = await evidence_ids(api, other, *DIFFERENT_PRODUCT)
    body = claim_body(ids, target={"type": "profile", "value": w.store.url}, title="Another parcel")
    second = (await api.post(f"{API}/claims", json=body, headers=other)).json()["id"]
    claim = await published_unverified(session, second)
    await api.put(follow_url(claim.case_number), headers=w.reader)
    r = await api.post(
        f"{API}/moderation/claims/{second}/final-review",
        json={"decision": "confirm"},
        headers=w.mod,
    )
    assert r.status_code == 200, r.text
    [notice] = await moved_notices(session)
    assert notice.payload == {"case_number": claim.case_number, "move": "verified"}


async def test_seen_and_mark_all_clear_what_moved(api, signup, session, verified_stores):
    w = await world(api, signup, session, verified_stores)
    await api.put(follow_url(w.case), headers=w.reader)
    assert (
        await api.post(f"{API}/me/followed-disputes/{w.case}/seen", headers=w.owner)
    ).status_code == 404
    assert (await reply(api, w.owner, w.claim_id, "response")).status_code == 201
    assert (await followed(api, w.reader))[0]["moved"] is True
    c = (await api.get(f"{API}/me/claims/counts", headers=w.reader)).json()
    assert c["moved_since_visit"] == 1

    r = await api.post(f"{API}/me/followed-disputes/{w.case}/seen", headers=w.reader)
    assert r.status_code == 200 and r.json()["case_number"] == w.case
    [item] = await followed(api, w.reader)
    assert item["moved"] is False and item["seen_at"] == r.json()["seen_at"]

    assert (await reply(api, w.buyer, w.claim_id, "rebuttal")).status_code == 201
    assert (await followed(api, w.reader))[0]["moved"] is True
    r = await api.post(f"{API}/me/claims/seen", headers=w.reader)  # "tout marquer comme vu"
    assert r.json()["marked"] == 1
    assert (await followed(api, w.reader))[0]["moved"] is False
    c = (await api.get(f"{API}/me/claims/counts", headers=w.reader)).json()
    assert (c["moved_since_visit"], c["followed"]) == (0, 1)
    # not a dispute you follow: unknown
    other, _ = await signup(READER_B)
    assert (
        await api.post(f"{API}/me/followed-disputes/{w.case}/seen", headers=other)
    ).status_code == 404
