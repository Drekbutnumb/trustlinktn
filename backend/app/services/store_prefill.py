import asyncio
import contextlib
import logging
import re
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any

from annotated_types import MaxLen
from botocore.exceptions import BotoCoreError, ClientError
from PIL import Image as PILImage
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.my_store_schemas import StoreDetailsIn
from app.api.v1.store_prefill_schemas import (
    PrefillCategoriesOut,
    PrefillHashtagsOut,
    PrefillLogoOut,
    PrefillSource,
    PrefillTaglineOut,
    StorePrefillOut,
)
from app.core.errors import AppError, NotFoundError
from app.models.community import Media
from app.models.identity import Profile
from app.models.images import Image
from app.models.ownership import OwnershipPeriod
from app.models.stores import Category, StoreDetailChange, StoreDetails
from app.models.system import OutboxJob, Snapshot
from app.models.users import User
from app.services.browser import extract_profile_data
from app.services.claims import ConflictError
from app.services.community.filters import (
    check_one_word,
    find_label_words,
    find_phone_numbers,
    normalize,
)
from app.services.community.media import render
from app.services.my_store import MyStoreRef, require_my_verified_store
from app.services.settings import get_setting
from app.services.store_details import HASHTAG_MAX, HASHTAG_MIN, normalise_hashtag

log = logging.getLogger(__name__)

SNAPSHOT_JOB = "profile.snapshot"
PICTURE_URL_TTL = 300
PAGE_PICTURE_FACT = "page_picture"
HTML_READ_MAX = 8 * 1024 * 1024


class NoPageElsewhereError(ConflictError):
    code = "no_page_elsewhere"


def _field_max(name: str) -> int:
    for meta in StoreDetailsIn.model_fields[name].metadata:
        if isinstance(meta, MaxLen):
            return meta.max_length
    raise LookupError(f"StoreDetailsIn.{name} has no max_length")


TAGLINE_MAX = _field_max("tagline")


_QUOTED_BIO = re.compile(r'^[^"“«]*?:\s*["“«]\s*(?P<bio>.+?)\s*["”»]?\s*$', re.S)
_PARTS = re.compile(r"\s*\n+\s*|\s+[-\N{EN DASH}—|·•]\s+|(?<=[.!?…])\s+")
_APOSTROPHES = str.maketrans(
    dict.fromkeys(
        "\N{RIGHT SINGLE QUOTATION MARK}\N{MODIFIER LETTER APOSTROPHE}"
        "\N{LEFT SINGLE QUOTATION MARK}`",
        "'",
    )
)
_SENTENCE_END = ".!?…,;:"


def _words_pattern(words: list[str]) -> str:
    ordered = sorted({w.translate(_APOSTROPHES).strip() for w in words if w.strip()}, key=len)
    return "|".join(re.escape(w).replace(r"\ ", r"\s+") for w in reversed(ordered))


@dataclass(frozen=True)
class PageNoise:
    counter: re.Pattern | None
    phrase: re.Pattern | None
    phone_word: re.Pattern | None

    @classmethod
    def of(cls, raw: dict[str, Any]) -> "PageNoise":
        def compile_(key: str, template: str) -> re.Pattern | None:
            words = [str(w) for w in raw.get(key) or []]
            return re.compile(template.format(_words_pattern(words)), re.I) if words else None

        return cls(
            counter=compile_("counters", r"\d[\d\s.,]*[km]?\+?\s*(?:{})(?!\w)"),
            phrase=compile_("phrases", r"(?<!\w)(?:{})(?!\w)"),
            phone_word=compile_("phone_words", r"(?<!\w)(?:{})\.?$"),
        )


def _same_name(part: str, names: list[str]) -> bool:
    folded = normalize(part)
    return bool(folded) and any(folded == normalize(name) for name in names if name)


def page_words(raw: str, noise: PageNoise, names: list[str]) -> tuple[str, bool]:
    text = raw.replace(chr(0), "").translate(_APOSTROPHES).strip()
    quoted = _QUOTED_BIO.match(text)
    dropped = False
    if quoted:
        text, dropped = quoted.group("bio"), True
    pieces = _PARTS.split(text)
    kept: list[str] = []
    for part in pieces:
        part = part.strip()
        if not part:
            continue
        if noise.phrase is not None and (found := noise.phrase.search(part)):
            part, dropped = part[: found.start()].strip(), True
        if not part:
            continue
        if (
            (noise.counter is not None and noise.counter.search(part))
            or _NAME_WITH_HANDLE.search(part)
            or _same_name(part.strip(_SENTENCE_END), names)
        ):
            dropped = True
            continue
        kept.append(part)
    out = ""
    for part in kept:
        if out:
            out += " " if out[-1] in _SENTENCE_END else " · "
        out += part
    return out, dropped


