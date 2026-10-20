import math
from datetime import UTC, datetime, timedelta
from itertools import pairwise

from app.services.trust_score import (
    FACTORS,
    ClaimFacts,
    Joiner,
    ScoreParams,
    claim_factors,
    claim_weight,
    compute,
    explain_groups,
    network_links,
    phash_distance,
    same_words,
    saturation,
    words_of,
)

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
    assert gains[0] > gains[1]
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

    def settled(n):
        return claim(n, outcome="resolved", outcome_weight=0.2, status="resolved_by_agreement")

    one = compute([settled(1), claim(2)], P, None)
    assert (one.candidate_tier, one.independent_groups) == ("single_report", 1)
    many = compute([settled(i) for i in range(1, 6)] + [claim(6)], P, None)
    assert many.candidate_tier == "single_report"


def test_settled_and_open_claims_of_one_reporter_count_once():
    both = compute(
        [claim(1, group="g"), claim(2, group="g", outcome="resolved", outcome_weight=0.2)],
        P,
        None,
    )
    assert both.independent_groups == 1 and both.candidate_tier == "single_report"


def test_each_claim_keeps_its_five_factors_and_their_product():
    c = claim(strength=2, credibility=0.3, age=365, type_weight=1.5, status="disputed")
    f = claim_factors(c, P)
    assert tuple(f) == FACTORS
    assert f == {"type": 1.5, "evidence": 0.8, "credibility": 0.8, "outcome": 0.6, "decay": 0.5}
    assert math.isclose(claim_weight(c, P), math.prod(f.values()))
    [detail] = compute([c], P, None).claims
    assert detail["factors"] == {k: round(v, 4) for k, v in f.items()}
    assert detail["counted"] and detail["strength"] == 2


def test_groups_show_which_claim_counts_and_the_raw_sum():
    r = compute(
        [claim(1, group="a", strength=1), claim(2, group="a"), claim(3, group="b")], P, None
    )
    counted = {d["claim_id"]: d["counted"] for d in r.claims}
    assert counted == {"c1": False, "c2": True, "c3": True}
    a = next(g for g in r.groups if g["group"] == "a")
    assert a["claim_ids"] == ["c1", "c2"] and a["weight"] == 1.0
    assert r.raw == 2.0 and r.score == saturation(2.0, P)


def test_reporters_are_counted_per_group():
    facts = [claim(1, group="a"), claim(2, group="a"), claim(3, group="a")]
    facts[0].reporter, facts[1].reporter, facts[2].reporter = "u1", "u1", "u2"
    [group] = compute(facts, P, None).groups
    assert group["reporters"] == 2


def test_explain_groups_adds_reasons_and_links_with_claim_ids():
    r = compute([claim(1, group="u1"), claim(2, group="u1")], P, None)
    links = [("u2", "u1", "same_device", {}), ("u3", "u1", "similar_photo", {"distance": 3})]
    group_of = {"u1": "u1", "u2": "u1", "u3": "u1"}
    explain_groups(r, links, group_of, {"u1": "c1", "u2": "c2", "u3": "c9"}, limit=1)
    [g] = r.groups
    assert g["reasons"] == {"same_device": 1, "similar_photo": 1}
    assert g["links"] == [{"code": "same_device", "a": "c2", "b": "c1"}]


def test_joiner_records_each_reason_once_per_pair():
    j = Joiner(["a", "b", "c", "d"])
    j.link_by("same_device", [("a", "k1"), ("b", "k1"), ("b", "k1"), ("c", "k2")])
    j.join("b", "a", "same_device")
    j.join("c", "d", "similar_photo", {"distance": 2})
    j.join("x", "a", "same_file")
    assert j.find("a") == j.find("b") and j.find("c") == j.find("d") != j.find("a")
    assert [(code, d) for _, _, code, d in j.links] == [
        ("same_device", {}),
        ("similar_photo", {"distance": 2}),
    ]


def test_a_near_duplicate_also_needs_the_same_words():
    receipt = "D17 Paiement envoyé {} DT Bénéficiaire Gold Phones Référence {} Statut Effectué"
    first = receipt.format("320,000", "D17-30188")
    assert same_words(first, first.replace("Effectué", "Effectue"), 0.8)
    assert same_words(first, first.replace("Gold Phones", "GoldPhones"), 0.8)
    assert not same_words(first, receipt.format("290,000", "D17-30288"), 0.8)
    assert not same_words(first, receipt.format("320,000", "D17-30488"), 0.8)
    statement = "Relevé ColisExpress Reference:{}-2026 Montant:0.000DT Statut:effectué"
    assert not same_words(statement.format("AOUT"), statement.format("SEPT"), 0.9)
    assert same_words(statement.format("AOUT"), statement.format("AOUT") + " ", 0.9)
    assert same_words(None, "", 0.8)
    assert not same_words(first, None, 0.8)
    grams, numbers = words_of("Le 12/10, à 14h32")
    assert numbers == {"1210", "14", "32"} and "le1" in grams and "h32" in grams


def test_phash_distance_counts_differing_bits_of_signed_values():
    assert phash_distance(0, 0) == 0
    assert phash_distance(-1, 0) == 64
    assert phash_distance(0b1011, 0b0001) == 2
    assert phash_distance(-(2**63), 2**63 - 1) == 64


T0 = datetime(2026, 10, 1, 12, tzinfo=UTC)
HOME, CAFE = b"home", b"cafe"


def _people(ip, *rows):
    return {ip: [(T0 + timedelta(hours=h), who.encode(), kind) for h, who, kind in rows]}


def _links(events, seen_on, cap=5):
    return network_links(
        events, seen_on, cap=cap, window=timedelta(days=30), together=timedelta(hours=24)
    )


def test_accounts_created_together_on_one_address_are_joined():
    events = [("u1", HOME, T0, "signup"), ("u2", HOME, T0 + timedelta(hours=2), "signup")]
    seen = _people(HOME, (0, "p1", "signup"), (2, "p2", "signup"))
    [(a, b, code, detail)] = _links(events, seen)
    assert (a, b, code) == ("u1", "u2", "created_together")
    assert detail == {"hours": 2.0, "accounts": 2}


def test_same_address_within_the_window_is_joined_but_not_after():
    events = [
        ("u1", HOME, T0, "signup"),
        ("u2", HOME, T0 + timedelta(days=10), "filing"),
        ("u3", HOME, T0 + timedelta(days=45), "filing"),
    ]
    seen = _people(HOME, (0, "p1", "signup"), (240, "p2", "filing"), (1080, "p3", "filing"))
    links = _links(events, seen)
    assert [(a, b, code) for a, b, code, _ in links] == [("u1", "u2", "same_network")]
    assert links[0][3] == {"days": 10, "accounts": 2}


def test_a_busy_address_joins_nobody():
    events = [("u1", CAFE, T0, "filing"), ("u2", CAFE, T0 + timedelta(hours=1), "filing")]
    seen = _people(CAFE, *[(h, f"p{h}", "code") for h in range(6)])
    assert _links(events, seen) == []
    assert len(_links(events, seen, cap=6)) == 1


def test_one_reporter_alone_on_an_address_links_nothing():
    events = [("u1", HOME, T0, "signup"), ("u1", HOME, T0 + timedelta(hours=1), "filing")]
    assert _links(events, _people(HOME, (0, "p1", "signup"))) == []
