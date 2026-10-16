# Arabic letters and curly quotes here are intended (not look-alikes of Latin ones):
# ruff: noqa: RUF001
"""The Marché's search (CAT-7): words become filters, a word finds the products that carry it as a
hashtag, and a photo finds the same photo in the image index.

Reading the words ("moins de 100", "taht 100", "taille M", "a7mar", "kattan"):
- a price: "moins de 100 dt", "< 100", "taht 100", "under 100" → price_max; "plus de 50", "à partir
  de 50" → price_min; "entre 50 et 100" → both; a bare "80 dt" is a budget (price_max);
- a size: after "taille", "pointure" or "size" (any size of the lookup tables, fr / ar / en names),
  or a bare "xl" / "xxl";
- a colour: the colour names of the lookup tables (fr / ar / en) and the Derja / Arabizi names of
  `data/market_terms.json`; a category: the same way. A colour or category word also stays a word
  ("rose" can be a perfume): a product matches it as a colour, a category, a hashtag or a word;
- every other word goes through `hashtag_key()` and matches product hashtags exactly ("lin" finds
  #lin, "kattan" and "كتان" too, "lin" never finds "Maison Lina"), or a word of the name or
  description. A product must match every word.

Nothing is ranked: results are newest first (or by price). Stores found are only those that carry
the word among their own shop hashtags, in alphabetical order.

A phone number is never searched (`422 phone_number_not_allowed`: a number is checked with
Vérifier, signed in). Searches are rate limited per reader (`search_per_minute`).

The first page of a search is logged for the stores' "La demande" (`store_market/searches.py`): the
words, how many products it found, the category and the governorate, never who. The route commits.
"""

import json
import re
import unicodedata
import uuid
from dataclasses import dataclass, field
from decimal import Decimal, InvalidOperation
from functools import lru_cache
from pathlib import Path
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError, ValidationFailedError
from app.core.rate_limit import hit
from app.models.catalogue import Product, ProductOptionAxis, ProductOptionValue
from app.models.community import Media
from app.models.identity import Profile
from app.models.images import Image
from app.models.ownership import OwnershipPeriod
from app.models.stores import Category, StoreDetails
from app.models.users import User
from app.services.ai.derja import base_normalize
from app.services.catalogue.cards import reader_governorate
from app.services.catalogue.hashtags import hashtag_key
from app.services.catalogue.market import Filters, MarketService, SearchWord, Sort
from app.services.catalogue.visibility import LISTED_STATUSES, has_any_hashtag, public_clause
from app.services.community.filters import _DIGITS, PHONE_BLOCKED, find_phone_numbers
from app.services.image_match import find_matches
from app.services.settings import get_setting
from app.services.store_market.searches import record_search

TERMS_FILE = Path(__file__).resolve().parent / "data" / "market_terms.json"
MAX_WORDS = 8
MAX_QUERY = 300
_NUM = r"(\d+(?:[.,]\d+)?)"
_RANGE = re.compile(rf"(?<!\w)(?:entre|between)\s+{_NUM}\s*(?:et|and|و|-|a|à)\s*{_NUM}")
_PRICE_MIN = re.compile(
    r"(?<!\w)(?:au\s+moins|plus\s+de|(?:à|a)\s+partir\s+de|minimum|min|over|above|more\s+than|from|"
    rf"foug|fo9|فوق|أكثر\s+من|اكثر\s+من|>=?)\s*{_NUM}"
)
_PRICE_MAX = re.compile(
    r"(?<!\w)(?:moins\s+de|moins|jusqu['’]?\s?(?:à|a)|maximum|max|au\s+max|under|below|less\s+than|"
    rf"up\s+to|taht|ta7t|tahet|تحت|أقل\s+من|اقل\s+من|<=?)\s*{_NUM}"
)
_BUDGET = re.compile(rf"(?<!\w){_NUM}\s*(?:dt|tnd|dinars?|د\.?\s?ت|دينار)(?![a-z])")
_SIZE_MARKER = re.compile(r"(?<!\w)(?:taille|pointure|size|مقاس|قياس|mesure)\s+([^\s]+)")
_SPLIT = re.compile(r"[^\w'’]+")
_ELISION = re.compile(r"^(?:l|d|j|c|n|s|qu)['’]")


@lru_cache
def _terms() -> dict[str, Any]:
    return json.loads(TERMS_FILE.read_text(encoding="utf-8"))


