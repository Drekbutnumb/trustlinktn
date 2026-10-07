"""The AI checks and the reasoning brief speak in codes: every check result has a stable
`detail_code` + `detail_params`, every line of the brief's timeline a `code` + `params`, the rules'
summaries a `summary_code` + `summary_params`, so the moderator's screen words them in fr / ar / en
(the English texts stay for the clients that read them). The codes never carry a label word into
the brief, and a Derja answer comes with its plain reading and the glossary's words (never a
translation). People, numbers and stores are invented."""

import json
import uuid

import pytest
from sqlalchemy import select

from app.models.claims import ClaimEntry, Evidence
from app.services.ai import brief as brief_module
from app.services.ai import checks as checks_module
from tests.db.test_ai_brief import (  # noqa: F401  (ai_env: the autouse fixture of those tests)
    SELLER,
    TODAY,
    ai_env,
    analyze,
    by_code,
    case_of,
    file_claim,
    moderator,
    read_as,
)
from tests.db.test_claims import upload

pytestmark = pytest.mark.integration

DERJA_ANSWER = "5allast el flous 3al D17 w ma wsel chay, el colis rja3"


async def test_every_check_result_and_brief_line_has_a_code(api, signup, session):
    claim_id, ids = await file_claim(api, signup, session)
    await analyze(session, claim_id)
    mod = await moderator(signup, session)
    case = await case_of(api, mod, claim_id)

    # the checks: one code per result, its values next to the English detail
    checks = {c["code"]: c for c in case["ai_checks"]["checks"]}
    assert set(checks) == set(checks_module.CODES)
    for code, c in checks.items():
        assert c["detail_code"] in checks_module.DETAIL_CODES[code], (code, c["detail_code"])
        assert c["detail"]  # the English text stays
    target = checks["target_in_evidence"]
    assert (target["detail_code"], target["detail_params"]) == (
        "target_found",
        {"target": "phone", "files": 1},
    )
    assert target["evidence_ids"] == [str(ids["chat_screenshot"])]
    wording = checks["facts_only_wording"]
    assert wording["detail_code"] == "label_words" and wording["detail_params"]["count"] >= 1
    reporter = checks["reporter_in_good_standing"]
    assert reporter["detail_code"] == "reporter_problems"
    params = reporter["detail_params"]
    assert params["problems"][0] == "young_account" and params["account_days"] == 0
    assert params["min_days"] > 0
    assert set(params["problems"]) <= set(checks_module.REPORTER_PROBLEMS)
    amount = checks["amount_in_evidence"]
    assert amount["detail_code"] == "amount_found"
    assert amount["detail_params"]["amount"] == "89.500"
    assert amount["detail_params"]["currency"] == "TND"
    assert amount["detail_params"]["files"] == len(amount["evidence_ids"]) >= 1
    dates = checks["dates_consistent"]
    assert dates["detail_code"] == "date_near"
    assert dates["detail_params"] == {
        "nearest_days": 0,
        "window_days": dates["detail_params"]["window_days"],
        "incident_date": TODAY.isoformat(),
        "files": 1,
    }
    model = checks["type_confident"]
    assert (model["detail_code"], model["detail_params"]) == (
        "model_agrees",
        {"type": "different_product", "confidence": 0.91},
    )
    assert checks["evidence_not_reused"]["detail_code"] == "not_reused"
    assert checks["required_evidence"]["detail_params"]["type"] == "different_product"

    brief = case["ai_brief"]
    text = json.dumps(brief, ensure_ascii=False)
    # the brief's checks: the same codes, never a label word in their values
    lines = {c["code"]: c for c in brief["checks"]}
    assert {k: c["detail_code"] for k, c in lines.items()} == {
        k: c["detail_code"] for k, c in checks.items()
    }
    assert "words" not in lines["facts_only_wording"]["detail_params"]
    assert lines["facts_only_wording"]["detail_params"]["count"] >= 1
    assert "arnaqueur" not in text.lower()

    # the timeline: one code per line, by kind
    for line in brief["timeline"]:
        assert line["code"] in brief_module.TIMELINE_CODES[line["kind"]], line
    timeline = by_code(brief["timeline"])
    assert timeline["incident"]["at"] == TODAY.isoformat()
    assert timeline["entry"]["params"] == {"role": "claimant", "entry_type": "opening"}
    assert timeline["evidence_date"]["params"] == {"file": 3}

    # the rules' summaries, coded
    assert brief["summary_code"] == "case_summary"
    summary = brief["summary_params"]
    assert {k: summary[k] for k in ("reporter", "type", "target", "files", "answer")} == {
        "reporter": "buyer",
        "type": "different_product",
        "target": "phone",
        "files": 4,
        "answer": "not_published",
    }
    assert (summary["amount"], summary["incident_date"]) == ("89.500 TND", TODAY.isoformat())
    assert summary["checks_run"] is True
    total = summary["checks_passed"] + summary["checks_failed"] + summary["checks_open"]
    assert total == len(checks_module.CODES)
    claimant = brief["claimant"]
    assert claimant["summary_code"] == "claimant_summary"
    assert claimant["summary_params"]["target"] == "phone"
    assert "[word removed]" in claimant["summary_params"]["quote"]
    assert claimant["plain_reading"] is None and claimant["plain_terms"] == []
    # what the files show: the reported party by its type
    files = {f["kind"]: f for f in brief["evidence"]}
    seen = by_code(files["chat_screenshot"]["shows"])["target_seen"]
    assert seen["params"] == {"target": "phone"}


