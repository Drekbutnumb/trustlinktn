import difflib
import re
import secrets
import unicodedata
import uuid
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.core.errors import AppError, ValidationFailedError
from app.models.commerce import Order
from app.models.identity import Profile
from app.models.ownership import OPEN_CHALLENGE_STATUSES, OwnershipChallenge, OwnershipPeriod
from app.models.stores import StoreDetails
from app.models.users import User
from app.services.claims import ConflictError
from app.services.community.filters import ensure_allowed
from app.services.identity.profile_url import NATIVE_STORE_URL
from app.services.identity.service import IdentityService
from app.services.inbox import notify_user
from app.services.my_store import NATIVE_PLATFORM
from app.services.ownership import EMAIL_METHOD, OwnershipService, new_code
from app.services.settings import get_setting

SLUG_MAX = 60
SLUG_FALLBACK = "store"
_SLUG_TRIES = 200
OPEN_ORDER_STATUSES = ("pending_confirmation", "confirmed", "shipped")


def _on(field: str, exc: AppError) -> AppError:
    exc.extra = {"field": field}
    return exc


class StoreNameTakenError(ConflictError):
    code = "store_name_taken"


class NativeStoreExistsError(ConflictError):
    code = "native_store_exists"


class NewStoreOrderLimitError(ConflictError):
    code = "new_store_order_limit"


def normalize_store_name(raw: str) -> str:
    return " ".join(raw.split())


_ARABIC_NAME_FOLD = str.maketrans(
    {
        "\u0629": "\u0647",
        "\u0649": "\u064a",
        "\u0623": "\u0627",
        "\u0625": "\u0627",
        "\u0622": "\u0627",
        "\u0671": "\u0627",
    }
)
_TATWEEL = "\u0640"


def name_key(text: str) -> str:
    folded = unicodedata.normalize("NFKD", text).casefold().translate(_ARABIC_NAME_FOLD)
    return "".join(
        ch for ch in folded if ch.isalnum() and ch != _TATWEEL and unicodedata.category(ch) != "Mn"
    )


def names_too_close(a: str, b: str, threshold: float, contains_min: int) -> bool:
    if name_similarity(a, b) >= threshold:
        return True
    short, long = sorted((a, b), key=len)
    return len(short) >= contains_min and short in long


def name_similarity(a: str, b: str) -> float:
    if not a or not b:
        return 0.0
    return difflib.SequenceMatcher(None, a, b, autojunk=False).ratio()


def slug_for(name: str) -> str:
    ascii_name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    slug = re.sub(r"[^a-z0-9]+", "-", ascii_name).strip("-")[:SLUG_MAX].strip("-")
    return slug or SLUG_FALLBACK


def shown_valid_until(kind: str, valid_until: datetime) -> datetime | None:
    return None if kind == "native" else valid_until


async def verification_kinds(
    session: AsyncSession, profile_ids: Iterable[uuid.UUID | None]
) -> dict[uuid.UUID, str]:
    ids = {i for i in profile_ids if i is not None}
    if not ids:
        return {}
    rows = await session.execute(
        select(OwnershipPeriod.profile_id, OwnershipPeriod.verification_kind).where(
            OwnershipPeriod.profile_id.in_(ids),
            OwnershipPeriod.ended_at.is_(None),
            OwnershipPeriod.valid_until > datetime.now(UTC),
        )
    )
    return {profile_id: kind for profile_id, kind in rows}


async def check_order_limit(session: AsyncSession, store_profile_id: uuid.UUID) -> None:
    period = await session.scalar(
        select(OwnershipPeriod)
        .where(
            OwnershipPeriod.profile_id == store_profile_id,
            OwnershipPeriod.ended_at.is_(None),
            OwnershipPeriod.valid_until > datetime.now(UTC),
        )
        .with_for_update()
    )
    if period is None or period.verification_kind != "native":
        return
    unlock = int(await get_setting(session, "native_store_finished_orders_to_unlock"))
    delivered = await session.scalar(
        select(func.count())
        .select_from(Order)
        .where(
            Order.store_profile_id == store_profile_id,
            Order.status == "delivered",
            Order.buyer_received_at.is_not(None),
            Order.buyer_not_received_at.is_(None),
        )
    )
    if (delivered or 0) >= unlock:
        return
    max_open = int(await get_setting(session, "native_store_open_orders_max"))
    running = await session.scalar(
        select(func.count())
        .select_from(Order)
        .where(
            Order.store_profile_id == store_profile_id,
            Order.status.in_(OPEN_ORDER_STATUSES),
        )
    )
    if (running or 0) >= max_open:
        exc = NewStoreOrderLimitError(
            f"a new store can have {max_open} open orders until {unlock} orders are delivered"
        )
        exc.extra = {"open_orders_max": max_open, "finished_orders_to_unlock": unlock}
        raise exc


