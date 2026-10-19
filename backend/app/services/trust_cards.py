"""Seller trust card: a public page (link + QR) a verified store shares with buyers.

Opt-in by the owner, but not curatable: claims, outcomes, tier, ratings, confirmed
orders and photo facts come straight from the data. Live (generated on every view).
"Check it's really them": a buyer types the number or link they're talking to and
learns match / no match (the store's links, the other pages its owner verified, its
business number; never the owner's own number), never which one. This counters
scammers who send a real store's card while chatting from another number. The card
shows the store's business number (published by the owner, SMS-confirmed) in full;
the owner's own phone never appears.
The card also exists as an Instagram-story image (1080x1920 PNG, QR to the live card) and as a
square post image (1080x1080 PNG, the same facts and QR).
"""

import io
import secrets
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime

from PIL import Image, ImageDraw, ImageFont
from sqlalchemy import func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.crypto import IdentifierCrypto
from app.core.errors import NotFoundError, ValidationFailedError
from app.models.commerce import StoreRating, TrustCard
from app.models.identity import Identifier, IdentifierEdge, Profile, ProfileHandleHistory
from app.models.ownership import OwnershipPeriod
from app.models.users import User
from app.services.auth import ForbiddenError
from app.services.business_phone import BusinessPhoneService
from app.services.commerce_facts import StoreCommerce, store_commerce
from app.services.identity.normalize import NormalizationError, normalize_phone
from app.services.identity.profile_url import ParsedPhoneLink, parse_profile_url
from app.services.identity.service import IdentityService
from app.services.image_match import PhotoFacts, photo_facts
from app.services.lookup import LookupService, SideFacts
from app.services.ownership import OwnershipService
from app.services.ratings import RatingService
from app.services.receipts import qr_png

_SLUG = "abcdefghjkmnpqrstuvwxyz23456789"
SAME_PAGE_REASONS = ("same_account", "link_resolved")


@dataclass
class CardView:
    card: TrustCard
    store: Profile
    verified_since: datetime
    valid_until: datetime  # NATIVE_VALID_UNTIL for a store born here (never expires)
    business_phone: str | None  # the store's public number, formatted; None = none
    other_stores: list[Profile]
    name_changes: int
    claims: SideFacts
    photos: PhotoFacts
    commerce: StoreCommerce
    generated_at: datetime
    recent_ratings: list[StoreRating] = field(default_factory=list)
    verification_kind: str = "social"  # social | native (a store born here)


def card_url(slug: str) -> str:
    return f"{get_settings().public_base_url}/c/{slug}"


