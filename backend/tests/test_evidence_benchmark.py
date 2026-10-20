from collections import Counter

from app.services.ai.checks import CODES
from app.services.ai.same_picture import number_overlap, number_tokens, same_content
from app.services.ai.settings import DEFAULTS
from scripts import evidence_benchmark as bench


def test_the_labelled_set_covers_every_variant_language_and_store():
    cases = bench.build_cases()
    assert len(cases) == len(bench.VARIANTS) * len(bench.LANGUAGES) * len(bench.STORES) == 72
    assert len({c.id for c in cases}) == 72
    assert len({c.reporter for c in cases}) == 72
    assert Counter(c.variant for c in cases) == {v: 9 for v in bench.VARIANTS}
    assert set(bench.CHECKS) == set(CODES)


def test_each_case_expects_exactly_its_own_problem():
    for c in bench.build_cases():
        failing = {code for code, ok in c.expected.items() if not ok}
        assert failing == (set(bench.PROBLEM_OF[c.variant]) if c.variant != "genuine" else set())


def test_cases_tell_the_problem_in_their_files():
    cases = {c.id: c for c in bench.build_cases()}
    assert cases["french-1-wrong_amount"].claimed != cases["french-1-wrong_amount"].shown
    assert cases["french-1-edited_meta"].edited_to == cases["french-1-edited_meta"].claimed
    assert cases["french-1-wrong_store"].handle_shown != bench.STORES[0].handle
    reused = cases["arabic-2-reused_copy"]
    assert reused.source == "arabic-2-genuine"
    assert (reused.claimed, reused.days_ago) == (
        cases["arabic-2-genuine"].claimed,
        cases["arabic-2-genuine"].days_ago,
    )


def test_reused_files_come_from_the_source_case():
    cases = {c.id: c for c in bench.build_cases()}
    source = bench.files_of(cases["derja-3-genuine"], {})
    same = bench.files_of(cases["derja-3-reused_file"], {"derja-3-genuine": source})
    assert same["payment_receipt"] == source["payment_receipt"]
    copy = bench.files_of(cases["derja-3-reused_copy"], {"derja-3-genuine": source})
    assert copy["payment_receipt"] != source["payment_receipt"]


def test_confusion_and_rates():
    cases = [c for c in bench.build_cases() if c.id.startswith("french-1-")]
    results = [
        bench.CaseResult(
            c.id,
            c.language,
            c.variant,
            {
                code: (c.variant != "edited_meta" if code == "no_edit_signs" else True)
                for code in bench.CHECKS
            },
            {},
            1.0,
            "checked",
            False,
            [],
            0.1,
        )
        for c in cases
    ]
    row = bench.confusion(cases, results)["no_edit_signs"]
    assert (row["tp"], row["fn"], row["fp"], row["tn"]) == (1, 2, 0, 5)
    assert bench.rates(row) == {
        "precision": 1.0,
        "recall": 1 / 3,
        "clean_pass": 1.0,
        "accuracy": 6 / 8,
    }
    assert bench.fast_track_numbers(results)["precision"] is None


def test_numbers_tell_two_receipts_of_one_app_apart():
    a = "11:07\n4G64%\nD17\n89.000 DT\nD17-4137\n13/10/2026 11:07"
    b = "12:34\n4G64%\nD17\n120.000 DT\nD17-4914\n08/10/202612:34"
    copy = "11:07\n4G64%\nD17\n89.000DT\nD17-4137\n13/10/202611:07"
    edited = "11:07\n4G64%\nD17\n250.000 DT\nD17-4137\n13/10/2026 11:07"
    assert number_tokens(a) == {"1107", "89000", "174137", "131020261107"}
    assert number_tokens("نومرو ٢٢ ٣٣٤ ٥٥٦") == {"22334556"}
    assert number_overlap(a, b, 2) == 0
    assert not same_content(a, b, 0.6, 2)
    assert same_content(a, copy, 0.6, 2)
    assert same_content(a, edited, 0.6, 2)
    assert same_content("a photo", b, 0.6, 2)


def test_two_chats_with_one_price_and_one_day_are_not_one_picture():
    one = "21:12\nCommande4914confirmee\nEnvoyez120DTparD17svp\nPaiementenvoyele08/10/2026"
    other = "21:15\nCommande5025confirmee\nEnvoyez120DTparD17svp\nPaiementenvoyele08/10/2026"
    assert number_overlap(one, other, 2) == 0.5
    assert not same_content(one, other, DEFAULTS["ai_reuse_min_number_overlap"], 2)
