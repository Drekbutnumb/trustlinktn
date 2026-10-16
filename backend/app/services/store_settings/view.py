"""`GET` / `PATCH /me/store/settings`: what the store's settings page shows and the switches it
changes (build map ACC-8; drawing `settings-desktop`, store view).

The switches live in `store_details` (`show_phone_without_click`, `public_questions`,
`daily_summary`); pick-up and own delivery are two of the delivery modes
(`store_delivery.mode_codes`: `pickup`, `own`). Every change writes a `store_detail_changes` row
(history over overwrite). The store's state (pause, close) is in `lifecycle.py`; this module also
builds the one answer all those routes give.
"""

import uuid
from datetime import timedelta
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.store_page_schemas import CodeNameOut
from app.api.v1.store_settings_schemas import (
    StoreHolidaysOut,
    StoreSettingsOut,
    StoreSettingsPatchIn,
)
from app.core.crypto import IdentifierCrypto
from app.models.catalogue import Product
from app.models.identity import Identifier
from app.models.stores import Category, StoreDelivery, StoreDetailChange, StoreDetails
from app.models.users import User
from app.services.business_phone import BusinessPhoneService
from app.services.claims import ConflictError
from app.services.my_store import MyStoreRef, require_my_verified_store
from app.services.settings import get_setting
from app.services.store_page.common import code_name

PICKUP, OWN = "pickup", "own"  # the delivery modes the two switches turn on and off
SWITCHES = ("show_phone_without_click", "public_questions", "daily_summary")
# What a store that never saved anything has: the column defaults.
DEFAULT_SWITCHES = {
    "show_phone_without_click": False,
    "public_questions": True,
    "daily_summary": True,
}


class DeliveryNotSetError(ConflictError):
    code = "delivery_not_set"


async def details_for_update(
    session: AsyncSession, profile_id: uuid.UUID, user: User, *, create: bool = False
) -> StoreDetails | None:
    """The store's details row, locked (two clicks never change the state twice); made if asked."""
    if create:
        await session.execute(
            pg_insert(StoreDetails)
            .values(profile_id=profile_id, owner_user_id=user.id)
            .on_conflict_do_nothing(index_elements=["profile_id"])
        )
    return await session.get(StoreDetails, profile_id, with_for_update=True, populate_existing=True)


def log_change(
    session: AsyncSession, profile_id: uuid.UUID, user: User, field: str, old: Any, new: Any
) -> None:
    session.add(
        StoreDetailChange(
            profile_id=profile_id, changed_by=user.id, field=field, old_value=old, new_value=new
        )
    )


async def present(
    session: AsyncSession, crypto: IdentifierCrypto, ref: MyStoreRef
) -> StoreSettingsOut:
    """The store's settings as the page shows them (every route of this module answers it)."""
    profile = ref.profile
    details = await session.get(StoreDetails, profile.id, populate_existing=True)
    delivery = await session.get(StoreDelivery, profile.id, populate_existing=True)
    modes = list(delivery.mode_codes or []) if delivery is not None else []
    status = details.status if details is not None else "in_preparation"
    closed_at = details.closed_at if details is not None and status == "closed" else None
    reopen_days = int(await get_setting(session, "store_reopen_days"))
    sells = await session.scalars(
        select(Category)
        .where(
            Category.code.in_(
                select(Product.category_code).where(
                    Product.profile_id == profile.id,
                    Product.status == "published",
                    Product.removed_at.is_(None),
                )
            )
        )
        .order_by(Category.sort, Category.code)
    )
    row = await BusinessPhoneService(session, crypto).owner_view(profile.id)
    business_phone = None
    if row is not None:
        ident = await session.get_one(Identifier, row.identifier_id)
        business_phone = crypto.decrypt(ident.value_encrypted, aad=ident.type_code)
    assert ref.period is not None  # the routes are behind the verified-store gate
    switches = {
        name: getattr(details, name) if details is not None else DEFAULT_SWITCHES[name]
        for name in SWITCHES
    }
    paused_by = None
    if details is not None and status == "paused":
        paused_by = details.pause_source or "owner"  # a pause made before it had a source
    holidays = None
    if details is not None and details.holiday_from and details.holiday_until:
        holidays = StoreHolidaysOut(first_day=details.holiday_from, last_day=details.holiday_until)
    return StoreSettingsOut(
        profile_id=profile.id,
        slug=details.slug if details is not None else None,
        status=status,  # type: ignore[arg-type]
        paused_at=details.paused_at if details is not None and status == "paused" else None,
        closed_at=closed_at,
        reopen_until=closed_at + timedelta(days=reopen_days) if closed_at is not None else None,
        name=(details.name if details is not None and details.name else None)
        or profile.current_handle
        or profile.url,
        verification_kind=ref.period.verification_kind,  # type: ignore[arg-type]
        sells=[CodeNameOut.model_validate(code_name(c)) for c in sells],
        pickup=PICKUP in modes,
        own_delivery=OWN in modes,
        business_phone=business_phone,
        paused_by=paused_by,  # type: ignore[arg-type]
        holidays=holidays,
        **switches,
    )


class StoreSettingsService:
    def __init__(self, session: AsyncSession, crypto: IdentifierCrypto):
        self.s = session
        self.crypto = crypto

    async def get(self, user: User) -> StoreSettingsOut:
        """`404 no_store`, `403 store_not_verified`."""
        return await present(self.s, self.crypto, await require_my_verified_store(self.s, user))

    async def update(self, user: User, body: StoreSettingsPatchIn) -> StoreSettingsOut:
        """Saves the switches sent. `409 delivery_not_set` for a delivery mode while the store has
        not set its delivery yet. Each change is logged: `show_phone_without_click`,
        `public_questions`, `daily_summary`, `delivery.modes`."""
        ref = await require_my_verified_store(self.s, user)
        pid = ref.profile.id
        wants_modes = body.pickup is not None or body.own_delivery is not None
        delivery = None
        if wants_modes:
            delivery = await self.s.get(
                StoreDelivery, pid, with_for_update=True, populate_existing=True
            )
            if delivery is None:
                raise DeliveryNotSetError("set up the delivery first (Vente et livraison)")
        details = await details_for_update(
            self.s, pid, user, create=any(getattr(body, n) is not None for n in SWITCHES)
        )
        if details is not None:
            for name in SWITCHES:
                new = getattr(body, name)
                old = getattr(details, name)
                if new is not None and new != old:
                    setattr(details, name, new)
                    log_change(self.s, pid, user, name, old, new)
        if delivery is not None:
            old_modes = list(delivery.mode_codes or [])
            modes = list(old_modes)
            for want, code in ((body.pickup, PICKUP), (body.own_delivery, OWN)):
                if want is True and code not in modes:
                    modes.append(code)
                elif want is False and code in modes:
                    modes.remove(code)
            if modes != old_modes:
                delivery.mode_codes = modes
                delivery.updated_at = func.now()
                log_change(self.s, pid, user, "delivery.modes", old_modes, modes)
        await self.s.flush()
        return await present(self.s, self.crypto, ref)