def _norm(word: str) -> str:
    """One word the way the lookup names are compared: no accents or Arabic marks, lowercase,
    Arabizi digits as letters ("a7mar" = "ahmar"), a space between words."""
    return base_normalize(word)


@dataclass
class Vocab:
    """The names the search knows, all normalised (`_norm`): name → code."""

    sizes: dict[str, str] = field(default_factory=dict)
    colours: dict[str, str] = field(default_factory=dict)
    categories: dict[str, str] = field(default_factory=dict)
    stop: set[str] = field(default_factory=set)


async def load_vocab(session: AsyncSession) -> Vocab:
    """Sizes, colours and categories: the lookup tables' names (fr / ar / en) and the terms file's
    Derja / Arabizi names. Small tables, read at each search."""
    terms = _terms()
    vocab = Vocab(stop={_norm(w) for w in terms.get("stop", [])})
    kinds = dict(
        (await session.execute(select(ProductOptionAxis.code, ProductOptionAxis.kind))).all()
    )
    for v in await session.scalars(select(ProductOptionValue).where(ProductOptionValue.active)):
        kind = kinds.get(v.axis_code)
        if kind not in ("size", "colour"):
            continue
        target = vocab.sizes if kind == "size" else vocab.colours
        for name in (v.code, v.name_fr, v.name_ar, v.name_en):
            if name:
                target.setdefault(_norm(name), v.code)
    for code, names in (terms.get("colours") or {}).items():
        for name in names:
            vocab.colours.setdefault(_norm(name), code)
    cats = await session.execute(
        select(Category.code, Category.name_fr, Category.name_ar, Category.name_en).where(
            Category.active, Category.forbidden.is_(False)
        )
    )
    known = set()
    for code, *names in cats:
        known.add(code)
        for name in (code, *names):
            if name:
                vocab.categories.setdefault(_norm(name), code)
    for code, names in (terms.get("categories") or {}).items():
        if code in known:
            for name in names:
                vocab.categories.setdefault(_norm(name), code)
    return vocab


@dataclass
class Understood:
    price_max: Decimal | None = None
    price_min: Decimal | None = None
    size: str | None = None
    colour: str | None = None
    category: str | None = None
    hashtags: list[str] = field(default_factory=list)
    words: list[str] = field(default_factory=list)


@dataclass
class Parsed:
    understood: Understood
    words: list[SearchWord]  # every word a product must match (colour and category words too)


def _number(raw: str) -> Decimal | None:
    try:
        return Decimal(raw.replace(",", "."))
    except InvalidOperation:
        return None


def _cut(text: str, m: re.Match) -> str:
    return text[: m.start()] + " " + text[m.end() :]


def parse_query(q: str, vocab: Vocab) -> Parsed:
    """The words of a search read as prices, a size, a colour, a category and plain words. Pure."""
    text = unicodedata.normalize("NFKC", q or "")[:MAX_QUERY].casefold().translate(_DIGITS)
    u = Understood()
    if m := _RANGE.search(text):
        u.price_min, u.price_max = _number(m.group(1)), _number(m.group(2))
        if u.price_min is not None and u.price_max is not None and u.price_min > u.price_max:
            u.price_min, u.price_max = u.price_max, u.price_min
        text = _cut(text, m)
    if u.price_min is None and (m := _PRICE_MIN.search(text)):
        u.price_min = _number(m.group(1))
        text = _cut(text, m)
    if u.price_max is None and (m := _PRICE_MAX.search(text)):
        u.price_max = _number(m.group(1))
        text = _cut(text, m)
    if u.price_min is None and u.price_max is None and (m := _BUDGET.search(text)):
        u.price_max = _number(m.group(1))
        text = _cut(text, m)
    for m in list(_SIZE_MARKER.finditer(text)):
        code = vocab.sizes.get(_norm(m.group(1).strip(".,;:!?")))
        if code is not None and u.size is None:
            u.size = code
            text = text.replace(m.group(0), " ", 1)

    tokens = [_ELISION.sub("", t).strip("'’") for t in _SPLIT.split(text)]
    tokens = [t for t in tokens if t]
    words: list[SearchWord] = []
    i = 0
    while i < len(tokens):
        step = 1
        word: SearchWord | None = None
        for n in (3, 2, 1):  # a name of up to three words ("bleu marine")
            if i + n > len(tokens):
                continue
            phrase = " ".join(tokens[i : i + n])
            norm = _norm(phrase)
            colour, category = vocab.colours.get(norm), vocab.categories.get(norm)
            if colour or category:
                word = SearchWord(phrase, hashtag_key(phrase), category=category, colour=colour)
                step = n
                break
        if word is None:
            token = tokens[i]
            norm = _norm(token)
            if norm in vocab.stop:
                i += 1
                continue
            if norm in vocab.sizes and norm.isalpha() and len(norm) >= 2 and u.size is None:
                u.size = vocab.sizes[norm]  # a bare "xl"
                i += 1
                continue
            word = SearchWord(token, hashtag_key(token))
        words.append(word)
        i += step
    words = words[:MAX_WORDS]
    u.colour = next((w.colour for w in words if w.colour), None)
    u.category = next((w.category for w in words if w.category), None)
    u.words = [w.raw for w in words if not w.colour and not w.category]
    return Parsed(u, words)


