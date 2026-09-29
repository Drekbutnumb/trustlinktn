import uuid
from datetime import date

import pytest
from sqlalchemy import update

from app.core.crypto import get_crypto
from app.models.claims import Claim
from app.models.users import User
from app.services.messaging import Notifier
from app.services.notifications import notify_claim_approved
from tests.db.test_claims import evidence_ids

STORE, BUYER, AGENT, OTHER_STORE, MOD, ADMIN, REP = (
    "98765432",
    "22111111",
    "55999888",
    "55123456",
    "22000002",
    "22000001",
    "22777666",
)
TODAY = date.today().isoformat()


def report(ids, *, type_=None, target=None, carrier="intigo", **extra):
    return {
        "title": "Problème de livraison",
        "type": type_,
        "direction": "to_delivery",
        "carrier_code": carrier,
        "target": target or {"type": "carrier", "value": carrier},
        "incident_date": TODAY,
        "text": "Le livreur a demandé 10 DT de plus pour laisser le colis.",
        "evidence_ids": ids,
        **extra,
    }


async def role(signup, session, phone, role_code):
    _, user_id = await signup(phone)
    await session.execute(update(User).where(User.id == user_id).values(role_code=role_code))
    await session.commit()
    headers, _ = await signup(phone)
    return headers, user_id


async def approve(session, claim_id):
    await session.execute(
        update(Claim)
        .where(Claim.id == uuid.UUID(str(claim_id)))
        .values(status="awaiting_response", visibility="public")
    )
    await session.commit()


# ---------- filing ----------


async def test_buyer_reports_agent_with_storyline(api, signup):
    buyer, _ = await signup(BUYER)
    ids = await evidence_ids(api, buyer, "call_log")
    body = report(
        ids,
        type_="extra_fees_demanded",
        target={"type": "phone", "value": AGENT},
        timeline=[
            {"at": "2026-09-01T10:30", "event": "Le livreur demande 10 DT"},
            {"at": "2026-09-01T10:02", "event": "Appel du livreur"},
        ],
    )
    r = await api.post("/api/v1/claims", json=body, headers=buyer)
    assert r.status_code == 201, r.text
    claim = r.json()
    assert (claim["direction"], claim["carrier_code"], claim["reporter_role"]) == (
        "to_delivery",
        "intigo",
        "buyer",
    )
    assert [e["event"] for e in claim["timeline"]] == [
        "Appel du livreur",
        "Le livreur demande 10 DT",
    ]  # sorted by time


@pytest.mark.parametrize(
    ("changes", "code"),
    [
        ({"carrier_code": None}, "invalid_carrier"),
        ({"carrier_code": "nope"}, "invalid_carrier"),
        ({"target": {"type": "profile", "value": "instagram.com/x"}}, "invalid_target"),
        ({"target": {"type": "carrier", "value": "aramex"}}, "invalid_target"),
        ({"type": "cod_not_remitted"}, "invalid_reporter"),  # stores only
        ({"as_store": True}, "store_required"),
    ],
)
async def test_delivery_report_rules(api, signup, changes, code):
    buyer, _ = await signup(BUYER)
    ids = await evidence_ids(
        api, buyer, "chat_screenshot", "remittance_statement", "tracking_screenshot"
    )
    r = await api.post("/api/v1/claims", json={**report(ids), **changes}, headers=buyer)
    assert r.json()["error"]["code"] == code


async def test_store_can_open_several_reports_against_a_company(api, signup, verified_stores):
    store, store_id = await signup(STORE)
    await verified_stores.add(store_id)
    for _ in range(2):  # two unpaid parcels
        ids = await evidence_ids(api, store, "remittance_statement", "tracking_screenshot")
        body = report(ids, type_="cod_not_remitted", as_store=True, amount="120.000")
        r = await api.post("/api/v1/claims", json=body, headers=store)
        assert r.status_code == 201, r.text
        assert r.json()["reporter_role"] == "store"
    # Buyers-only type as a store: refused.
    ids = await evidence_ids(api, store, "call_log", "tracking_screenshot")
    r = await api.post(
        "/api/v1/claims",
        json=report(ids, type_="fake_delivery_attempt", as_store=True),
        headers=store,
    )
    assert r.json()["error"]["code"] == "invalid_reporter"
    # Against the same agent: only one open claim.
    for expected in (201, 409):
        ids = await evidence_ids(api, store, "chat_screenshot")
        body = report(
            ids,
            type_="delivery_bad_behavior",
            as_store=True,
            target={"type": "phone", "value": AGENT},
        )
        assert (await api.post("/api/v1/claims", json=body, headers=store)).status_code == expected


