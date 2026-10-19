# ruff: noqa: RUF001

import json
import re
import time
import unicodedata
from collections.abc import Iterable
from dataclasses import dataclass, field
from functools import lru_cache
from hashlib import sha256
from pathlib import Path

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.ai import DerjaTerm

DATA_DIR = Path(__file__).resolve().parent / "data"
GLOSSARY_FILE = DATA_DIR / "derja_glossary.json"
NORMALIZER_VERSION = 1
GLOSSARY_TTL_SECONDS = 60

_ARABIZI = {"2": "a", "3": "a", "5": "kh", "7": "h", "8": "gh", "9": "q"}
_ARABIC_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")
_LETTER_MAP = str.maketrans(
    {
        "ٱ": "ا",
        "ى": "ي",
        "ة": "ه",
        "ی": "ي",
        "ک": "ك",
        "ڨ": "ق",
        "گ": "ق",
        "ڤ": "ف",
        "پ": "ب",
        "ـ": "",
        "،": ",",
        "؛": ";",
        "؟": "?",
    }
)
_NUMBER_WITH_UNIT = re.compile(
    r"^\d+(?:[.,]\d+)?(?:dt|d|tnd|dinars?|mil|millimes?|m|kg|g|gr|km|cm|mm|ml|l|x|xs|xl|xxl|"
    r"eme|er|ere|e|h|min|mn|j|jours?|ans?|mois|k|p|pcs|go|gb|mo|mb)?$"
)
_LATIN = re.compile(r"[a-z]")
_TOKEN = re.compile(r"[^\W_]+|[@+]", re.UNICODE)
_REPEATS = re.compile(r"([^\W\d_])\1{2,}")
_AR_PREFIXES = ("وال", "بال", "فال", "كال", "لل", "ال", "و", "ب")
_LATIN_PREFIXES = ("el", "l")


def _arabizi_token(token: str) -> str:
    if not _LATIN.search(token) or _NUMBER_WITH_UNIT.match(token):
        return token
    chars = list(token)
    convert = [False] * len(chars)
    changed = True
    while changed:
        changed = False
        for i, c in enumerate(chars):
            if convert[i] or c not in _ARABIZI:
                continue
            for j in (i - 1, i + 1):
                if 0 <= j < len(chars) and (
                    ("a" <= chars[j] <= "z") or (convert[j] and chars[j] in _ARABIZI)
                ):
                    convert[i] = changed = True
                    break
    return "".join(_ARABIZI[c] if convert[i] else c for i, c in enumerate(chars))


def base_normalize(text: str) -> str:
    if not text:
        return ""
    text = unicodedata.normalize("NFKD", text.translate(_LETTER_MAP))
    text = "".join(c for c in text if not unicodedata.combining(c))
    text = _REPEATS.sub(r"\1", text.casefold().translate(_ARABIC_DIGITS))
    return " ".join(_arabizi_token(t) for t in _TOKEN.findall(text))


def tokens(text: str) -> list[str]:
    return base_normalize(text).split()


@dataclass(frozen=True)
class Glossary:
    phrases: dict[tuple[str, ...], str] = field(default_factory=dict)
    max_len: int = 1
    version: str = "empty"

    @classmethod
    def from_pairs(cls, pairs: Iterable[tuple[str, str]]) -> "Glossary":
        phrases: dict[tuple[str, ...], str] = {}
        for term, canonical in pairs:
            key = tuple(tokens(term))
            canon = "".join(tokens(canonical))
            if key and canon and key not in phrases:
                phrases[key] = canon
        max_len = max((len(k) for k in phrases), default=1)
        digest = sha256(
            json.dumps(sorted((" ".join(k), v) for k, v in phrases.items())).encode()
        ).hexdigest()[:12]
        return cls(phrases=phrases, max_len=max_len, version=digest)

    def pairs(self) -> list[tuple[str, str]]:
        return sorted((" ".join(k), v) for k, v in self.phrases.items())

    def _single(self, token: str) -> str | None:
        hit = self.phrases.get((token,))
        if hit is not None:
            return hit
        prefixes = _AR_PREFIXES if not _LATIN.search(token) else _LATIN_PREFIXES
        for p in prefixes:
            if token.startswith(p) and len(token) - len(p) >= 3:
                hit = self.phrases.get((token[len(p) :],))
                if hit is not None:
                    return hit
        return None

    def apply(self, words: list[str]) -> list[str]:
        if not self.phrases:
            return words
        out: list[str] = []
        i = 0
        while i < len(words):
            for n in range(min(self.max_len, len(words) - i), 1, -1):
                hit = self.phrases.get(tuple(words[i : i + n]))
                if hit is not None:
                    out.append(hit)
                    i += n
                    break
            else:
                single = self._single(words[i])
                out.append(single if single is not None else words[i])
                i += 1
        return out