async def search_filters(
    session: AsyncSession, q: str, extra: Filters | None = None
) -> tuple[Parsed, Filters]:
    """What the words of a search say, and the filters a product must meet: the words read as
    prices, a size and words, then `extra` (filters asked for beside the words: they win). The
    search and a saved search (services/saved_alerts) read a query the same way."""
    parsed = parse_query(q, await load_vocab(session))
    u = parsed.understood
    from_words = Filters(
        price_min=u.price_min, price_max=u.price_max, size=u.size, words=parsed.words
    )
    return parsed, from_words.merged(extra or Filters())


@dataclass
class SearchResult:
    understood: Understood
    cards: list
    next_cursor: str | None
    stores: list[dict[str, Any]]


class MarketSearch:
    def __init__(
        self, session: AsyncSession, viewer: User | None, *, s3_public, bucket=None, redis=None
    ):
        self.s = session
        self.viewer = viewer
        self.market = MarketService(
            session, viewer, s3_public=s3_public, bucket=bucket, redis=redis
        )

    async def search(
        self,
        q: str,
        extra: Filters | None = None,
        *,
        sort: Sort = "newest",
        cursor: str | None = None,
        limit: int | None = None,
        governorate: str | None = None,
        rate_key: str | None = None,
        typeahead: bool = False,
    ) -> SearchResult:
        """Products and stores for the words. `extra`: filters asked for beside the words (they win
        over what the words say). `typeahead`: the answers while typing, never logged for the
        stores' "La demande" (half-typed words are not a search)."""
        if find_phone_numbers(q):
            raise ValidationFailedError(
                "a phone number is not searched here: check it with Vérifier", code=PHONE_BLOCKED
            )
        await self._rate(rate_key)
        parsed, filters = await search_filters(self.s, q, extra)
        u = parsed.understood
        gov = await reader_governorate(self.s, self.viewer, governorate)
        products, next_cursor = await self.market.products(
            filters, sort, cursor, await self.market.page_size(limit)
        )
        keys = [w.key for w in parsed.words if w.key]
        shops = await self._store_rows() if keys else []
        u.hashtags = await self._known_hashtags(keys, shops)
        if cursor is None and not typeahead:  # the first page is the search ("Voir plus" too)
            await record_search(  # what buyers look for, never who (the caller commits)
                self.s,
                raw=q,
                words=parsed.words,
                filters=filters,
                category=filters.category or u.category,
                governorate=gov,
                found=len(products),
                has_more=next_cursor is not None,
            )
        return SearchResult(
            understood=u,
            cards=await self.market.cards(gov).cards(products),
            next_cursor=next_cursor,
            stores=await self._stores(keys, shops),
        )

    async def _rate(self, rate_key: str | None) -> None:
        """At most `search_per_minute` searches a minute per reader (their id, or their address)."""
        if rate_key and self.market.redis is not None:
            per_minute = int(await get_setting(self.s, "search_per_minute"))
            await hit(self.market.redis, f"market:search:{rate_key}", per_minute, 60)

    async def _known_hashtags(self, keys: list[str], shops: list) -> list[str]:
        """The keys among the words that a public product carries as a hashtag, or that a store
        carries as a shop hashtag (what the search says it understood)."""
        if not keys:
            return []
        tags = (
            select(func.unnest(Product.hashtags).label("h"))
            .where(public_clause(), has_any_hashtag(keys))
            .subquery()
        )
        found = set(await self.s.scalars(select(tags.c.h).where(tags.c.h.in_(keys)).distinct()))
        for row in shops:  # a shop hashtag is stored as the store wrote it: it meets the key here
            found |= {hashtag_key(t) for t in row.hashtags or []} & set(keys)
        return [k for k in dict.fromkeys(keys) if k in found]

    async def _store_rows(self):
        limit = int(await get_setting(self.s, "market_search_stores_scan"))
        live = select(OwnershipPeriod.profile_id).where(
            OwnershipPeriod.ended_at.is_(None), OwnershipPeriod.valid_until > func.now()
        )
        return (
            await self.s.execute(
                select(
                    StoreDetails.profile_id,
                    StoreDetails.name,
                    StoreDetails.slug,
                    StoreDetails.hashtags,
                    Profile.current_handle,
                )
                .join(Profile, Profile.id == StoreDetails.profile_id)
                .where(
                    StoreDetails.status.in_(LISTED_STATUSES),
                    func.cardinality(StoreDetails.hashtags) > 0,
                    StoreDetails.profile_id.in_(live),
                )
                .order_by(StoreDetails.profile_id)
                .limit(limit)
            )
        ).all()

    async def _stores(self, keys: list[str], shops: list) -> list[dict[str, Any]]:
        """Stores that carry one of the words as a shop hashtag (open, verified), by name."""
        cap = int(await get_setting(self.s, "market_search_stores_max"))
        if not keys or cap <= 0:
            return []
        wanted = set(keys)
        found = []
        for row in shops:
            if {hashtag_key(t) for t in row.hashtags or []} & wanted:
                name = row.name or row.current_handle
                if name:
                    found.append({"profile_id": row.profile_id, "name": name, "slug": row.slug})
        found.sort(key=lambda s: (s["name"].casefold(), str(s["profile_id"])))
        return found[:cap]

    # ---------- by photo ----------

    async def by_photo(
        self,
        user: User,
        media_id: uuid.UUID,
        governorate: str | None = None,
        rate_key: str | None = None,
    ):
        """Products whose photos match this picture in the image index: [(match kind, card)], best
        match first. Same file (`identical`) or the same photo resized or recompressed
        (`same_photo`). A fact about photos: it says nothing about the store. The picture must be
        yours, ready, and not attached to anything."""
        await self._rate(rate_key)
        media = await self.s.get(Media, media_id)
        if media is None or media.uploader_user_id != user.id or media.status != "ready":
            raise NotFoundError("picture not found", code="media_not_found")
        if not media.mime.startswith("image/") or media.phash is None:
            raise ValidationFailedError("this file is not a picture", code="not_a_picture")
        # The reader's picture is never added to the index: a loose entry, only to ask the question.
        probe = Image(
            id=uuid.uuid4(),
            source="store_photo",
            status="indexed",
            phash=media.phash,
            sha256=media.sha256,
        )
        cap = int(await get_setting(self.s, "market_photo_search_max"))
        matches = await find_matches(
            self.s, probe, public=True, limit=max(cap * 4, 20), sources=("store_photo",)
        )
        if not matches:
            return []
        owners = await self.s.execute(
            select(Media.image_id, Media.product_id).where(
                Media.image_id.in_([m.image.id for m in matches]), Media.product_id.is_not(None)
            )
        )
        by_image: dict[uuid.UUID, list[uuid.UUID]] = {}
        for image_id, product_id in owners:
            by_image.setdefault(image_id, []).append(product_id)
        wanted: dict[uuid.UUID, str] = {}
        for m in matches:  # best match first
            for product_id in by_image.get(m.image.id, []):
                wanted.setdefault(product_id, m.kind)
        if not wanted:
            return []
        rows = {
            p.id: p
            for p in await self.s.scalars(
                select(Product).where(Product.id.in_(list(wanted)), public_clause())
            )
        }
        ordered = [(kind, rows[pid]) for pid, kind in wanted.items() if pid in rows][:cap]
        gov = await reader_governorate(self.s, self.viewer, governorate)
        cards = await self.market.cards(gov).cards([p for _, p in ordered])
        by_id = {c.id: c for c in cards}
        return [(kind, by_id[p.id]) for kind, p in ordered if p.id in by_id]