class TrustCardService:
    def __init__(self, session: AsyncSession, redis, crypto: IdentifierCrypto):
        self.s = session
        self.redis = redis
        self.crypto = crypto
        self.identity = IdentityService(session, crypto)

    async def create(self, owner: User, store_url: str | None) -> TrustCard:
        stores = await OwnershipService(self.s, self.crypto).my_stores(owner)
        if not stores:
            raise ForbiddenError("verify your store first", code="store_required")
        store = stores[0].profile
        if store_url:
            match = [v.profile for v in stores if v.profile.url == store_url]
            if not match:
                raise ValidationFailedError("that store isn't one of yours", code="not_your_store")
            store = match[0]
        existing = await self.s.scalar(
            select(TrustCard).where(
                TrustCard.profile_id == store.id,
                TrustCard.owner_user_id == owner.id,
                TrustCard.revoked_at.is_(None),
            )
        )
        if existing:
            return existing
        card = TrustCard(
            slug="".join(secrets.choice(_SLUG) for _ in range(10)),
            profile_id=store.id,
            owner_user_id=owner.id,
        )
        self.s.add(card)
        await self.s.flush()
        await self.s.refresh(card)
        return card

    async def mine(self, owner: User) -> list[TrustCard]:
        return list(
            await self.s.scalars(
                select(TrustCard).where(
                    TrustCard.owner_user_id == owner.id, TrustCard.revoked_at.is_(None)
                )
            )
        )

    async def revoke(self, owner: User, card_id: uuid.UUID) -> None:
        card = await self.s.get(TrustCard, card_id)
        if card is None or card.owner_user_id != owner.id:
            raise NotFoundError("card not found")
        card.revoked_at = datetime.now(UTC)
        await self.s.flush()

    async def _active(self, slug: str) -> tuple[TrustCard, Profile, OwnershipPeriod]:
        card = await self.s.scalar(select(TrustCard).where(TrustCard.slug == slug))
        if card is None or card.revoked_at is not None:
            raise NotFoundError("card not found")
        period = await self.s.scalar(
            select(OwnershipPeriod).where(
                OwnershipPeriod.profile_id == card.profile_id,
                OwnershipPeriod.user_id == card.owner_user_id,
                OwnershipPeriod.ended_at.is_(None),
                OwnershipPeriod.valid_until > datetime.now(UTC),
            )
        )
        if period is None:  # ownership expired or store changed hands: card stops working
            raise NotFoundError("card not found")
        owner = await self.s.get_one(User, card.owner_user_id)
        if owner.status != "active":  # suspended owner: hidden until the suspension ends
            raise NotFoundError("card not found")
        return card, await self.s.get_one(Profile, card.profile_id), period

    async def view(self, slug: str, count_view: bool = True) -> CardView:
        card, store, period = await self._active(slug)
        if count_view:
            await self.s.execute(
                update(TrustCard).where(TrustCard.id == card.id).values(views=TrustCard.views + 1)
            )
            await self.s.refresh(card)
        owner = await self.s.get_one(User, card.owner_user_id)
        other = [
            v.profile
            for v in await OwnershipService(self.s, self.crypto).my_stores(owner)
            if v.profile.id != store.id
        ]
        cluster_id = await self.identity.cluster_id_of(store.identifier_id)
        changes = await self.s.scalar(
            select(func.count())
            .select_from(ProfileHandleHistory)
            .where(ProfileHandleHistory.profile_id == store.id)
        )
        lookup = LookupService(self.s, self.redis, self.crypto)
        ratings = RatingService(self.s, self.crypto)
        recent = await ratings.published_for(await ratings.store_profile_ids(store), limit=3)
        return CardView(
            card=card,
            store=store,
            verified_since=period.started_at,
            valid_until=period.valid_until,
            verification_kind=period.verification_kind,
            business_phone=await BusinessPhoneService(self.s, self.crypto).public_number(
                [store.id]
            ),
            other_stores=other,
            name_changes=max(0, (changes or 0) - 1),
            claims=await lookup._facts(cluster_id, "buyer_to_seller"),
            photos=await photo_facts(self.s, cluster_id),
            commerce=await store_commerce(self.s, self.crypto, cluster_id),
            generated_at=datetime.now(UTC),
            recent_ratings=recent,
        )

    async def check(self, slug: str, value: str) -> bool | None:
        """Is this number / link one of this store's? Never reveals which.
        None = not a number or link we can read (a typo must never read as "not them")."""
        card, store, _ = await self._active(slug)
        try:
            type_code, key = _as_identifier(value)
        except (NormalizationError, ValueError):
            return None
        ident = await self.s.scalar(
            select(Identifier).where(
                Identifier.type_code == type_code,
                Identifier.value_hmac == self.crypto.hmac(type_code, key),
            )
        )
        if ident is None:
            return False
        return ident.id in await self._shown(card, store)

    async def _shown(self, card: TrustCard, store: Profile) -> set[uuid.UUID]:
        owner = await self.s.get_one(User, card.owner_user_id)
        pages = {store.id: store}
        for view in await OwnershipService(self.s, self.crypto).my_stores(owner):
            pages.setdefault(view.profile.id, view.profile)
        shown = await self._same_pages({p.identifier_id for p in pages.values()})
        phones = BusinessPhoneService(self.s, self.crypto)
        for page_id in pages:
            number = await phones.public_identifier([page_id])
            if number is not None:
                shown.add(number.id)
        return shown

    async def _same_pages(self, start: set[uuid.UUID]) -> set[uuid.UUID]:
        seen, todo = set(start), set(start)
        while todo:
            rows = await self.s.execute(
                select(IdentifierEdge.identifier_a_id, IdentifierEdge.identifier_b_id).where(
                    IdentifierEdge.reason_code.in_(SAME_PAGE_REASONS),
                    IdentifierEdge.status == "active",
                    or_(
                        IdentifierEdge.identifier_a_id.in_(todo),
                        IdentifierEdge.identifier_b_id.in_(todo),
                    ),
                )
            )
            todo = {i for pair in rows for i in pair} - seen
            seen |= todo
        return seen


def _as_identifier(value: str) -> tuple[str, str]:
    """A phone number ("22 123 456", "(+216) 22-123-456", pasted from WhatsApp with
    invisible marks...) or a store / wa.me link."""
    if not any(ch.isalpha() for ch in value):
        return "phone", normalize_phone("".join(c for c in value if c.isdigit() or c == "+"))
    parsed = parse_profile_url(value)
    if isinstance(parsed, ParsedPhoneLink):
        return "phone", parsed.phone
    return "profile", parsed.key


# ---------- Instagram story image ----------

TIER_WORDS = {  # facts about the evidence, never about the person
    "no_reports": "No reports from buyers",
    "under_review": "Reports under review",
    "under_final_review": "Reports under final review",
    "resolved": "Reports resolved",
    "disputed": "Reports answered with evidence",
    "single_report": "1 reviewed report",
    "multiple_reports": "Several reviewed reports",
    "corroborated": "Several independent reports",
}
_BG, _INK, _MUTED, _ACCENT = (247, 245, 240), (28, 32, 38), (96, 104, 114), (22, 120, 92)


def _font(size: int):
    try:
        return ImageFont.load_default(size=size)
    except TypeError:  # very old Pillow
        return ImageFont.load_default()


def _n(count: int, word: str) -> str:
    return f"{count} {word}{'' if count == 1 else 's'}"


