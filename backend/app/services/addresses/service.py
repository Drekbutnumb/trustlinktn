"""Saved delivery addresses (ACC-5): up to `addresses_max` (5) per account, one of them the default,
each with its governorate, a second number and a word for the delivery person; and the account's
default word (`users.preferences["delivery"]["note"]`).

The address, the name on the parcel and the second number are encrypted together
(`details.py`) and read in clear only by their owner. The first address becomes the default; the
default moves with `make_default`; deleting is soft (`removed_at`) and, when it was the default,
the oldest address left becomes the default. The second number is normalized (E.164, Tunisian
default) and is never the account's own number. The ordering page prefills from the default
address (`GET /me/addresses`): the order keeps its own copy (`orders.delivery_encrypted`).

Errors: `404 address_not_found`, `409 addresses_full`, `422 invalid_governorate`,
`422 invalid_phone`, `422 own_phone`, `422 address_required`.
"""

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.my_store_schemas import Labels
from app.api.v1.preferences_schemas import (
    SavedAddressesOut,
    SavedAddressIn,
    SavedAddressOut,
    SavedAddressPatchIn,
)
from app.api.v1.profile_schemas import GovernorateOut
from app.core.crypto import IdentifierCrypto
from app.core.errors import NotFoundError, ValidationFailedError
from app.models.identity import Identifier
from app.models.stores import Governorate
from app.models.users import User, UserAddress
from app.services.addresses.details import decrypt_details, encrypt_details
from app.services.claims import ConflictError
from app.services.identity.normalize import NormalizationError, normalize_phone
from app.services.settings import get_setting

DELIVERY_PREF = "delivery"


def _clean(value: str | None) -> str | None:
    """Trimmed; an empty text is nothing."""
    return (value or "").strip() or None


