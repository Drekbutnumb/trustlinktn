"""The claim window (build map section 5, part A): CLM-1 an open dispute is said, never blocked;
CLM-2 drafts on the account (encrypted at rest, never published); CLM-4 what is missing, per
field, as codes (rules, so also with the AI off)."""

import json
import uuid
from datetime import date, timedelta

import pytest
from sqlalchemy import select, text, update

from app.models.claims import Claim, ClaimDraft
from app.models.system import Setting
from app.services.ai.helpers import ClaimKnown, MissingFact, rules_missing
from app.services.claims import is_same_incident
from tests.db.test_claims import DIFFERENT_PRODUCT, claim_body, evidence_ids, upload
from tests.db.test_moderation import staff

API = "/api/v1"
BUYER, SELLER_PHONE, OTHER, MOD = "22111111", "98765432", "22333444", "22000999"
TODAY = date.today()
DAY = TODAY.isoformat()
EARLIER = (TODAY - timedelta(days=6)).isoformat()
PHONE = {"type": "phone", "value": SELLER_PHONE}
WALLET = {"type": "payment_handle", "value": SELLER_PHONE, "provider": "d17"}


async def file(api, headers, target, **extra):
    ids = await evidence_ids(api, headers, *DIFFERENT_PRODUCT)
    return await api.post(
        f"{API}/claims", json=claim_body(ids, target=target, **extra), headers=headers
    )


async def one_open_per_identifier(session) -> bool:
    """Today's unique index still allows one open claim per reporter and target identifier (the
    CLM-1 migration has not relaxed it): the same-identifier tests wait for it."""
    definition = await session.scalar(
        text("SELECT indexdef FROM pg_indexes WHERE indexname = 'uq_claims_active_pair'")
    )
    return definition is not None and "incident_date" not in definition


# ---------- CLM-1: an open dispute is said, never blocked ----------


async def test_another_incident_on_the_same_target_is_said_not_blocked(api, signup):
    """The wallet and the phone number are two identifiers of one target (same cluster)."""
    headers, _ = await signup(BUYER)
    first = await file(api, headers, PHONE, incident_date=EARLIER)
    assert first.status_code == 201 and first.json()["open_dispute"] is None
    second = await file(api, headers, WALLET, incident_date=DAY, title="Paid again on D17")
    assert second.status_code == 201, second.text
    body = second.json()
    assert body["open_dispute"] == {
        "claim_id": first.json()["id"],
        "case_number": None,
        "title": first.json()["title"],
        "status": "submitted",
    }
    assert body["id"] != first.json()["id"] and body["status"] == "submitted"


async def test_the_same_day_and_order_is_a_real_double(api, signup):
    headers, _ = await signup(BUYER)
    assert (await file(api, headers, PHONE, incident_date=DAY)).status_code == 201
    r = await file(api, headers, WALLET, incident_date=DAY)
    assert r.status_code == 409 and r.json()["error"]["code"] == "duplicate_claim"
    # the same number again, same day: the same refusal
    r = await file(api, headers, PHONE, incident_date=DAY)
    assert r.status_code == 409 and r.json()["error"]["code"] == "duplicate_claim"


async def test_a_closed_claim_is_not_an_open_dispute(api, signup, session):
    headers, _ = await signup(BUYER)
    first = (await file(api, headers, PHONE, incident_date=DAY)).json()
    await session.execute(
        update(Claim)
        .where(Claim.id == uuid.UUID(first["id"]))
        .values(status="closed_by_moderation", visibility="private")
    )
    await session.commit()
    r = await file(api, headers, PHONE, incident_date=DAY)  # the same day, but the first one ended
    assert r.status_code == 201 and r.json()["open_dispute"] is None


async def test_another_incident_on_the_same_identifier(api, signup, session):
    """The same number, another day: allowed and said (needs the relaxed unique index)."""
    if await one_open_per_identifier(session):
        pytest.skip(
            "uq_claims_active_pair still allows one open claim per target (CLM-1 migration)"
        )
    headers, _ = await signup(BUYER)
    first = await file(api, headers, PHONE, incident_date=EARLIER)
    second = await file(api, headers, PHONE, incident_date=DAY)
    assert second.status_code == 201, second.text
    assert second.json()["open_dispute"]["claim_id"] == first.json()["id"]


