import re
from collections.abc import Callable

_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹０１２３４５６７８９", "0123456789" * 3)
FILLER = "#"

_ISO_DATE_TIME = (
    r"(?<![\d+])(?:19|20)\d{2}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])"
    r"(?:[T ](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:[.,]\d{1,9})?)?"
    r"(?:Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)?)?(?!\d)"
)
_DAY_FIRST_DATE = (
    r"(?<![\d+.,/-])(?:0?[1-9]|[12]\d|3[01])(?P<sep>[./-])(?:0?[1-9]|1[0-2])(?P=sep)"
    r"(?:19|20)\d{2}(?![\d.,/-]\d)(?!\d)"
)
_TIME = r"(?<![\d:])(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:[.,]\d{1,9})?)?(?![\d:])"
_CURRENCY = (
    r"(?:dt|tnd|dinars?|millimes?|eur|euros?|usd|€|\$|د\.?\s?ت|دينار|دنانير|مليم)"
    r"(?![^\W\d_])"
)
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
    return text.translate(_DIGITS)


def _phone_finder() -> Callable[[str], list[tuple[int, int]]]:
    from app.services.community.filters import find_phone_digits

    return find_phone_digits


_ROUND_END = "00"


def _hides_a_phone(amount: str, strict: bool = False) -> bool:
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
    if not text:
        return []
    return [m.span() for m in _NOT_A_PHONE.finditer(ascii_digits(text)) if _kept(m, strict)]


def blanked(text: str | None, *, strict: bool = False) -> str:
    if not text:
        return ""
    return _NOT_A_PHONE.sub(
        lambda m: FILLER * len(m.group(0)) if _kept(m, strict) else m.group(0),
        ascii_digits(text),
    )
