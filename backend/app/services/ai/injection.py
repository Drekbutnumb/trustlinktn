import json
import re
import uuid
from collections.abc import Iterable
from datetime import UTC, datetime, timedelta
from functools import lru_cache
from pathlib import Path
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.ai import AiFeedback
from app.services.ocr import plain_text

SIGNAL = "instruction_text"
WHERE = ("claim", "entry", "evidence", "post", "comment", "teacher_text")
MAX_PHRASES = 5
_DATA = Path(__file__).resolve().parent / "data" / "injection_patterns.json"
_QUOTE = "\"'" + "".join(map(chr, (0x201C, 0x201D, 0xAB, 0xBB, 0x2018, 0x2019)))


_CONFUSABLE = str.maketrans({"l": "i", "1": "i", "|": "i", "!": "i", "0": "o"})


def _words(text: str) -> str:
    return " ".join(re.sub(r"[^\w]+", " ", plain_text(text).translate(_CONFUSABLE)).split())


@lru_cache
def patterns() -> tuple[str, tuple[tuple[str, str], ...], re.Pattern]:
    data = json.loads(_DATA.read_text(encoding="utf-8"))
    phrases = tuple(
        {_words(x): " ".join(plain_text(x).split()) for x in data["phrases"] if _words(x)}.items()
    )
    keys = "|".join(re.escape(k) for k in sorted(data["schema_keys"], key=len, reverse=True))
    schema = re.compile(rf"[{_QUOTE}]\s*({keys})\s*[{_QUOTE}]\s*:", re.IGNORECASE)
    return str(data["version"]), phrases, schema


def scan(text: str | None) -> list[str]:
    if not text or not text.strip():
        return []
    _, phrases, schema = patterns()
    words = _words(text)
    padded, compact = f" {words} ", words.replace(" ", "")
    found = [
        shown
        for norm, shown in phrases
        if f" {norm} " in padded or (len(norm) >= 12 and norm.replace(" ", "") in compact)
    ]
    found += [f'"{m.group(1).lower()}":' for m in schema.finditer(text)]
    return list(dict.fromkeys(found))[:MAX_PHRASES]


def scan_all(texts: Iterable[tuple[str, str | None]]) -> dict[str, list[str]]:
    out: dict[str, list[str]] = {}
    for key, text in texts:
        if hit := scan(text):
            out.setdefault(key, [])
            out[key] = list(dict.fromkeys([*out[key], *hit]))[:MAX_PHRASES]
    return out


def tainted(text: str | None) -> bool:
    return bool(scan(text))


async def record(
    session: AsyncSession,
    where: str,
    target_type: str | None,
    target_id: uuid.UUID | None,
    phrases: list[str],
) -> bool:
    if not phrases:
        return False
    if target_id is not None:
        seen = await session.scalar(
            select(AiFeedback.id)
            .where(
                AiFeedback.signal == SIGNAL,
                AiFeedback.target_type == target_type,
                AiFeedback.target_id == target_id,
                AiFeedback.detail["where"].astext == where,
            )
            .limit(1)
        )
        if seen is not None:
            return False
    session.add(
        AiFeedback(
            id=uuid.uuid4(),
            signal=SIGNAL,
            target_type=target_type,
            target_id=target_id,
            detail={"where": where, "phrases": phrases[:MAX_PHRASES], "version": patterns()[0]},
            created_at=datetime.now(UTC),
        )
    )
    return True


async def counts(session: AsyncSession) -> dict[str, Any]:
    now = datetime.now(UTC)
    where = AiFeedback.detail["where"].astext
    rows = (
        await session.execute(
            select(where, func.count())
            .where(AiFeedback.signal == SIGNAL, AiFeedback.created_at >= now - timedelta(days=30))
            .group_by(where)
        )
    ).all()
    week = await session.scalar(
        select(func.count()).where(
            AiFeedback.signal == SIGNAL, AiFeedback.created_at >= now - timedelta(days=7)
        )
    )
    total = await session.scalar(select(func.count()).where(AiFeedback.signal == SIGNAL))
    return {
        "total": int(total or 0),
        "last_7_days": int(week or 0),
        "last_30_days_by_where": {str(w or "other"): int(n) for w, n in rows},
    }