def render_story(v: CardView) -> bytes:
    """1080x1920 PNG for an Instagram story: store, badge, facts, QR to the live card."""
    img = Image.new("RGB", (1080, 1920), _BG)
    d = ImageDraw.Draw(img)

    def center(y: int, text: str, size: int, fill=_INK, bold: bool = False) -> None:
        font = _font(size)
        w = d.textlength(text, font=font)
        d.text(
            ((1080 - w) / 2, y),
            text,
            font=font,
            fill=fill,
            stroke_width=1 if bold else 0,
            stroke_fill=fill,
        )

    center(180, "TrustLinkTN", 44, _ACCENT, bold=True)
    handle = f"@{v.store.current_handle}" if v.store.current_handle else v.store.url
    center(250, handle[:28], 86, bold=True)
    center(360, v.store.platform_code.capitalize(), 40, _MUTED)

    # Badge (facts: an owner who proved control of the account; never "trusted").
    d.rounded_rectangle((250, 450, 830, 540), radius=45, fill=_ACCENT)
    center(472, "Owner verified", 44, (255, 255, 255), bold=True)
    center(570, f"since {v.verified_since:%m/%Y}", 36, _MUTED)

    facts = [TIER_WORDS.get(v.claims.tier, v.claims.tier.replace("_", " ").capitalize())]
    delivered = v.commerce.orders_delivered_confirmed
    if delivered:
        facts.append(f"{_n(delivered, 'order')} delivered, confirmed by buyers")
    ratings = v.commerce.ratings
    if ratings.count and ratings.average is not None:
        facts.append(
            f"{_n(ratings.count, 'rating')} with proof of purchase, {ratings.average:.1f}/5"
        )
    if v.name_changes:
        facts.append(_n(v.name_changes, "name change"))
    y = 700
    for fact in facts[:4]:
        center(y, fact, 40)
        y += 80

    qr = Image.open(io.BytesIO(qr_png(card_url(v.card.slug)))).convert("RGB")
    qr = qr.resize((460, 460), Image.NEAREST)
    img.paste(qr, (310, 1100))
    center(1600, "Scan to see the live card", 42, bold=True)
    center(1660, "and check it's really this store's number", 34, _MUTED)
    center(1800, f"Generated {v.generated_at:%d/%m/%Y}", 28, _MUTED)

    buf = io.BytesIO()
    img.save(buf, format="PNG", optimize=True)
    return buf.getvalue()


def _facts_of(v: CardView) -> list[str]:
    """The card's facts as the images word them (the same everywhere): the evidence-state tier,
    confirmed deliveries, ratings with a proof of purchase, name changes."""
    facts = [TIER_WORDS.get(v.claims.tier, v.claims.tier.replace("_", " ").capitalize())]
    delivered = v.commerce.orders_delivered_confirmed
    if delivered:
        facts.append(f"{_n(delivered, 'order')} delivered, confirmed by buyers")
    ratings = v.commerce.ratings
    if ratings.count and ratings.average is not None:
        facts.append(
            f"{_n(ratings.count, 'rating')} with proof of purchase, {ratings.average:.1f}/5"
        )
    if v.name_changes:
        facts.append(_n(v.name_changes, "name change"))
    return facts


def render_post(v: CardView) -> bytes:
    """1080x1080 PNG for a square post on the store's page (holes 2026-10-16): the same store,
    badge and facts as the story, and the QR to the live card. Facts, never a verdict."""
    img = Image.new("RGB", (1080, 1080), _BG)
    d = ImageDraw.Draw(img)

    def left(x: int, y: int, text: str, size: int, fill=_INK, bold: bool = False) -> None:
        d.text(
            (x, y),
            text,
            font=_font(size),
            fill=fill,
            stroke_width=1 if bold else 0,
            stroke_fill=fill,
        )

    d.rectangle((0, 0, 14, 1080), fill=_ACCENT)  # the card's edge
    left(80, 80, "TrustLinkTN", 40, _ACCENT, bold=True)
    handle = f"@{v.store.current_handle}" if v.store.current_handle else v.store.url
    left(80, 150, handle[:24], 72, bold=True)
    left(80, 245, v.store.platform_code.capitalize(), 36, _MUTED)

    d.rounded_rectangle((80, 320, 500, 392), radius=36, fill=_ACCENT)
    left(118, 334, "Owner verified", 40, (255, 255, 255), bold=True)
    left(80, 410, f"since {v.verified_since:%m/%Y}", 32, _MUTED)

    y = 500
    for fact in _facts_of(v)[:4]:
        left(80, y, fact[:46], 34)
        y += 62

    qr = Image.open(io.BytesIO(qr_png(card_url(v.card.slug)))).convert("RGB")
    qr = qr.resize((300, 300), Image.NEAREST)
    img.paste(qr, (700, 700))
    left(80, 860, "Scan to see the live card", 34, bold=True)
    left(80, 910, "and check it's really this store's number", 28, _MUTED)
    left(80, 990, f"Generated {v.generated_at:%d/%m/%Y}", 24, _MUTED)

    buf = io.BytesIO()
    img.save(buf, format="PNG", optimize=True)
    return buf.getvalue()
