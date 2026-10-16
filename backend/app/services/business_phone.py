"""A verified store's public business number.

The store owner picks a number to show publicly (store lookup, trust card) and
confirms it by SMS code. It is separate from the owner's own phone, which stays
private. One active number per store; replacing or removing it keeps the old row
(removed_at + removed_reason), so the history is never lost.

The number is linked to the store in the identity graph (edge reason
`business_phone`, auto-cluster): claims against the number and the store meet in
one cluster, like the owner's phone does (owner_linked). The edge is removed when
the number is replaced or removed, or when the store changes hands.

Shown publicly only while the owner who added it holds a valid ownership period:
a lapsed verification hides it (re-verifying shows it again), a new owner ends it.
"""

import uuid
from datetime import UTC, datetime

import phonenumbers
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import IdentifierCrypto
from app.core.errors import NotFoundError, ValidationFailedError
from app.models.identity import Identifier, IdentifierEdge, Profile
from app.models.ownership import OwnershipPeriod
from app.models.users import StoreBusinessPhone, User
from app.services.audit import audit
from app.services.auth import AuthService, ForbiddenError
from app.services.identity.normalize import normalize_phone
from app.services.identity.service import IdentityService

PURPOSE = "business_phone"  # OTP purpose (codes of other purposes don't work here)
EDGE_REASON = "business_phone"


def format_phone(e164: str) -> str:
    """+21622123456 -> "+216 22 123 456"."""
    return phonenumbers.format_number(
        phonenumbers.parse(e164), phonenumbers.PhoneNumberFormat.INTERNATIONAL
    )


def _valid_period_of_adder():
    """The row's adder still holds a valid ownership period of the store."""
    return (
        select(OwnershipPeriod.id)
        .where(
            OwnershipPeriod.profile_id == StoreBusinessPhone.profile_id,
            OwnershipPeriod.user_id == StoreBusinessPhone.added_by,
            OwnershipPeriod.ended_at.is_(None),
            OwnershipPeriod.valid_until > datetime.now(UTC),
        )
        .exists()
    )


