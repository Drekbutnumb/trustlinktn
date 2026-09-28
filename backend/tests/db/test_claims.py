import os
from datetime import UTC, date, datetime, timedelta

import httpx
import pytest
from sqlalchemy import func, select, text, update
from sqlalchemy.exc import DBAPIError

from app.models.claims import Claim, ClaimEntry, Evidence
from app.models.system import OutboxJob
from app.models.users import User

BUYER = "22111111"
SELLER_PHONE = "98765432"
STORE = "https://www.facebook.com/fake.store.tn"
TODAY = date.today().isoformat()


def jpeg(content: bytes | None = None) -> bytes:
    return b"\xff\xd8\xff\xe0" + (content or os.urandom(64))


async def upload(api, headers, kind="chat_screenshot", data=None, mime="image/jpeg"):
    data = data if data is not None else jpeg()
    r = await api.post(
        "/api/v1/evidence/uploads",
        json={"kind": kind, "mime": mime, "size_bytes": len(data)},
        headers=headers,
    )
    assert r.status_code == 200, r.text
    ticket = r.json()
    async with httpx.AsyncClient() as raw:
        put = await raw.put(ticket["upload_url"], content=data, headers=ticket["headers"])
        assert put.status_code == 200, put.text
    return await api.post(f"/api/v1/evidence/{ticket['evidence']['id']}/complete", headers=headers)


async def evidence_ids(api, headers, *kinds):
    ids = []
    for kind in kinds:
        r = await upload(api, headers, kind)
        assert r.status_code == 200, r.text
        ids.append(r.json()["id"])
    return ids


DIFFERENT_PRODUCT = ("listing_screenshot", "item_photo", "chat_screenshot")


def claim_body(ids, target=None, **extra):
    return {
        "title": "Bag not as shown",
        "type": "different_product",
        "target": target or {"type": "profile", "value": STORE},
        "incident_date": TODAY,
        "amount": "89.500",
        "text": "Ordered a leather bag from the photos, received a cheap plastic one.",
        "evidence_ids": ids,
        **extra,
    }


# ---------- evidence ----------


async def test_upload_verified_and_fingerprinted(api, signup, session):
    headers, _ = await signup(BUYER)
    r = await upload(api, headers)
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "uploaded" and body["reused_elsewhere"] is False
    ev = await session.get(Evidence, body["id"])
    assert ev.sha256 is not None and len(ev.sha256) == 32


@pytest.mark.parametrize(
    ("payload", "code"),
    [
        (
            {"kind": "chat_screenshot", "mime": "application/zip", "size_bytes": 10},
            "invalid_file_type",
        ),
        (
            {"kind": "chat_screenshot", "mime": "image/jpeg", "size_bytes": 50 * 1024**2},
            "file_too_large",
        ),
        ({"kind": "selfie", "mime": "image/jpeg", "size_bytes": 10}, "invalid_kind"),
    ],
)
async def test_upload_rejected_upfront(api, signup, payload, code):
    headers, _ = await signup(BUYER)
    r = await api.post("/api/v1/evidence/uploads", json=payload, headers=headers)
    assert r.status_code == 422
    assert r.json()["error"]["code"] == code


async def test_complete_without_upload(api, signup):
    headers, _ = await signup(BUYER)
    r = await api.post(
        "/api/v1/evidence/uploads",
        json={"kind": "chat_screenshot", "mime": "image/jpeg", "size_bytes": 10},
        headers=headers,
    )
    r = await api.post(f"/api/v1/evidence/{r.json()['evidence']['id']}/complete", headers=headers)
    assert r.json()["error"]["code"] == "upload_missing"


async def test_fake_file_type_rejected(api, signup):
    headers, _ = await signup(BUYER)
    r = await upload(api, headers, data=b"MZ\x90\x00" + os.urandom(60), mime="image/png")
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "invalid_file_type"


async def test_same_file_from_another_user_is_flagged(api, signup):
    data = jpeg(b"same screenshot bytes" * 4)
    h1, _ = await signup(BUYER)
    h2, _ = await signup("22222222")
    assert (await upload(api, h1, data=data)).json()["reused_elsewhere"] is False
    assert (await upload(api, h2, data=data)).json()["reused_elsewhere"] is True


async def test_other_users_evidence_is_hidden(api, signup):
    h1, _ = await signup(BUYER)
    h2, _ = await signup("22222222")
    ev_id = (await upload(api, h1)).json()["id"]
    r = await api.post(f"/api/v1/evidence/{ev_id}/complete", headers=h2)
    assert r.status_code == 404


# ---------- filing ----------


