"""How a store delivers (build map DLV-1, DLV-2) and what delivery to a governorate costs.

The owner sets it in one piece (`PUT` replaces everything, zones included): from where, which
modes, which fee plan and the fees that plan needs. Anyone can then ask the quote for a
governorate. Plans (lookup `delivery_fee_plans`):
- `flat`: served everywhere at `flat_fee`;
- `flat_south`: `south_fee` for the governorates of the `south` region, `flat_fee` elsewhere;
- `per_governorate`: the store's zone rows (a governorate with no row, or `served: false`, is
  not served).
The delay is the zone's, else `default_delay_days`. Money is `Decimal` with 3 decimals (TND).
Every change writes `store_detail_changes` rows (field `delivery.<name>`).
"""

import uuid
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.my_store_schemas import (
    DeliveryQuoteOut,
    DeliveryZoneIO,
    StoreDeliveryIn,
    StoreDeliveryOut,
)
from app.core.errors import NotFoundError
from app.models.catalogue import ParcelSize
from app.models.ownership import OwnershipPeriod
from app.models.stores import (
    DeliveryFeePlan,
    DeliveryMode,
    Governorate,
    StoreDelivery,
    StoreDeliveryZone,
    StoreDetailChange,
)
from app.models.users import User
from app.services.my_store import require_my_store
from app.services.store_details import (
    StoreFieldError,
    ensure_can_write,
    require_codes,
    to_json,
)

CENT = Decimal("0.001")  # money has 3 decimals (the millime)
FIELDS = (
    "ships_from",
    "modes",
    "fee_plan",
    "flat_fee",
    "south_fee",
    "default_delay_days",
    "zones",
    "parcel_supplements",
)


def money(value: Decimal | None) -> Decimal | None:
    return None if value is None else Decimal(value).quantize(CENT)


def supplements_of(row: StoreDelivery | None) -> dict[str, Decimal]:
    """What each parcel size adds to the fee (stored as text with three decimals)."""
    if row is None:
        return {}
    return {c: money(Decimal(v)) for c, v in sorted((row.parcel_supplements or {}).items())}