_URL = re.compile(
    r"(?:https?://|www\.)\S+"
    r"|(?<![\w@.])[\w-]+(?:\.[\w-]+)*\.(?:com|net|org|tn|fr|me|io|shop|store|co|link|ly)\b\S*",
    re.I,
)
_EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
_OWNERSHIP_CODE = re.compile(r"(?<!\w)TL[\s-]?[A-Z0-9]{6}(?!\w)", re.I)
_MENTION = re.compile(r"\(?\s*(?<![\w@])@\w[\w.]{0,28}\w\s*\)?")
_TAG_CHARS = (
    r"[\w\N{ARABIC FATHATAN}-\N{ARABIC SUKUN}"
    r"\N{ARABIC LETTER SUPERSCRIPT ALEF}\N{ARABIC TATWEEL}]+"
)
_TAG = re.compile(rf"(?<![\w&/#])#({_TAG_CHARS})")
_TRAILING_TAGS = re.compile(rf"(?:\s*[,;·|]?\s*#{_TAG_CHARS})+\s*[.!]?\s*$")
_NAME_WITH_HANDLE = re.compile(r"\(\s*@[\w.]+\s*\)")
_SENTENCE = re.compile(r"[^.!?…\n]*(?:[.!?…]+|\n|$)")


@dataclass
class CleanText:
    text: str
    removed: list[str] = field(default_factory=list)
    shortened: bool = False

    def cut(self, spans: list[tuple[int, int]], kind: str) -> None:
        if not spans:
            return
        if kind not in self.removed:
            self.removed.append(kind)
        for start, end in sorted(spans, reverse=True):
            self.text = f"{self.text[:start]} {self.text[end:]}"


def _phone_spans(text: str, noise: PageNoise) -> list[tuple[int, int]]:
    spans = []
    for start, end in find_phone_numbers(text):
        i = start
        while i > 0 and not text[i - 1].isalnum() and text[i - 1] not in ".!?…\n":
            i -= 1
        if noise.phone_word is not None and (word := noise.phone_word.search(text[:i])):
            i = word.start()
            while i > 0 and not text[i - 1].isalnum() and text[i - 1] not in ".!?…\n":
                i -= 1
        spans.append((i, end))
    return spans


_SEPARATORS = " ,;:·|/\N{EN DASH}—-"
_SEP = r"[,;:·|/\N{EN DASH}—-]"


def _tidy(text: str) -> str:
    text = re.sub(r"\(\s*\)|\[\s*\]", " ", text)
    text = re.sub(r"\s+", " ", text)
    text = re.sub(rf"([.!?…])(?: (?:\.|{_SEP}))+", r"\1", text)
    text = re.sub(r"\s+([,.…])", r"\1", text)
    text = re.sub(rf"({_SEP})(?:\s*{_SEP})+", r"\1", text)
    text = re.sub(rf"([.!?…])(?:\s*{_SEP})+", r"\1", text)
    return text.lstrip(_SEPARATORS + ".!?…").rstrip(_SEPARATORS)


def _shorten(text: str, limit: int) -> str:
    head = text[: limit - 1]
    if " " in head:
        head = head.rsplit(" ", 1)[0]
    return head.rstrip(_SEPARATORS + ".") + "…"


def clean_tagline(
    text: str, *, label_words: list[str], noise: PageNoise, limit: int = TAGLINE_MAX
) -> CleanText:
    out = CleanText(text.replace(chr(0), " "))
    out.cut([m.span() for m in _URL.finditer(out.text)], "link")
    out.cut([m.span() for m in _EMAIL.finditer(out.text)], "email")
    out.cut([m.span() for m in _OWNERSHIP_CODE.finditer(out.text)], "verification_code")
    out.cut([m.span() for m in _MENTION.finditer(out.text)], "mention")
    if trailing := _TRAILING_TAGS.search(out.text):
        out.cut([trailing.span()], "hashtag")
    out.text, inline = _TAG.subn(r"\1", out.text)
    if inline and "hashtag" not in out.removed:
        out.removed.append("hashtag")
    out.cut(_phone_spans(out.text, noise), "phone_number")
    labels = find_label_words(out.text, label_words)
    out.cut(
        [
            m.span()
            for m in _SENTENCE.finditer(out.text)
            if m.group() and any(m.start() <= s < m.end() for _, s, _ in labels)
        ],
        "label_word",
    )
    out.text = _tidy(out.text)
    if len(out.text) > limit:
        out.text, out.shortened = _shorten(out.text, limit), True
    return out


