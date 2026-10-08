"""Community text rules: what public posts and comments may not contain.

Rules only (fast, deterministic, same answer every time); the AI never gates publishing.
- Phone numbers: never public ("phone_number_not_allowed"). Any phone-like number is
  caught: spaced / dotted / dashed groups, +216 / 00216 / 216 prefixes, Arabic-Indic
  digits, other countries' numbers, glued to a phone word ("tel", Arabizi "nomro", "رقم").
  Not numbers (the shapes of ai/numbers.py, strict): dates (25.12.2024, 2026-09-28, with
  their time), clock times, ids, round amounts with their currency ("25 000 000 DT").
- Labels on people ("scammer", "na9ab", "نصاب"... setting `label_words`): talk describes
  facts; accusations belong in a claim with evidence ("accusation_not_allowed", or only
  reported back when the setting `community_label_words_action` is "warn").
- Store mentions: store links and @handles become mentions the UI renders as fact
  cards. A mention carries a profile_id only for a currently verified store (public
  entity): whether any other profile exists in our records is never revealed.

Used by: community posts/comments (c1), the claim helper (label words), community AI.
"""

import re
import unicodedata
from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import UTC, datetime
from itertools import pairwise
from typing import Any

import phonenumbers
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import get_crypto
from app.core.errors import ValidationFailedError
from app.models.identity import Identifier, Profile
from app.models.ownership import OwnershipPeriod
from app.models.users import User
from app.services.ai import numbers
from app.services.identity.normalize import NormalizationError
from app.services.identity.profile_url import ParsedProfile, parse_profile_url
from app.services.settings import get_setting

PHONE_BLOCKED = "phone_number_not_allowed"
ACCUSATION_BLOCKED = "accusation_not_allowed"

MAX_MENTIONS = 10

# Arabic-Indic, Extended (Persian) and full-width digits -> ASCII, one char for one char
# (so spans found in the translated text are valid in the original).
_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹０１２３４５６７８９", "0123456789" * 3)
# Arabic letter variants written interchangeably.
# ta marbuta -> ha, alef maqsura -> ya, alef wasla -> alef, Persian kaf / ya -> Arabic.
_ARABIC_FOLD = str.maketrans(
    {
        chr(0x629): chr(0x647),
        chr(0x649): chr(0x64A),
        chr(0x671): chr(0x627),
        chr(0x6A9): chr(0x643),
        chr(0x6CC): chr(0x64A),
    }
)
# Arabizi: digits standing for Arabic letters (only inside words that have letters).
_ARABIZI = {"2": "a", "3": "a", "5": "kh", "6": "t", "7": "h", "8": "gh", "9": "k"}
_TATWEEL = chr(0x640)
_LATIN_SUFFIX_MAX = 3  # "scam" matches "scams", "scammers", not "scampering..."
_ARABIC_MIN_LEN = 3

# Phone numbers: digit groups joined by at most two separator characters.
_GROUP = re.compile(r"\+?\d+")
_SEPARATORS = {" ", "\t", ".", "-", "(", ")", chr(0xA0), chr(0x202F)}  # + no-break spaces
_MAX_PHONE_DIGITS = 15
_OTHER_REGIONS = ("FR", "DZ", "LY", "IT", "DE", "BE", "CA")  # national 0-prefixed forms
_DATE = re.compile(r"^(\d{1,2})([./\- ])(\d{1,2})\2(\d{2}|\d{4})$")
_YEAR_RANGE = re.compile(r"^(19|20)\d\d[ ./-]{1,2}(19|20)\d\d$")
# Words that, glued to digits, still announce a phone number ("tel22123456", Arabizi
# "nomro22123456", Arabic "رقم22123456").
_PHONE_WORDS = (
    "tel",
    "tél",
    "tlf",
    "phone",
    "num",
    "numero",
    "numéro",
    "numro",
    "nomro",
    "noumro",
    "nomrou",
    "noumrou",
    "nmr",
    "whatsapp",
    "whats",
    "wtsp",
    "watsap",
    "wa",
    "call",
    "appel",
    "رقم",
    "رقمي",
    "نمرة",
    "نمرو",
    "نومرو",
    "تلفون",
    "تليفون",
    "واتساب",
)

_LINK = re.compile(
    r"(?:https?://)?(?:[a-z0-9-]+\.)*"
    r"(?:facebook\.com|fb\.com|fb\.me|instagram\.com|tiktok\.com|tayara\.tn)"
    r"(?:/[^\s<>\"'\]\[()]*)?",
    re.IGNORECASE,
)
_HANDLE = re.compile(r"(?<![\w@./])@([A-Za-z0-9._]{3,30})")