async def test_bad_timeline_refused(api, signup):
    buyer, _ = await signup(BUYER)
    ids = await evidence_ids(api, buyer, "chat_screenshot")
    bad = report(ids, timeline=[{"at": "not a date", "event": "x"}])
    assert (await api.post("/api/v1/claims", json=bad, headers=buyer)).status_code == 422


# ---------- lookups ----------


async def test_company_lookup_is_public_with_facts_and_stats(api, signup, session, verified_stores):
    store, store_id = await signup(STORE)
    await verified_stores.add(store_id)
    ids = await evidence_ids(api, store, "remittance_statement", "tracking_screenshot")
    claim = (
        await api.post(
            "/api/v1/claims",
            json=report(ids, type_="cod_not_remitted", as_store=True),
            headers=store,
        )
    ).json()
    await approve(session, claim["id"])

    buyer, _ = await signup(BUYER)

    async def hand_to_intigo(headers, status, *, buyer_confirms=True):
        r = await api.post(
            "/api/v1/orders",
            json={
                "buyer_phone": BUYER,
                "delivery_company": "INTIGO express",
                "items": [{"name": "Sac", "unit_price": "50"}],
            },
            headers=headers,
        )
        created = r.json()
        oid = created["order"]["id"]
        assert created["order"]["carrier_code"] == "intigo"
        path = {
            "delivered": ["shipped", "delivered"],
            "refused": ["shipped", "refused"],
            "returned": ["shipped", "delivered", "returned"],
        }[status]
        if buyer_confirms:  # only orders the buyer confirmed (OTP account) count
            token = created["whatsapp_message"].rsplit("/o/", 1)[1].split()[0]
            r = await api.post(f"/api/v1/public/orders/{token}/confirm", headers=buyer)
            assert r.status_code == 200, r.text
        else:
            path = ["confirmed", *path]
        for s in path:
            r = await api.post(f"/api/v1/orders/{oid}/status", json={"status": s}, headers=headers)
            assert r.status_code == 200, r.text

    # Order book: 6 buyer-confirmed orders handed to Intigo by one store...
    for status in ["delivered"] * 3 + ["refused", "returned"]:
        await hand_to_intigo(store, status)
    await hand_to_intigo(store, "delivered", buyer_confirms=False)  # not counted
    stats = (await api.post("/api/v1/lookup/carrier", json={"carrier": "intigo"})).json()[
        "delivery_stats"
    ]
    # ...one store alone can't make up a carrier's numbers.
    assert stats["enough_data"] is False

    other, other_id = await signup(OTHER_STORE)
    await verified_stores.add(other_id)
    await hand_to_intigo(other, "delivered")

    body = (await api.post("/api/v1/lookup/carrier", json={"carrier": "intigo"})).json()
    assert body["kind"] == "carrier" and body["display"] == "Intigo"
    assert body["claims_as_delivery"]["reviewed_total"] == 1
    assert body["claims_as_delivery"]["by_type"] == {"cod_not_remitted": 1}
    stats = body["delivery_stats"]
    assert stats["enough_data"] is True and stats["orders"] == 6
    assert (stats["delivered"], stats["refused"], stats["returned"]) == (4, 1, 1)
    assert stats["delivered_rate"] == round(4 / 6, 3)

    r = await api.post("/api/v1/lookup/carrier", json={"carrier": "unknown_co"})
    assert r.status_code == 404


async def test_agent_reports_never_public(api, signup, session, verified_stores):
    buyer, _ = await signup(BUYER)
    ids = await evidence_ids(api, buyer, "call_log", "tracking_screenshot")
    body = report(ids, type_="fake_delivery_attempt", target={"type": "phone", "value": AGENT})
    claim = (await api.post("/api/v1/claims", json=body, headers=buyer)).json()
    await approve(session, claim["id"])

    someone, _ = await signup("22333333")
    seen = (await api.post("/api/v1/lookup/phone", json={"phone": AGENT}, headers=someone)).json()
    assert seen["claims_as_delivery"] is None and seen["delivery_agent_report"] is None

    store, store_id = await signup(OTHER_STORE)
    await verified_stores.add(store_id)
    seen = (await api.post("/api/v1/lookup/phone", json={"phone": AGENT}, headers=store)).json()
    rep = seen["delivery_agent_report"]
    assert rep["reported"] is True and rep["items"][0]["type"] == "fake_delivery_attempt"

    agent, _ = await signup(AGENT)  # the agent sees it and can answer
    seen = (await api.post("/api/v1/lookup/phone", json={"phone": AGENT}, headers=agent)).json()
    assert seen["is_self"] and seen["claims_as_delivery"]["reviewed_total"] == 1
    against = (await api.get("/api/v1/me/claims-against", headers=agent)).json()
    assert [c["id"] for c in against] == [claim["id"]]


