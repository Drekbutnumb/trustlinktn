"""Phone masking of the AI (services/ai/helpers.mask_phones, numbers.py, internal.preview): the
prediction log and the texts sent to the external AI. Dates, times and amounts are not phone
numbers; every way of writing a Tunisian number still is."""

import pytest

from app.services.ai import numbers
from app.services.ai.helpers import mask_phones, phone_spans
from app.services.ai.internal import preview

PHONE = "[phone]"

# Every common way of writing a Tunisian number (mobile and landline).
WRITTEN = [
    "98765432",
    "98 765 432",
    "98.765.432",
    "98-765-432",
    "98 76 54 32",
    "22 123 456",
    "71 234 567",
    "+21698765432",
    "+216 98 765 432",
    "+216 71 234 567",
    "0021698765432",
    "00216 98 765 432",
    "21698765432",
    "216 98 765 432",
    "٩٨٧٦٥٤٣٢",  # Arabic-Indic digits
    "۹۸۷۶۵۴۳۲",  # Persian digits
    "９８７６５４３２",  # noqa: RUF001 (full-width digits)
]

NOT_PHONES = [
    "2026-09-28",
    "2025-12-31",
    "2026-09-28T10:22:31+00:00",
    "2026-09-28T10:22:31.123456+00:00",
    "2026-09-28T22:15:03.218934+01:00",
    "2026-09-28T10:22:31Z",
    "2026-09-28 22:15",
    "٢٠٢٦-٠٩-٢٨",
    "10:22",
    "10:22:31",
    "10:22:31.123456",
    "25.12.2024",
    "25-12-2024",
    "28/09/2026",
    "25 000 000 DT",
    "24 500 000 TND",
    "21500000 dt",
    "45 900 000 millimes",
    "1.250.000 TND",
    "2 450,500 DT",
    "25 000 000 دينار",
    "٢٥ ٠٠٠ ٠٠٠ د.ت",  # noqa: RUF001 (Arabic-Indic zeros)
    "€ 21 500 000",
    "0.98765432",
    "01a1146f-c139-7902-9f46-168655f3e06d",
    "20261001-1234-7000-8000-000000000000",
]


@pytest.mark.parametrize("number", WRITTEN)
def test_every_written_form_of_a_number_is_masked(number):
    assert mask_phones(f"Appelez le {number} svp") == f"Appelez le {PHONE} svp"
    assert mask_phones(number) == PHONE
    assert "•••" in preview(f"tel {number}", 200) and number not in preview(number, 200)


@pytest.mark.parametrize("value", NOT_PHONES)
def test_dates_times_amounts_and_ids_are_not_phones(value):
    assert mask_phones(value) == value
    assert phone_spans(value) == []
    assert preview(f"le {value} ok", 200) == f"le {value} ok"


def test_a_number_next_to_a_date_time_or_amount_is_still_masked():
    assert (
        mask_phones("Livré le 2026-09-28, appelez le 98 765 432")
        == f"Livré le 2026-09-28, appelez le {PHONE}"
    )
    assert mask_phones("2026-09-28 98765432") == f"2026-09-28 {PHONE}"
    assert mask_phones("12:30 98765432") == f"12:30 {PHONE}"
    assert mask_phones("prix 45 DT 98 765 432") == f"prix 45 DT {PHONE}"
    assert mask_phones("2026-09-28T10:22:31Z tel:22123456") == f"2026-09-28T10:22:31Z tel:{PHONE}"
    # the number, then the price without a comma: the number is not taken for an amount
    assert mask_phones("Tel 98 765 432 150 DT") == f"Tel {PHONE} 150 DT"
    assert preview("Tel 98 765 432 150 DT", 200) == "Tel ••• DT"


def test_a_number_inside_a_word_or_a_link_stays_as_before():
    assert mask_phones("tel98765432") == f"tel{PHONE}"  # a phone keyword glued to it
    assert mask_phones("store_22123456 sur Instagram") == "store_22123456 sur Instagram"


def test_the_community_photo_answer_keeps_its_dates():
    match = {
        "media_id": "01a1146f-c139-7902-9f46-168655f3e06d",
        "fact": "seen_earlier_on",
        "first_seen": "2026-09-28",
        "first_seen_at": "2026-09-28T10:22:31.123456+00:00",
        "handle": "chic.store 98 765 432",
    }
    masked = {k: mask_phones(v) for k, v in match.items()}
    assert masked["first_seen"] == "2026-09-28"
    assert masked["first_seen_at"] == match["first_seen_at"]
    assert masked["media_id"] == match["media_id"]
    assert masked["handle"] == f"chic.store {PHONE}"


def test_blanking_keeps_the_length_and_the_digits_around():
    text = "le 2026-09-28 à 22:15, 45 DT, tel ٩٨٧٦٥٤٣٢"
    blank = numbers.blanked(text)
    assert len(blank) == len(text)
    assert blank.endswith("98765432") and "2026" not in blank and "22:15" not in blank
    assert [text[a:b] for a, b in numbers.shapes(text)] == ["2026-09-28", "22:15", "45 DT"]
    assert numbers.blanked(None) == "" and numbers.shapes("") == []


def test_card_and_account_numbers_stay_hidden_in_the_preview():
    assert preview("carte 4111 1111 1111 1111 refusée", 200) == "carte ••• refusée"
    assert preview("RIB 08 006 0123456789012 34", 200) == "RIB •••"
