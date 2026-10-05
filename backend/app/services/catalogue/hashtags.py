"""One key per hashtag (CAT-4, CAT-7): a store writes "#Lin", "#kattan" or "#كتان", a buyer
searches "lin": the same key, so the same products.

`hashtag_key(raw)`: the shop-hashtag normaliser (no "#", NFKC, case-folded, letters, digits, "_"),
then the Derja base normaliser (accents and Arabic marks dropped, hamza forms unified, Arabizi
digits inside words become letters), then the Marché's own word list (`data/hashtag_terms.json`:
spellings to one canonical word). Deliberately not the AI's live glossary: a stored key must never
change under a product when someone edits the glossary. Changing the word list changes keys:
re-key the products in a migration then.

A hashtag is a whole key: "lin" finds #lin, never "Maison Lina" (the search matches keys exactly).
"""

import json
from functools import lru_cache
from pathlib import Path

from app.services.ai.derja import tokens
from app.services.store_details import normalise_hashtag

TERMS_FILE = Path(__file__).resolve().parent / "data" / "hashtag_terms.json"


@lru_cache
def _terms() -> dict[str, str]:
    raw: dict[str, list[str]] = json.loads(TERMS_FILE.read_text(encoding="utf-8"))
    out: dict[str, str] = {}
    for canonical, variants in raw.items():
        canon = "".join(tokens(canonical))
        for v in [canonical, *variants]:
            out.setdefault("".join(tokens(normalise_hashtag(v))), canon)
    return out


def hashtag_key(raw: str) -> str:
    """The stored / searched key of a hashtag or of one search word ("" when nothing is left)."""
    base = "".join(tokens(normalise_hashtag(raw)))
    return _terms().get(base, base)