@dataclass
class TextCheck:
    """Result of check_text. blocked_code None = allowed.

    spans: (start, end) of the offending parts in the checked text, so the UI can
    highlight them without the API echoing the text back.
    suggest: what the UI should offer instead ("file_claim", "remove_phone").
    """

    blocked_code: str | None = None
    message: str | None = None
    mentions: list[dict[str, Any]] = field(default_factory=list)
    label_words: list[str] = field(default_factory=list)
    spans: list[tuple[int, int]] = field(default_factory=list)
    suggest: str | None = None

    @property
    def blocked(self) -> bool:
        return self.blocked_code is not None


class ContentBlockedError(ValidationFailedError):
    """422 {"error": {"code": blocked_code, "message", "suggest", "field", "spans"}}."""

    def __init__(self, check: TextCheck, field_name: str | None = None):
        super().__init__(check.message or "this text can't be posted", code=check.blocked_code)
        self.extra = {
            "suggest": check.suggest,
            "field": field_name,
            "spans": [list(s) for s in check.spans],
            "label_words": check.label_words,
        }


# ---------- normalization ----------


def normalize(text: str) -> str:
    """Matching form of a text: lowercase, no accents / Arabic diacritics / tatweel,
    Arabic letter variants unified, Arabizi digits as letters (in words with letters),
    q = k, repeated letters collapsed. Same function on both sides of a comparison."""
    return " ".join(_skeleton(tok) for tok, _, _ in _tokens(text))


def _tokens(text: str) -> list[tuple[str, int, int]]:
    """Words with their positions: letters/digits plus the combining marks and tatweel
    inside them (so "نَصَّاب" stays one word)."""
    out, start = [], None
    for i, ch in enumerate(text):
        inside = ch.isalnum() or ch == _TATWEEL or unicodedata.category(ch) == "Mn"
        if inside and start is None:
            start = i
        elif not inside and start is not None:
            out.append((text[start:i], start, i))
            start = None
    if start is not None:
        out.append((text[start:], start, len(text)))
    return out


def _skeleton(token: str) -> str:
    t = unicodedata.normalize("NFKD", token.translate(_DIGITS))
    t = "".join(c for c in t if c != _TATWEEL and unicodedata.category(c) != "Mn")
    t = t.casefold().translate(_ARABIC_FOLD)
    if any("a" <= c <= "z" for c in t):  # Latin / Arabizi word
        t = "".join(_ARABIZI.get(c, c) for c in t).replace("qu", "k").replace("q", "k")
    return re.sub(r"(.)\1+", r"\1", t)


def _is_latin(skeleton: str) -> bool:
    return skeleton.isascii()


# ---------- label words ----------


@dataclass(frozen=True)
class _Label:
    parts: tuple[str, ...]  # skeleton of each word of the label


def _labels(words: list[str]) -> list[_Label]:
    out = []
    for word in words:
        parts = tuple(_skeleton(tok) for tok, _, _ in _tokens(word))
        parts = tuple(p for p in parts if p)
        if parts and (_is_latin(parts[-1]) or len(parts[-1]) >= _ARABIC_MIN_LEN):
            out.append(_Label(parts))
    return out


def _word_matches(label_part: str, token: str) -> bool:
    if _is_latin(label_part):
        return token.startswith(label_part) and len(token) - len(label_part) <= _LATIN_SUFFIX_MAX
    return label_part in token  # Arabic: prefixes (ال، و، ب) and suffixes (ين، ون)


def find_label_words(text: str, words: list[str]) -> list[tuple[str, int, int]]:
    """Label words used in the text: (as written, lowercased; start; end)."""
    if not text or not words:
        return []
    labels = _labels(words)
    tokens = _tokens(text)
    skeletons = [_skeleton(tok) for tok, _, _ in tokens]
    found: dict[tuple[int, int], str] = {}
    for i in range(len(tokens)):
        for label in labels:
            n = len(label.parts)
            if i + n > len(tokens):
                continue
            head = skeletons[i : i + n - 1]
            if list(label.parts[:-1]) != head:
                continue
            if _word_matches(label.parts[-1], skeletons[i + n - 1]):
                start, end = tokens[i][1], tokens[i + n - 1][2]
                found.setdefault((start, end), text[start:end].casefold())
    return [(w, s, e) for (s, e), w in sorted(found.items())]


# ---------- phone numbers ----------


