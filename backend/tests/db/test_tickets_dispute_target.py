"""The dispute page's "Signaler une info personnelle visible" (website holes 2026-10-16): a ticket
subject `personal_info` that points at a PUBLIC dispute. A party names it by its claim id; anyone
else by its public link (no claim id is ever public), and the link becomes the dispute. A private
claim, an unknown case or a link that is not a dispute's page is refused. "Lequel, exactement ?"
offers the public disputes the account filed or follows, by case number only."""

import uuid

import pytest
from sqlalchemy import select

from app.models.messaging import Ticket
from tests.db.market_world import code
from tests.db.test_claims import DIFFERENT_PRODUCT, claim_body, evidence_ids
from tests.db.test_dispute_follows import follow_url, world
from tests.db.tickets_world import API, make_staff, tickets_of

pytestmark = pytest.mark.integration

TICKETS = f"{API}/me/tickets"
BODY = "Dans la version publique, la deuxième capture montre encore mon numéro en entier."


def personal(**fields) -> dict:
    return {"subject": "personal_info", "reason": "personal_info_phone", "body": BODY, **fields}


async def suggested(api, headers) -> list[dict]:
    r = await api.get(f"{TICKETS}/targets", params={"subject": "personal_info"}, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()["items"]


async def test_the_subject_points_at_a_dispute_with_its_reasons(api):
    ref = (await api.get(f"{API}/reference/tickets")).json()
    subject = next(s for s in ref["subjects"] if s["code"] == "personal_info")
    assert subject["target_type"] == "dispute" and subject["proof_required"] is False
    assert [r["code"] for r in subject["reasons"]] == [
        "personal_info_phone",
        "personal_info_name",
        "personal_info_address",
        "personal_info_email",
        "personal_info_face",
        "personal_info_other",
    ]
    assert set(subject["name"]) == {"fr", "ar", "en"}


async def test_a_reader_reports_a_public_dispute_by_its_public_link(
    api, signup, session, verified_stores
):
    w = await world(api, signup, session, verified_stores)
    link = f"http://127.0.0.1:3100/ar/disputes/{w.case.lower()}?from=menu#thread"
    r = await api.post(TICKETS, json=personal(target_url=link), headers=w.reader)
    assert r.status_code == 201, r.text
    assert r.json()["target_label"] == w.case  # the case number, never the title
    [row] = await tickets_of(session, w.reader_id)
    assert (row.target_type, row.target_id, row.target_url) == (
        "dispute",
        uuid.UUID(w.claim_id),
        link,
    )
    mine = (await api.get(TICKETS, headers=w.reader)).json()["items"]
    assert mine[0]["target_label"] == w.case

    # the moderators see it linked to the public page
    staff, _ = await make_staff(signup, session)
    r = await api.get(f"{API}/admin/tickets/{row.id}", headers=staff)
    assert r.status_code == 200, r.text
    target = r.json()["target"]
    assert (target["type"], target["label"], target["link"], target["exists"]) == (
        "dispute",
        w.case,
        f"/disputes/{w.case}",
        True,
    )


async def test_a_party_reports_by_the_claim_id_and_may_report_its_own_dispute(
    api, signup, session, verified_stores
):
    w = await world(api, signup, session, verified_stores)
    for headers in (w.buyer, w.owner):  # the buyer and the store: no "this one is yours"
        r = await api.post(
            TICKETS,
            json=personal(target_type="dispute", target_id=w.claim_id),
            headers=headers,
        )
        assert r.status_code == 201, r.text
        assert r.json()["target_label"] == w.case
    # a party's own link (the claim id in the path) names it too
    r = await api.post(
        TICKETS,
        json=personal(target_url=f"https://trustlink.tn/disputes/{w.claim_id}"),
        headers=w.buyer,
    )
    assert r.status_code == 201, r.text
    assert r.json()["target_label"] == w.case


async def test_only_a_public_dispute_can_be_named(api, signup, session, verified_stores):
    w = await world(api, signup, session, verified_stores)
    # a second claim, not reviewed yet: private, no case number
    other, _ = await signup("22333444")
    ids = await evidence_ids(api, other, *DIFFERENT_PRODUCT)
    body = claim_body(ids, target={"type": "profile", "value": w.store.url})
    private_id = (await api.post(f"{API}/claims", json=body, headers=other)).json()["id"]

    refused = [
        personal(target_type="dispute", target_id=private_id),
        personal(target_type="dispute", target_id=str(uuid.uuid4())),
        personal(target_url=f"https://trustlink.tn/disputes/{private_id}"),
        personal(target_url="https://trustlink.tn/disputes/TL-1999-9999"),
        personal(target_url="https://trustlink.tn/disputes/new"),
        personal(target_url="https://www.instagram.com/chic.store.demo"),
    ]
    for payload in refused:
        r = await api.post(TICKETS, json=payload, headers=w.reader)
        assert r.status_code == 422 and code(r) == "invalid_target", (payload, r.text)
    r = await api.post(TICKETS, json=personal(), headers=w.reader)
    assert r.status_code == 422 and code(r) == "target_required"
    assert await tickets_of(session, w.reader_id) == []  # a refusal writes nothing


async def test_which_one_offers_the_public_disputes_filed_or_followed(
    api, signup, session, verified_stores
):
    w = await world(api, signup, session, verified_stores)
    assert await suggested(api, w.reader) == []
    assert (await api.put(follow_url(w.case), headers=w.reader)).status_code == 200
    [item] = await suggested(api, w.reader)
    assert (item["type"], item["id"], item["name"], item["via"]) == (
        "dispute",
        w.claim_id,
        w.case,
        "follow",
    )
    assert item["sub"] is None  # never the buyer, never the title
    [mine] = await suggested(api, w.buyer)
    assert (mine["id"], mine["via"]) == (w.claim_id, "mine")

    # unfollowed: gone; a pick of the list is sent back as target_id
    assert (await api.delete(follow_url(w.case), headers=w.reader)).status_code == 200
    assert await suggested(api, w.reader) == []
    r = await api.post(
        TICKETS, json=personal(target_type="dispute", target_id=mine["id"]), headers=w.buyer
    )
    assert r.status_code == 201, r.text
    rows = list(await session.scalars(select(Ticket).where(Ticket.subject_code == "personal_info")))
    assert len(rows) == 1 and rows[0].target_id == uuid.UUID(w.claim_id)