async def test_file_claim(api, signup, session):
    headers, _ = await signup(BUYER)
    ids = await evidence_ids(api, headers, *DIFFERENT_PRODUCT)
    r = await api.post("/api/v1/claims", json=claim_body(ids), headers=headers)
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["status"] == "submitted"
    assert body["direction"] == "buyer_to_seller"
    assert body["platform"] == "facebook"  # taken from the store link
    assert body["visibility"] == "private"  # new account: not established yet
    assert body["viewer_role"] == "claimant"
    [entry] = body["entries"]
    assert entry["entry_type"] == "opening" and len(entry["evidence"]) == 3
    jobs = await session.scalar(select(func.count()).where(OutboxJob.job_type == "claim.submitted"))
    assert jobs == 1


async def test_missing_required_evidence(api, signup):
    headers, _ = await signup(BUYER)
    ids = await evidence_ids(api, headers, "listing_screenshot", "chat_screenshot")
    r = await api.post("/api/v1/claims", json=claim_body(ids), headers=headers)
    assert r.status_code == 422
    err = r.json()["error"]
    assert err["code"] == "missing_evidence"
    assert "item_photo or unboxing_video" in err["message"]


async def test_cannot_use_someone_elses_or_used_evidence(api, signup):
    h1, _ = await signup(BUYER)
    h2, _ = await signup("22222222")
    ids = await evidence_ids(api, h1, *DIFFERENT_PRODUCT)
    r = await api.post("/api/v1/claims", json=claim_body(ids), headers=h2)
    assert r.json()["error"]["code"] == "evidence_invalid"

    assert (await api.post("/api/v1/claims", json=claim_body(ids), headers=h1)).status_code == 201
    other = {"type": "phone", "value": SELLER_PHONE}
    r = await api.post("/api/v1/claims", json=claim_body(ids, target=other), headers=h1)
    assert r.json()["error"]["code"] == "evidence_invalid"


async def test_no_claim_against_yourself(api, signup):
    headers, _ = await signup(BUYER)
    ids = await evidence_ids(api, headers, *DIFFERENT_PRODUCT)
    target = {"type": "phone", "value": "+216 22 111 111"}
    r = await api.post("/api/v1/claims", json=claim_body(ids, target=target), headers=headers)
    assert r.json()["error"]["code"] == "self_claim"


async def test_one_active_claim_per_target_cluster(api, signup):
    headers, _ = await signup(BUYER)
    ids = await evidence_ids(api, headers, *DIFFERENT_PRODUCT)
    target = {"type": "phone", "value": SELLER_PHONE}
    r = await api.post("/api/v1/claims", json=claim_body(ids, target=target), headers=headers)
    assert r.status_code == 201
    ids = await evidence_ids(api, headers, *DIFFERENT_PRODUCT)
    same = {"type": "phone", "value": "+21698765432"}
    r = await api.post("/api/v1/claims", json=claim_body(ids, target=same), headers=headers)
    assert r.status_code == 409
    assert r.json()["error"]["code"] == "duplicate_claim"


async def test_established_reporter_goes_pending_public(api, signup, session):
    headers, user_id = await signup(BUYER)
    await session.execute(
        update(User)
        .where(User.id == user_id)
        .values(created_at=datetime.now(UTC) - timedelta(days=30))
    )
    await session.commit()
    ids = await evidence_ids(api, headers, *DIFFERENT_PRODUCT)
    r = await api.post("/api/v1/claims", json=claim_body(ids), headers=headers)
    assert r.json()["visibility"] == "pending_public"


async def test_free_form_claim_without_type(api, signup):
    headers, _ = await signup(BUYER)
    ids = await evidence_ids(api, headers, "chat_screenshot")
    body = claim_body(ids, type=None, title="Seller disappeared after I sent the deposit")
    r = await api.post("/api/v1/claims", json=body, headers=headers)
    assert r.status_code == 201, r.text
    assert r.json()["type"] is None and r.json()["classified_by"] is None
    assert r.json()["title"] == "Seller disappeared after I sent the deposit"


async def test_free_form_claim_still_needs_evidence(api, signup):
    headers, _ = await signup(BUYER)
    r = await api.post("/api/v1/claims", json=claim_body([], type=None), headers=headers)
    assert r.status_code == 422


async def test_picked_type_must_fit_direction(api, signup):
    headers, _ = await signup(BUYER)
    ids = await evidence_ids(api, headers, "chat_screenshot", "delivery_slip")
    body = claim_body(ids, type="refused_on_delivery")  # a seller-side type, filed as buyer
    r = await api.post("/api/v1/claims", json=body, headers=headers)
    assert r.json()["error"]["code"] == "invalid_direction"


async def test_only_stores_can_report_buyers(api, signup, verified_stores):
    headers, user_id = await signup(SELLER_PHONE)
    ids = await evidence_ids(api, headers, "chat_screenshot", "delivery_slip")
    body = claim_body(
        ids,
        type="refused_on_delivery",
        direction="seller_to_buyer",
        target={"type": "phone", "value": BUYER},
    )
    r = await api.post("/api/v1/claims", json=body, headers=headers)
    assert r.status_code == 403
    assert r.json()["error"]["code"] == "store_required"

    await verified_stores.add(user_id)
    r = await api.post("/api/v1/claims", json=body, headers=headers)
    assert r.status_code == 201, r.text
    assert r.json()["direction"] == "seller_to_buyer"