async def test_an_answered_case_its_milestones_and_a_derja_plain_reading(api, signup, session):
    claim_id, _ = await file_claim(api, signup, session)
    await analyze(session, claim_id)
    mod = await moderator(signup, session)
    r = await api.post(
        f"/api/v1/moderation/claims/{claim_id}/approve",
        json={"target_confirmed": True},
        headers=mod,
    )
    assert r.status_code == 200, r.text

    brief = (await case_of(api, mod, claim_id))["ai_brief"]
    timeline = by_code(brief["timeline"])
    assert "reviewed" in timeline and timeline["reviewed"]["kind"] == "milestone"
    assert timeline["deadline"]["params"] == {"respondent": "seller"}
    waiting = by_code(brief["missing"])["no_answer"]
    assert waiting["params"]["respondent"] == "seller" and waiting["params"]["deadline"]
    assert brief["summary_params"]["answer"] == "none"

    # the seller answers in Derja (Arabizi) with a delivery slip
    seller, seller_id = await signup(SELLER)
    r = await upload(api, seller, "delivery_slip")
    slip = await session.get(Evidence, uuid.UUID(r.json()["id"]))
    answer = ClaimEntry(
        claim_id=claim_id,
        author_user_id=uuid.UUID(seller_id),
        role="respondent",
        entry_type="response",
        round=1,
        text=DERJA_ANSWER,
    )
    session.add(answer)
    await session.flush()
    slip.entry_id = answer.id
    read_as(slip, ["ColisExpress - bordereau", "Montant: 75 DT"])
    await session.commit()

    brief = (await case_of(api, mod, claim_id))["ai_brief"]
    entries = [t for t in brief["timeline"] if t["code"] == "entry"]
    assert entries[-1]["params"] == {
        "role": "respondent",
        "entry_type": "response",
        "respondent": "seller",
    }
    assert entries[-1]["cites"] == [f"entry:{answer.id}"]
    summary = brief["summary_params"]
    assert (summary["answer"], summary["answers"], summary["respondent_files"]) == (
        "answered",
        1,
        1,
    )
    respondent = brief["respondent"]
    assert respondent["summary_code"] == "respondent_summary"
    assert {k: respondent["summary_params"][k] for k in ("respondent", "answers", "files")} == {
        "respondent": "seller",
        "answers": 1,
        "files": 1,
    }
    # the plain reading: the side's own words with unified spellings, and the glossary's words
    assert respondent["languages"] == ["derja"]
    assert respondent["plain_reading"] and "khallast" in respondent["plain_reading"]
    terms = {t["word"]: t["meaning"] for t in respondent["plain_terms"]}
    assert terms.get("khallast")  # what the glossary says it means
    assert by_code(brief["differences"])["respondent_amount"]["params"]["respondent"] == "seller"
    stored = await session.scalar(select(ClaimEntry.text).where(ClaimEntry.id == answer.id))
    assert stored == DERJA_ANSWER  # the entry itself is never rewritten