# ---------- interlinks ----------


async def test_buyer_blamed_for_refusal_links_report_against_agent(
    api, signup, session, verified_stores
):
    store, store_id = await signup(STORE)
    await verified_stores.add(store_id)
    ids = await evidence_ids(api, store, "chat_screenshot", "delivery_slip")
    refused = (
        await api.post(
            "/api/v1/claims",
            json={
                "title": "Colis refusé",
                "type": "refused_on_delivery",
                "direction": "seller_to_buyer",
                "target": {"type": "phone", "value": BUYER},
                "incident_date": TODAY,
                "text": "Commande confirmée puis refusée.",
                "evidence_ids": ids,
            },
            headers=store,
        )
    ).json()
    await approve(session, refused["id"])

    buyer, _ = await signup(BUYER)
    ids = await evidence_ids(api, buyer, "call_log", "tracking_screenshot")
    body = report(
        ids,
        type_="fake_delivery_attempt",
        target={"type": "phone", "value": AGENT},
        related_claim_id=refused["id"],
        text="Aucun appel du livreur ce jour-là (journal d'appels).",
    )
    r = await api.post("/api/v1/claims", json=body, headers=buyer)
    assert r.status_code == 201, r.text
    linked_id = r.json()["id"]

    mod, _ = await role(signup, session, MOD, "moderator")
    case = (await api.get(f"/api/v1/moderation/claims/{refused['id']}", headers=mod)).json()
    assert [c["id"] for c in case["linked_claims"]] == [linked_id]

    stranger, _ = await signup("22333333")
    ids = await evidence_ids(api, stranger, "call_log", "tracking_screenshot")
    body = report(
        ids,
        type_="fake_delivery_attempt",
        target={"type": "phone", "value": AGENT},
        related_claim_id=refused["id"],
    )
    r = await api.post("/api/v1/claims", json=body, headers=stranger)
    assert r.json()["error"]["code"] == "invalid_related"


async def test_company_representative_answers_and_settles(api, signup, session, verified_stores):
    store, store_id = await signup(STORE)
    await verified_stores.add(store_id)
    ids = await evidence_ids(api, store, "remittance_statement", "tracking_screenshot")
    claim = (
        await api.post(
            "/api/v1/claims",
            json=report(ids, type_="cod_not_remitted", as_store=True, amount="240.000"),
            headers=store,
        )
    ).json()
    await approve(session, claim["id"])

    admin, _ = await role(signup, session, ADMIN, "admin")
    await signup(REP)
    r = await api.post(
        "/api/v1/admin/carriers/intigo/representatives", json={"phone": REP}, headers=admin
    )
    assert r.status_code == 201
    rep, _ = await signup(REP)
    seen = (await api.get(f"/api/v1/claims/{claim['id']}", headers=rep)).json()
    assert seen["viewer_role"] == "respondent"

    proof = await evidence_ids(api, rep, "remittance_statement")
    r = await api.post(
        f"/api/v1/claims/{claim['id']}/entries",
        json={
            "entry_type": "response",
            "text": "Virement effectué le 12/09.",
            "evidence_ids": proof,
        },
        headers=rep,
    )
    assert r.status_code == 201
    proposal = (
        await api.post(
            f"/api/v1/claims/{claim['id']}/resolutions",
            json={"outcome": "cash_remitted"},
            headers=rep,
        )
    ).json()
    r = await api.post(
        f"/api/v1/claims/{claim['id']}/resolutions/{proposal['id']}/accept", headers=store
    )
    assert (r.json()["status"], r.json()["outcome"]) == ("resolved_by_agreement", "cash_remitted")


