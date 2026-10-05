"""A store's message that asks to be paid before delivery (CAT-8).

The Marché is paid at delivery only: no money passes through the site, and a store that asks for
money first in a message is a fact worth a warning under that message. The message is never
blocked or hidden: the buyer reads it with the warning ("a payment before delivery is asked:
paying at delivery is the rule here").

Matching is deterministic and the same on both sides: whole words, without accents or case, Arabic
letter variants unified, Arabizi digits read as letters (the text rules' own `normalize`). The
phrases are the setting `pay_first_phrases` (fr / ar / Derja / en), edited by admins without code.
"""

from collections.abc import Iterable

from app.services.community.filters import normalize


def detect_pay_first(text: str, phrases: Iterable[str]) -> bool:
    """True when the text holds one of the phrases (whole words)."""
    haystack = f" {normalize(text or '')} "
    for phrase in phrases:
        needle = normalize(phrase)
        if needle and f" {needle} " in haystack:
            return True
    return False
