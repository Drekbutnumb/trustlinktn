"""The OCR benchmark's own logic (scripts/ocr_benchmark.py): Arabic drawn as a phone draws it,
the expected text kept exact, and the measures."""

import unicodedata

import pytest

from scripts import ocr_benchmark as bench


def test_arabic_is_shaped_into_joined_letters():
    shaped = bench._shape("سلام")
    assert all(0xFE70 <= ord(c) <= 0xFEFC for c in shaped)
    assert unicodedata.normalize("NFKC", shaped) == "سلام"  # lam + alef -> one ligature
    assert len(shaped) == 3


@pytest.mark.parametrize(
    ("text", "drawn"),
    [
        ("Tel 22 123 456", "Tel 22 123 456"),  # left to right: untouched
        ("Salam, نحب robe", "Salam, " + bench._shape("نحب")[::-1] + " robe"),
        # A phone number after Arabic words: its groups come out in reversed order.
        ("على 22 123 456", "456 123 22 " + bench._shape("على")[::-1]),
        ("الكوموند 7731", "7731 " + bench._shape("الكوموند")[::-1]),
        ("12/09/2026 وصل", bench._shape("وصل")[::-1] + " 12/09/2026"),
    ],
)
def test_visual_order_follows_the_bidi_rules(text, drawn):
    assert bench.visual(text) == drawn


def test_visual_matches_python_bidi_when_installed():
    bidi = pytest.importorskip("bidi")  # PaddleX's dependency (extra ocr-paddle)
    lines = [
        "ابعثلي على 55 443 322",
        "120 د.ت والتوصيل 7 د.ت",
        "Taille M ولا L ؟",
        "تمام، livraison 7 DT",
        "نومرو الليفرور ٢٢ ٣٣٤ ٥٥٦",
        "إيه موجودة، السوم 75 دينار",
    ]
    for line in lines:
        assert bench.visual(line) == bidi.get_display(bench._shape(line)), line


def test_drawn_set_keeps_the_written_text(tmp_path):
    written = bench.draw(tmp_path)
    assert 20 <= len(written) <= 30
    stems = {p.stem for p in written}
    assert {"chat-arabic-01", "chat-arabizi-01", "chat-french-01", "chat-mixed-01"} <= stems
    assert any(s.endswith("-reposted") for s in stems)
    expected = (tmp_path / "chat-arabic-01.txt").read_text(encoding="utf-8").splitlines()
    assert "ابعثلي على 55 443 322" in expected  # what was written, not what was drawn
    assert expected[0] == "14:32"
    tracking = (tmp_path / "tracking-02.txt").read_text(encoding="utf-8")
    assert "Statut : تم التسليم" in tracking
    all_text = "".join(p.with_suffix(".txt").read_text(encoding="utf-8") for p in written)
    assert not any(0xFB50 <= ord(c) <= 0xFEFC for c in all_text)
    assert len(bench.phones_in_text(all_text)) >= 10


def test_reading_order_is_rows_then_left_to_right():
    items = [(450, 7, 26, "4G"), (11, 8, 26, "14:32"), (70, 56, 30, "Lina"), (25, 140, 24, "x")]
    assert [t for *_, t in bench.reading_order(items)] == ["14:32", "4G", "Lina", "x"]


def test_measures():
    assert bench.distance("kitten", "sitting") == 3
    assert bench.distance("", "abc") == 3
    found = bench.projections("Tel ٢٢ 123, السلام é")
    assert found == {
        "all": "tel22123,السلامé",
        "arabic": "السلام",
        "latin": "telé",
        "digits": "22123",
    }
    s = bench.score(
        "a.jpg", "rapid", 0.1, "BoutiqueLina\nTel22123456", "Boutique Lina\nTel 22 123 456"
    )
    assert s.accuracy("all") == 1.0  # spaces are not counted here...
    assert s.words == (0, 6)  # ...but they are for words
    assert s.phones_found == s.phones_expected == ["+21622123456"]
    assert s.accuracy("arabic") is None
    wrong = bench.score("b.jpg", "rapid", 0.1, "322 443 55 ىلع", "على 55 443 322")
    assert wrong.phone_hits == 0 and wrong.phone_extra == 1
    assert wrong.accuracy("arabic") == pytest.approx(1 / 3)


def test_report_groups_and_totals():
    scores = [
        bench.score("drawn/chat-arabic-01.jpg", "paddle", 0.3, "على 55", "على 55"),
        bench.score("drawn/chat-arabic-01-reposted.jpg", "paddle", 0.2, "على", "على 55"),
        bench.score("real/one.png", "paddle", 0.5, "Tel 22 123 456", None),
    ]
    assert [bench.group_of(s.image) for s in scores] == ["chat-arabic", "chat-arabic", "real"]
    t = bench.totals(scores)
    paddle = t["engines"]["paddle"]
    assert paddle["images"] == 3 and paddle["with_expected"] == 2
    assert paddle["phones_found"] == 1  # the real screenshot's number is counted as read
    assert paddle["acc_digits"] == 0.5
    report = bench.markdown(scores, {"paddle": {"engine": "paddle", "load_seconds": 1.0}})
    assert "| real | `paddle` |" in report and "| reposted | `paddle` |" in report