async def test_delivery_report_draft_from_order(api, signup, verified_stores):
    store, store_id = await signup(STORE)
    await verified_stores.add(store_id)
    order = (
        await api.post(
            "/api/v1/orders",
            json={
                "buyer_phone": BUYER,
                "carrier_code": "first_delivery",
                "tracking_number": "FD-1",
                "items": [{"name": "Robe", "unit_price": "80"}],
            },
            headers=store,
        )
    ).json()["order"]
    for s in ("confirmed", "shipped", "delivered"):
        await api.post(f"/api/v1/orders/{order['id']}/status", json={"status": s}, headers=store)
    draft = (
        await api.get(f"/api/v1/orders/{order['id']}/delivery-report-draft", headers=store)
    ).json()
    assert (draft["type"], draft["carrier_code"], draft["as_store"]) == (
        "cod_not_remitted",
        "first_delivery",
        True,
    )
    ids = await evidence_ids(api, store, "remittance_statement", "tracking_screenshot")
    body = {
        k: draft[k]
        for k in (
            "title",
            "type",
            "direction",
            "as_store",
            "carrier_code",
            "target",
            "incident_date",
            "amount",
            "order_id",
            "text",
        )
    }
    r = await api.post("/api/v1/claims", json={**body, "evidence_ids": ids}, headers=store)
    assert r.status_code == 201, r.text


async def test_representatives_find_and_hear_about_company_claims(
    api, signup, session, verified_stores, sms
):
    store, store_id = await signup(STORE)
    await verified_stores.add(store_id)
    ids = await evidence_ids(api, store, "remittance_statement", "tracking_screenshot")
    claim = (
        await api.post(
            "/api/v1/claims",
            json=report(ids, type_="cod_not_remitted", as_store=True, amount="240.000"),
            headers=store,
        )
    ).json()
    await approve(session, claim["id"])

    admin, _ = await role(signup, session, ADMIN, "admin")
    reps = []
    for phone in (REP, "22777665"):
        await signup(phone)
        r = await api.post(
            "/api/v1/admin/carriers/intigo/representatives", json={"phone": phone}, headers=admin
        )
        assert r.status_code == 201
        reps.append((await signup(phone))[0])
    rep_a, rep_b = reps

    # Self-check lists the company's claims; /me says which company they answer for.
    against = (await api.get("/api/v1/me/claims-against", headers=rep_a)).json()
    assert [c["id"] for c in against] == [claim["id"]]
    me = (await api.get("/api/v1/me", headers=rep_a)).json()
    assert me["represented_carriers"] == ["intigo"] and me["verified_store"] is False

    # The approval message reaches every representative.
    sms.sent.clear()
    channel = await notify_claim_approved(
        session, Notifier(sms, None), get_crypto(), uuid.UUID(claim["id"])
    )
    assert channel == "sms"
    assert sorted(p for p, _ in sms.sent) == ["+21622777665", "+21622777666"]

    # Two representatives are one side: B can't accept A's proposal.
    proposal = (
        await api.post(
            f"/api/v1/claims/{claim['id']}/resolutions",
            json={"outcome": "cash_remitted"},
            headers=rep_a,
        )
    ).json()
    r = await api.post(
        f"/api/v1/claims/{claim['id']}/resolutions/{proposal['id']}/accept", headers=rep_b
    )
    assert r.status_code == 403 and r.json()["error"]["code"] == "own_proposal"
    # B may replace their side's proposal; only the store can accept.
    r = await api.post(
        f"/api/v1/claims/{claim['id']}/resolutions",
        json={"outcome": "cash_remitted", "note": "Transfer 12/09"},
        headers=rep_b,
    )
    assert r.status_code == 201
    seen = (await api.get(f"/api/v1/claims/{claim['id']}", headers=store)).json()
    assert seen["open_resolution"]["can_answer"] is True
    r = await api.post(
        f"/api/v1/claims/{claim['id']}/resolutions/{r.json()['id']}/accept", headers=store
    )
    assert r.json()["status"] == "resolved_by_agreement"


async def test_agent_claims_stay_hidden_from_company_representatives(api, signup, session):
    buyer, _ = await signup(BUYER)
    ids = await evidence_ids(api, buyer, "call_log", "tracking_screenshot")
    body = report(ids, type_="fake_delivery_attempt", target={"type": "phone", "value": AGENT})
    claim = (await api.post("/api/v1/claims", json=body, headers=buyer)).json()
    await approve(session, claim["id"])
    admin, _ = await role(signup, session, ADMIN, "admin")
    await signup(REP)
    await api.post(
        "/api/v1/admin/carriers/intigo/representatives", json={"phone": REP}, headers=admin
    )
    rep, _ = await signup(REP)
    assert (await api.get("/api/v1/me/claims-against", headers=rep)).json() == []
    assert (await api.get(f"/api/v1/claims/{claim['id']}", headers=rep)).status_code == 404
