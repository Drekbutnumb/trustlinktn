import re
import unicodedata
import uuid

from sqlalchemy import Text, bindparam, text
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.ext.asyncio import AsyncSession

from app.services.ocr import reading_text

_NUMBER = re.compile(r"\d(?:[\d.,:/ -]*\d)?")
MIN_DIGITS = 3
_ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩"
_NEAR = (
    text(
        "WITH near AS ("
        "SELECT e.ocr_text, e.extracted_fields, bit_count((e.phash # :p)::bit(64)) AS bits, "
        "regexp_replace(translate(coalesce(e.ocr_text, ''), :arabic, '0123456789'), "
        "'[^0-9]', '', 'g') AS digits "
        "FROM evidence e JOIN claim_entries ce ON ce.id = e.entry_id "
        "WHERE e.phash IS NOT NULL AND e.uploader_user_id <> :me AND ce.role = 'claimant' "
        "AND bit_count((e.phash # :p)::bit(64)) <= :max) "
        "SELECT ocr_text, extracted_fields FROM near "
        "WHERE cardinality(:likes) = 0 OR length(digits) < :digits OR digits LIKE ANY(:likes) "
        "ORDER BY bits LIMIT 50"
    )
    .bindparams(bindparam("likes", type_=ARRAY(Text)))
    .columns(extracted_fields=JSONB)
)


def number_tokens(text_: str | None) -> set[str]:
    out: set[str] = set()
    for m in _NUMBER.finditer(text_ or ""):
        digits = "".join(str(unicodedata.digit(c)) for c in m.group() if c.isdigit())
        if len(digits) >= MIN_DIGITS:
            out.add(digits)
    return out


def number_overlap(a: str | None, b: str | None, min_numbers: int) -> float | None:
    x, y = number_tokens(a), number_tokens(b)
    if len(x) < min_numbers or len(y) < min_numbers:
        return None
    return len(x & y) / min(len(x), len(y))


def same_content(a: str | None, b: str | None, min_overlap: float, min_numbers: int) -> bool:
    overlap = number_overlap(a, b, min_numbers)
    return overlap is None or overlap >= min_overlap


async def near_copy_elsewhere(
    session: AsyncSession,
    phash: int,
    uploader: uuid.UUID,
    own_text: str | None,
    *,
    max_bits: int,
    min_overlap: float,
    min_numbers: int,
) -> bool:
    tokens = number_tokens(own_text)
    likes = [f"%{t}%" for t in sorted(tokens)] if len(tokens) >= min_numbers else []
    rows = await session.execute(
        _NEAR,
        {
            "p": phash,
            "me": uploader,
            "max": max_bits,
            "arabic": _ARABIC_DIGITS,
            "likes": likes,
            "digits": MIN_DIGITS * min_numbers,
        },
    )
    return any(
        same_content(own_text, reading_text(t, f), min_overlap, min_numbers) for t, f in rows.all()
    )
