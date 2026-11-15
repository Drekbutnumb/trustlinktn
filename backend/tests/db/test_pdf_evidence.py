import uuid

import pytest
from sqlalchemy import select

from app.core.crypto import get_crypto
from app.demo import art
from app.demo.ai_evidence import pdf_receipt
from app.models.claims import Claim, Evidence
from app.models.system import AuditLog
from app.services.ai.checks import run_checks
from app.services.evidence_processing import process_evidence
from tests.db.test_ai_fasttrack import BUYER, MOD, SELLER, SELLER_WRITTEN, established, s3
from tests.db.test_claims import claim_body, upload
from tests.db.test_moderation import staff
from tests.db.test_public_disputes import approve

__all__ = ["s3"]

AMOUNT = "230.000"


async def _claim(api, signup, session, s3, bucket):
    headers, buyer_id = await signup(BUYER)
    seller, _ = await signup(SELLER)
    await established(session, buyer_id)
    chat = art.chat_screenshot(SELLER_WRITTEN, [("them", "Virement de 230 DT svp")])
    receipt = pdf_receipt("Banque Demo", AMOUNT, "VIR-2026-1", "Shop", "13/10/2026")
    ids = []
    for kind, data, mime in (
        ("chat_screenshot", chat, "image/jpeg"),
        ("payment_receipt", receipt, "application/pdf"),
    ):
        r = await upload(api, headers, kind, data=data, mime=mime)
        assert r.status_code == 200, r.text
        ids.append(r.json()["id"])
    for ev_id in ids:
        assert await process_evidence(session, s3, bucket, uuid.UUID(ev_id)) == "done"
    await session.commit()
    body = claim_body(
        ids, target={"type": "phone", "value": SELLER}, type="paid_not_received", amount=AMOUNT
    )
    r = await api.post("/api/v1/claims", json=body, headers=headers)
    assert r.status_code == 201, r.text
    return headers, seller, r.json()["id"], ids[1]


async def _view(api, headers, ev_id, **query):
    return await api.get(f"/api/v1/evidence/{ev_id}/view", params=query, headers=headers)


@pytest.mark.ml
async def test_a_pdf_is_read_from_its_rendered_pages(api, signup, session, s3, test_bucket):
    headers, _, claim_id, pdf_id = await _claim(api, signup, session, s3, test_bucket)
    ev = await session.get(Evidence, uuid.UUID(pdf_id), populate_existing=True)
    facts = ev.extracted_fields["pdf"]
    assert facts["pages"] == 2 and [p["index"] for p in facts["rendered"]] == [0, 1]
    for page in facts["rendered"]:
        s3.head_object(Bucket=test_bucket, Key=page["key"])
    words = ev.extracted_fields["ocr"]["words"]
    assert words[0]["id"].startswith("p0w") and {w["page"] for w in words} == {0, 1}
    assert "230.000 DT" in ev.ocr_text

    claim = await session.get(Claim, uuid.UUID(claim_id))
    result = await run_checks(session, claim, get_crypto())
    amount = result.get("amount_in_evidence")
    assert amount.passed is True and pdf_id in amount.evidence_ids
    assert all(w.startswith("p0w") for w in amount.data["cited"][pdf_id]["words"])

    mine = (await api.get(f"/api/v1/claims/{claim_id}", headers=headers)).json()
    shown = next(e for e in mine["entries"][0]["evidence"] if e["id"] == pdf_id)
    assert (shown["pages"], shown["pages_total"]) == (2, 2)


@pytest.mark.ml
async def test_only_staff_and_the_uploader_open_the_pdf_file(api, signup, session, s3, test_bucket):
    buyer, seller, claim_id, pdf_id = await _claim(api, signup, session, s3, test_bucket)
    mod, _ = await staff(signup, session, MOD)
    assert (await _view(api, seller, pdf_id, variant="page", page=0)).status_code == 404
    await approve(api, mod, claim_id)

    page = await _view(api, seller, pdf_id, variant="page", page=1)
    assert page.status_code == 200 and "pdf-pages" in page.json()["url"]
    raw = await _view(api, seller, pdf_id)
    assert raw.status_code == 403 and raw.json()["error"]["code"] == "pdf_pages_only"
    raw = await _view(api, seller, pdf_id, variant="redacted")
    assert raw.json()["error"]["code"] == "pdf_pages_only"
    assert (await _view(api, seller, pdf_id, variant="page", page=7)).status_code == 404
    assert (await _view(api, buyer, pdf_id)).status_code == 200

    review = (await api.get(f"/api/v1/moderation/evidence/{pdf_id}", headers=mod)).json()
    assert [p["index"] for p in review["pdf_pages"]] == [0, 1]
    assert review["preview_url"] == review["pdf_pages"][0]["url"] != ""
    assert {w["page"] for w in review["ocr_words"]} == {0, 1}
    assert (await _view(api, mod, pdf_id)).status_code == 200
    audits = (
        await session.scalars(
            select(AuditLog.detail).where(
                AuditLog.action == "evidence.view_original", AuditLog.target_id == pdf_id
            )
        )
    ).all()
    staff_view = {"auto": True, "reason": "decided_case", "claim_id": str(claim_id)}
    assert staff_view in audits and {**staff_view, "page": 0} in audits

    files = (await api.get(f"/api/v1/claims/{claim_id}", headers=buyer)).json()["entries"][0]
    chat = next(e["id"] for e in files["evidence"] if e["mime"].startswith("image/"))
    image = await _view(api, buyer, chat, variant="page")
    assert image.status_code == 422 and image.json()["error"]["code"] == "not_a_pdf"


async def test_a_pdf_page_of_a_case_not_yours_needs_a_reason(api, signup, session, s3, test_bucket):
    _, _, claim_id, pdf_id = await _claim(api, signup, session, s3, test_bucket)
    mod, _ = await staff(signup, session, MOD)
    other, _ = await staff(signup, session, "22000079")
    r = await api.post(
        f"/api/v1/moderation/claims/{claim_id}/outcome",
        json={"outcome": "dismissed_insufficient", "reason": "The receipt names another payee."},
        headers=mod,
    )
    assert r.status_code == 200, r.text
    r = await _view(api, other, pdf_id, variant="page", page=0)
    assert r.status_code == 403
    assert r.json()["error"]["code"] == "original_reason_required"
    grant = f"/api/v1/moderation/claims/{claim_id}/original-access"
    r = await api.post(grant, json={"reason": "appeal"}, headers=other)
    assert r.status_code == 200, r.text
    assert (await _view(api, other, pdf_id, variant="page", page=1)).status_code == 200
    audits = (
        await session.scalars(
            select(AuditLog.detail).where(
                AuditLog.action == "evidence.view_original", AuditLog.target_id == pdf_id
            )
        )
    ).all()
    assert {"auto": False, "reason": "appeal", "claim_id": str(claim_id), "page": 1} in audits