def _looks_like_phone(digits: str, plus: bool) -> bool:
    try:
        if plus:
            return phonenumbers.is_valid_number(phonenumbers.parse("+" + digits))
        if digits.startswith("00") and len(digits) >= 10:
            return phonenumbers.is_valid_number(phonenumbers.parse("+" + digits[2:]))
        if len(digits) == 8:
            return phonenumbers.is_valid_number(phonenumbers.parse(digits, "TN"))
        if len(digits) == 11 and digits.startswith("216"):
            return phonenumbers.is_valid_number(phonenumbers.parse("+" + digits))
        if len(digits) in (9, 10) and digits.startswith("0"):
            return any(
                phonenumbers.is_valid_number(phonenumbers.parse(digits, region))
                for region in _OTHER_REGIONS
            )
    except phonenumbers.NumberParseException:
        return False
    return False


def _chains(text: str) -> list[list[re.Match]]:
    """Digit groups separated only by 1-2 separator characters (spaces, dots...)."""
    chains: list[list[re.Match]] = []
    for m in _GROUP.finditer(text):
        if chains:
            prev = chains[-1][-1]
            gap = text[prev.end() : m.start()]
            if 0 < len(gap) <= 2 and set(gap) <= _SEPARATORS and not m.group().startswith("+"):
                chains[-1].append(m)
                continue
        chains.append([m])
    return chains


def _not_a_phone(window: str, groups: list[str]) -> bool:
    """Number shapes that are not phone numbers: dates (25.12.2024, 25 12 2024), year
    ranges (2023-2024) and evenly stepped lists (sizes 40 42 44 46, prices 20 30 40 50)."""
    date = _DATE.match(window)
    if date and 1 <= int(date.group(1)) <= 31 and 1 <= int(date.group(3)) <= 12:
        return True
    if _YEAR_RANGE.match(window):
        return True
    if len(groups) >= 3 and len({len(g) for g in groups}) == 1 and len(groups[0]) <= 3:
        values = [int(g) for g in groups]
        steps = {b - a for a, b in pairwise(values)}
        return len(steps) == 1 and steps.pop() > 0
    return False


def _wordish(ch: str) -> bool:
    return ch.isalpha() or ch == "_"


def _inside_a_word(text: str, start: int, end: int) -> bool:
    """Digits glued to letters are part of a handle, a product code or a link id
    ("store_22123456", "REF22123456"), unless the word before is a phone keyword
    ("tel22123456", "whatsapp22123456")."""
    if end < len(text) and _wordish(text[end]):
        return True
    if start == 0 or not _wordish(text[start - 1]):
        return False
    word_start = start
    while word_start > 0 and _wordish(text[word_start - 1]):
        word_start -= 1
    word = text[word_start:start].casefold()
    return not any(word.endswith(k) for k in _PHONE_WORDS)


def find_phone_numbers(text: str) -> list[tuple[int, int]]:
    """Spans of phone-like numbers (merged, in order). Dates, times, ids and round amounts with
    their currency are blanked first (ai/numbers.py, strict): "2026-09-28" and "25 000 000 DT"
    are not numbers, "Livré le 2026-09-28, tel 98 765 432" still has one."""
    if not text:
        return []
    return find_phone_digits(numbers.blanked(text, strict=True))


def find_phone_digits(text: str) -> list[tuple[int, int]]:
    """The digit search of find_phone_numbers without the number shapes (ai/numbers.py uses it to
    tell an amount from a number)."""
    if not text:
        return []
    ascii_text = text.translate(_DIGITS)
    spans: list[tuple[int, int]] = []
    for chain in _chains(ascii_text):
        for i in range(len(chain)):
            plus = chain[i].group().startswith("+")
            groups: list[str] = []
            for j in range(i, len(chain)):
                groups.append(chain[j].group().lstrip("+"))
                digits = "".join(groups)
                if len(digits) > _MAX_PHONE_DIGITS:
                    break
                start, end = chain[i].start(), chain[j].end()
                if (
                    _looks_like_phone(digits, plus)
                    and not _not_a_phone(ascii_text[start:end], groups)
                    and not _inside_a_word(ascii_text, start, end)
                ):
                    spans.append((start, end))
    return _merge(spans)


def _merge(spans: list[tuple[int, int]]) -> list[tuple[int, int]]:
    out: list[tuple[int, int]] = []
    for start, end in sorted(spans):
        if out and start <= out[-1][1]:
            out[-1] = (out[-1][0], max(out[-1][1], end))
        else:
            out.append((start, end))
    return out


# ---------- store mentions ----------


