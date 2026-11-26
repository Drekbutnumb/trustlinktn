import types
from datetime import date

from app.services.evidence_kind import looks_like, taken_on
from app.services.ocr import dates_in_text

RATIOS = (1.778, 2.164)
CHAT_LINES = ("shildaa_fashion_store", "Business chat", "JUL18,2023", "Fama hedhi xs !")
CHAT = "\n".join((*CHAT_LINES, "Taille S", "Disponible", "Nheb nakhoha"))


def ev(**kw):
    base = {
        "mime": "image/png",
        "processing_status": "done",
        "exif": None,
        "ocr_text": None,
        "extracted_fields": None,
        "width": 1170,
        "height": 2532,
        "kind_code": "item_photo",
    }
    return types.SimpleNamespace(**{**base, **kw})


def test_a_screen_shaped_picture_full_of_text_without_camera_data_is_a_screenshot():
    assert looks_like(ev(ocr_text=CHAT), RATIOS, 0.02) == "screenshot"


def test_camera_data_or_little_text_means_a_photo():
    camera = {"exif": {"Make": "Samsung", "Model": "A54"}}
    assert looks_like(ev(ocr_text=CHAT, exif=camera), RATIOS, 0.02) == "photo"
    assert looks_like(ev(ocr_text="ZARA"), RATIOS, 0.02) == "photo"
    assert looks_like(ev(ocr_text=CHAT, width=1000, height=1000), RATIOS, 0.02) == "photo"


def test_no_answer_before_the_picture_is_read_or_for_a_video():
    assert looks_like(ev(processing_status="pending", ocr_text=CHAT), RATIOS, 0.02) is None
    assert looks_like(ev(mime="video/mp4"), RATIOS, 0.02) is None


def test_the_day_a_photo_or_a_video_was_taken():
    assert taken_on(ev(exif={"exif": {"DateTimeOriginal": "2026:11:19 18:02:11"}})) == date(
        2026, 11, 19
    )
    assert taken_on(ev(mime="video/mp4", exif={"created": "2026-11-20T09:15:00Z"})) == date(
        2026, 11, 20
    )
    assert taken_on(ev(exif={"exif": {"DateTimeOriginal": "0000:00:00 00:00:00"}})) is None
    assert taken_on(ev()) is None


def test_english_month_first_dates_are_read_even_glued_by_the_ocr():
    assert dates_in_text("JUL18,2023", 2026) == [date(2023, 7, 18)]
    assert dates_in_text("Jul 18, 2023", 2026) == [date(2023, 7, 18)]
    assert dates_in_text("March 3rd 2024", 2026) == [date(2024, 3, 3)]
    assert dates_in_text("18 juil. 2023", 2026) == [date(2023, 7, 18)]
    assert dates_in_text("rue 12, 2023", 2026) == []