def page_hashtags(text: str) -> list[str]:
    return [m.group(1) for m in _TAG.finditer(text or "")]


def proposed_hashtags(
    raw: list[str], *, label_words: list[str], max_tags: int
) -> tuple[list[str], int]:
    out: list[str] = []
    left_out = 0
    seen: set[str] = set()
    for item in raw:
        tag = normalise_hashtag(item)
        if not tag or tag in seen:
            continue
        seen.add(tag)
        valid = HASHTAG_MIN <= len(tag) <= HASHTAG_MAX and any(c.isalpha() for c in tag)
        if not valid or check_one_word(tag, label_words).blocked or len(out) >= max_tags:
            left_out += 1
            continue
        out.append(tag)
    return out, left_out


_PLURAL_ENDINGS = ("s", "x", "es")


def _same_word(word: str, token: str) -> bool:
    if token == word:
        return True
    if word.isascii():
        return any(token == word + end for end in _PLURAL_ENDINGS)
    return len(word) >= 3 and word in token and len(token) - len(word) <= 3


def _position(tokens: list[str], words: list[str]) -> tuple[int, str] | None:
    best: tuple[int, str] | None = None
    for word in words:
        parts = normalize(word).split()
        n = len(parts)
        if not n:
            continue
        for i in range(len(tokens) - n + 1):
            if tokens[i : i + n - 1] == parts[:-1] and _same_word(parts[-1], tokens[i + n - 1]):
                if best is None or i < best[0]:
                    best = (i, word)
                break
    return best


def match_categories(
    text: str, words_by_code: dict[str, list[str]], allowed: set[str]
) -> tuple[list[str], list[str]]:
    tokens = normalize(text).split()
    hits = []
    for code, words in words_by_code.items():
        if code not in allowed:
            continue
        found = _position(tokens, [str(w) for w in words or []])
        if found:
            hits.append((found[0], code, found[1]))
    hits.sort()
    return [code for _, code, _ in hits], [word for _, _, word in hits]


@dataclass
class _PageText:
    text: str
    source: PrefillSource
    trimmed: bool