def _mention_candidates(text: str) -> tuple[list[ParsedProfile], list[str]]:
    links: dict[str, ParsedProfile] = {}
    for m in _LINK.finditer(text):
        raw = m.group().rstrip(".,;:!?")
        try:
            parsed = parse_profile_url(raw)
        except NormalizationError:
            continue
        # Store pages only: not listings, not unresolved share links (nor phones: wa.me).
        if (
            isinstance(parsed, ParsedProfile)
            and (parsed.handle or parsed.internal_id)
            and not parsed.listing_id
            and not parsed.needs_resolution
        ):
            links.setdefault(parsed.key, parsed)
    handles = list(
        dict.fromkeys(h.rstrip(".").casefold() for h in _HANDLE.findall(text) if h.rstrip("."))
    )
    return list(links.values()), handles


def _verified_clause(now: datetime):
    return (
        OwnershipPeriod.ended_at.is_(None),
        OwnershipPeriod.valid_until > now,
    )


async def resolve_mentions(session: AsyncSession, text: str) -> list[dict[str, Any]]:
    """[{profile_id, platform, handle, url, verified, verification_kind?}] for store links
    and @handles (verification_kind: "social" | "native", verified stores only).

    Links: every store page link is a mention (the UI shows its public fact card);
    profile_id is set only when it's a currently verified store. @handles: only
    currently verified stores with that handle (a bare handle names no platform).
    Two queries at most, whatever the number of mentions."""
    links, handles = _mention_candidates(text or "")
    if not links and not handles:
        return []
    now = datetime.now(UTC)
    crypto = get_crypto()
    mentions: dict[str, dict[str, Any]] = {}

    if links:
        by_hmac = {crypto.hmac("profile", p.key): p for p in links}
        rows = await session.execute(
            select(Profile, Identifier.value_hmac, OwnershipPeriod.verification_kind)
            .join(Identifier, Identifier.id == Profile.identifier_id)
            .join(OwnershipPeriod, OwnershipPeriod.profile_id == Profile.id)
            .where(
                Identifier.type_code == "profile",
                Identifier.value_hmac.in_(list(by_hmac)),
                Identifier.deleted_at.is_(None),
                *_verified_clause(now),
            )
        )
        verified = {bytes(h): (profile, kind) for profile, h, kind in rows}
        for value_hmac, parsed in by_hmac.items():
            profile, kind = verified.get(value_hmac, (None, None))
            if profile is not None:
                mentions[str(profile.id)] = _store_mention(profile, kind)
            else:
                mentions.setdefault(
                    parsed.url,
                    {
                        "profile_id": None,
                        "platform": parsed.platform,
                        "handle": parsed.handle,
                        "url": parsed.url,
                        "verified": False,
                    },
                )

    if handles:
        by_handle = await session.execute(
            select(Profile, OwnershipPeriod.verification_kind)
            .join(OwnershipPeriod, OwnershipPeriod.profile_id == Profile.id)
            .where(func.lower(Profile.current_handle).in_(handles), *_verified_clause(now))
            .order_by(Profile.created_at)
        )
        for profile, kind in by_handle:
            mentions.setdefault(str(profile.id), _store_mention(profile, kind))

    return list(mentions.values())[:MAX_MENTIONS]


async def resolve_member_mentions(
    session: AsyncSession, text: str, skip_handles: Iterable[str] = ()
) -> list[dict[str, Any]]:
    """[{kind: "member", user_id, nickname}] for the @nicknames typed in a reply (COM-6).

    Only what the writer typed, matched to an active member's public nickname: nobody is
    suggested or searched, a phone number or a person from a report is never looked up, and a
    nickname that is no member is simply not a mention (nothing is revealed about anyone).
    `skip_handles`: handles already read as a verified store's (the store wins). The text rules
    (numbers, label words) have already run on `text`: "@amira is a scammer" never gets here."""
    _, handles = _mention_candidates(text or "")
    skip = {h.casefold() for h in skip_handles}
    handles = [h for h in handles if h not in skip]
    if not handles:
        return []
    rows = await session.execute(
        select(User.id, User.nickname).where(User.nickname.in_(handles), User.status == "active")
    )
    found = {nickname: user_id for user_id, nickname in rows}
    return [
        {"kind": "member", "user_id": str(found[h]), "nickname": h} for h in handles if h in found
    ][:MAX_MENTIONS]


def _store_mention(profile: Profile, kind: str) -> dict[str, Any]:
    """kind: how the store was verified ("social" | "native")."""
    return {
        "profile_id": str(profile.id),
        "platform": profile.platform_code,
        "handle": profile.current_handle,
        "url": profile.url,
        "verified": True,
        "verification_kind": kind,
    }


