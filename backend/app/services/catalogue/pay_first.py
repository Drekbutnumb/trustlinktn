from collections.abc import Iterable

from app.services.community.filters import normalize


def detect_pay_first(text: str, phrases: Iterable[str]) -> bool:
    haystack = f" {normalize(text or '')} "
    for phrase in phrases:
        needle = normalize(phrase)
        if needle and f" {needle} " in haystack:
            return True
    return False
