"""Seller trust card: a public page (link + QR) a verified store shares with buyers.

Opt-in by the owner, but not curatable: claims, outcomes, tier, ratings, confirmed
orders and photo facts come straight from the data. Live (generated on every view).
"Check it's really them": a buyer types the number or link they're talking to and
learns match / no match, without the card revealing the full number. This counters
scammers who send a real store's card while chatting from another number.
"""

import secrets
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.crypto import IdentifierCrypto
from app.core.errors import NotFoundError, ValidationFailedError
from app.models.commerce import TrustCard
from app.models.identity import Identifier, Profile, ProfileHandleHistory
from app.models.ownership import OwnershipPeriod
from app.models.users import User
from app.services.auth import ForbiddenError
from app.services.commerce_facts import StoreCommerce, store_commerce
from app.services.identity.normalize import NormalizationError, normalize_phone
from app.services.identity.profile_url import ParsedPhoneLink, parse_profile_url
from app.services.identity.service import IdentityService
from app.services.image_match import PhotoFacts, photo_facts
from app.services.lookup import LookupService, SideFacts
from app.services.ownership import OwnershipService

_SLUG = "abcdefghjkmnpqrstuvwxyz23456789"


@dataclass
class CardView:
    card: TrustCard
    store: Profile
    verified_since: datetime
    valid_until: datetime
    owner_phone: str  # masked
    other_stores: list[Profile]
    name_changes: int
    claims: SideFacts
    photos: PhotoFacts
    commerce: StoreCommerce
    generated_at: datetime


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
        return card, await self.s.get_one(Profile, card.profile_id), period

    async def view(self, slug: str, count_view: bool = True) -> CardView:
        card, store, period = await self._active(slug)
        if count_view:
            await self.s.execute(
                update(TrustCard).where(TrustCard.id == card.id).values(views=TrustCard.views + 1)
            )
            await self.s.refresh(card)
        owner = await self.s.get_one(User, card.owner_user_id)
        phone = await self.s.get_one(Identifier, owner.phone_identifier_id)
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
        return CardView(
            card=card,
            store=store,
            verified_since=period.started_at,
            valid_until=period.valid_until,
            owner_phone=phone.display_hint,
            other_stores=other,
            name_changes=max(0, (changes or 0) - 1),
            claims=await lookup._facts(cluster_id, "buyer_to_seller"),
            photos=await photo_facts(self.s, cluster_id),
            commerce=await store_commerce(self.s, self.crypto, cluster_id),
            generated_at=datetime.now(UTC),
        )

    async def check(self, slug: str, value: str) -> bool:
        """Is this number / link one of this store's? Never reveals which."""
        _, store, _ = await self._active(slug)
        try:
            type_code, key = _as_identifier(value)
        except NormalizationError:
            return False
        ident = await self.s.scalar(
            select(Identifier).where(
                Identifier.type_code == type_code,
                Identifier.value_hmac == self.crypto.hmac(type_code, key),
            )
        )
        if ident is None:
            return False
        return await self.identity.cluster_id_of(ident.id) == await self.identity.cluster_id_of(
            store.identifier_id
        )


def _as_identifier(value: str) -> tuple[str, str]:
    """A phone number ("22 123 456", "+216...") or a store / wa.me link."""
    compact = value.strip().replace(" ", "").replace("-", "").replace(".", "")
    if compact.lstrip("+").isdigit():
        return "phone", normalize_phone(value)
    parsed = parse_profile_url(value)
    if isinstance(parsed, ParsedPhoneLink):
        return "phone", parsed.phone
    return "profile", parsed.key