# ---------- entry points ----------

_PHONE_MESSAGE = (
    "Phone numbers can't be shared in public posts. Remove the number (if it isn't a "
    "phone number, separate the digits with commas). To warn others about a number, "
    "file a claim with evidence."
)
_LABEL_MESSAGE = (
    "Describe what happened (facts, dates, what you received) instead of labels like "
    '"{word}". If you were wronged, file a claim with evidence: the other side gets a '
    "fair chance to answer."
)


async def _rules(session: AsyncSession) -> tuple[list[str], bool]:
    words = list(await get_setting(session, "label_words"))
    action = str(await get_setting(session, "community_label_words_action"))
    return words, action != "warn"


def _check(text: str, words: list[str], block_labels: bool) -> TextCheck:
    text = text or ""
    found = find_label_words(text, words)
    check = TextCheck(label_words=list(dict.fromkeys(w for w, _, _ in found)))
    phones = find_phone_numbers(text)
    if phones:
        check.blocked_code, check.message, check.spans = PHONE_BLOCKED, _PHONE_MESSAGE, phones
        check.suggest = "file_claim" if found else "remove_phone"
    elif found and block_labels:
        check.blocked_code = ACCUSATION_BLOCKED
        check.message = _LABEL_MESSAGE.format(word=found[0][0])
        check.spans = [(s, e) for _, s, e in found]
        check.suggest = "file_claim"
    return check


async def check_text(session: AsyncSession, text: str) -> TextCheck:
    """Checks one text (never raises). Mentions are resolved only when it's allowed."""
    words, block_labels = await _rules(session)
    check = _check(text, words, block_labels)
    if not check.blocked:
        check.mentions = await resolve_mentions(session, text)
    return check


async def ensure_allowed(session: AsyncSession, **fields: str | None) -> TextCheck:
    """Checks several fields of one piece of content (e.g. title=..., body=...).
    Raises ContentBlockedError (422, with the field name and spans) on the first
    blocked field; otherwise returns the merged check (mentions, label words)."""
    words, block_labels = await _rules(session)
    merged = TextCheck()
    for name, text in fields.items():
        check = _check(text or "", words, block_labels)
        if check.blocked:
            raise ContentBlockedError(check, name)
        merged.label_words.extend(w for w in check.label_words if w not in merged.label_words)
    merged.mentions = await resolve_mentions(session, "\n".join(t or "" for t in fields.values()))
    return merged


def raise_if_blocked(check: TextCheck, field_name: str | None = None) -> TextCheck:
    if check.blocked:
        raise ContentBlockedError(check, field_name)
    return check


# ---------- one-word texts (hashtags) ----------

_GLUED_PHONE = re.compile(r"\d{7,}")
_GLUED_LATIN_MIN = 5  # a Latin label this long is found anywhere inside a glued word


def check_one_word(text: str, words: list[str]) -> TextCheck:
    """A hashtag is one glued word ("boutique22123456", "arnaqueurtunisie"): on top of the
    usual check, any run of 7+ digits is a phone number, and a label word is found anywhere
    inside it (Latin labels of 5+ letters, Arabic ones; shorter Latin labels keep the word
    rule, so "scampi" stays a food). Labels are always blocked here (hard rule: hashtags)."""
    check = _check(text, words, block_labels=True)
    if check.blocked_code:
        return check
    digits = (text or "").translate(_DIGITS)
    phone = _GLUED_PHONE.search(digits)
    if phone:
        return TextCheck(
            blocked_code=PHONE_BLOCKED,
            message=_PHONE_MESSAGE,
            spans=[(phone.start(), phone.end())],
            suggest="remove_phone",
        )
    glued = _skeleton(re.sub(r"[\W_]+", "", digits))
    for label in _labels(words):
        part = "".join(label.parts)
        if (not _is_latin(part) or len(part) >= _GLUED_LATIN_MIN) and part in glued:
            word = (text or "").casefold()
            return TextCheck(
                blocked_code=ACCUSATION_BLOCKED,
                message=_LABEL_MESSAGE.format(word=word),
                label_words=[word],
                spans=[(0, len(text or ""))],
                suggest="file_claim",
            )
    return check


async def ensure_one_word_allowed(session: AsyncSession, field_name: str, text: str) -> None:
    """`check_one_word` for one field: raises ContentBlockedError (422) when blocked."""
    words, _ = await _rules(session)
    check = check_one_word(text, words)
    if check.blocked_code:
        raise ContentBlockedError(check, field_name)