async def test_an_open_public_dispute_is_said_with_its_case_number(
    api, signup, session, verified_stores
):
    if await one_open_per_identifier(session):
        pytest.skip(
            "uq_claims_active_pair still allows one open claim per target (CLM-1 migration)"
        )
    _, owner_id = await signup(SELLER_PHONE)
    store = await verified_stores.add(uuid.UUID(owner_id))
    mod, _ = await staff(signup, session, MOD)
    headers, _ = await signup(BUYER)
    target = {"type": "profile", "value": store.url}
    first = (await file(api, headers, target, incident_date=EARLIER)).json()
    approved = await api.post(
        f"{API}/moderation/claims/{first['id']}/approve",
        json={"target_confirmed": True},
        headers=mod,
    )
    assert approved.status_code == 200, approved.text
    case = approved.json()["case_number"]
    assert case
    second = await file(api, headers, target, incident_date=DAY, title="Another parcel, same store")
    assert second.status_code == 201, second.text
    status = (await api.get(f"{API}/claims/{first['id']}", headers=headers)).json()["status"]
    assert second.json()["open_dispute"] == {
        "claim_id": first["id"],
        "case_number": case,
        "title": first["title"],
        "status": status,
    }


async def test_open_check_before_sending(api, signup):
    headers, _ = await signup(BUYER)
    first = (await file(api, headers, PHONE, incident_date=EARLIER)).json()

    def check(target, **extra):
        return api.post(
            f"{API}/claims/open-check", json={"target": target, **extra}, headers=headers
        )

    r = await check(WALLET)  # the same target through another identifier
    assert r.status_code == 200
    assert r.json() == {
        "open_dispute": {
            "claim_id": first["id"],
            "case_number": None,
            "title": first["title"],
            "status": "submitted",
        },
        "duplicate": False,
    }
    # with the day: another day is not a double, the same day is
    assert (await check(PHONE, incident_date=DAY)).json()["duplicate"] is False
    assert (await check(PHONE, incident_date=EARLIER)).json()["duplicate"] is True
    # unknown target, a company, another reporter: nothing to say
    assert (await check({"type": "phone", "value": "55123123"})).json()["open_dispute"] is None
    assert (await check({"type": "carrier", "value": "intigo"})).json()["open_dispute"] is None
    other, _ = await signup(OTHER)
    r = await api.post(f"{API}/claims/open-check", json={"target": PHONE}, headers=other)
    assert r.json() == {"open_dispute": None, "duplicate": False}
    assert (await check({"type": "phone", "value": "abc"})).status_code == 422
    r = await api.post(f"{API}/claims/open-check", json={"target": PHONE})
    assert r.status_code == 401


def test_same_incident_is_the_day_and_the_order():
    order = uuid.uuid4()
    earlier = Claim(incident_date=TODAY, order_id=order)
    assert is_same_incident(earlier, TODAY, order)
    assert not is_same_incident(earlier, TODAY - timedelta(days=1), order)  # another day
    assert not is_same_incident(earlier, TODAY, uuid.uuid4())  # another order
    assert not is_same_incident(earlier, TODAY, None)  # one with an order, one without
    assert is_same_incident(Claim(incident_date=TODAY, order_id=None), TODAY, None)


# ---------- CLM-2: drafts on the account ----------


def draft_url(draft_id) -> str:
    return f"{API}/me/claim-drafts/{draft_id}"


async def test_a_draft_is_saved_replaced_listed_and_deleted(api, signup):
    headers, _ = await signup(BUYER)
    draft_id = uuid.uuid4()
    fields = {
        "story": "Commandé le 12/09, rien reçu",
        "target": "https://www.facebook.com/x",
        "step": 2,
    }
    r = await api.put(draft_url(draft_id), json={"data": fields}, headers=headers)
    assert r.status_code == 200, r.text
    assert r.json()["id"] == str(draft_id) and r.json()["data"] == fields
    assert r.json()["evidence_ids"] == [] and r.json()["evidence"] == []

    fields["step"] = 3  # autosave: the new state replaces the old one
    r = await api.put(draft_url(draft_id), json={"data": fields}, headers=headers)
    assert r.json()["data"]["step"] == 3

    listed = (await api.get(f"{API}/me/claim-drafts", headers=headers)).json()
    assert [d["id"] for d in listed] == [str(draft_id)] and listed[0]["data"] == fields

    assert (await api.delete(draft_url(draft_id), headers=headers)).status_code == 204
    assert (await api.get(f"{API}/me/claim-drafts", headers=headers)).json() == []
    assert (
        await api.delete(draft_url(draft_id), headers=headers)
    ).status_code == 204  # twice: fine


