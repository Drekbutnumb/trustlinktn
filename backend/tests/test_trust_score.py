import math
from itertools import pairwise

from app.services.trust_score import ClaimFacts, ScoreParams, claim_weight, compute

P = ScoreParams()


def claim(
    n=1,
    group=None,
    strength=3,
    credibility=0.5,
    status="awaiting_response",
    visibility="public",
    outcome=None,
    outcome_weight=None,
    age=0.0,
    type_weight=1.0,
):
    return ClaimFacts(
        claim_id=f"c{n}",
        group=group or f"g{n}",
        type_weight=type_weight,
        strength=strength,
        credibility=credibility,
        status=status,
        visibility=visibility,
        outcome_category=outcome,
        outcome_weight=outcome_weight,
        age_days=age,
    )


def test_nothing_on_record():
    r = compute([], P, None)
    assert (r.score, r.candidate_tier) == (0.0, "no_reports")


def test_pending_only_is_under_review_and_scores_zero():
    r = compute([claim(visibility="pending_public", status="submitted")], P, None)
    assert (r.score, r.candidate_tier, r.under_review) == (0.0, "under_review", 1)


def test_private_claims_count_for_nothing():
    r = compute([claim(visibility="private", status="submitted")], P, None)
    assert r.candidate_tier == "no_reports"


def test_single_reviewed_claim():
    r = compute([claim()], P, None)
    assert r.candidate_tier == "single_report"
    assert r.score == round(100 * (1 - math.exp(-1.0 / P.saturation)), 2)


def test_one_reporter_counts_once_however_many_claims():
    one = compute([claim(1)], P, None)
    ring = compute([claim(i, group="same-person") for i in range(1, 6)], P, None)
    assert ring.score == one.score and ring.independent_groups == 1
    assert ring.candidate_tier == "single_report"


def test_independent_reporters_corroborate_with_diminishing_returns():
    scores = [compute([claim(i) for i in range(1, n + 1)], P, None).score for n in (1, 2, 3, 6)]
    assert scores == sorted(scores) and scores[-1] < 100
    gains = [b - a for a, b in pairwise(scores)]
    assert gains[0] > gains[1]  # each extra report adds less
    assert compute([claim(1), claim(2)], P, None).candidate_tier == "corroborated"


def test_weak_evidence_and_low_credibility_weigh_less():
    strong = claim_weight(claim(strength=3, credibility=0.5), P)
    weak = claim_weight(claim(strength=1, credibility=0.1), P)
    assert weak < strong * 0.5


def test_age_decay_halves_each_half_life():
    fresh = claim_weight(claim(age=0), P)
    assert abs(claim_weight(claim(age=365), P) - fresh / 2) < 1e-9
    assert abs(claim_weight(claim(age=730), P) - fresh / 4) < 1e-9


def test_settled_claims():
    settled = claim(outcome="resolved", outcome_weight=0.2, status="resolved_by_agreement")
    r = compute([settled, claim(2, outcome="resolved", outcome_weight=0.0)], P, None)
    assert r.candidate_tier == "resolved"
    assert claim_weight(settled, P) == 0.2 * claim_weight(claim(), P)


def test_disputed():
    r = compute([claim(status="disputed")], P, None)
    assert r.candidate_tier == "disputed"


def test_hysteresis_on_top_tier():
    # Two weak-ish independent claims: score between "stay" (30) and "enter" (40).
    facts = [claim(1, strength=1, credibility=0.3), claim(2, strength=1, credibility=0.3)]
    r = compute(facts, P, None)
    assert P.stay <= r.score < P.enter
    assert r.candidate_tier == "multiple_reports"
    assert compute(facts, P, "corroborated").candidate_tier == "corroborated"


def test_contradicted_claim_reads_disputed_but_upheld_does_not():
    contradicted = claim(status="closed_by_moderation", outcome="contested", outcome_weight=0.3)
    upheld = claim(status="closed_by_moderation", outcome="contested", outcome_weight=1.0)
    assert compute([contradicted], P, None).candidate_tier == "disputed"
    assert compute([upheld], P, None).candidate_tier == "single_report"


def test_settled_claims_never_count_as_independent_reports():
    """ "Resolved by agreement is neutral": settling never pushes a store up a tier."""

    def settled(n):
        return claim(n, outcome="resolved", outcome_weight=0.2, status="resolved_by_agreement")

    one = compute([settled(1), claim(2)], P, None)
    assert (one.candidate_tier, one.independent_groups) == ("single_report", 1)
    many = compute([settled(i) for i in range(1, 6)] + [claim(6)], P, None)
    assert many.candidate_tier == "single_report"  # not corroborated, not multiple


def test_settled_and_open_claims_of_one_reporter_count_once():
    both = compute(
        [claim(1, group="g"), claim(2, group="g", outcome="resolved", outcome_weight=0.2)],
        P,
        None,
    )
    assert both.independent_groups == 1 and both.candidate_tier == "single_report"
