"""A store born on TrustLinkTN (build map STO-1, STO-2, STO-3, STO-9).

- Born at sign-up (`store_kind` "here"), in the sign-up's transaction: a profile on the
  internal platform "trustlinktn" (URL https://trustlink.tn/stores/<slug>, a real profile
  identifier of the identity graph), its details row (name, owner) and an ownership
  challenge with method "email" that lives as long as the account's e-mail link / code.
- Verified when the account's e-mail is confirmed (link or 6-digit code): an ownership
  period of kind "native", valid until NATIVE_VALID_UNTIL. Nothing ever re-checks or ends
  it (there is no outside page to re-read); the 90-day rule is for stores with a page
  elsewhere. Inbox notification "store.verified" {profile_id}.
- Guards: the name may not look like a verified store's name or handle (setting
  `native_store_name_similarity_max`); one store born here per account; a store born here
  has at most `native_store_open_orders_max` open orders until
  `native_store_finished_orders_to_unlock` of its orders are delivered.
- Later (STO-9) its owner may verify a page elsewhere with the usual code: that page gets a
  normal social period; the store's details stay on the native profile (my_store.py).

Names are compared on a matching key (accents, case, spaces and punctuation removed) with a
ratio of matching characters (0..1, 1 = the same key).
"""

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
SLUG_FALLBACK = "store"  # a name without latin letters or digits (e.g. Arabic only)
_SLUG_TRIES = 200
# Orders still running (not delivered, refused, returned or cancelled).
OPEN_ORDER_STATUSES = ("pending_confirmation", "confirmed", "shipped")


# ---------- errors ----------


def _on(field: str, exc: AppError) -> AppError:
    """The error envelope's `field` (which form field to point at)."""
    exc.extra = {"field": field}
    return exc


class StoreNameTakenError(ConflictError):
    code = "store_name_taken"


class NativeStoreExistsError(ConflictError):
    code = "native_store_exists"


class NewStoreOrderLimitError(ConflictError):
    code = "new_store_order_limit"


# ---------- names ----------


def normalize_store_name(raw: str) -> str:
    """Trimmed, inner spaces collapsed."""
    return " ".join(raw.split())


# Arabic letters written interchangeably, folded before names are compared.
_ARABIC_NAME_FOLD = str.maketrans(
    {
        "\u0629": "\u0647",  # ta marbuta -> ha
        "\u0649": "\u064a",  # alef maqsura -> ya
        "\u0623": "\u0627",  # alef with hamza above -> alef
        "\u0625": "\u0627",  # alef with hamza below -> alef
        "\u0622": "\u0627",  # alef with madda -> alef
        "\u0671": "\u0627",  # alef wasla -> alef
    }
)
_TATWEEL = "\u0640"  # the stretching stroke: decoration, not a letter


def name_key(text: str) -> str:
    """Matching form of a name or handle: accents, case, spaces and punctuation removed
    ("Chic-Corner", "chic_corner", "Chic Côrner" -> "chiccorner"); in Arabic the tatweel
    is dropped and the letter variants folded (ta marbuta / ha, alef maqsura / ya, the alefs)."""
    folded = unicodedata.normalize("NFKD", text).casefold().translate(_ARABIC_NAME_FOLD)
    return "".join(
        ch for ch in folded if ch.isalnum() and ch != _TATWEEL and unicodedata.category(ch) != "Mn"
    )


def names_too_close(a: str, b: str, threshold: float, contains_min: int) -> bool:
    """Two name keys look alike: similar enough, or one holds the other whole once it is
    long enough ("chicstore" in "chicstoreofficiel")."""
    if name_similarity(a, b) >= threshold:
        return True
    short, long = sorted((a, b), key=len)
    return len(short) >= contains_min and short in long


def name_similarity(a: str, b: str) -> float:
    """0..1 on matching keys (1 = the same key)."""
    if not a or not b:
        return 0.0
    return difflib.SequenceMatcher(None, a, b, autojunk=False).ratio()


def slug_for(name: str) -> str:
    """Lowercase ascii and "-", from the name ("Chic Côrner!" -> "chic-corner")."""
    ascii_name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    slug = re.sub(r"[^a-z0-9]+", "-", ascii_name).strip("-")[:SLUG_MAX].strip("-")
    return slug or SLUG_FALLBACK


# ---------- reading ----------


def shown_valid_until(kind: str, valid_until: datetime) -> datetime | None:
    """What answers show as a period's end: None for a native period (never expires)."""
    return None if kind == "native" else valid_until


