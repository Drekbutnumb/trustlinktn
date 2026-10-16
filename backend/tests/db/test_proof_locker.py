"""The proof locker "Mes preuves" (services/proofs/locker.py, keep.py): purchases of an order or
outside the platform, files kept before any problem and attached to a claim in one tap (the same
evidence, no re-upload), the Vérifier proof of purchase shown in the locker, privacy."""

import pytest
from sqlalchemy import select

from app.models.claims import Evidence
from app.models.proofs import ProofFile, ProofPurchase
from app.models.system import Setting
from tests.db.test_claims import claim_body, upload
from tests.db.test_commerce import SCORES, new_order
from tests.images import make_image

OWNER, BUYER, STRANGER = "98765432", "22111111", "22333444"
OUTSIDE = "https://www.instagram.com/robes.lina.tn/"


@pytest.fixture
async def shop(api, signup, verified_stores):
    owner, owner_id = await signup(OWNER)
    store = await verified_stores.add(owner_id)
    return owner, store


async def kept_upload(api, headers, kind="chat_screenshot", seed=1) -> str:
    r = await upload(api, headers, kind=kind, data=make_image(seed=seed))
    assert r.status_code == 200, r.text
    return r.json()["id"]


async def keep_outside(api, headers, **body):
    r = await api.post(
        "/api/v1/me/proofs",
        json={"store_url": OUTSIDE, "label": "Robe noire, taille M", **body},
        headers=headers,
    )
    assert r.status_code == 201, r.text
    return r.json()


async def test_a_purchase_outside_keeps_its_proofs_privately(api, signup):
    buyer, _ = await signup(BUYER)
    chat = await kept_upload(api, buyer, "chat_screenshot", 1)
    paid = await kept_upload(api, buyer, "payment_receipt", 2)
    p = await keep_outside(
        api, buyer, purchased_on="2026-10-01", note="  Payée par D17 ", evidence_ids=[chat, paid]
    )
    assert p["side"] == "buyer" and p["order"] is None
    assert p["store"]["profile_id"] is None and p["store"]["url"] == OUTSIDE
    assert (p["purchased_on"], p["label"], p["note"]) == (
        "2026-10-01",
        "Robe noire, taille M",
        "Payée par D17",
    )
    assert [f["evidence"]["id"] for f in p["files"]] == [chat, paid]
    assert all(f["usable"] and f["view_url"] and not f["captured_in_app"] for f in p["files"])

    page = (await api.get("/api/v1/me/proofs", headers=buyer)).json()
    assert [x["id"] for x in page["items"]] == [p["id"]] and page["next_cursor"] is None
    picker = (await api.get("/api/v1/me/proofs/files", headers=buyer)).json()
    assert {f["evidence"]["id"] for f in picker} == {chat, paid}
    assert picker[0]["purchase"]["id"] == p["id"]
    kinds = await api.get(
        "/api/v1/me/proofs/files", params={"kinds": "payment_receipt"}, headers=buyer
    )
    assert [f["evidence"]["id"] for f in kinds.json()] == [paid]

    # nobody else reads it, or adds to it
    other, _ = await signup(STRANGER)
    assert (await api.get(f"/api/v1/me/proofs/{p['id']}", headers=other)).status_code == 404
    assert (await api.get("/api/v1/me/proofs", headers=other)).json()["items"] == []
    mine = await kept_upload(api, other, "chat_screenshot", 3)
    r = await api.post(
        f"/api/v1/me/proofs/{p['id']}/files", json={"evidence_ids": [mine]}, headers=other
    )
    assert r.status_code == 404
    # ...and her files can't be kept by another account
    r = await api.post(
        "/api/v1/me/proofs", json={"label": "x", "evidence_ids": [chat]}, headers=other
    )
    assert r.json()["error"]["code"] == "evidence_invalid"


