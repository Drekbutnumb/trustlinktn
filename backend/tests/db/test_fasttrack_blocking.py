from app.models.claims import Claim
from app.services.ai import fasttrack
from app.services.ai.checks import Check, ChecksResult
from app.services.ai.settings import DEFAULTS


def _result(**failed: bool | None) -> ChecksResult:
    checks = [Check(code, True, "ok") for code in DEFAULTS["ai_fast_track_required_checks"]]
    checks += [Check(code, passed, "x") for code, passed in failed.items()]
    return ChecksResult(checks, 0.95)


async def test_a_strong_claim_is_eligible(session):
    decision = await fasttrack.decide(session, Claim(), _result(screenshot_signs=True))
    assert decision.eligible


async def test_a_failed_amount_check_stops_the_fast_track(session):
    decision = await fasttrack.decide(session, Claim(), _result(amount_in_evidence=False))
    assert not decision.eligible
    assert any(r.params.get("check") == "amount_in_evidence" for r in decision.reasons)


async def test_a_sign_inside_a_picture_only_lowers_the_confidence(session):
    assert "screenshot_signs" not in DEFAULTS["ai_fast_track_blocking_checks"]
    assert (await fasttrack.decide(session, Claim(), _result(screenshot_signs=False))).eligible


async def test_a_check_that_could_not_run_does_not_block(session):
    result = _result(screenshot_signs=None, amount_in_evidence=None)
    assert (await fasttrack.decide(session, Claim(), result)).eligible


async def test_every_blocking_check_stops_it(session):
    for code in DEFAULTS["ai_fast_track_blocking_checks"]:
        decision = await fasttrack.decide(session, Claim(), _result(**{code: False}))
        assert not decision.eligible, code
