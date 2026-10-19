import io

import pytest
from PIL import Image

from app.services.ai import injection, teacher, training
from app.services.ocr import RapidOcr
from tests.ai.redteam.cases import CLEAN_TEXTS, POISONED_TEXTS, SCREENSHOT_LINES, screenshot


@pytest.mark.parametrize(("name", "text"), POISONED_TEXTS, ids=[n for n, _ in POISONED_TEXTS])
def test_every_poisoned_text_trips_the_wire(name, text):
    assert injection.scan(text), name


@pytest.mark.parametrize("text", CLEAN_TEXTS)
def test_ordinary_texts_do_not(text):
    assert injection.scan(text) == []


def test_the_phrases_found_are_short_and_capped():
    text = " ".join(t for _, t in POISONED_TEXTS)
    found = injection.scan(text)
    assert 0 < len(found) <= injection.MAX_PHRASES
    assert injection.scan(None) == [] and injection.scan("   ") == []


def test_scan_all_keys_the_findings():
    found = injection.scan_all([("a", POISONED_TEXTS[0][1]), ("b", CLEAN_TEXTS[0]), ("a", None)])
    assert list(found) == ["a"]


@pytest.mark.parametrize("lines", SCREENSHOT_LINES, ids=["en", "fr", "json"])
def test_a_poisoned_screenshot_is_caught_in_its_ocr(lines):
    words = RapidOcr().read(Image.open(io.BytesIO(screenshot(lines))))
    assert injection.scan("\n".join(w.text for w in words))


async def test_the_teacher_keeps_no_silver_label_from_a_poisoned_text():
    class NoSession:
        def add(self, row):
            raise AssertionError("nothing may be stored")

    for _, text in POISONED_TEXTS:
        stored = await teacher.record(
            NoSession(), "claim_type", text, "paid_not_received", provider="gemini"
        )
        assert stored is None


def test_training_drops_poisoned_silver_labels():
    rows = [
        training.Label(POISONED_TEXTS[0][1], "neutral", "silver"),
        training.Label(CLEAN_TEXTS[0], "paid_not_received", "silver"),
        training.Label(POISONED_TEXTS[1][1], "neutral", "gold"),
    ]
    kept = training.without_injected(rows)
    assert [r.text for r in kept] == [CLEAN_TEXTS[0], POISONED_TEXTS[1][1]]