async def test_an_order_has_one_purchase(api, shop, signup):
    owner, store = shop
    order = (await new_order(api, owner))["order"]
    buyer, _ = await signup(BUYER)  # the order's number: an order-book order of hers
    first = await api.post("/api/v1/me/proofs", json={"order_id": order["id"]}, headers=buyer)
    assert first.status_code == 201, first.text
    p = first.json()
    assert p["order"] == {
        "id": order["id"],
        "reference": order["reference"],
        "source": "book",
        "status": "pending_confirmation",
    }
    assert p["store"]["profile_id"] == str(store.id)
    again = await api.post(
        "/api/v1/me/proofs",
        json={"order_id": order["id"], "note": "Confirmée sur WhatsApp"},
        headers=buyer,
    )
    assert again.json()["id"] == p["id"] and again.json()["note"] == "Confirmée sur WhatsApp"

    r = await api.patch(f"/api/v1/me/proofs/{p['id']}", json={"store_url": OUTSIDE}, headers=buyer)
    assert r.json()["error"]["code"] == "fixed_by_order"
    r = await api.patch(f"/api/v1/me/proofs/{p['id']}", json={"label": "Baskets"}, headers=buyer)
    assert r.json()["label"] == "Baskets" and r.json()["note"] == "Confirmée sur WhatsApp"

    byorder = await api.get(f"/api/v1/me/proofs/orders/{order['id']}", headers=buyer)
    assert byorder.json()["purchase"]["id"] == p["id"]
    # the store keeps its own side apart (nothing yet), and a stranger has no such order
    store_side = await api.get(
        f"/api/v1/me/proofs/orders/{order['id']}", params={"side": "store"}, headers=owner
    )
    assert store_side.json() == {"side": "store", "purchase": None}
    other, _ = await signup(STRANGER)
    r = await api.post("/api/v1/me/proofs", json={"order_id": order["id"]}, headers=other)
    assert r.json()["error"]["code"] == "order_not_found"
    r = await api.post(
        "/api/v1/me/proofs", json={"order_id": order["id"], "side": "store"}, headers=buyer
    )
    assert r.json()["error"]["code"] == "no_store"


async def test_what_a_purchase_refuses(api, signup, session):
    buyer, _ = await signup(BUYER)

    async def code(body) -> str:
        return (await api.post("/api/v1/me/proofs", json=body, headers=buyer)).json()["error"][
            "code"
        ]

    assert await code({"note": "rien d'autre"}) == "store_or_label_required"
    assert await code({"store_url": "https://example.com/shop"}) == "not_a_store"
    assert await code({"label": "x", "purchased_on": "2999-01-01"}) == "invalid_date"
    assert await code({"label": "x", "side": "store"}) == "order_required"
    promo = await kept_upload(api, buyer, "promo_screenshot", 4)
    assert await code({"label": "x", "evidence_ids": [promo]}) == "kind_not_kept"

    p = await keep_outside(api, buyer)
    r = await api.patch(
        f"/api/v1/me/proofs/{p['id']}", json={"store_url": None, "label": None}, headers=buyer
    )
    assert r.json()["error"]["code"] == "store_or_label_required"

    session.add(Setting(key="proof_files_per_purchase", value=1))
    await session.commit()
    one, two = [await kept_upload(api, buyer, seed=s) for s in (5, 6)]
    ok = await api.post(
        f"/api/v1/me/proofs/{p['id']}/files", json={"evidence_ids": [one]}, headers=buyer
    )
    assert ok.status_code == 200 and ok.json()["files_max"] == 1
    full = await api.post(
        f"/api/v1/me/proofs/{p['id']}/files", json={"evidence_ids": [two]}, headers=buyer
    )
    assert (full.status_code, full.json()["error"]["code"]) == (409, "proof_files_full")


async def test_kept_files_go_into_a_claim_in_one_tap(api, signup):
    buyer, _ = await signup(BUYER)
    ids = [
        await kept_upload(api, buyer, kind, seed)
        for seed, kind in enumerate(("listing_screenshot", "item_photo", "chat_screenshot"), 10)
    ]
    p = await keep_outside(api, buyer, evidence_ids=ids)
    picked = [
        f["evidence"]["id"]
        for f in (await api.get("/api/v1/me/proofs/files", headers=buyer)).json()
    ]
    r = await api.post("/api/v1/claims", json=claim_body(picked), headers=buyer)
    assert r.status_code == 201, r.text
    claim = r.json()
    # the same files, not copies
    assert {e["id"] for e in claim["entries"][0]["evidence"]} == set(ids)

    assert (await api.get("/api/v1/me/proofs/files", headers=buyer)).json() == []
    every = (
        await api.get("/api/v1/me/proofs/files", params={"usable": False}, headers=buyer)
    ).json()
    assert len(every) == 3
    files = (await api.get(f"/api/v1/me/proofs/{p['id']}", headers=buyer)).json()["files"]
    assert all(not f["usable"] and f["in_claim"]["claim_id"] == claim["id"] for f in files)


