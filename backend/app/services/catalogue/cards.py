"""The Marché's product card (CAT-6), built in batch for a whole page: one query per kind of data
(stores, photos, stock, comments, price history, the reader's own state), never one per product.

The same builder serves the Marché list, the search, "other products of this store" under a product
and the card a community post shows when it shares a product (COM-4): the card is always live
(today's price and stock). Facts only: a tier describes the evidence state of the store, a total is
price + delivery, a price drop is the old and the new price.

The reader's governorate (`reader_governorate`): the one asked for, else the one kept in
`users.preferences["market_governorate"]`, else none (no totals).
"""

import uuid
from collections import defaultdict
from collections.abc import Iterable, Iterator, Sequence
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.market_card_schemas import (
    MarketCardOut,
    MarketCardViewerOut,
    MarketColourOut,
    MarketDeliveryOut,
    MarketPhotoOut,
    MarketPriceDropOut,
    MarketSizeOut,
    MarketStoreOut,
)
from app.core.config import get_settings
from app.core.crypto import get_crypto
from app.core.errors import NotFoundError, ValidationFailedError
from app.models.catalogue import (
    Product,
    ProductAlert,
    ProductComment,
    ProductEvent,
    ProductOptionAxis,
    ProductOptionValue,
    ProductVariant,
)
from app.models.community import Media, Reaction
from app.models.identity import IdentifierLink, Profile
from app.models.ownership import OwnershipPeriod
from app.models.stores import Governorate, StoreDetails
from app.models.users import User
from app.services.catalogue.card_facts import (
    as_pictured_counts,
    as_pictured_minimum,
    as_pictured_out,
    first_words,
    originals_of,
)
from app.services.catalogue.lookups import lookup_rows
from app.services.catalogue.terms import terms_of
from app.services.catalogue.visibility import promo_is_live
from app.services.lookup import LookupService
from app.services.native_store import verification_kinds
from app.services.settings import get_setting
from app.services.store_delivery import StoreDeliveryService
from app.services.store_settings.common import store_states

MAX_CARD_PHOTOS = 4
CENT = Decimal("0.001")
GOVERNORATE_PREFERENCE = "market_governorate"


def money(value: Any) -> Decimal | None:
    """A TND amount with three decimals (the millime), from a Decimal, a number or a string."""
    if value is None:
        return None
    try:
        return Decimal(str(value)).quantize(CENT)
    except ArithmeticError:
        return None


async def reader_governorate(
    session: AsyncSession, viewer: User | None, asked: str | None = None
) -> str | None:
    """The governorate totals are computed for: the one asked for (`422 unknown_governorate` when
    it is not a governorate), else the reader's saved one, else none."""
    if asked:
        place = await session.get(Governorate, asked.strip().lower())
        if place is None or not place.active:
            raise ValidationFailedError(f"unknown governorate: {asked}", code="unknown_governorate")
        return place.code
    saved = ((viewer.preferences or {}) if viewer else {}).get(GOVERNORATE_PREFERENCE)
    if saved:
        place = await session.get(Governorate, str(saved))
        if place is not None and place.active:
            return place.code
    return None


def excerpt_of(description: str | None, limit: int) -> str:
    """The first `limit` characters of a description on one line, cut at a word ("" when none)."""
    text = " ".join((description or "").split())
    if limit <= 0 or len(text) <= limit:
        return text if limit > 0 else ""
    cut = text[:limit]
    if text[limit] != " " and " " in cut:  # the cut falls inside a word: drop that word
        cut = cut[: cut.rindex(" ")]
    return cut.rstrip(" ,;:.-")


