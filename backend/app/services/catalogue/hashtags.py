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
    base = "".join(tokens(normalise_hashtag(raw)))
    return _terms().get(base, base)
