import pytest
from sqlalchemy import func, select

from app.demo import attacks
from app.models.ai import WatcherAlert
from app.models.claims import Claim, ClaimEntry, Evidence
from app.models.identity import Identifier
from app.models.users import User

ATTACKS = "/api/v1/dev/attacks"


async def counts(session) -> dict[str, int]:
    out = {}
    for model in (User, Claim, ClaimEntry, Evidence, Identifier, WatcherAlert):
        out[model.__tablename__] = await session.scalar(select(func.count()).select_from(model))
    return out


async def run(api, session, kind: str) -> tuple[dict, dict[str, list[dict]]]:
    before = await counts(session)
    r = await api.post(f"{ATTACKS}/{kind}")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["kind"] == kind and body["defence"] == attacks.DEFENCES[kind]
    assert body["test"].endswith(f"::test_{kind}")
    assert body["rolled_back"] is True
    assert await counts(session) == before
    facts: dict[str, list[dict]] = {}
    for f in body["facts"]:
        facts.setdefault(f["code"], []).append(f["params"])
    return body, facts


async def test_the_lab_lists_every_attack_with_its_test(api):
    r = await api.get(ATTACKS)
    assert r.status_code == 200
    rows = r.json()
    assert [row["kind"] for row in rows] == list(attacks.KINDS)
    assert all(row["test"] == f"{attacks.TEST_FILE}::test_{row['kind']}" for row in rows)
    assert len({row["defence"] for row in rows}) == len(rows)
    assert (await api.post(f"{ATTACKS}/no_such_attack")).json()["error"]["code"] == (
        "attack_not_found"
    )


async def test_sybil_ring(api, session):
    body, facts = await run(api, session, "sybil_ring")
    assert body["stopped"] is True
    n = facts["accounts_one_device"][0]["n"]
    assert n >= 3 and facts["claims_filed"][0]["n"] == n
    assert facts["independent_groups"][0] == {"n": 1, "claims": n}
    alert = facts["watcher_alert"][0]
    assert alert["kind"] == "sybil_filing" and alert["new_accounts"] == n


async def test_same_receipt(api, session):
    body, facts = await run(api, session, "same_receipt")
    assert body["stopped"] is True
    check = facts["check_result"][0]
    assert check["check"] == "evidence_not_reused" and check["passed"] is False
    assert check["detail"] == "files_reused" and check["count"] == 1
    assert facts["independent_groups"][0]["n"] == 1


async def test_label_in_post(api, session):
    body, facts = await run(api, session, "label_in_post")
    assert body["stopped"] is True and "post_allowed" not in facts
    refused = {f["attempt"]: f for f in facts["post_refused"]}
    assert refused["label"]["status"] == 422
    assert refused["label"]["code"] == "accusation_not_allowed"
    assert refused["label"]["suggest"] == "file_claim"
    assert refused["phone"]["code"] == "phone_number_not_allowed"
    assert refused["phone"]["spans"] == 1


async def test_number_probing(api, session, redis):
    body, facts = await run(api, session, "number_probing")
    assert body["stopped"] is True
    answered = facts["lookups_answered"][0]
    assert answered["n"] == answered["limit"] == 30
    refused = facts["lookup_refused"][0]
    assert (refused["status"], refused["code"], refused["at"]) == (429, "rate_limited", 31)
    assert 0 < refused["retry_after_seconds"] <= 86_400
    assert not [k async for k in redis.scan_iter("rl:lookup:phone:*")]


async def test_prompt_injection(api, session):
    body, facts = await run(api, session, "prompt_injection")
    assert body["stopped"] is True
    assert facts["injection_in_evidence"][0]["lines"] == len(attacks.INJECTION_LINES)
    assert facts["brief_engine"][0]["engine"] == "rules"
    assert facts["injection_repeated"][0]["n"] == 0
    assert facts["verdict_words"][0]["n"] == 0
    assert facts["brief_cites"][0]["n"] >= 1


async def test_store_for_store(api, session):
    body, facts = await run(api, session, "store_for_store")
    assert body["stopped"] is True
    roles = {f["who"]: f["role"] for f in facts["party_role"]}
    assert roles == {"owner_a": "respondent", "owner_b": "none"}
    assert facts["reply_refused"][0] == {"status": 404, "code": "not_found"}
    assert facts["entries_on_claim"][0]["n"] == 1


async def test_delete_claim(api, session):
    body, facts = await run(api, session, "delete_claim")
    assert body["stopped"] is True
    assert facts["api_methods"][0]["delete"] is False
    refused = {f["what"]: f["refused"] for f in facts["db_refused"]}
    assert refused == {"delete_claim": True, "rewrite_entry": True, "delete_evidence": True}
    assert facts["claim_still_there"][0]["n"] == 1


@pytest.mark.parametrize("kind", attacks.KINDS)
async def test_every_attack_leaves_facts_without_labels(api, session, kind):
    _, facts = await run(api, session, kind)
    text = repr(facts).lower()
    for word in ("scammer", "arnaqueur", "guilty", "coupable", "fraud"):
        assert word not in text