async def test_future_date_rejected(api, signup):
    headers, _ = await signup(BUYER)
    ids = await evidence_ids(api, headers, *DIFFERENT_PRODUCT)
    future = (date.today() + timedelta(days=3)).isoformat()
    r = await api.post(
        "/api/v1/claims", json=claim_body(ids, incident_date=future), headers=headers
    )
    assert r.json()["error"]["code"] == "invalid_date"


# ---------- reading ----------


async def test_read_access_and_self_check(api, signup):
    buyer, _ = await signup(BUYER)
    ids = await evidence_ids(api, buyer, *DIFFERENT_PRODUCT)
    target = {"type": "phone", "value": SELLER_PHONE}
    claim_id = (
        await api.post("/api/v1/claims", json=claim_body(ids, target=target), headers=buyer)
    ).json()["id"]

    stranger, _ = await signup("55123456")
    assert (await api.get(f"/api/v1/claims/{claim_id}", headers=stranger)).status_code == 404

    seller, _ = await signup(SELLER_PHONE)
    r = await api.get(f"/api/v1/claims/{claim_id}", headers=seller)
    assert r.status_code == 200
    assert r.json()["viewer_role"] == "respondent"
    assert r.json()["entries"] == []  # content hidden until moderation

    against = (await api.get("/api/v1/me/claims-against", headers=seller)).json()
    assert [c["id"] for c in against] == [claim_id]
    assert (await api.get("/api/v1/me/claims-against", headers=buyer)).json() == []
    mine = (await api.get("/api/v1/me/claims", headers=buyer)).json()
    assert [c["id"] for c in mine] == [claim_id]


# ---------- DB-level rules ----------


@pytest.fixture
async def filed(api, signup, session):
    headers, _ = await signup(BUYER)
    ids = await evidence_ids(api, headers, *DIFFERENT_PRODUCT)
    claim_id = (await api.post("/api/v1/claims", json=claim_body(ids), headers=headers)).json()[
        "id"
    ]
    entry = await session.scalar(select(ClaimEntry).where(ClaimEntry.claim_id == claim_id))
    return claim_id, entry.id


async def expect_db_error(session, sql, params):
    with pytest.raises(DBAPIError):
        await session.execute(text(sql), params)
        await session.commit()
    await session.rollback()


async def test_claims_cannot_be_deleted(session, filed):
    claim_id, _ = filed
    await expect_db_error(session, "DELETE FROM claims WHERE id = :id", {"id": claim_id})


async def test_claim_core_fields_frozen_but_type_and_status_can_change(session, filed):
    claim_id, _ = filed
    await expect_db_error(
        session,
        "UPDATE claims SET direction = 'seller_to_buyer' WHERE id = :id",
        {"id": claim_id},
    )
    await session.execute(
        text(
            "UPDATE claims SET status = 'awaiting_response', claim_type_code = 'wrong_variant', "
            "classified_by = 'moderator' WHERE id = :id"
        ),
        {"id": claim_id},
    )
    await session.commit()
    claim = await session.get(Claim, claim_id)
    await session.refresh(claim)
    assert (claim.status, claim.claim_type_code) == ("awaiting_response", "wrong_variant")


async def test_entries_are_immutable(session, filed):
    _, entry_id = filed
    await expect_db_error(
        session, "UPDATE claim_entries SET text = 'edited' WHERE id = :id", {"id": entry_id}
    )
    await expect_db_error(session, "DELETE FROM claim_entries WHERE id = :id", {"id": entry_id})
    # Moderation may hide an entry.
    await session.execute(
        text("UPDATE claim_entries SET status = 'hidden_by_moderation' WHERE id = :id"),
        {"id": entry_id},
    )
    await session.commit()


async def test_attached_evidence_cannot_move_or_change(session, filed):
    _, entry_id = filed
    ev_id = await session.scalar(select(Evidence.id).where(Evidence.entry_id == entry_id))
    await expect_db_error(
        session, "UPDATE evidence SET entry_id = NULL WHERE id = :id", {"id": ev_id}
    )
    await expect_db_error(
        session, "UPDATE evidence SET sha256 = '\\x00' WHERE id = :id", {"id": ev_id}
    )
    await expect_db_error(session, "DELETE FROM evidence WHERE id = :id", {"id": ev_id})


async def test_entry_without_evidence_fails_at_commit(session, filed):
    claim_id, _ = filed
    author = await session.scalar(select(Claim.claimant_user_id).where(Claim.id == claim_id))
    await expect_db_error(
        session,
        "INSERT INTO claim_entries (claim_id, author_user_id, role, entry_type, round, text) "
        "VALUES (:c, :a, 'claimant', 'correction', 1, 'no evidence here')",
        {"c": claim_id, "a": author},
    )