def normalize_derja(text: str, glossary: Glossary | None = None) -> str:
    g = glossary if glossary is not None else current_glossary()
    return " ".join(g.apply(tokens(text)))


@lru_cache
def seed_entries() -> tuple[dict, ...]:
    data = json.loads(GLOSSARY_FILE.read_text(encoding="utf-8"))
    return tuple(data["terms"])


def seed_rows() -> list[dict]:
    rows: dict[str, dict] = {}
    for entry in seed_entries():
        for variant in [entry["canonical"], *entry["variants"]]:
            term = " ".join(variant.casefold().split())[:64]
            rows.setdefault(
                term,
                {
                    "term": term,
                    "normalized": entry["canonical"],
                    "meaning": entry.get("meaning"),
                    "category": entry.get("category"),
                },
            )
    return list(rows.values())


@lru_cache
def seed_glossary() -> Glossary:
    return Glossary.from_pairs((r["term"], r["normalized"]) for r in seed_rows())


_live: Glossary | None = None
_live_loaded_at = 0.0


def current_glossary() -> Glossary:
    return _live if _live is not None else seed_glossary()


async def load_glossary(session: AsyncSession) -> Glossary:
    rows = (
        await session.execute(
            select(DerjaTerm.term, DerjaTerm.normalized).where(DerjaTerm.active.is_(True))
        )
    ).all()
    any_row = rows or await session.scalar(select(DerjaTerm.term).limit(1))
    if not any_row:
        return seed_glossary()
    return Glossary.from_pairs((t, n) for t, n in rows)


async def refresh_glossary(session: AsyncSession, *, force: bool = False) -> Glossary:
    global _live, _live_loaded_at
    if force or _live is None or time.monotonic() - _live_loaded_at > GLOSSARY_TTL_SECONDS:
        _live = await load_glossary(session)
        _live_loaded_at = time.monotonic()
    return _live


async def seed_table_if_empty(session: AsyncSession) -> int:
    if await session.scalar(select(DerjaTerm.term).limit(1)) is not None:
        return 0
    await session.execute(text("SELECT pg_advisory_xact_lock(hashtext('derja_terms:seed'))"))
    if await session.scalar(select(DerjaTerm.term).limit(1)) is not None:
        return 0
    rows = seed_rows()
    session.add_all(DerjaTerm(**r) for r in rows)
    await session.flush()
    return len(rows)


async def suggest_terms(session: AsyncSession, terms: Iterable[dict]) -> int:
    added = 0
    for t in terms:
        term = " ".join(str(t.get("term") or "").casefold().split())[:64]
        canonical = "".join(tokens(str(t.get("normalized") or "")))[:64]
        if not term or not tokens(term) or not canonical:
            continue
        await seed_table_if_empty(session)
        if await session.get(DerjaTerm, term) is not None:
            continue
        meaning = str(t["meaning"])[:300] if t.get("meaning") else None
        category = str(t.get("category") or "ai")[:32]
        session.add(
            DerjaTerm(
                term=term, normalized=canonical, meaning=meaning, category=category, active=False
            )
        )
        await session.flush()
        added += 1
    return added


async def meanings(session: AsyncSession, canonicals: Iterable[str]) -> dict[str, str]:
    wanted = set(canonicals)
    if not wanted:
        return {}
    out: dict[str, str] = {}
    rows = await session.execute(
        select(DerjaTerm.normalized, DerjaTerm.meaning)
        .where(
            DerjaTerm.normalized.in_(wanted),
            DerjaTerm.active.is_(True),
            DerjaTerm.meaning.is_not(None),
        )
        .order_by(DerjaTerm.created_at, DerjaTerm.term)
    )
    for canonical, meaning in rows:
        out.setdefault(canonical, meaning)
    for entry in seed_entries():
        if entry["canonical"] in wanted and entry.get("meaning"):
            out.setdefault(entry["canonical"], entry["meaning"])
    return out


def invalidate_glossary() -> None:
    global _live_loaded_at
    _live_loaded_at = 0.0