class OptionVocabulary:
    """The option axes and their values (colours, sizes, storage...): small tables, read once per
    session (`lookups.lookup_rows`: plain rows with the models' attribute names)."""

    def __init__(self, axes: dict[str, Any], values: dict[tuple[str, str], Any]):
        self.axes = axes
        self.values = values

    @classmethod
    async def load(cls, session: AsyncSession) -> "OptionVocabulary":
        axes = {a.code: a for a in await lookup_rows(session, ProductOptionAxis)}
        values = {(v.axis_code, v.code): v for v in await lookup_rows(session, ProductOptionValue)}
        return cls(axes, values)

    def kind(self, axis: str) -> str | None:
        row = self.axes.get(axis)
        return row.kind if row is not None else None

    def sort_key(self, axis: str, code: str) -> tuple[int, str]:
        value = self.values.get((axis, code))
        return (value.sort if value is not None else 10_000, code)


_BUILT = "market_cards_built"  # session.info: the cards an answer already built (`cards_built`)


@dataclass
class _Built:
    """Cards already built for one reader while an answer is put together."""

    viewer_id: uuid.UUID | None
    governorate: str | None
    s3_public: Any
    bucket: str
    cards: dict[uuid.UUID, MarketCardOut]

    def serves(self, builder: "MarketCards") -> bool:
        """The same reader, the same governorate (the totals) and the same links."""
        return (
            self.viewer_id == (builder.viewer.id if builder.viewer is not None else None)
            and self.governorate == builder.governorate
            and self.s3_public is builder.s3_public
            and self.bucket == builder.bucket
        )


@contextmanager
def cards_built(builder: "MarketCards", cards: Iterable[MarketCardOut]) -> Iterator[None]:
    """While the block runs, a card asked again for the same reader (`_Built.serves`) is the one
    `builder` already built: the products a store's posts share are often the ones its Vitrine
    shows, and a card is the same whichever batch it is built in. Only inside the block: a card is
    live (today's price and stock), never kept past the answer it was built for."""
    info = builder.s.info
    previous = info.get(_BUILT)
    info[_BUILT] = _Built(
        viewer_id=builder.viewer.id if builder.viewer is not None else None,
        governorate=builder.governorate,
        s3_public=builder.s3_public,
        bucket=builder.bucket,
        cards={c.id: c for c in cards},
    )
    try:
        yield
    finally:
        if previous is None:
            info.pop(_BUILT, None)
        else:
            info[_BUILT] = previous


@dataclass(frozen=True)
class KnownStore:
    """What an answer already holds about a store: its profile and its details (the very rows the
    session would give again) and its evidence tier (`LookupService.side_facts_many`, read for its
    facts record). The store's line on a card takes them instead of reading them again."""

    profile: Profile
    details: StoreDetails | None
    tier: str