class StorePrefillService:
    def __init__(self, session: AsyncSession, s3, s3_public, bucket: str):
        self.s = session
        self.s3 = s3
        self.s3_public = s3_public
        self.bucket = bucket

    async def proposal(self, user: User) -> StorePrefillOut:
        ref = await self._page_store(user)
        profile = ref.profile
        now = datetime.now(UTC)
        latest = await self._latest(profile.id)
        usable = latest if latest is not None and latest.result == "ok" else None
        if usable is None and latest is not None:
            usable = await self._latest(profile.id, ok_only=True)
        max_age = timedelta(days=int(await get_setting(self.s, "store_prefill_max_age_days")))
        refreshing = False
        if usable is None or usable.created_at < now - max_age:
            refreshing = await self._ask_reading(profile, latest, now)
        out = StorePrefillOut(
            state="ready",
            refreshing=refreshing,
            platform=profile.platform_code,
            page_url=profile.url,
            snapshot_id=usable.id if usable else None,
            snapshot_at=usable.created_at if usable else None,
            last_result=latest.result if latest is not None and latest.result != "ok" else None,
            tagline=None,
            categories=None,
            hashtags=None,
            logo=None,
            expires_in=PICTURE_URL_TTL,
        )
        if usable is None:
            out.state = "reading" if refreshing else "unavailable"
            return out
        await self._fill(out, ref, usable)
        return out

    async def adopt_page_picture(self, profile_id: uuid.UUID) -> str:
        period = await self.s.scalar(
            select(OwnershipPeriod).where(
                OwnershipPeriod.profile_id == profile_id,
                OwnershipPeriod.ended_at.is_(None),
                OwnershipPeriod.valid_until > datetime.now(UTC),
            )
        )
        if period is None:
            return "no_owner"
        row = await self.s.get(StoreDetails, profile_id, with_for_update=True)
        if row is not None and row.logo_media_id is not None:
            return "has_logo"
        owner = await self.s.get_one(User, period.user_id)
        try:
            media = await self.take_logo(owner)
        except AppError:
            return "no_picture"
        if row is None:
            row = StoreDetails(profile_id=profile_id, owner_user_id=owner.id)
            self.s.add(row)
        row.logo_media_id = media.id
        self.s.add(
            StoreDetailChange(
                profile_id=profile_id,
                changed_by=owner.id,
                field="logo_media_id",
                old_value=None,
                new_value=str(media.id),
            )
        )
        await self.s.flush()
        return "adopted"

    async def take_logo(self, user: User) -> Media:
        ref = await self._page_store(user)
        snapshot = await self._latest(ref.profile.id, ok_only=True)
        image = await self._page_picture(ref.profile, snapshot) if snapshot else None
        if image is None or image.storage_key is None:
            raise NotFoundError(
                "the page's picture is not available", code="page_picture_not_found"
            )
        taken = await self.s.scalar(
            select(Media)
            .where(
                Media.uploader_user_id == user.id,
                Media.status == "ready",
                Media.facts[PAGE_PICTURE_FACT].astext == str(image.id),
            )
            .limit(1)
        )
        if taken is not None:
            return taken
        try:
            data = await asyncio.to_thread(self._read, image.storage_key)
            shown = await asyncio.to_thread(render, data)
        except (
            ClientError,
            BotoCoreError,
            OSError,
            ValueError,
            SyntaxError,
            PILImage.DecompressionBombError,
        ):
            log.exception("the page picture %s could not be copied", image.id)
            raise NotFoundError(
                "the page's picture is not available", code="page_picture_not_found"
            ) from None
        media_id = uuid.uuid4()
        display_key, thumb_key = f"media/{media_id}.jpg", f"media/thumbs/{media_id}.jpg"
        await asyncio.to_thread(self._put, display_key, shown.display)
        await asyncio.to_thread(self._put, thumb_key, shown.thumb)
        media = Media(
            id=media_id,
            uploader_user_id=user.id,
            storage_key=display_key,
            thumb_key=thumb_key,
            mime="image/jpeg",
            size_bytes=len(shown.display),
            width=shown.width,
            height=shown.height,
            sha256=shown.sha256,
            phash=shown.phash,
            status="ready",
            facts={PAGE_PICTURE_FACT: str(image.id)},
        )
        self.s.add(media)
        await self.s.flush()
        return media

    async def _page_store(self, user: User) -> MyStoreRef:
        ref = await require_my_verified_store(self.s, user)
        if ref.kind != "page":
            raise NoPageElsewhereError("a store born on TrustLinkTN has no page elsewhere to read")
        return ref

    async def _latest(self, profile_id: uuid.UUID, ok_only: bool = False) -> Snapshot | None:
        stmt = select(Snapshot).where(
            Snapshot.target_type == "profile", Snapshot.target_id == profile_id
        )
        if ok_only:
            stmt = stmt.where(Snapshot.result == "ok")
        return await self.s.scalar(stmt.order_by(Snapshot.created_at.desc()).limit(1))

    async def _ask_reading(self, profile: Profile, latest: Snapshot | None, now: datetime) -> bool:
        wait = int(await get_setting(self.s, "store_prefill_refresh_wait_minutes"))
        since = now - timedelta(minutes=wait)
        if latest is not None and latest.created_at > since:
            since = latest.created_at
        asked = await self.s.scalar(
            select(OutboxJob.id)
            .where(
                OutboxJob.job_type == SNAPSHOT_JOB,
                OutboxJob.payload["profile_id"].astext == str(profile.id),
                OutboxJob.created_at > since,
            )
            .limit(1)
        )
        if asked is not None:
            return True
        hours = int(await get_setting(self.s, "store_snapshot_min_hours"))
        if profile.last_checked_at is not None and profile.last_checked_at > now - timedelta(
            hours=hours
        ):
            return False
        self.s.add(OutboxJob(job_type=SNAPSHOT_JOB, payload={"profile_id": str(profile.id)}))
        await self.s.flush()
        return True

    async def _fill(self, out: StorePrefillOut, ref: MyStoreRef, snapshot: Snapshot) -> None:
        details = await self.s.get(StoreDetails, ref.profile.id)
        names = [n for n in (ref.profile.current_handle, snapshot.title) if n]
        if details is not None and details.name:
            names.append(details.name)
        noise = PageNoise.of(dict(await get_setting(self.s, "store_prefill_page_noise") or {}))
        label_words = [str(w) for w in await get_setting(self.s, "label_words")]
        page = await self._page_text(snapshot, noise, names)
        if page is not None:
            min_length = int(await get_setting(self.s, "store_tagline_min_length"))
            line = clean_tagline(page.text, label_words=label_words, noise=noise)
            if page.trimmed:
                line.removed.insert(0, "page_text")
            if len(line.text) >= min_length and self._allowed(line.text, label_words):
                out.tagline = PrefillTaglineOut(
                    value=line.text,
                    source=page.source,
                    shortened=line.shortened,
                    removed=line.removed,
                )
            max_tags = int(await get_setting(self.s, "store_hashtags_max"))
            tags, left_out = proposed_hashtags(
                page_hashtags(page.text), label_words=label_words, max_tags=max_tags
            )
            if tags or left_out:
                out.hashtags = PrefillHashtagsOut(
                    value=tags,
                    source=page.source,
                    left_out=left_out,
                )
            words = dict(await get_setting(self.s, "store_prefill_category_words") or {})
            codes, found = match_categories(
                page.text, words, await self._top_categories(list(words))
            )
            if codes:
                out.categories = PrefillCategoriesOut(
                    value=codes,
                    source=page.source,
                    words=found,
                )
        if details is None or details.logo_media_id is None:
            image = await self._page_picture(ref.profile, snapshot)
            if image is not None and image.storage_key:
                out.logo = PrefillLogoOut(
                    source="page_picture", url=self._picture_url(image.storage_key)
                )

    @staticmethod
    def _allowed(text: str, label_words: list[str]) -> bool:
        return not find_phone_numbers(text) and not find_label_words(text, label_words)

    async def _page_text(
        self, snapshot: Snapshot, noise: PageNoise, names: list[str]
    ) -> _PageText | None:
        bio = await self._source_bio(snapshot)
        if bio:
            text, trimmed = page_words(bio, noise, names)
            if text:
                return _PageText(text, "page_bio", trimmed)
        if snapshot.description:
            text, trimmed = page_words(snapshot.description, noise, names)
            if text:
                return _PageText(text, "page_description", trimmed)
        return None

    async def _source_bio(self, snapshot: Snapshot) -> str | None:
        if not snapshot.html_key:
            return None
        try:
            html = await asyncio.to_thread(self._read, snapshot.html_key, HTML_READ_MAX)
        except (ClientError, BotoCoreError):
            return None
        if html is None:
            return None
        _, data = extract_profile_data(html.decode("utf-8", "replace"))
        bio = str((data or {}).get("bio") or "").strip()
        return bio or None

    async def _top_categories(self, codes: list[str]) -> set[str]:
        if not codes:
            return set()
        return set(
            await self.s.scalars(
                select(Category.code).where(
                    Category.code.in_(codes),
                    Category.active.is_(True),
                    Category.parent_code.is_(None),
                    Category.forbidden.is_(False),
                )
            )
        )

    async def _page_picture(self, profile: Profile, snapshot: Snapshot) -> Image | None:
        if not snapshot.image_url:
            return None
        return await self.s.scalar(
            select(Image)
            .where(
                Image.profile_id == profile.id,
                Image.source == "store_photo",
                Image.source_url == snapshot.image_url,
                Image.status == "indexed",
                Image.storage_key.is_not(None),
            )
            .order_by(Image.created_at.desc())
            .limit(1)
        )

    def _picture_url(self, key: str) -> str:
        return self.s3_public.generate_presigned_url(
            "get_object", Params={"Bucket": self.bucket, "Key": key}, ExpiresIn=PICTURE_URL_TTL
        )

    def _read(self, key: str, limit: int | None = None) -> bytes | None:
        obj = self.s3.get_object(Bucket=self.bucket, Key=key)
        body = obj["Body"]
        with contextlib.closing(body):
            if limit is not None and int(obj.get("ContentLength") or 0) > limit:
                return None
            return body.read()

    def _put(self, key: str, data: bytes) -> None:
        self.s3.put_object(Bucket=self.bucket, Key=key, Body=data, ContentType="image/jpeg")