class BusinessPhoneService:
    def __init__(
        self, session: AsyncSession, crypto: IdentifierCrypto, auth: AuthService | None = None
    ):
        self.s = session
        self.crypto = crypto
        self.auth = auth
        self.identity = IdentityService(session, crypto)

    # ---------- owner ----------

    async def _owned_store(
        self, user: User, profile_id: uuid.UUID, *, allow_lapsed: bool = False
    ) -> Profile:
        profile = await self.s.get(Profile, profile_id)
        if profile is None:
            raise NotFoundError("store not found")
        query = select(OwnershipPeriod).where(
            OwnershipPeriod.profile_id == profile_id,
            OwnershipPeriod.user_id == user.id,
            OwnershipPeriod.ended_at.is_(None),
        )
        if not allow_lapsed:
            query = query.where(OwnershipPeriod.valid_until > datetime.now(UTC))
        if await self.s.scalar(query) is None:
            raise ForbiddenError(
                "only the verified owner of this store can do this", code="not_store_owner"
            )
        return profile

    def _tunisian(self, raw_phone: str) -> str:
        phone = normalize_phone(raw_phone)
        if not phone.startswith("+216"):
            raise ValidationFailedError("only Tunisian numbers (+216)", code="phone_not_tunisian")
        return phone

    async def start(self, user: User, profile_id: uuid.UUID, raw_phone: str, ip: str | None) -> int:
        """Text a code to the number. Returns seconds the code is valid."""
        assert self.auth is not None
        await self._owned_store(user, profile_id)
        _, ttl = await self.auth.send_phone_code(raw_phone, PURPOSE, ip, tunisian_only=True)
        return ttl

    async def verify(
        self, user: User, profile_id: uuid.UUID, raw_phone: str, code: str
    ) -> tuple[StoreBusinessPhone, str]:
        """Check the code, make the number the store's public one. Returns (row, E.164)."""
        assert self.auth is not None
        profile = await self._owned_store(user, profile_id)
        self._tunisian(raw_phone)
        phone = await self.auth.check_phone_code(raw_phone, code, PURPOSE)
        return await self.confirmed(user, profile, phone), phone

    async def confirmed(
        self, user: User, profile: Profile, phone: str, verified_at: datetime | None = None
    ) -> StoreBusinessPhone:
        """The owner confirmed this number (E.164) by its code: it becomes the store's public
        one (the earlier one ends as "replaced"). `verify` once the code is right; the demo seed
        for the number its world says was confirmed (`verified_at`)."""
        ident, _ = await self.identity.add("phone", phone, source="business_phone")

        current = await self._active_row(profile.id, lock=True)
        if current is not None and current.identifier_id == ident.id:
            return current  # same number again: nothing changes
        if current is not None:
            await self._end(current, profile, "replaced", actor_id=user.id)

        now = verified_at or datetime.now(UTC)
        row = StoreBusinessPhone(
            profile_id=profile.id, identifier_id=ident.id, added_by=user.id, verified_at=now
        )
        self.s.add(row)
        await self.s.flush()
        # Owner's explicit, SMS-confirmed decision: re-creates a link removed earlier.
        await self.identity.add_edge(
            profile.identifier_id,
            ident.id,
            EDGE_REASON,
            source_type="business_phone",
            source_id=str(row.id),
            respect_removed=False,
        )
        audit(self.s, user.id, "business_phone.verified", "store_business_phone", row.id)
        await self.s.flush()
        return row

    async def remove(self, user: User, profile_id: uuid.UUID) -> None:
        """The owner takes the number off the store (also after the verification lapsed)."""
        profile = await self._owned_store(user, profile_id, allow_lapsed=True)
        row = await self._active_row(profile.id, lock=True)
        if row is None:
            raise NotFoundError("this store has no business number")
        await self._end(row, profile, "removed_by_owner", actor_id=user.id)
        audit(self.s, user.id, "business_phone.removed", "store_business_phone", row.id)
        await self.s.flush()

    # ---------- ownership hook ----------

    async def end_for_store(
        self, profile_id: uuid.UUID, reason: str, actor_id: uuid.UUID | None = None
    ) -> None:
        """The ownership period ended (store changed hands): the number goes with the
        previous owner."""
        row = await self._active_row(profile_id, lock=True)
        if row is None:
            return
        profile = await self.s.get_one(Profile, profile_id)
        await self._end(row, profile, reason, actor_id=actor_id)
        await self.s.flush()

    # ---------- reading ----------

    async def _active_row(
        self, profile_id: uuid.UUID, lock: bool = False
    ) -> StoreBusinessPhone | None:
        query = select(StoreBusinessPhone).where(
            StoreBusinessPhone.profile_id == profile_id, StoreBusinessPhone.removed_at.is_(None)
        )
        if lock:
            query = query.with_for_update()
        return await self.s.scalar(query)

    async def owner_view(self, profile_id: uuid.UUID) -> StoreBusinessPhone | None:
        """The active row (the owner sees it even while the verification lapsed)."""
        return await self._active_row(profile_id)

    async def public_identifier(self, profile_ids: list[uuid.UUID]) -> Identifier | None:
        """The number shown publicly for these profiles (the first one preferred:
        the looked-up store, then its earlier handles). None = nothing to show."""
        if not profile_ids:
            return None
        rows = list(
            await self.s.execute(
                select(StoreBusinessPhone.profile_id, Identifier)
                .join(Identifier, Identifier.id == StoreBusinessPhone.identifier_id)
                .where(
                    StoreBusinessPhone.profile_id.in_(profile_ids),
                    StoreBusinessPhone.removed_at.is_(None),
                    _valid_period_of_adder(),
                )
                .order_by(StoreBusinessPhone.verified_at.desc())
            )
        )
        if not rows:
            return None
        preferred = [i for p, i in rows if p == profile_ids[0]]
        return preferred[0] if preferred else rows[0][1]

    async def public_number(self, profile_ids: list[uuid.UUID]) -> str | None:
        """Formatted business number ("+216 22 123 456") or None."""
        ident = await self.public_identifier(profile_ids)
        return self.display(ident) if ident else None

    def display(self, ident: Identifier) -> str:
        return format_phone(self.identity.reveal(ident))

    # ---------- internals ----------

    async def _end(
        self,
        row: StoreBusinessPhone,
        profile: Profile,
        reason: str,
        actor_id: uuid.UUID | None,
    ) -> None:
        row.removed_at = datetime.now(UTC)
        row.removed_reason = reason
        await self.s.flush()
        a, b = sorted((profile.identifier_id, row.identifier_id))
        edge = await self.s.scalar(
            select(IdentifierEdge).where(
                IdentifierEdge.identifier_a_id == a,
                IdentifierEdge.identifier_b_id == b,
                IdentifierEdge.reason_code == EDGE_REASON,
                IdentifierEdge.status != "removed",
            )
        )
        if edge is not None:  # splits the cluster if nothing else links them
            await self.identity.remove_edge(
                edge.id, reason=f"business number {reason}", actor_id=actor_id
            )