async def test_a_draft_is_encrypted_at_rest_and_private(api, signup, session):
    headers, _ = await signup(BUYER)
    draft_id = uuid.uuid4()
    secret = {"who": "+216 98 765 432", "story": "il ne répond plus"}
    await api.put(draft_url(draft_id), json={"data": secret}, headers=headers)
    row = await session.get(ClaimDraft, draft_id)
    stored = json.dumps(row.data, ensure_ascii=False)
    assert set(row.data) == {"v", "enc"} and "765" not in stored and "répond" not in stored
    # another account neither sees it, nor writes to it, nor deletes it
    other, _ = await signup(OTHER)
    assert (await api.get(f"{API}/me/claim-drafts", headers=other)).json() == []
    r = await api.put(draft_url(draft_id), json={"data": {"x": 1}}, headers=other)
    assert r.status_code == 404 and r.json()["error"]["code"] == "draft_not_found"
    assert (await api.delete(draft_url(draft_id), headers=other)).status_code == 404
    assert (await api.get(f"{API}/me/claim-drafts", headers=headers)).json()[0]["data"] == secret
    assert (await api.get(f"{API}/me/claim-drafts")).status_code == 401


async def test_a_draft_publishes_nothing(api, signup, session):
    headers, _ = await signup(BUYER)
    ids = await evidence_ids(api, headers, *DIFFERENT_PRODUCT)
    r = await api.put(
        draft_url(uuid.uuid4()),
        json={"data": {"title": "Sac"}, "evidence_ids": ids},
        headers=headers,
    )
    assert r.status_code == 200
    assert (await session.scalars(select(Claim.id))).all() == []


async def test_a_draft_keeps_its_evidence_and_only_your_own(api, signup):
    headers, _ = await signup(BUYER)
    mine = (await upload(api, headers, "chat_screenshot")).json()["id"]
    r = await api.put(
        draft_url(uuid.uuid4()), json={"data": {}, "evidence_ids": [mine]}, headers=headers
    )
    assert r.status_code == 200
    assert [e["id"] for e in r.json()["evidence"]] == [mine] == r.json()["evidence_ids"]
    assert [
        e["id"]
        for e in (await api.get(f"{API}/me/claim-drafts", headers=headers)).json()[0]["evidence"]
    ] == [mine]
    other, _ = await signup(OTHER)
    theirs = (await upload(api, other, "chat_screenshot")).json()["id"]
    r = await api.put(
        draft_url(uuid.uuid4()), json={"data": {}, "evidence_ids": [theirs]}, headers=headers
    )
    assert r.status_code == 422 and r.json()["error"]["code"] == "evidence_invalid"


async def test_drafts_are_limited_by_settings(api, signup, session):
    session.add_all(
        [Setting(key="claim_drafts_max", value=2), Setting(key="claim_draft_max_kb", value=1)]
    )
    await session.commit()
    headers, _ = await signup(BUYER)
    first, second = uuid.uuid4(), uuid.uuid4()
    for d in (first, second):
        assert (
            await api.put(draft_url(d), json={"data": {"a": 1}}, headers=headers)
        ).status_code == 200
    r = await api.put(draft_url(uuid.uuid4()), json={"data": {"a": 1}}, headers=headers)
    assert r.status_code == 422 and r.json()["error"]["code"] == "too_many_drafts"
    # replacing a draft you already have is never "one more"
    assert (
        await api.put(draft_url(first), json={"data": {"a": 2}}, headers=headers)
    ).status_code == 200
    # a deleted draft frees a place
    await api.delete(draft_url(second), headers=headers)
    assert (
        await api.put(draft_url(uuid.uuid4()), json={"data": {"a": 1}}, headers=headers)
    ).status_code == 200
    r = await api.put(draft_url(first), json={"data": {"a": "x" * 2000}}, headers=headers)
    assert r.status_code == 422 and r.json()["error"]["code"] == "draft_too_large"


async def test_filing_a_claim_from_a_draft_deletes_it(api, signup, session):
    headers, _ = await signup(BUYER)
    ids = await evidence_ids(api, headers, *DIFFERENT_PRODUCT)
    draft_id = uuid.uuid4()
    await api.put(
        draft_url(draft_id), json={"data": {"t": 1}, "evidence_ids": ids}, headers=headers
    )
    r = await api.post(
        f"{API}/claims", json=claim_body(ids, target=PHONE, draft_id=str(draft_id)), headers=headers
    )
    assert r.status_code == 201, r.text
    assert (await api.get(f"{API}/me/claim-drafts", headers=headers)).json() == []
    row = await session.get(ClaimDraft, draft_id)
    assert row.removed_at is not None  # soft delete: the history stays
    # an autosave arriving after the claim was sent must not bring the draft back
    r = await api.put(draft_url(draft_id), json={"data": {"t": 2}}, headers=headers)
    assert r.status_code == 409 and r.json()["error"]["code"] == "draft_closed"


