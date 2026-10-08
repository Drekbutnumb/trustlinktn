"""Number shapes that are never phone numbers, blanked before a phone search.

The phone search (community/filters.find_phone_numbers) reads any 8 digits joined by short
separators as a Tunisian number, so an ISO date ("2026-09-28" = 20260928), the fraction of a
time stamp ("10:22:31.123456"), an amount ("25 000 000 DT") or the decimals of a score
("0.98765432") came out as "[phone]" in the prediction log and in the texts sent to the external
AI. These shapes are blanked first (same length, so spans found in the blanked text are the
original text's):
- ISO dates and date-times (year 19xx/20xx, a real month and day, optional time and zone),
  and day-first dates with a 4-digit year (25.12.2024, 25-12-2024, 25/12/2024);
- clock times (hh:mm, hh:mm:ss, with fractions of a second);
- money amounts written with their currency (DT, TND, dinars, millimes, د.ت, دينار, €, EUR, $),
  unless a phone number sits inside the digits ("98 765 432 150 DT" keeps its number);
- decimal fractions of 0 ("0.98765432") not followed by more digit groups;
- ids (UUIDs).
A real number written next to one of them is still found: the blank breaks the digit chain
without gluing letters to it. When in doubt a shape is NOT blanked (masking too much is safe,
masking too little is not): "98 765 432" stays a phone number, "98 765 432 DT" is an amount.

strict=True (the community filter, community/filters.find_phone_numbers: every public text, the
hard rule "no phone numbers"): blocking too much is safe there, and a currency must not be a way
to post a number. An amount whose digits read as a phone number is an amount only when it is
round (its digits end in "00": "25 000 000 DT", "21500000 dt"); "98 765 432 DT" stays a number.
A fraction of 0 ("0.98765432") stays a number too. Dates, times and ids are the same.
"""

import re
from collections.abc import Callable

# Arabic-Indic, Extended (Persian) and full-width digits -> ASCII, one char for one char.
_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹０１２３４５６７８９", "0123456789" * 3)
# Not a digit, not a separator of the phone search, not a letter (a letter glued to digits
# makes them part of a word): a blanked shape never joins or hides the digits next to it.
FILLER = "#"

_ISO_DATE_TIME = (
    r"(?<![\d+])(?:19|20)\d{2}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])"
    r"(?:[T ](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:[.,]\d{1,9})?)?"
    r"(?:Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)?)?(?!\d)"
)
# day first, the same separator twice, a 4-digit year: 25.12.2024, 25-12-2024, 25/12/2024
_DAY_FIRST_DATE = (
    r"(?<![\d+.,/-])(?:0?[1-9]|[12]\d|3[01])(?P<sep>[./-])(?:0?[1-9]|1[0-2])(?P=sep)"
    r"(?:19|20)\d{2}(?![\d.,/-]\d)(?!\d)"
)
_TIME = r"(?<![\d:])(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:[.,]\d{1,9})?)?(?![\d:])"
_CURRENCY = (
    r"(?:dt|tnd|dinars?|millimes?|eur|euros?|usd|€|\$|د\.?\s?ت|دينار|دنانير|مليم)"
    r"(?![^\W\d_])"
)
# "25 000 000", "1.250.000,500", "21500000", "45,500"
# thousands separators: space, dot and the no-break spaces phones and apps write
_THOUSANDS = " ." + chr(0xA0) + chr(0x202F)
_AMOUNT_NUMBER = r"(?:\d{1,3}(?:[" + _THOUSANDS + r"]\d{3})+(?:,\d{1,3})?|\d+(?:[.,]\d{1,3})?)"
_AMOUNT = (
    rf"(?<![\d+.,]){_AMOUNT_NUMBER}\s?{_CURRENCY}"
    rf"|(?:€|\$)\s?{_AMOUNT_NUMBER}(?![\d.,]|[ \-]\d)"
)
_FRACTION = r"(?<![\d.,])0[.,]\d+(?![\d.,]|[ \-]\d)"
_UUID = r"(?<![0-9a-z-])[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?![0-9a-z-])"

_NOT_A_PHONE = re.compile(
    f"(?P<uuid>{_UUID})|(?P<date>{_ISO_DATE_TIME})|(?P<day_first>{_DAY_FIRST_DATE})"
    f"|(?P<time>{_TIME})"
    f"|(?P<amount>{_AMOUNT})|(?P<fraction>{_FRACTION})",
    re.IGNORECASE,
)


def ascii_digits(text: str) -> str:
    """Every digit as an ASCII digit (same length)."""
    return text.translate(_DIGITS)


def _phone_finder() -> Callable[[str], list[tuple[int, int]]]:
    # the digit search alone (it does not blank these shapes itself: no loop)
    from app.services.community.filters import find_phone_digits

    return find_phone_digits


_ROUND_END = "00"


def _hides_a_phone(amount: str, strict: bool = False) -> bool:
    """A phone number inside an amount's digits that is not the whole number
    ("98 765 432 150 DT": the number, then the price). strict: any phone number in its digits,
    unless the amount is round ("25 000 000 DT")."""
    digits = [i for i, ch in enumerate(amount) if ch.isdigit()]
    first, last = digits[0], digits[-1] + 1
    phones = _phone_finder()(amount)
    if any(start > first or end < last for start, end in phones):
        return True
    if strict and phones:
        return not "".join(amount[i] for i in digits).endswith(_ROUND_END)
    return False


def _kept(m: re.Match, strict: bool = False) -> bool:
    if m.lastgroup == "fraction":
        return not strict
    return m.lastgroup != "amount" or not _hides_a_phone(m.group(0), strict)


def shapes(text: str | None, *, strict: bool = False) -> list[tuple[int, int]]:
    """Spans of the number shapes that are not phone numbers (dates, times, amounts...)."""
    if not text:
        return []
    return [m.span() for m in _NOT_A_PHONE.finditer(ascii_digits(text)) if _kept(m, strict)]


def blanked(text: str | None, *, strict: bool = False) -> str:
    """The text with ASCII digits and those shapes blanked (same length as `text`)."""
    if not text:
        return ""
    return _NOT_A_PHONE.sub(
        lambda m: FILLER * len(m.group(0)) if _kept(m, strict) else m.group(0),
        ascii_digits(text),
    )
