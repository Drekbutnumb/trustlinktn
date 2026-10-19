import types
import uuid
from datetime import date

from app.core.crypto import get_crypto
from app.demo import art
from app.models.claims import Claim, Evidence
from app.services.ai import brief as claim_brief
from app.services.ai.checks import run_checks
from app.services.evidence_strength import _SUSPECT_CHECKS
from app.services.public_disputes import PublicDisputes
from tests.db.test_ai_fasttrack import (
    BUYER,
    MOD,
    SELLER,
    SELLER_WRITTEN,
    established,
    evidence_images,
    file_with_images,
    no_type_model,
    s3,
)
from tests.db.test_moderation import staff

__all__ = ["no_type_model", "s3"]

DAY = date.today().strftime("%d/%m/%Y")


def forged_files() -> list[tuple[str, bytes]]:
    chat = art.chat_screenshot(
        SELLER_WRITTEN,
        [("them", "Bonjour, 89 DT"), ("me", "Envoyé par D17"), ("them", "Bien reçu")],
        time="09:12",
        stamps=["13:58", "14:02", "14:05"],
    )
    receipt = art.forged_payment("D17", "89.500", "D17-55120", "Shop", f"{DAY} 13:40")
    return [*evidence_images()[:2], ("chat_screenshot", chat), ("payment_receipt", receipt)]


async def _claim(api, signup, session, s3, bucket) -> Claim:
    headers, buyer_id = await signup(BUYER)
    await signup(SELLER)
    await established(session, buyer_id)
    claim_id = await file_with_images(api, session, s3, bucket, headers, forged_files())
    claim = await session.get(Claim, claim_id)
    claim.ai_checks = (await run_checks(session, claim, get_crypto())).as_json()
    await session.commit()
    return claim


async def test_the_worker_finds_the_signs_inside_the_pictures(
    api, signup, session, s3, test_bucket, no_type_model
):
    claim = await _claim(api, signup, session, s3, test_bucket)
    check = next(c for c in claim.ai_checks["checks"] if c["code"] == "screenshot_signs")
    assert check["passed"] is False and check["detail_code"] == "picture_signs"
    assert check["detail_params"]["clock_before_messages"] == 1
    assert check["detail_params"]["line_compressed_differently"] == 1
    assert "screenshot_signs" not in _SUSPECT_CHECKS
    by_code, ids = {}, {}
    for ev_id in check["evidence_ids"]:
        ev = await session.get(Evidence, uuid.UUID(ev_id))
        facts = ev.extracted_fields["forensics"]
        by_code[ev.kind_code] = [s["code"] for s in facts["signs"]]
        ids[ev.kind_code] = ev_id
        s3.head_object(Bucket=test_bucket, Key=facts["ela_key"])
    assert by_code == {
        "chat_screenshot": ["clock_before_messages"],
        "payment_receipt": ["line_compressed_differently"],
    }

    data = await claim_brief.load_input(session, claim)
    built = await claim_brief.build_rules(session, data)
    notes = [n for f in built.evidence for n in f.notes if n.code == "picture_sign"]
    assert {n.params["sign_code"] for n in notes} == set(by_code["chat_screenshot"]) | set(
        by_code["payment_receipt"]
    )
    assert all(n.words for n in notes) and all("proof" in n.text for n in notes)

    mod, _ = await staff(signup, session, MOD)
    receipt = ids["payment_receipt"]
    review = (await api.get(f"/api/v1/moderation/evidence/{receipt}", headers=mod)).json()
    signs = review["signs"]
    assert [s["code"] for s in signs["signs"]] == ["line_compressed_differently"]
    assert signs["ela_url"] and signs["lines"] and signs["ela_quality"]
    assert set(signs["signs"][0]["words"]) <= {w["id"] for w in review["ocr_words"]}


def test_a_passed_staff_only_check_is_never_shown_in_public():
    claim = types.SimpleNamespace(
        ai_checks={
            "checks": [
                {"code": "screenshot_signs", "passed": True, "evidence_ids": []},
                {"code": "no_instruction_text", "passed": True, "evidence_ids": []},
                {"code": "target_in_evidence", "passed": True, "evidence_ids": []},
            ]
        }
    )
    shown = PublicDisputes._checks(claim, {})
    assert [c.code for c in shown] == ["target_in_evidence"]