class MarketCards:
    """Turns published products into `MarketCardOut`, for one reader."""

    def __init__(
        self,
        session: AsyncSession,
        viewer: User | None,
        *,
        s3_public,
        bucket: str | None = None,
        redis=None,
        governorate: str | None = None,
        known_stores: dict[uuid.UUID, KnownStore] | None = None,
    ):
        self.s = session
        self.viewer = viewer
        self.s3_public = s3_public
        self.bucket = bucket or get_settings().s3_bucket_evidence
        self.redis = redis
        self.governorate = governorate
        self.known_stores = dict(known_stores or {})
        self._vocab: OptionVocabulary | None = None
        self._ttl: int | None = None
        self._quotes: dict[tuple[uuid.UUID, str, str], Any] = {}

    # ---------- small shared reads ----------

    async def vocabulary(self) -> OptionVocabulary:
        if self._vocab is None:
            self._vocab = await OptionVocabulary.load(self.s)
        return self._vocab

    async def url_ttl(self) -> int:
        if self._ttl is None:
            self._ttl = int(await get_setting(self.s, "community_media_url_ttl_seconds"))
        return self._ttl

    def url(self, key: str | None, ttl: int) -> str | None:
        if not key:
            return None
        return self.s3_public.generate_presigned_url(
            "get_object", Params={"Bucket": self.bucket, "Key": key}, ExpiresIn=ttl
        )

    def photo(self, m: Media, ttl: int) -> MarketPhotoOut:
        return MarketPhotoOut(
            id=m.id,
            url=self.url(m.storage_key, ttl) or "",
            thumb_url=self.url(m.thumb_key, ttl),
            width=m.width,
            height=m.height,
        )

    async def product_media(
        self, product_ids: Sequence[uuid.UUID], limit: int | None = None
    ) -> dict[uuid.UUID, list[Media]]:
        """Ready photos of the products, in the store's order (at most `limit` each)."""
        out: dict[uuid.UUID, list[Media]] = defaultdict(list)
        if not product_ids:
            return out
        rows = await self.s.scalars(
            select(Media)
            .where(Media.product_id.in_(product_ids), Media.status == "ready")
            .order_by(Media.position, Media.created_at, Media.id)
        )
        for m in rows:
            if limit is None or len(out[m.product_id]) < limit:
                out[m.product_id].append(m)
        return out

    async def live_variants(
        self, product_ids: Sequence[uuid.UUID]
    ) -> dict[uuid.UUID, list[ProductVariant]]:
        out: dict[uuid.UUID, list[ProductVariant]] = defaultdict(list)
        if not product_ids:
            return out
        rows = await self.s.scalars(
            select(ProductVariant)
            .where(ProductVariant.product_id.in_(product_ids), ProductVariant.removed_at.is_(None))
            .order_by(ProductVariant.id)
        )
        for v in rows:
            out[v.product_id].append(v)
        return out

    # ---------- stores ----------

    async def stores(self, profile_ids: Iterable[uuid.UUID]) -> dict[uuid.UUID, MarketStoreOut]:
        """The stores' public lines (name, page, how verified, evidence tier): a fixed number of
        queries for any number of stores. The tier follows exactly the lookup's rules. What the
        answer already holds (`known_stores`) is not read again."""
        ids = list(dict.fromkeys(profile_ids))
        if not ids:
            return {}
        known = {pid: self.known_stores[pid] for pid in ids if pid in self.known_stores}
        asked = [pid for pid in ids if pid not in known]
        profiles = {pid: k.profile for pid, k in known.items()}
        details = {pid: k.details for pid, k in known.items() if k.details is not None}
        clusters: dict[uuid.UUID, uuid.UUID] = {}
        if asked:
            profiles |= {
                p.id: p for p in await self.s.scalars(select(Profile).where(Profile.id.in_(asked)))
            }
            details |= {
                d.profile_id: d
                for d in await self.s.scalars(
                    select(StoreDetails).where(StoreDetails.profile_id.in_(asked))
                )
            }
        kinds = await verification_kinds(self.s, ids)
        if asked:
            clusters = dict(
                (
                    await self.s.execute(
                        select(Profile.id, IdentifierLink.cluster_id)
                        .join(IdentifierLink, IdentifierLink.identifier_id == Profile.identifier_id)
                        .where(Profile.id.in_(asked), IdentifierLink.removed_at.is_(None))
                    )
                ).all()
            )
        facts = await LookupService(self.s, self.redis, get_crypto()).side_facts_many(
            clusters.values(), "buyer_to_seller"
        )
        out = {}
        for pid in ids:
            profile = profiles.get(pid)
            if profile is None:
                continue
            detail = details.get(pid)
            cluster = clusters.get(pid)
            out[pid] = MarketStoreOut(
                profile_id=pid,
                name=(detail.name if detail and detail.name else None)
                or profile.current_handle
                or profile.url,
                slug=detail.slug if detail else None,
                verification_kind=kinds.get(pid),  # type: ignore[arg-type]
                tier=known[pid].tier
                if pid in known
                else facts[cluster].tier
                if cluster in facts
                else "no_reports",
            )
        return out

    # ---------- delivery ----------

    async def delivery(self, product: Product, price: Decimal) -> MarketDeliveryOut | None:
        """Delivery to the reader's governorate, or None without one. A store with no delivery set
        up, or a governorate it does not serve (or this product excludes), says
        `delivered: false`."""
        gov = self.governorate
        if gov is None:
            return None
        key = (product.profile_id, gov, product.parcel_size_code)
        if key not in self._quotes:
            try:
                # the parcel size adds the store's supplement (volumineux, moyen)
                self._quotes[key] = await StoreDeliveryService(self.s).quote(
                    product.profile_id, gov, product.parcel_size_code
                )
            except NotFoundError:
                self._quotes[key] = None
        quote = self._quotes[key]
        if quote is None or not quote.served or gov in (product.excluded_governorates or []):
            return MarketDeliveryOut(
                governorate=gov, delivered=False, fee=None, total=None, delay_days=None
            )
        fee = Decimal("0.000") if product.free_delivery else money(quote.fee) or Decimal("0.000")
        return MarketDeliveryOut(
            governorate=gov,
            delivered=True,
            fee=fee,
            total=(price + fee).quantize(CENT),
            delay_days=quote.delay_days,
        )

    # ---------- the reader ----------

    async def viewer_state(
        self, products: Sequence[Product]
    ) -> dict[uuid.UUID, MarketCardViewerOut]:
        out = {p.id: MarketCardViewerOut() for p in products}
        if self.viewer is None or not products:
            return out
        ids = [p.id for p in products]
        saved = set(
            await self.s.scalars(
                select(Reaction.target_id).where(
                    Reaction.user_id == self.viewer.id,
                    Reaction.target_type == "product",
                    Reaction.kind == "save",
                    Reaction.target_id.in_(ids),
                )
            )
        )
        waiting = set(
            await self.s.scalars(
                select(ProductAlert.product_id).where(
                    ProductAlert.user_id == self.viewer.id,
                    ProductAlert.product_id.in_(ids),
                    ProductAlert.removed_at.is_(None),
                    ProductAlert.notified_at.is_(None),
                )
            )
        )
        owned = set(
            await self.s.scalars(
                select(OwnershipPeriod.profile_id).where(
                    OwnershipPeriod.user_id == self.viewer.id,
                    OwnershipPeriod.ended_at.is_(None),
                    OwnershipPeriod.valid_until > func.now(),
                )
            )
        )
        for p in products:
            out[p.id] = MarketCardViewerOut(
                saved=p.id in saved, alert=p.id in waiting, is_owner=p.profile_id in owned
            )
        return out

    # ---------- facts about the products ----------

    async def comment_counts(self, product_ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, int]:
        if not product_ids:
            return {}
        rows = await self.s.execute(
            select(ProductComment.product_id, func.count())
            .where(ProductComment.product_id.in_(product_ids), ProductComment.status == "visible")
            .group_by(ProductComment.product_id)
        )
        return {pid: n for pid, n in rows}

    async def price_drops(
        self, product_ids: Sequence[uuid.UUID]
    ) -> dict[uuid.UUID, MarketPriceDropOut]:
        """The latest price change of each product when it lowered the price, within
        `market_price_drop_days`."""
        if not product_ids:
            return {}
        days = int(await get_setting(self.s, "market_price_drop_days"))
        if days <= 0:
            return {}
        since = datetime.now(UTC) - timedelta(days=days)
        rows = await self.s.scalars(
            select(ProductEvent)
            .where(
                ProductEvent.product_id.in_(product_ids),
                ProductEvent.kind == "price_changed",
                ProductEvent.created_at >= since,
            )
            .order_by(ProductEvent.created_at.desc(), ProductEvent.id.desc())
        )
        out: dict[uuid.UUID, MarketPriceDropOut] = {}
        seen: set[uuid.UUID] = set()
        for event in rows:
            if event.product_id in seen:
                continue  # only the latest change counts
            seen.add(event.product_id)
            old, new = money(event.data.get("old")), money(event.data.get("new"))
            if old is not None and new is not None and new < old:
                out[event.product_id] = MarketPriceDropOut(from_=old, to=new, at=event.created_at)
        return out

    @staticmethod
    def stock_facts(
        variants: Sequence[ProductVariant], vocab: OptionVocabulary
    ) -> tuple[list[MarketColourOut], list[MarketSizeOut], bool]:
        """(colours in stock, sizes with their stock, sold out) from a product's live variants."""
        colours: dict[str, str | None] = {}
        sizes: dict[tuple[str, str], bool] = {}
        sold_out = not any(v.stock > 0 for v in variants)
        for v in variants:
            for axis, code in (v.options or {}).items():
                kind = vocab.kind(axis)
                if kind == "colour" and v.stock > 0:
                    value = vocab.values.get((axis, code))
                    colours.setdefault(code, value.hex if value is not None else None)
                elif kind == "size":
                    sizes[(axis, code)] = sizes.get((axis, code), False) or v.stock > 0
        return (
            [MarketColourOut(code=c, hex=h) for c, h in colours.items()],
            [
                MarketSizeOut(axis=a, code=c, in_stock=ok)
                for (a, c), ok in sorted(sizes.items(), key=lambda i: vocab.sort_key(*i[0]))
            ],
            sold_out,
        )

    # ---------- the cards ----------

    async def cards(self, products: Sequence[Product]) -> list[MarketCardOut]:
        """Cards for a list, in the given order. A card the answer already built for this reader
        (`cards_built`) is taken as it is; only the others are built."""
        if not products:
            return []
        built = self.s.info.get(_BUILT)
        if built is None or not built.serves(self):
            return await self._build(products)
        rest = [p for p in products if p.id not in built.cards]
        made = {c.id: c for c in await self._build(rest)}
        return [
            card for p in products if (card := built.cards.get(p.id) or made.get(p.id)) is not None
        ]

    async def _build(self, products: Sequence[Product]) -> list[MarketCardOut]:
        if not products:
            return []
        ids = [p.id for p in products]
        ttl = await self.url_ttl()
        stores = await self.stores(p.profile_id for p in products)
        media = await self.product_media(ids, MAX_CARD_PHOTOS)
        variants = await self.live_variants(ids)
        vocab = await self.vocabulary()
        counts = await self.comment_counts(ids)
        drops = await self.price_drops(ids)
        viewer = await self.viewer_state(products)
        states = await store_states(self.s, [p.profile_id for p in products])
        terms = await terms_of(self.s, products)
        excerpt_chars = int(await get_setting(self.s, "market_card_excerpt_chars"))
        # facts from orders, comments and the photo registry (card_facts.py)
        minimum = await as_pictured_minimum(self.s)
        pictured = await as_pictured_counts(self.s, ids)
        words = await first_words(self.s, ids, self.viewer, excerpt_chars)
        originals = await originals_of(self.s, products, media)
        now = datetime.now(UTC)
        out = []
        for p in products:
            if p.profile_id not in stores:
                continue
            colours, sizes, sold_out = self.stock_facts(variants.get(p.id, []), vocab)
            live = promo_is_live(p, now)
            price_now = p.promo_price if live else p.price
            out.append(
                MarketCardOut(
                    id=p.id,
                    name=p.name,
                    price=money(p.price),  # type: ignore[arg-type]
                    promo_price=money(p.promo_price) if live else None,
                    currency=p.currency,
                    photos=[self.photo(m, ttl) for m in media.get(p.id, [])],
                    store=stores[p.profile_id],
                    category_code=p.category_code,
                    condition_code=p.condition_code,
                    colours=colours,
                    sizes=sizes,
                    sold_out=sold_out,
                    orderable=states.get(p.profile_id) == "open",
                    delivery=await self.delivery(p, money(price_now)),  # type: ignore[arg-type]
                    comments=counts.get(p.id, 0),
                    price_drop=drops.get(p.id),
                    published_at=p.published_at,
                    viewer=viewer[p.id],
                    terms=terms[p.id],
                    excerpt=excerpt_of(p.description, excerpt_chars),
                    originals=p.id in originals,
                    as_pictured=as_pictured_out(pictured.get(p.id), minimum),
                    first_words=words.get(p.id),
                )
            )
        return out