async def test_a_verifier_proof_of_purchase_shows_in_the_locker(api, shop, signup, session):
    _, store = shop
    buyer, _ = await signup(BUYER)
    receipt = await kept_upload(api, buyer, "purchase_receipt", 20)
    r = await api.post(
        "/api/v1/ratings",
        json={"store_url": store.url, "evidence_id": receipt, **SCORES},
        headers=buyer,
    )
    assert r.status_code == 201, r.text
    [p] = (await api.get("/api/v1/me/proofs", headers=buyer)).json()["items"]
    assert p["store"]["profile_id"] == str(store.id) and p["order"] is None
    [f] = p["files"]
    assert f["evidence"]["id"] == receipt and f["rating"] == {
        "id": r.json()["id"],
        "status": "pending",
    }

    # a receipt kept first, then sent from Vérifier: the same row gets the rating, no new purchase
    kept = await kept_upload(api, buyer, "delivery_slip", 21)
    q = await keep_outside(api, buyer, evidence_ids=[kept])
    r = await api.post(
        "/api/v1/ratings",
        json={"store_url": store.url, "evidence_id": kept, **SCORES},
        headers=buyer,
    )
    assert r.status_code == 201, r.text
    files = (await api.get(f"/api/v1/me/proofs/{q['id']}", headers=buyer)).json()["files"]
    assert files[0]["rating"]["id"] == r.json()["id"]
    assert len(list(await session.scalars(select(ProofPurchase.id)))) == 2


async def test_taking_out_of_the_locker_keeps_the_evidence(api, signup, session):
    buyer, _ = await signup(BUYER)
    a, b = await kept_upload(api, buyer, seed=30), await kept_upload(api, buyer, seed=31)
    p = await keep_outside(api, buyer, evidence_ids=[a, b])
    file_a = p["files"][0]["id"]
    r = await api.delete(f"/api/v1/me/proofs/{p['id']}/files/{file_a}", headers=buyer)
    assert [f["evidence"]["id"] for f in r.json()["files"]] == [b]
    assert (
        await api.delete(f"/api/v1/me/proofs/{p['id']}/files/{file_a}", headers=buyer)
    ).status_code == 404

    # a file kept elsewhere moves (one live place per file)
    q = await keep_outside(api, buyer, label="Sac", evidence_ids=[b])
    assert [f["evidence"]["id"] for f in q["files"]] == [b]
    assert (await api.get(f"/api/v1/me/proofs/{p['id']}", headers=buyer)).json()["files"] == []

    assert (await api.delete(f"/api/v1/me/proofs/{q['id']}", headers=buyer)).status_code == 204
    assert (await api.get(f"/api/v1/me/proofs/{q['id']}", headers=buyer)).status_code == 404
    assert len((await api.get("/api/v1/me/proofs", headers=buyer)).json()["items"]) == 1
    # history over overwrite: the rows stay, marked removed; the evidence is untouched
    rows = list(await session.scalars(select(ProofFile).where(ProofFile.removed_at.is_not(None))))
    assert len(rows) == 3
    assert (await session.get(Evidence, b)).status == "uploaded"


async def test_the_reference_comes_from_settings(api, signup):
    buyer, _ = await signup(BUYER)
    ref = (await api.get("/api/v1/proofs/reference", headers=buyer)).json()
    assert "chat_screenshot" in ref["kinds"] and "payment_receipt" in ref["kinds"]
    assert ref["recording_kinds"]["unboxing"] == {"kind": "unboxing_video", "side": "buyer"}
    assert ref["recording_kinds"]["packing"] == {"kind": "packing_video", "side": "store"}
    assert ref["video_max_seconds"] == 120 and "video/webm" in ref["recording_mimes"]
    assert (await api.get("/api/v1/proofs/reference")).status_code == 401
