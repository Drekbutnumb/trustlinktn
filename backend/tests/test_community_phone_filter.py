"""The community filter's phone search (services/community/filters.find_phone_numbers): it runs on
every public text (posts, comments, display names, conversations, hashtags: hard rule "no phone
numbers"). Dates, times, ids and round amounts with their currency are not numbers (the shapes of
services/ai/numbers.py, strict); every written form of a Tunisian number still is, and a currency
or a decimal point is not a way to post one."""

import pytest

from app.services.ai import numbers
from app.services.community import filters
from app.services.community.filters import (
    PHONE_BLOCKED,
    check_one_word,
    find_phone_digits,
    find_phone_numbers,
)
from app.services.settings import DEFAULTS

WORDS = DEFAULTS["label_words"]

# Every common way of writing a Tunisian number (mobile and landline), whole span found.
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
    "٩٨ ٧٦٥ ٤٣٢",
    "٢٢ ١٢٣ ٤٥٦",
    "۹۸۷۶۵۴۳۲",  # Persian digits
    "９８７６５４３２",  # noqa: RUF001 (full-width digits)
    "2 2 1 2 3 4 5 6",
]

# The same numbers inside Arabizi / Derja / Arabic sentences: (text, the number found).
IN_SENTENCES = [
    ("kalamni 3al 98 765 432", "98 765 432"),
    ("mta3 22 123 456", "22 123 456"),
    ("b3athli 3la +216 98 765 432", "+216 98 765 432"),
    ("noumrou: 22 123 456", "22 123 456"),
    ("a3tini 98765432 nkalmek", "98765432"),
    ("wtsp 98.765.432", "98.765.432"),
    ("nomro98765432", "98765432"),  # glued to an Arabizi phone word
    ("wtsp98765432", "98765432"),
    ("رقمي ٩٨٧٦٥٤٣٢", "٩٨٧٦٥٤٣٢"),
    ("رقم٩٨٧٦٥٤٣٢", "٩٨٧٦٥٤٣٢"),  # glued to the Arabic word
    ("Livré le 2026-09-28, appelez le 98 765 432", "98 765 432"),
    ("2026-09-28 98765432", "98765432"),
    ("12:30 98765432", "98765432"),
    ("prix 45 DT 98 765 432", "98 765 432"),
    ("Tel 98 765 432 150 DT", "98 765 432"),  # the number, then the price
    # a currency or a decimal point does not turn a number into an amount
    ("98 765 432 DT", "98 765 432"),
    ("98765432 dt", "98765432"),
    ("0.98765432", "0.98765432"),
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
    "01a1146f-c139-7902-9f46-168655f3e06d",
    "20261001-1234-7000-8000-000000000000",
    "commande du 2026-09-28 à 14:05, total 21 500 000 millimes",
    "J'ai payé 25 000 000 DT le 2026-09-28",
]


@pytest.mark.parametrize("number", WRITTEN)
def test_every_written_form_of_a_number_is_found(number):
    text = f"Appelez le {number} svp"
    assert [text[a:b] for a, b in find_phone_numbers(text)] == [number]
    assert [number[a:b] for a, b in find_phone_numbers(number)] == [number]


@pytest.mark.parametrize("text,number", IN_SENTENCES)
def test_numbers_in_sentences_are_found(text, number):
    assert [text[a:b] for a, b in find_phone_numbers(text)] == [number]


@pytest.mark.parametrize("value", NOT_PHONES)
def test_dates_times_amounts_and_ids_are_not_numbers(value):
    assert find_phone_numbers(value) == []
    assert find_phone_numbers(f"le {value} ok") == []


def test_the_digit_search_alone_still_reads_them_as_numbers():
    """What changed: the shapes are blanked first (strict); the digit search itself is the same."""
    assert find_phone_digits("2026-09-28") == [(0, 10)]
    assert find_phone_digits("25 000 000 DT") == [(0, 10)]


def test_strict_shapes_are_fewer_than_the_ais():
    """The AI masking (non-strict) takes "98 765 432 DT" for an amount and "0.98765432" for a
    score; the community filter (strict) does not."""
    for text in ("98 765 432 DT", "0.98765432"):
        assert numbers.shapes(text) and not numbers.shapes(text, strict=True)
    for text in ("25 000 000 DT", "2026-09-28", "10:22:31"):
        assert numbers.shapes(text) == numbers.shapes(text, strict=True) == [(0, len(text))]


@pytest.mark.parametrize("text", [f"Mon numéro {n}" for n in WRITTEN[:6]] + ["98 765 432 DT"])
def test_every_public_text_still_blocks_a_number(text):
    """Posts, comments, display names and conversations go through _check (check_text /
    ensure_allowed / guards); hashtags through check_one_word."""
    check = filters._check(text, WORDS, block_labels=True)
    assert check.blocked_code == PHONE_BLOCKED and check.suggest == "remove_phone"
    assert check_one_word(text, WORDS).blocked_code == PHONE_BLOCKED


def test_a_post_with_dates_and_round_prices_is_allowed():
    text = "Commandé le 2026-09-28 à 14:05, livré le 30/09/2026. Voiture à 25 000 000 DT."
    assert filters._check(text, WORDS, block_labels=True).blocked_code is None


def test_hashtags_keep_their_glued_digit_rule():
    assert check_one_word("boutique22123456", WORDS).blocked_code == PHONE_BLOCKED
    assert check_one_word("soldes2026", WORDS).blocked_code is None