class StoreDeliveryService:
    def __init__(self, session: AsyncSession):
        self.s = session

    # ---------- the owner ----------

    async def get(self, user: User) -> StoreDeliveryOut:
        ref = await require_my_store(self.s, user)
        row = await self.s.get(StoreDelivery, ref.profile.id)
        return self._out(row, await self._zones(ref.profile.id))

    async def replace(self, user: User, body: StoreDeliveryIn) -> StoreDeliveryOut:
        ref = await ensure_can_write(self.s, user)
        profile_id = ref.profile.id
        row = await self.s.get(StoreDelivery, profile_id, with_for_update=True)
        zone_rows = {z.governorate_code: z for z in await self._zones(profile_id)}
        old = self._snapshot(row, zone_rows.values())
        new = await self._validated(body, old)
        changed = [f for f in FIELDS if new[f] != old[f]]
        if not changed:
            return self._out(row, await self._zones(profile_id))

        if row is None:
            row = StoreDelivery(profile_id=profile_id)
            self.s.add(row)
        row.ships_from_code = new["ships_from"]
        row.mode_codes = new["modes"]
        row.fee_plan_code = new["fee_plan"]
        row.flat_fee = new["flat_fee"]
        row.south_fee = new["south_fee"]
        row.default_delay_days = new["default_delay_days"]
        row.parcel_supplements = {c: f"{fee:.3f}" for c, fee in new["parcel_supplements"].items()}
        row.updated_at = func.now()  # also when only the zones changed
        wanted = {z["governorate"]: z for z in new["zones"]}
        for code, zone in wanted.items():
            target = zone_rows.get(code)
            if target is None:
                target = StoreDeliveryZone(profile_id=profile_id, governorate_code=code)
                self.s.add(target)
            target.served, target.fee, target.delay_days = (
                zone["served"],
                zone["fee"],
                zone["delay_days"],
            )
        for code, target in zone_rows.items():
            if code not in wanted:
                await self.s.delete(target)
        for field in changed:
            self.s.add(
                StoreDetailChange(
                    profile_id=profile_id,
                    changed_by=user.id,
                    field=f"delivery.{field}",
                    old_value=to_json(old[field]),
                    new_value=to_json(new[field]),
                )
            )
        await self.s.flush()
        await self.s.refresh(row)
        return self._out(row, await self._zones(profile_id))

    async def _validated(self, body: StoreDeliveryIn, old: dict[str, Any]) -> dict[str, Any]:
        """The new set-up, checked. Only codes the store does not have yet must be on the
        lists: a code an admin switched off later stays valid where it is already saved (the
        whole set-up is sent back on every change)."""
        kept_zones = {z["governorate"] for z in old["zones"]}
        modes = list(dict.fromkeys(body.modes))
        if body.ships_from is not None and body.ships_from != old["ships_from"]:
            await require_codes(self.s, Governorate, "ships_from", [body.ships_from])
        await require_codes(
            self.s, DeliveryMode, "modes", [m for m in modes if m not in old["modes"]]
        )
        if body.fee_plan is not None and body.fee_plan != old["fee_plan"]:
            await require_codes(self.s, DeliveryFeePlan, "fee_plan", [body.fee_plan])
        supplements = await self._supplements(body, old)
        codes = [z.governorate for z in body.zones]
        await require_codes(self.s, Governorate, "zones", [c for c in codes if c not in kept_zones])
        if len(set(codes)) != len(codes):
            raise StoreFieldError("zone_duplicate", "a governorate is in the zones twice", "zones")

        zones = [
            {
                "governorate": z.governorate,
                "served": z.served,
                "fee": money(z.fee),
                "delay_days": z.delay_days,
            }
            for z in sorted(body.zones, key=lambda z: z.governorate)
        ]
        flat, south = money(body.flat_fee), money(body.south_fee)
        self._require_fees(body.fee_plan, flat, south, zones)
        return {
            "ships_from": body.ships_from,
            "modes": modes,
            "fee_plan": body.fee_plan,
            "flat_fee": flat,
            "south_fee": south,
            "default_delay_days": body.default_delay_days,
            "zones": zones,
            "parcel_supplements": supplements,
        }

    async def _supplements(self, body: StoreDeliveryIn, old: dict[str, Any]) -> dict[str, Decimal]:
        """What each parcel size adds to the fee (a size the store already had stays valid if an
        admin switched it off later)."""
        supplements = {code: money(fee) for code, fee in body.parcel_supplements.items()}
        await require_codes(
            self.s,
            ParcelSize,
            "parcel_supplements",
            [c for c in supplements if c not in old["parcel_supplements"]],
        )
        return dict(sorted(supplements.items()))

    @staticmethod
    def _require_fees(plan: str | None, flat, south, zones: list[dict[str, Any]]) -> None:
        """A plan comes with the fees it needs (422 fee_required)."""
        if plan == "flat" and flat is None:
            raise StoreFieldError("fee_required", "this plan needs flat_fee", "flat_fee")
        if plan == "flat_south":
            if flat is None:
                raise StoreFieldError("fee_required", "this plan needs flat_fee", "flat_fee")
            if south is None:
                raise StoreFieldError("fee_required", "this plan needs south_fee", "south_fee")
        if plan == "per_governorate":
            if not zones:
                raise StoreFieldError("fee_required", "this plan needs at least one zone", "zones")
            if any(z["served"] and z["fee"] is None for z in zones):
                raise StoreFieldError("fee_required", "a served zone needs its fee", "zones")

    # ---------- reading ----------

    async def _zones(self, profile_id: uuid.UUID) -> list[StoreDeliveryZone]:
        """The zones in the order of the governorates list."""
        return list(
            await self.s.scalars(
                select(StoreDeliveryZone)
                .join(Governorate, Governorate.code == StoreDeliveryZone.governorate_code)
                .where(StoreDeliveryZone.profile_id == profile_id)
                .order_by(Governorate.sort, Governorate.code)
            )
        )

    @staticmethod
    def _snapshot(row: StoreDelivery | None, zones) -> dict[str, Any]:
        """The set-up as `_validated` builds it (so the two compare); empty while unsaved."""
        return {
            "ships_from": row.ships_from_code if row else None,
            "modes": list(row.mode_codes) if row else [],
            "fee_plan": row.fee_plan_code if row else None,
            "flat_fee": money(row.flat_fee) if row else None,
            "south_fee": money(row.south_fee) if row else None,
            "default_delay_days": row.default_delay_days if row else None,
            "zones": sorted(
                (
                    {
                        "governorate": z.governorate_code,
                        "served": z.served,
                        "fee": money(z.fee),
                        "delay_days": z.delay_days,
                    }
                    for z in zones
                ),
                key=lambda z: z["governorate"],
            ),
            "parcel_supplements": supplements_of(row),
        }

    @staticmethod
    def _out(row: StoreDelivery | None, zones: list[StoreDeliveryZone]) -> StoreDeliveryOut:
        return StoreDeliveryOut(
            ships_from=row.ships_from_code if row else None,
            modes=list(row.mode_codes) if row else [],
            fee_plan=row.fee_plan_code if row else None,
            flat_fee=money(row.flat_fee) if row else None,
            south_fee=money(row.south_fee) if row else None,
            default_delay_days=row.default_delay_days if row else None,
            zones=[
                DeliveryZoneIO(
                    governorate=z.governorate_code,
                    served=z.served,
                    fee=money(z.fee),
                    delay_days=z.delay_days,
                )
                for z in zones
            ],
            parcel_supplements=supplements_of(row),
            updated_at=row.updated_at if row else None,
        )

    # ---------- anyone ----------

    async def quote(
        self, profile_id: uuid.UUID, governorate: str, parcel_size: str | None = None
    ) -> DeliveryQuoteOut:
        """What delivery to a governorate costs: served or not, fee, delay, the store's modes.
        With a `parcel_size` (a product's), the fee includes what the store adds for that size
        (`parcel_supplements`); a size it set nothing for adds nothing."""
        place = await self.s.get(Governorate, governorate.strip().lower())
        if place is None or not place.active:
            raise StoreFieldError(
                "unknown_code", f"unknown governorate: {governorate}", "governorate"
            )
        if parcel_size is not None:
            size = await self.s.get(ParcelSize, parcel_size.strip().lower())
            if size is None or not size.active:
                raise StoreFieldError(
                    "unknown_code", f"unknown parcel size: {parcel_size}", "parcel_size"
                )
            parcel_size = size.code
        row = await self.s.get(StoreDelivery, profile_id)
        if row is None or row.fee_plan_code is None:
            raise NotFoundError("this store has no delivery set")
        # Only a verified store's fees are shown (an attempt on someone else's page proves nothing).
        owned = await self.s.scalar(
            select(OwnershipPeriod.id)
            .where(
                OwnershipPeriod.profile_id == profile_id,
                OwnershipPeriod.ended_at.is_(None),
                OwnershipPeriod.valid_until > datetime.now(UTC),
            )
            .limit(1)
        )
        if owned is None:
            raise NotFoundError("this store has no delivery set")
        modes = list(row.mode_codes)
        supplement = supplements_of(row).get(parcel_size or "", Decimal(0))

        def answer(fee: Decimal | None, delay: int | None) -> DeliveryQuoteOut:
            return DeliveryQuoteOut(
                governorate=place.code,
                served=True,
                fee=None if fee is None else money(Decimal(fee) + supplement),
                delay_days=delay if delay is not None else row.default_delay_days,
                modes=modes,
            )

        plan = row.fee_plan_code
        if plan == "flat":
            return answer(row.flat_fee, None)
        if plan == "flat_south":
            return answer(row.south_fee if place.region == "south" else row.flat_fee, None)
        if plan == "per_governorate":
            zone = await self.s.get(StoreDeliveryZone, (profile_id, place.code))
            if zone is None or not zone.served:
                return DeliveryQuoteOut(
                    governorate=place.code, served=False, fee=None, delay_days=None, modes=modes
                )
            return answer(zone.fee, zone.delay_days)
        raise NotFoundError("this store has no delivery set")  # a plan this code does not know
