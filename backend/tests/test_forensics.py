import io

import pytest
from PIL import Image

from app.demo import art
from app.services import forensics
from app.services.ocr import RapidOcr
from app.services.settings import DEFAULTS


def params(**over) -> forensics.Params:
    p = forensics.Params(
        status_bar_share=DEFAULTS["forensics_status_bar_share"],
        clock_tolerance_minutes=DEFAULTS["forensics_clock_tolerance_minutes"],
        day_words=tuple(DEFAULTS["forensics_day_words"]),
        ela_qualities=tuple(DEFAULTS["forensics_ela_qualities"]),
        ela_factor=DEFAULTS["forensics_ela_factor"],
        ela_min_level=DEFAULTS["forensics_ela_min_level"],
        ela_min_lines=DEFAULTS["forensics_ela_min_lines"],
        ela_heat_gain=DEFAULTS["forensics_ela_heat_gain"],
        screen_ratios=tuple(DEFAULTS["forensics_screen_ratios"]),
        ratio_tolerance=DEFAULTS["forensics_ratio_tolerance"],
        screenshot_kinds=tuple(DEFAULTS["forensics_screenshot_kinds"]),
    )
    return forensics.Params(**{**p.__dict__, **over})


def word(i: int, text: str, y: int, h: int = 20) -> dict:
    return {"id": f"w{i}", "text": text, "box": [10, y, 100, h]}


@pytest.fixture(scope="module")
def ocr():
    return RapidOcr()


def read(ocr, data: bytes) -> tuple[Image.Image, list[dict]]:
    img = Image.open(io.BytesIO(data))
    words = [
        {"id": w.id, "text": w.text, "box": [w.box.x, w.box.y, w.box.w, w.box.h]}
        for w in ocr.read(img)
    ]
    return img, words


def test_times_are_read_in_24h_and_12h():
    assert forensics.times_in("vu à 14:05") == [14 * 60 + 5]
    assert forensics.times_in("9h12 puis 2:30 PM") == [9 * 60 + 12, 14 * 60 + 30]
    assert forensics.times_in("12:10 am") == [10]
    assert forensics.times_in("64.000 DT") == []


def test_a_status_bar_clock_earlier_than_the_messages_is_a_sign():
    words = [word(0, "09:12", 5), word(1, "Bonjour", 200), word(2, "14:05", 240)]
    sign = forensics.clock_sign(words, 960, params())
    assert sign.code == "clock_before_messages"
    assert sign.params == {"clock": "09:12", "latest": "14:05", "minutes": 293}
    assert sign.words == ["w0", "w2"]


@pytest.mark.parametrize(
    "lines",
    [
        [word(0, "19:05", 5), word(1, "14:05", 240)],
        [word(0, "09:12", 5), word(1, "Hier", 150), word(2, "14:05", 240)],
        [word(0, "09:12", 5), word(1, "12/10/2026", 150), word(2, "14:05", 240)],
        [word(0, "09:12", 5), word(1, "Bonjour", 240)],
        [word(0, "Bonjour", 240), word(1, "14:05", 300)],
    ],
)
def test_no_clock_sign_when_the_times_agree_or_cannot_be_compared(lines):
    assert forensics.clock_sign(lines, 960, params()) is None


def test_a_cropped_chat_is_a_sign_but_a_phone_screen_is_not():
    p = params()
    assert forensics.ratio_sign(540, 960, "chat_screenshot", p) is None
    assert forensics.ratio_sign(1080, 2400, "chat_screenshot", p) is None
    sign = forensics.ratio_sign(500, 500, "chat_screenshot", p)
    assert sign.code == "not_a_screen_ratio" and sign.params["ratio"] == 1.0
    assert forensics.ratio_sign(500, 500, "item_photo", p) is None


def test_a_pasted_amount_line_is_compressed_differently(ocr):
    when = "12/10/2026 18:42"
    forged = art.forged_payment("D17", "64.000", "D17-71946", "Bijoux H.", when)
    img, words = read(ocr, forged)
    result = forensics.analyse(img, words, "payment_receipt", params())
    [sign] = result.signs
    assert sign.code == "line_compressed_differently"
    amount = next(w for w in words if "64" in w["text"] and "DT" in w["text"].upper())
    assert sign.words == [amount["id"]]
    assert result.heat and Image.open(io.BytesIO(result.heat)).size == img.size
    assert result.ela_quality in DEFAULTS["forensics_ela_qualities"]


@pytest.mark.parametrize(
    "data",
    [
        art.payment_screenshot("D17", "64.000", "D17-71946", "Bijoux H.", "12/10/2026 18:42"),
        art.chat_screenshot("shop.demo", [("them", "Bonjour"), ("me", "Je paie 64 DT")]),
        art.receipt_photo("Reçu D17", "64.000", "R-1", "Bijoux"),
        art.edited(art.payment_screenshot("D17", "9.000", "R", "X", "1/1/2026 10:00"), "GIMP"),
    ],
    ids=["payment", "chat", "receipt", "exif_only"],
)
def test_untouched_pictures_show_no_sign(ocr, data):
    img, words = read(ocr, data)
    assert forensics.analyse(img, words, "chat_screenshot", params()).signs == []


def test_too_few_lines_are_not_compared():
    assert forensics.ela_sign({"w0": 9.0, "w1": 1.0, "w2": 1.0}, params()) is None
    sign = forensics.ela_sign({"w0": 9.0, "w1": 1.0, "w2": 1.0, "w3": 1.2}, params())
    assert sign.words == ["w0"] and sign.params["lines"] == 1


def test_only_known_signs_are_read_back():
    fields = {
        "forensics": {
            "signs": [{"code": "clock_before_messages", "params": {}}, {"code": "verdict"}]
        }
    }
    assert [s["code"] for s in forensics.signs_of(fields)] == ["clock_before_messages"]
    assert forensics.signs_of(None) == [] and forensics.facts_of({}) is None