class AddressService:
    def __init__(self, session: AsyncSession, crypto: IdentifierCrypto):
        self.s = session
        self.crypto = crypto

    # ---------- reading ----------

    async def listing(self, user: User) -> SavedAddressesOut:
        rows = await self._live(user.id)
        return SavedAddressesOut(items=await self._outs(rows), default_note=self.default_note(user))

    async def _live(self, user_id: uuid.UUID) -> list[UserAddress]:
        """The default first, then the oldest first."""
        return list(
            await self.s.scalars(
                select(UserAddress)
                .where(UserAddress.user_id == user_id, UserAddress.removed_at.is_(None))
                .order_by(UserAddress.is_default.desc(), UserAddress.created_at, UserAddress.id)
            )
        )

    async def _outs(self, rows: list[UserAddress]) -> list[SavedAddressOut]:
        codes = {r.governorate_code for r in rows}
        names = {
            g.code: GovernorateOut(
                code=g.code, name=Labels(fr=g.name_fr, ar=g.name_ar, en=g.name_en)
            )
            for g in await self.s.scalars(select(Governorate).where(Governorate.code.in_(codes)))
        }
        outs = []
        for row in rows:
            details = decrypt_details(self.crypto, row.details_encrypted)
            outs.append(
                SavedAddressOut(
                    id=row.id,
                    label=row.label,
                    governorate=names[row.governorate_code],
                    city=row.city,
                    address=details["address"],
                    recipient=details["recipient"],
                    phone2=details["phone2"],
                    note=row.note,
                    is_default=row.is_default,
                )
            )
        return outs

    async def _one(self, user: User, address_id: uuid.UUID) -> UserAddress:
        row = await self.s.scalar(
            select(UserAddress)
            .where(
                UserAddress.id == address_id,
                UserAddress.user_id == user.id,
                UserAddress.removed_at.is_(None),
            )
            .with_for_update()
        )
        if row is None:
            raise NotFoundError("no such address", code="address_not_found")
        return row

    async def _out(self, row: UserAddress) -> SavedAddressOut:
        return (await self._outs([row]))[0]

    # ---------- the fields ----------

    async def _governorate(self, code: str) -> str:
        row = await self.s.get(Governorate, code)
        if row is None or not row.active:
            raise ValidationFailedError("unknown governorate", code="invalid_governorate")
        return row.code

    async def _phone2(self, user: User, raw: str | None) -> str | None:
        """The second number, normalized; never the account's own."""
        raw = _clean(raw)
        if raw is None:
            return None
        try:
            phone = normalize_phone(raw)
        except NormalizationError as exc:
            raise ValidationFailedError("not a valid phone number", code="invalid_phone") from exc
        own = await self.s.get_one(Identifier, user.phone_identifier_id)
        if own.value_hmac == self.crypto.hmac("phone", phone):
            raise ValidationFailedError(
                "the second number must not be your own number", code="own_phone"
            )
        return phone

    async def _lock(self, user: User) -> None:
        """One writer per account at a time (the count, the default)."""
        await self.s.execute(select(User.id).where(User.id == user.id).with_for_update())

    async def _unset_default(self, rows: list[UserAddress]) -> None:
        """The current default stops being it, before another one is set (one per account)."""
        for row in rows:
            if row.is_default:
                row.is_default = False
        await self.s.flush()

    # ---------- the moves (the caller commits) ----------

    async def create(self, user: User, body: SavedAddressIn) -> SavedAddressOut:
        await self._lock(user)
        live = await self._live(user.id)
        if len(live) >= int(await get_setting(self.s, "addresses_max")):
            raise ConflictError("you keep a limited number of addresses", "addresses_full")
        governorate = await self._governorate(body.governorate_code)
        phone2 = await self._phone2(user, body.phone2)
        default = body.is_default or not live  # the first address is the default
        if default:
            await self._unset_default(live)
        row = UserAddress(
            user_id=user.id,
            label=_clean(body.label),
            governorate_code=governorate,
            city=_clean(body.city),
            details_encrypted=encrypt_details(
                self.crypto, address=body.address, recipient=body.recipient, phone2=phone2
            ),
            note=_clean(body.note),
            is_default=default,
        )
        self.s.add(row)
        await self.s.flush()
        return await self._out(row)

    async def update(
        self, user: User, address_id: uuid.UUID, body: SavedAddressPatchIn
    ) -> SavedAddressOut:
        await self._lock(user)
        row = await self._one(user, address_id)
        changes = body.model_dump(exclude_unset=True)
        for required in ("address", "recipient", "governorate_code"):
            if required in changes and changes[required] is None:
                raise ValidationFailedError(f"{required} cannot be empty", code="address_required")
        details = decrypt_details(self.crypto, row.details_encrypted)
        if "address" in changes:
            details["address"] = changes["address"]
        if "recipient" in changes:
            details["recipient"] = changes["recipient"]
        if "phone2" in changes:
            details["phone2"] = await self._phone2(user, changes["phone2"])
        if "governorate_code" in changes:
            row.governorate_code = await self._governorate(changes["governorate_code"])
        for column in ("label", "city", "note"):
            if column in changes:
                setattr(row, column, _clean(changes[column]))
        row.details_encrypted = encrypt_details(self.crypto, **details)
        row.updated_at = datetime.now(UTC)
        await self.s.flush()
        return await self._out(row)

    async def make_default(self, user: User, address_id: uuid.UUID) -> SavedAddressOut:
        await self._lock(user)
        row = await self._one(user, address_id)
        if not row.is_default:
            await self._unset_default(await self._live(user.id))
            row.is_default = True
            await self.s.flush()
        return await self._out(row)

    async def remove(self, user: User, address_id: uuid.UUID) -> None:
        """Soft delete. The default one leaves: the oldest address left becomes the default."""
        await self._lock(user)
        row = await self._one(user, address_id)
        was_default = row.is_default
        row.is_default = False
        row.removed_at = datetime.now(UTC)
        await self.s.flush()
        if was_default:
            left = await self._live(user.id)
            if left:
                left[0].is_default = True
                await self.s.flush()

    # ---------- the default word for the delivery person ----------

    @staticmethod
    def default_note(user: User) -> str | None:
        delivery = (user.preferences or {}).get(DELIVERY_PREF)
        note = delivery.get("note") if isinstance(delivery, dict) else None
        return note if isinstance(note, str) and note else None

    async def set_default_note(self, user: User, note: str | None) -> str | None:
        """`null` or an empty text removes it. A new dict is assigned (JSONB change tracking)."""
        note = _clean(note)
        prefs: dict[str, Any] = dict(user.preferences or {})
        delivery = dict(prefs.get(DELIVERY_PREF) or {})
        if note is None:
            delivery.pop("note", None)
        else:
            delivery["note"] = note
        if delivery:
            prefs[DELIVERY_PREF] = delivery
        else:
            prefs.pop(DELIVERY_PREF, None)
        user.preferences = prefs
        await self.s.flush()
        return note