async def verification_kinds(
    session: AsyncSession, profile_ids: Iterable[uuid.UUID | None]
) -> dict[uuid.UUID, str]:
    """profile id -> how its current owner verified it ("social" | "native"), for the
    stores with a currently valid ownership (the "owner verified" badge). Others: absent."""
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
    """A store born here (active native period) with fewer than
    `native_store_finished_orders_to_unlock` finished orders (delivered, and the buyer said
    so) may have at most
    `native_store_open_orders_max` open orders: else `409 new_store_order_limit`.
    Locks the store's period row, so two orders recorded at once can't both pass."""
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
    # "Finished" = the buyer said the parcel arrived: the store alone can mark an order
    # delivered, so that would let a new store lift its own cap with orders to anyone.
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


# ---------- the service ----------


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

    # ----- name -----

    async def check_name(
        self,
        raw: str | None,
        *,
        field: str = "store_name",
        exclude_profile_id: uuid.UUID | None = None,
    ) -> str:
        """The normalised name, or the rule's error (on `field`; the sign-up form's
        "store_name", the details form's "name"; a rename leaves the store's own names out
        with `exclude_profile_id`): `422
        store_name_required`, `422 store_name_invalid` (length:
        `store_name_min_length` to `store_name_max_length`, at least one letter or digit), `422
        phone_number_not_allowed`, `422 accusation_not_allowed`, `409 store_name_taken`
        (looks like a verified store's name or handle). Writes nothing."""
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
        await ensure_allowed(self.s, **{field: name})  # phone numbers, label words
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
        """Names and handles of the stores with a currently valid ownership, and of the stores
        born here still waiting for their e-mail (two stores born the same day can't take the
        same name and both be verified later); one store can be left out (a rename)."""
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

    # ----- which store -----

    async def native_profile(self, user_id: uuid.UUID) -> Profile | None:
        """The account's store born here (any state), or None."""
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
        """The account's store born here is verified (an active native period)."""
        profile = await self.native_profile(user.id)
        return profile is not None and await self._period(user.id, profile.id) is not None

    # ----- birth -----

    async def create(
        self, user: User, raw_name: str | None, *, email_expires_at: datetime | None = None
    ) -> NativeStore:
        """A store born here for this account (the caller commits). `409
        native_store_exists` (one per account) and the name's errors (check_name). Its
        e-mail challenge lives until `email_expires_at` (the e-mail link's expiry; default
        now + `email_token_ttl_hours`). An account whose e-mail is already confirmed gets
        the store verified at once."""
        if await self.native_profile(user.id) is not None:
            raise NativeStoreExistsError("this account already has a store born on TrustLinkTN")
        name = await self.check_name(raw_name)
        profile = await self._new_profile(name)
        details = StoreDetails(
            profile_id=profile.id,
            owner_user_id=user.id,
            name=name,
            slug=profile.current_handle,  # its page's short name, kept for good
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
        """A new trustlinktn profile, slug from the name, unique: "-2", "-3"... (a link
        anyone used before, e.g. in a claim, is never reused, nor another store's short name)."""
        identity = IdentityService(self.s, self.crypto)
        base = slug_for(name)
        for n in range(1, _SLUG_TRIES + 1):
            slug = base if n == 1 else f"{base}-{n}"
            # another store's page already has this short name (a store that opened)
            in_use = select(StoreDetails.profile_id).where(StoreDetails.slug == slug)
            if await self.s.scalar(in_use):
                continue
            ident, created = await identity.add(
                "profile", NATIVE_STORE_URL.format(slug=slug), source="native_store"
            )
            if created:
                return await self.s.scalar(select(Profile).where(Profile.identifier_id == ident.id))
        slug = f"{base[: SLUG_MAX - 7]}-{secrets.token_hex(3)}"  # never reached in practice
        ident, _ = await identity.add(
            "profile", NATIVE_STORE_URL.format(slug=slug), source="native_store"
        )
        return await self.s.scalar(select(Profile).where(Profile.identifier_id == ident.id))

    # ----- e-mail -----

    async def sync_email_challenge(self, user: User, expires_at: datetime) -> None:
        """A new e-mail link / code was made: the store's challenge lives as long as it (a
        new pending one if the last one expired meanwhile). Nothing for a verified store."""
        profile = await self.native_profile(user.id)
        if profile is None or await self._period(user.id, profile.id) is not None:
            return
        # Two e-mails at once (a double click on "Renvoyer"): one at a time, so the second
        # finds the challenge the first made instead of failing on the one-open-challenge rule.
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
        """The account's e-mail was just confirmed: verify its store born here, if it has
        one not verified yet. Returns whether the account's store born here is verified.
        A store someone else holds is never taken (never happens for a store born here)."""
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
            # The confirmation outlived the challenge (expired by the hourly job): a new
            # one records this confirmation.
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