async def test_a_wrong_draft_id_never_stops_a_claim(api, signup):
    headers, _ = await signup(BUYER)
    other, _ = await signup(OTHER)
    foreign = uuid.uuid4()
    await api.put(draft_url(foreign), json={"data": {"mine": False}}, headers=other)
    # an unknown id, and someone else's: the claim is filed, the other account's draft stays
    for draft_id, target in (
        (uuid.uuid4(), PHONE),
        (foreign, {"type": "phone", "value": "55123123"}),
    ):
        ids = await evidence_ids(api, headers, *DIFFERENT_PRODUCT)
        body = claim_body(ids, target=target, draft_id=str(draft_id))
        assert (await api.post(f"{API}/claims", json=body, headers=headers)).status_code == 201
    assert len((await api.get(f"{API}/me/claim-drafts", headers=other)).json()) == 1


# ---------- CLM-4: what is missing, per field, as codes ----------

STORY = "J'ai commandé une paire de chaussures sur Instagram. Rien n'est arrivé."


def codes(items: list[MissingFact]) -> set[tuple[str, str]]:
    return {(m.field, m.code) for m in items}


def test_missing_facts_follow_the_story_and_the_fields():
    nothing = ClaimKnown()
    found = codes(rules_missing(STORY, "paid_not_received", "buyer_to_seller", nothing))
    assert ("incident_date", "date") in found and ("amount", "amount") in found
    assert ("story", "payment_method") in found
    assert ("platform", "platform") not in found  # "Instagram" is in the story
    # the evidence is not judged while the window says nothing about it
    assert not any(field == "evidence" for field, _ in found)

    filled = ClaimKnown(incident_date=TODAY, amount=85)
    found = codes(rules_missing(STORY, "paid_not_received", "buyer_to_seller", filled))
    assert ("incident_date", "date") not in found and ("amount", "amount") not in found
    dated = rules_missing(
        "Commandé le 12/09, 85 DT par D17.", "paid_not_received", "buyer_to_seller", nothing
    )
    assert codes(dated) == {("story", "other_side_answer")}  # only what the story lacks


def test_missing_evidence_and_photo_rules():
    known = ClaimKnown(evidence_kinds=["payment_receipt"], photos=0, incident_date=TODAY, amount=1)
    found = codes(
        rules_missing(
            STORY + " Payé par D17 le 12/09, il n'a pas répondu.",
            "paid_not_received",
            "buyer_to_seller",
            known,
            required_evidence=[["payment_receipt"], ["chat_screenshot"]],
        )
    )
    assert ("evidence", "photo_required") in found  # no photo or screenshot yet
    assert ("evidence", "required_evidence") in found  # the chat is still missing
    assert ("evidence", "chat_confirmation") in found
    enough = ClaimKnown(evidence_kinds=["payment_receipt", "chat_screenshot"], photos=2)
    found = codes(
        rules_missing(
            STORY,
            "paid_not_received",
            "buyer_to_seller",
            enough,
            required_evidence=[["payment_receipt"], ["chat_screenshot"]],
        )
    )
    assert not any(
        code in ("photo_required", "required_evidence", "chat_confirmation") for _, code in found
    )
    future = rules_missing(
        STORY, None, "buyer_to_seller", ClaimKnown(incident_date=TODAY + timedelta(days=3))
    )
    assert ("incident_date", "date_in_future") in codes(future)


async def test_the_helper_answers_missing_without_ai(api, signup):
    headers, _ = await signup(BUYER)
    r = await api.post(f"{API}/ai/claim-helper", json={"story": STORY}, headers=headers)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["engine"] in ("rules", "internal")  # never "external": no AI provider in tests
    assert {"field": "incident_date", "code": "date"} in body["missing"]
    assert all(set(m) == {"field", "code"} for m in body["missing"])
    # the fields the window already holds are not asked for again
    r = await api.post(
        f"{API}/ai/claim-helper",
        json={
            "story": STORY,
            "type": "paid_not_received",
            "incident_date": DAY,
            "amount": "85.000",
            "evidence_kinds": ["payment_receipt"],
            "photos": 0,
        },
        headers=headers,
    )
    missing = {(m["field"], m["code"]) for m in r.json()["missing"]}
    assert ("incident_date", "date") not in missing and ("amount", "amount") not in missing
    assert ("evidence", "photo_required") in missing and (
        "evidence",
        "required_evidence",
    ) in missing
    assert (await api.post(f"{API}/ai/claim-helper", json={"story": STORY})).status_code == 401
