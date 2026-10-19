from app.core.crypto import get_crypto
from app.models.claims import Claim, Evidence
from app.services.ai import brief as claim_brief
from app.services.ai.checks import run_checks
from app.services.ai.cites import cited_of, cites_for_evidence
from tests.db.test_ai_fasttrack import (
    BUYER,
    MOD,
    SELLER,
    established,
    evidence_images,
    file_with_images,
    no_type_model,
    s3,
)
from tests.db.test_moderation import staff

__all__ = ["no_type_model", "s3"]


async def _claim(api, signup, session, s3, bucket):
    headers, buyer_id = await signup(BUYER)
    await signup(SELLER)
    await established(session, buyer_id)
    claim_id = await file_with_images(api, session, s3, bucket, headers, evidence_images())
    claim = await session.get(Claim, claim_id)
    result = await run_checks(session, claim, get_crypto())
    claim.ai_checks = result.as_json()
    await session.commit()
    return claim, result


def _texts(ev: Evidence, ids: list[str]) -> list[str]:
    words = {w["id"]: w["text"] for w in ev.extracted_fields["ocr"]["words"]}
    return [words[i] for i in ids]


async def test_checks_keep_the_ocr_lines_they_matched(
    api, signup, session, s3, test_bucket, no_type_model
):
    claim, result = await _claim(api, signup, session, s3, test_bucket)
    amount = result.get("amount_in_evidence")
    assert amount.passed is True
    cited = cited_of(amount.data)
    assert cited and set(cited) <= set(amount.evidence_ids)
    for ev_id, hit in cited.items():
        ev = await session.get(Evidence, ev_id)
        assert hit["kind"] == "amount" and hit["quote"].replace(" ", "").startswith("89")
        assert all("89" in t for t in _texts(ev, hit["words"]))

    target = result.get("target_in_evidence")
    hit = next(iter(cited_of(target.data).values()))
    assert hit["kind"] == "phone" and hit["quote"] is None
    dates = cited_of(result.get("dates_consistent").data)
    assert dates and all(h["kind"] == "date" and h["quote"] for h in dates.values())

    chat = next(e for e in target.evidence_ids if e in cited_of(target.data))
    on_chat = {c["check"] for c in cites_for_evidence(claim.ai_checks, chat)}
    assert {"target_in_evidence", "dates_consistent"} <= on_chat


async def test_old_checks_without_word_ids_fall_back_to_the_file(
    api, signup, session, s3, test_bucket, no_type_model
):
    claim, _ = await _claim(api, signup, session, s3, test_bucket)
    stored = dict(claim.ai_checks)
    stored["checks"] = [{**c, "data": {}} for c in stored["checks"]]
    claim.ai_checks = stored
    await session.commit()
    mod, _ = await staff(signup, session, MOD)
    case = (await api.get(f"/api/v1/moderation/claims/{claim.id}", headers=mod)).json()
    checks = {c["code"]: c for c in case["ai_checks"]["checks"]}
    assert checks["amount_in_evidence"]["cited"] == []
    assert checks["amount_in_evidence"]["evidence_ids"]


async def test_the_case_brief_and_viewer_show_the_cited_lines(
    api, signup, session, s3, test_bucket, no_type_model
):
    claim, result = await _claim(api, signup, session, s3, test_bucket)
    mod, _ = await staff(signup, session, MOD)
    case = (await api.get(f"/api/v1/moderation/claims/{claim.id}", headers=mod)).json()
    checks = {c["code"]: c for c in case["ai_checks"]["checks"]}
    cites = checks["amount_in_evidence"]["cited"]
    assert cites and cites[0]["kind"] == "amount" and cites[0]["words"]
    assert checks["required_evidence"]["cited"] == []

    data = await claim_brief.load_input(session, claim)
    built = await claim_brief.build_rules(session, data)
    seen = [i for f in built.evidence for i in f.shows if i.code == "claim_amount_seen"]
    assert seen and all(i.words for i in seen)
    lines = {c.code: c for c in built.checks}
    assert lines["amount_in_evidence"].cited

    ev_id = cites[0]["evidence_id"]
    review = (await api.get(f"/api/v1/moderation/evidence/{ev_id}", headers=mod)).json()
    ids = {w["id"] for w in review["ocr_words"]}
    assert set(cites[0]["words"]) <= ids
    assert all(w["w"] > 0 and w["h"] > 0 and w["page"] is None for w in review["ocr_words"])
    assert "amount_in_evidence" in {c["check"] for c in review["cited"]}