@dataclass
class NativeStore:
    profile: Profile
    details: StoreDetails
    challenge: OwnershipChallenge

    @property
    def slug(self) -> str:
        return self.profile.current_handle or ""

    @property
    def url(self) -> str:
        return self.profile.url

    @property
    def name(self) -> str:
        return self.details.name or ""


class NativeStoreService:
    def __init__(self, session: AsyncSession, crypto: IdentifierCrypto):
        self.s = session
        self.crypto = crypto

    async def check_name(
        self,
        raw: str | None,
        *,
        field: str = "store_name",
        exclude_profile_id: uuid.UUID | None = None,
    ) -> str:
        if raw is None or not raw.strip():
            raise _on(
                field,
                ValidationFailedError(
                    "a store born here needs its name", code="store_name_required"
                ),
            )
        name = normalize_store_name(raw)
        shortest = int(await get_setting(self.s, "store_name_min_length"))
        longest = int(await get_setting(self.s, "store_name_max_length"))
        key = name_key(name)
        if not shortest <= len(name) <= longest or not key:
            raise _on(
                field,
                ValidationFailedError(
                    f"{shortest} to {longest} characters, with letters or digits",
                    code="store_name_invalid",
                ),
            )
        await ensure_allowed(self.s, **{field: name})
        threshold = float(await get_setting(self.s, "native_store_name_similarity_max"))
        contains_min = int(await get_setting(self.s, "native_store_name_contains_min"))
        for taken in await self._taken_names(exclude_profile_id):
            if names_too_close(key, name_key(taken), threshold, contains_min):
                raise _on(
                    field,
                    StoreNameTakenError("this name is too close to a verified store's name"),
                )
        return name

    async def _taken_names(self, exclude_profile_id: uuid.UUID | None = None) -> list[str]:
        now = datetime.now(UTC)
        verified = select(OwnershipPeriod.profile_id).where(
            OwnershipPeriod.ended_at.is_(None), OwnershipPeriod.valid_until > now
        )
        waiting = select(OwnershipChallenge.profile_id).where(
            OwnershipChallenge.method == EMAIL_METHOD,
            OwnershipChallenge.status.in_(OPEN_CHALLENGE_STATUSES),
            OwnershipChallenge.expires_at > now,
        )
        stmt = (
            select(Profile.current_handle, StoreDetails.name)
            .outerjoin(StoreDetails, StoreDetails.profile_id == Profile.id)
            .where(or_(Profile.id.in_(verified), Profile.id.in_(waiting)))
        )
        if exclude_profile_id is not None:
            stmt = stmt.where(Profile.id != exclude_profile_id)
        rows = await self.s.execute(stmt)
        return [value for row in rows for value in row if value]

    async def native_profile(self, user_id: uuid.UUID) -> Profile | None:
        return await self.s.scalar(
            select(Profile)
            .where(
                Profile.platform_code == NATIVE_PLATFORM,
                or_(
                    Profile.id.in_(
                        select(StoreDetails.profile_id).where(StoreDetails.owner_user_id == user_id)
                    ),
                    Profile.id.in_(
                        select(OwnershipChallenge.profile_id).where(
                            OwnershipChallenge.user_id == user_id
                        )
                    ),
                    Profile.id.in_(
                        select(OwnershipPeriod.profile_id).where(OwnershipPeriod.user_id == user_id)
                    ),
                ),
            )
            .order_by(Profile.created_at)
            .limit(1)
        )

    async def _period(self, user_id: uuid.UUID, profile_id: uuid.UUID) -> OwnershipPeriod | None:
        return await self.s.scalar(
            select(OwnershipPeriod).where(
                OwnershipPeriod.profile_id == profile_id,
                OwnershipPeriod.user_id == user_id,
                OwnershipPeriod.ended_at.is_(None),
                OwnershipPeriod.valid_until > datetime.now(UTC),
            )
        )

    async def _open_email_challenge(
        self, user_id: uuid.UUID, profile_id: uuid.UUID
    ) -> OwnershipChallenge | None:
        return await self.s.scalar(
            select(OwnershipChallenge)
            .where(
                OwnershipChallenge.user_id == user_id,
                OwnershipChallenge.profile_id == profile_id,
                OwnershipChallenge.method == EMAIL_METHOD,
                OwnershipChallenge.status.in_(OPEN_CHALLENGE_STATUSES),
            )
            .order_by(OwnershipChallenge.created_at.desc())
            .limit(1)
            .with_for_update()
        )

    async def is_verified(self, user: User) -> bool:
        profile = await self.native_profile(user.id)
        return profile is not None and await self._period(user.id, profile.id) is not None

    async def create(
        self, user: User, raw_name: str | None, *, email_expires_at: datetime | None = None
    ) -> NativeStore:
        if await self.native_profile(user.id) is not None:
            raise NativeStoreExistsError("this account already has a store born on TrustLinkTN")
        name = await self.check_name(raw_name)
        profile = await self._new_profile(name)
        details = StoreDetails(
            profile_id=profile.id,
            owner_user_id=user.id,
            name=name,
            slug=profile.current_handle,
        )
        self.s.add(details)
        if email_expires_at is None:
            hours = int(await get_setting(self.s, "email_token_ttl_hours"))
            email_expires_at = datetime.now(UTC) + timedelta(hours=hours)
        challenge = OwnershipChallenge(
            user_id=user.id,
            profile_id=profile.id,
            code=new_code(),
            status="pending",
            method=EMAIL_METHOD,
            expires_at=email_expires_at,
        )
        self.s.add(challenge)
        await self.s.flush()
        await self.s.refresh(challenge)
        if user.email_verified_at is not None:
            await self._grant(user, challenge)
        return NativeStore(profile, details, challenge)

    async def _new_profile(self, name: str) -> Profile:
        identity = IdentityService(self.s, self.crypto)
        base = slug_for(name)
        for n in range(1, _SLUG_TRIES + 1):
            slug = base if n == 1 else f"{base}-{n}"
            in_use = select(StoreDetails.profile_id).where(StoreDetails.slug == slug)
            if await self.s.scalar(in_use):
                continue
            ident, created = await identity.add(
                "profile", NATIVE_STORE_URL.format(slug=slug), source="native_store"
            )
            if created:
                return await self.s.scalar(select(Profile).where(Profile.identifier_id == ident.id))
        slug = f"{base[: SLUG_MAX - 7]}-{secrets.token_hex(3)}"
        ident, _ = await identity.add(
            "profile", NATIVE_STORE_URL.format(slug=slug), source="native_store"
        )
        return await self.s.scalar(select(Profile).where(Profile.identifier_id == ident.id))

    async def sync_email_challenge(self, user: User, expires_at: datetime) -> None:
        profile = await self.native_profile(user.id)
        if profile is None or await self._period(user.id, profile.id) is not None:
            return
        await self.s.execute(select(User.id).where(User.id == user.id).with_for_update())
        challenge = await self._open_email_challenge(user.id, profile.id)
        if challenge is None:
            self.s.add(
                OwnershipChallenge(
                    user_id=user.id,
                    profile_id=profile.id,
                    code=new_code(),
                    status="pending",
                    method=EMAIL_METHOD,
                    expires_at=expires_at,
                )
            )
        else:
            challenge.expires_at = expires_at
        await self.s.flush()

    async def verify_by_email(self, user: User) -> bool:
        profile = await self.native_profile(user.id)
        if profile is None:
            return False
        if await self._period(user.id, profile.id) is not None:
            return True
        holder = await OwnershipService(self.s, self.crypto).active_period(profile.id)
        if holder is not None and holder.user_id != user.id:
            return False
        challenge = await self._open_email_challenge(user.id, profile.id)
        if challenge is None:
            challenge = OwnershipChallenge(
                user_id=user.id,
                profile_id=profile.id,
                code=new_code(),
                status="pending",
                method=EMAIL_METHOD,
                expires_at=datetime.now(UTC),
            )
            self.s.add(challenge)
            await self.s.flush()
        await self._grant(user, challenge)
        return True

    async def _grant(self, user: User, challenge: OwnershipChallenge) -> None:
        await OwnershipService(self.s, self.crypto)._grant(
            challenge, decided_by=None, kind="native"
        )
        await notify_user(
            self.s, user.id, "store.verified", {"profile_id": str(challenge.profile_id)}
        )
        await self.s.flush()
