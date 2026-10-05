"""A store's delivery (DLV-2) and the public quote (DLV-1): the three fee plans, the errors,
the change log, the quote for each plan."""

import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest
from sqlalchemy import select, update

from app.models.ownership import OwnershipChallenge
from app.models.stores import (
    DeliveryMode,
    Governorate,
    StoreDelivery,
    StoreDeliveryZone,
    StoreDetailChange,
    StoreType,
)
from app.services.ownership import new_code

API = "/api/v1"
DELIVERY = f"{API}/me/store/delivery"
PHONES = iter(f"2{n:07d}" for n in range(4400000, 4500000))


@pytest.fixture(autouse=True)
async def keep_lookups(session):
    """Tests switch lookup rows off or move them (the lookup tables are not truncated between
    tests): the next test finds them as the migration made them."""
    models = (Governorate, StoreType)
    before = [
        (model, code, sort, active)
        for model in models
        for code, sort, active in await session.execute(
            select(model.code, model.sort, model.active)
        )
    ]
    yield
    await session.rollback()
    for model, code, sort, active in before:
        await session.execute(
            update(model).where(model.code == code).values(sort=sort, active=active)
        )
    await session.commit()


def err(r) -> dict:
    return r.json()["error"]


def quote_url(profile_id, governorate: str) -> str:
    return f"{API}/stores/{profile_id}/delivery-quote?governorate={governorate}"


def money(value) -> Decimal | None:
    return None if value is None else Decimal(str(value))


@pytest.fixture
def store(signup, verified_stores):
    """A verified store account: (headers, user id, profile)."""

    async def _store():
        headers, user_id = await signup(next(PHONES))
        profile = await verified_stores.add(uuid.UUID(user_id))
        return headers, user_id, profile

    return _store


async def changes(session, profile_id) -> list[StoreDetailChange]:
    rows = await session.scalars(
        select(StoreDetailChange)
        .where(StoreDetailChange.profile_id == profile_id)
        .order_by(StoreDetailChange.created_at, StoreDetailChange.field)
    )
    return list(rows)


FLAT = {
    "ships_from": "tunis",
    "modes": ["carrier", "pickup"],
    "fee_plan": "flat",
    "flat_fee": "7.000",
    "default_delay_days": 3,
}
FLAT_SOUTH = {
    "ships_from": "sfax",
    "modes": ["carrier"],
    "fee_plan": "flat_south",
    "flat_fee": "7",
    "south_fee": "10.500",
    "default_delay_days": 4,
}
PER_GOVERNORATE = {
    "ships_from": "sousse",
    "modes": ["own"],
    "fee_plan": "per_governorate",
    "default_delay_days": 5,
    "zones": [
        {"governorate": "tunis", "served": True, "fee": "5.000", "delay_days": 1},
        {"governorate": "sfax", "served": True, "fee": "8.000"},
        {"governorate": "tozeur", "served": False},
        {"governorate": "ariana", "served": True, "fee": "0", "delay_days": 2},
    ],
}


# ---------- who ----------


async def test_a_buyer_has_no_store(api, signup):
    headers, _ = await signup(next(PHONES))
    for r in (
        await api.get(DELIVERY, headers=headers),
        await api.put(DELIVERY, json=FLAT, headers=headers),
    ):
        assert r.status_code == 404 and err(r)["code"] == "no_store"
    assert (await api.get(DELIVERY)).status_code == 401
    assert (await api.put(DELIVERY, json=FLAT)).status_code == 401


async def test_delivery_starts_empty(api, store):
    headers, _, _ = await store()
    r = await api.get(DELIVERY, headers=headers)
    assert r.status_code == 200, r.text
    assert r.json() == {
        "ships_from": None,
        "modes": [],
        "fee_plan": None,
        "flat_fee": None,
        "south_fee": None,
        "default_delay_days": None,
        "zones": [],
        "parcel_supplements": {},
        "updated_at": None,
    }


# ---------- the three plans ----------


async def test_a_flat_plan_round_trip(api, store):
    headers, _, _ = await store()
    r = await api.put(DELIVERY, json=FLAT, headers=headers)
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["ships_from"] == "tunis" and out["modes"] == ["carrier", "pickup"]
    assert out["fee_plan"] == "flat" and money(out["flat_fee"]) == Decimal("7")
    assert out["south_fee"] is None and out["default_delay_days"] == 3 and out["zones"] == []
    assert out["updated_at"] is not None
    assert out["flat_fee"] in ("7.000", 7.0, 7)  # money keeps its 3 decimals (a string)
    assert (await api.get(DELIVERY, headers=headers)).json() == out


async def test_a_flat_south_plan_round_trip(api, store):
    headers, _, _ = await store()
    out = (await api.put(DELIVERY, json=FLAT_SOUTH, headers=headers)).json()
    assert out["fee_plan"] == "flat_south"
    assert money(out["flat_fee"]) == Decimal("7") and money(out["south_fee"]) == Decimal("10.5")
    assert str(money(out["south_fee"])) == "10.500"  # three decimals, Decimal not float


async def test_a_per_governorate_plan_round_trip(api, store, session):
    headers, _, profile = await store()
    r = await api.put(DELIVERY, json=PER_GOVERNORATE, headers=headers)
    assert r.status_code == 200, r.text
    out = r.json()
    # The zones come back in the order of the governorates list (north first, the South last).
    assert [z["governorate"] for z in out["zones"]] == ["tunis", "ariana", "sfax", "tozeur"]
    zones = {z["governorate"]: z for z in out["zones"]}
    assert zones["tunis"]["served"] and money(zones["tunis"]["fee"]) == Decimal("5")
    assert zones["tunis"]["delay_days"] == 1
    assert zones["sfax"]["delay_days"] is None
    assert zones["tozeur"]["served"] is False and zones["tozeur"]["fee"] is None
    assert money(zones["ariana"]["fee"]) == Decimal("0")  # free delivery is a fee of 0
    assert (await api.get(DELIVERY, headers=headers)).json()["zones"] == out["zones"]
    rows = list(
        await session.scalars(
            select(StoreDeliveryZone).where(StoreDeliveryZone.profile_id == profile.id)
        )
    )
    assert len(rows) == 4


async def test_put_replaces_everything_zones_included(api, store, session):
    headers, _, profile = await store()
    await api.put(DELIVERY, json=PER_GOVERNORATE, headers=headers)
    smaller = {
        **PER_GOVERNORATE,
        "zones": [{"governorate": "sfax", "served": True, "fee": "9.500", "delay_days": 2}],
    }
    out = (await api.put(DELIVERY, json=smaller, headers=headers)).json()
    assert [z["governorate"] for z in out["zones"]] == ["sfax"]
    assert money(out["zones"][0]["fee"]) == Decimal("9.5") and out["zones"][0]["delay_days"] == 2
    # Another plan: what is not sent is gone (modes, from where, delay).
    out = (
        await api.put(DELIVERY, json={"fee_plan": "flat", "flat_fee": "6"}, headers=headers)
    ).json()
    assert out["ships_from"] is None and out["modes"] == [] and out["default_delay_days"] is None
    assert out["zones"] == []
    assert (
        await session.scalar(
            select(StoreDeliveryZone.governorate_code).where(
                StoreDeliveryZone.profile_id == profile.id
            )
        )
        is None
    )


async def test_modes_are_a_set(api, store):
    headers, _, _ = await store()
    body = {**FLAT, "modes": ["pickup", "carrier", "pickup"]}
    assert (await api.put(DELIVERY, json=body, headers=headers)).json()["modes"] == [
        "pickup",
        "carrier",
    ]


async def test_a_half_filled_set_up_is_kept(api, store):
    """Saving only where the store ships from is fine: the plan comes later."""
    headers, _, _ = await store()
    r = await api.put(DELIVERY, json={"ships_from": "nabeul"}, headers=headers)
    assert r.status_code == 200 and r.json()["fee_plan"] is None
    assert (await api.get(DELIVERY, headers=headers)).json()["ships_from"] == "nabeul"


# ---------- errors ----------


@pytest.mark.parametrize(
    ("body", "field"),
    [
        ({"ships_from": "atlantis"}, "ships_from"),
        ({"modes": ["carrier", "teleport"]}, "modes"),
        ({"fee_plan": "free_for_all", "flat_fee": "5"}, "fee_plan"),
        (
            {
                "fee_plan": "per_governorate",
                "zones": [
                    {"governorate": "tunis", "fee": "5"},
                    {"governorate": "gotham", "fee": "5"},
                ],
            },
            "zones",
        ),
    ],
)
async def test_unknown_codes_are_refused_with_the_field(api, store, body, field):
    headers, _, _ = await store()
    r = await api.put(DELIVERY, json=body, headers=headers)
    assert r.status_code == 422, r.text
    assert err(r)["code"] == "unknown_code" and err(r)["field"] == field
    assert (await api.get(DELIVERY, headers=headers)).json()["updated_at"] is None  # nothing saved


async def test_an_inactive_code_is_unknown(api, store, session):
    headers, _, _ = await store()
    await session.execute(
        update(Governorate).where(Governorate.code == "kebili").values(active=False)
    )
    await session.commit()
    r = await api.put(DELIVERY, json={"ships_from": "kebili"}, headers=headers)
    assert r.status_code == 422 and err(r)["code"] == "unknown_code"


@pytest.mark.parametrize(
    ("body", "field"),
    [
        ({"fee_plan": "flat"}, "flat_fee"),
        ({"fee_plan": "flat", "south_fee": "9"}, "flat_fee"),
        ({"fee_plan": "flat_south", "flat_fee": "7"}, "south_fee"),
        ({"fee_plan": "flat_south", "south_fee": "9"}, "flat_fee"),
        ({"fee_plan": "per_governorate"}, "zones"),
        ({"fee_plan": "per_governorate", "flat_fee": "7"}, "zones"),
        ({"fee_plan": "per_governorate", "zones": [{"governorate": "tunis"}]}, "zones"),
    ],
)
async def test_a_plan_needs_its_fees(api, store, body, field):
    headers, _, _ = await store()
    r = await api.put(DELIVERY, json=body, headers=headers)
    assert r.status_code == 422, r.text
    assert err(r)["code"] == "fee_required" and err(r)["field"] == field


async def test_a_flat_fee_of_zero_is_a_fee(api, store):
    headers, _, _ = await store()
    r = await api.put(DELIVERY, json={"fee_plan": "flat", "flat_fee": "0"}, headers=headers)
    assert r.status_code == 200 and money(r.json()["flat_fee"]) == Decimal("0")


async def test_a_governorate_twice_in_the_zones_is_refused(api, store):
    headers, _, _ = await store()
    body = {
        "fee_plan": "per_governorate",
        "zones": [
            {"governorate": "tunis", "fee": "5"},
            {"governorate": "sfax", "fee": "8"},
            {"governorate": "tunis", "fee": "6"},
        ],
    }
    r = await api.put(DELIVERY, json=body, headers=headers)
    assert r.status_code == 422 and err(r)["code"] == "zone_duplicate"


@pytest.mark.parametrize(
    "body",
    [
        {"fee_plan": "flat", "flat_fee": "-1"},
        {"fee_plan": "flat", "flat_fee": "5.0001"},  # a millime is the smallest unit
        {"fee_plan": "flat", "flat_fee": "5", "default_delay_days": 31},
        {"fee_plan": "flat", "flat_fee": "5", "default_delay_days": -1},
        {
            "fee_plan": "per_governorate",
            "zones": [{"governorate": "tunis", "fee": "5", "delay_days": 99}],
        },
    ],
)
async def test_fees_and_delays_have_limits(api, store, body):
    headers, _, _ = await store()
    r = await api.put(DELIVERY, json=body, headers=headers)
    assert r.status_code == 422 and err(r)["code"] == "invalid_input"


async def test_a_pending_claimant_cannot_change_a_store_verified_by_someone_else(
    api, store, signup, session
):
    owner_headers, _, profile = await store()
    # An account that started the check on the page before the owner was verified.
    claimant, claimant_id = await signup(next(PHONES))
    session.add(
        OwnershipChallenge(
            user_id=uuid.UUID(claimant_id),
            profile_id=profile.id,
            code=new_code(),
            status="pending",
            expires_at=datetime.now(UTC) + timedelta(hours=48),
        )
    )
    await session.commit()
    r = await api.put(DELIVERY, json=FLAT, headers=claimant)
    assert r.status_code == 403 and err(r)["code"] == "store_not_verified"
    assert await session.get(StoreDelivery, profile.id) is None
    assert (await api.put(DELIVERY, json=FLAT, headers=owner_headers)).status_code == 200
    assert (await api.get(DELIVERY, headers=claimant)).status_code == 200  # reading is allowed


# ---------- history ----------


async def test_every_change_writes_change_rows(api, store, session):
    headers, user_id, profile = await store()
    await api.put(DELIVERY, json=FLAT, headers=headers)
    first = {c.field: c for c in await changes(session, profile.id)}
    assert set(first) == {
        "delivery.ships_from",
        "delivery.modes",
        "delivery.fee_plan",
        "delivery.flat_fee",
        "delivery.default_delay_days",
    }
    assert first["delivery.ships_from"].old_value is None
    assert first["delivery.ships_from"].new_value == "tunis"
    assert first["delivery.modes"].old_value == []
    assert first["delivery.modes"].new_value == ["carrier", "pickup"]
    assert first["delivery.flat_fee"].new_value == "7.000"  # money as a string, three decimals
    assert all(c.changed_by == uuid.UUID(user_id) for c in first.values())

    # The same set-up again changes nothing and writes nothing.
    await api.put(DELIVERY, json=FLAT, headers=headers)
    assert len(await changes(session, profile.id)) == 5

    # Another fee plan: only what changed is written, the old value is kept.
    await api.put(
        DELIVERY,
        json={
            **FLAT_SOUTH,
            "ships_from": "tunis",
            "modes": ["carrier", "pickup"],
            "default_delay_days": 3,
        },
        headers=headers,
    )
    rows = await changes(session, profile.id)
    new = [c for c in rows if c.id not in {r.id for r in first.values()}]
    assert {c.field for c in new} == {"delivery.fee_plan", "delivery.south_fee"}
    plan = next(c for c in new if c.field == "delivery.fee_plan")
    assert (plan.old_value, plan.new_value) == ("flat", "flat_south")

    # The zones are one field of the log, with the zone lines before and after.
    await api.put(DELIVERY, json=PER_GOVERNORATE, headers=headers)
    zones = [c for c in await changes(session, profile.id) if c.field == "delivery.zones"]
    assert len(zones) == 1 and zones[0].old_value == []
    assert {z["governorate"] for z in zones[0].new_value} == {"tunis", "sfax", "tozeur", "ariana"}
    tunis = next(z for z in zones[0].new_value if z["governorate"] == "tunis")
    assert tunis == {"governorate": "tunis", "served": True, "fee": "5.000", "delay_days": 1}
    await api.put(
        DELIVERY, json={**PER_GOVERNORATE, "zones": PER_GOVERNORATE["zones"][:1]}, headers=headers
    )
    zones = [c for c in await changes(session, profile.id) if c.field == "delivery.zones"]
    assert len(zones) == 2 and len(zones[1].old_value) == 4 and len(zones[1].new_value) == 1


async def test_a_change_only_in_the_zones_moves_updated_at(api, store):
    headers, _, _ = await store()
    first = (await api.put(DELIVERY, json=PER_GOVERNORATE, headers=headers)).json()["updated_at"]
    zones = [
        {**z, "fee": "6.000"} if z["governorate"] == "tunis" else z
        for z in PER_GOVERNORATE["zones"]
    ]
    second = (
        await api.put(DELIVERY, json={**PER_GOVERNORATE, "zones": zones}, headers=headers)
    ).json()
    assert second["updated_at"] > first
    assert money(next(z for z in second["zones"] if z["governorate"] == "tunis")["fee"]) == Decimal(
        "6"
    )


async def test_nothing_changed_creates_nothing(api, store, session):
    headers, _, profile = await store()
    r = await api.put(DELIVERY, json={}, headers=headers)
    assert r.status_code == 200 and r.json()["updated_at"] is None
    assert await session.get(StoreDelivery, profile.id) is None
    assert await changes(session, profile.id) == []


# ---------- the quote (anyone) ----------


async def test_quote_flat_is_served_everywhere(api, store):
    headers, _, profile = await store()
    await api.put(DELIVERY, json=FLAT, headers=headers)
    for governorate in ("tunis", "sfax", "tataouine"):
        r = await api.get(quote_url(profile.id, governorate))  # no sign-in
        assert r.status_code == 200, r.text
        out = r.json()
        assert out["governorate"] == governorate and out["served"] is True
        assert money(out["fee"]) == Decimal("7") and out["delay_days"] == 3
        assert out["modes"] == ["carrier", "pickup"]


async def test_quote_flat_south(api, store):
    headers, _, profile = await store()
    await api.put(DELIVERY, json=FLAT_SOUTH, headers=headers)
    north = (await api.get(quote_url(profile.id, "tunis"))).json()
    centre = (await api.get(quote_url(profile.id, "sfax"))).json()  # Sfax is the centre
    south = (await api.get(quote_url(profile.id, "tozeur"))).json()
    assert money(north["fee"]) == Decimal("7") and money(centre["fee"]) == Decimal("7")
    assert money(south["fee"]) == Decimal("10.5") and south["served"] is True
    assert south["delay_days"] == 4 and south["modes"] == ["carrier"]
    for gabes in ("gabes", "medenine", "tataouine", "gafsa", "kebili"):
        assert money((await api.get(quote_url(profile.id, gabes))).json()["fee"]) == Decimal("10.5")


async def test_quote_per_governorate(api, store):
    headers, _, profile = await store()
    await api.put(DELIVERY, json=PER_GOVERNORATE, headers=headers)
    tunis = (await api.get(quote_url(profile.id, "tunis"))).json()
    assert tunis["served"] and money(tunis["fee"]) == Decimal("5") and tunis["delay_days"] == 1
    sfax = (await api.get(quote_url(profile.id, "sfax"))).json()  # zone without a delay
    assert sfax["served"] and money(sfax["fee"]) == Decimal("8") and sfax["delay_days"] == 5
    ariana = (await api.get(quote_url(profile.id, "ariana"))).json()
    assert ariana["served"] and money(ariana["fee"]) == Decimal("0") and ariana["delay_days"] == 2
    for unserved in ("tozeur", "bizerte"):  # served false, and no zone at all
        out = (await api.get(quote_url(profile.id, unserved))).json()
        assert out["served"] is False and out["fee"] is None and out["delay_days"] is None
        assert out["modes"] == ["own"] and out["governorate"] == unserved


async def test_quote_unknown_governorate(api, store, session):
    headers, _, profile = await store()
    await api.put(DELIVERY, json=FLAT, headers=headers)
    r = await api.get(quote_url(profile.id, "atlantis"))
    assert r.status_code == 422
    assert err(r)["code"] == "unknown_code" and err(r)["field"] == "governorate"
    assert (
        await api.get(f"{API}/stores/{profile.id}/delivery-quote")
    ).status_code == 422  # missing
    await session.execute(
        update(Governorate).where(Governorate.code == "kebili").values(active=False)
    )
    await session.commit()
    assert (await api.get(quote_url(profile.id, "kebili"))).status_code == 422
    assert (
        await api.get(quote_url(profile.id, "Tunis"))
    ).status_code == 200  # case does not matter


async def test_quote_of_a_store_without_delivery(api, store):
    headers, _, profile = await store()
    r = await api.get(quote_url(profile.id, "tunis"))
    assert r.status_code == 404 and err(r)["code"] == "not_found"
    # Only where it ships from: no plan yet, no quote.
    await api.put(DELIVERY, json={"ships_from": "tunis"}, headers=headers)
    assert (await api.get(quote_url(profile.id, "tunis"))).status_code == 404
    # A profile that does not exist.
    assert (await api.get(quote_url(uuid.uuid4(), "tunis"))).status_code == 404
    assert (
        await api.get(f"{API}/stores/not-a-uuid/delivery-quote?governorate=tunis")
    ).status_code == 422


async def test_the_quote_follows_the_latest_set_up(api, store):
    headers, _, profile = await store()
    await api.put(DELIVERY, json=FLAT, headers=headers)
    assert money((await api.get(quote_url(profile.id, "tozeur"))).json()["fee"]) == Decimal("7")
    await api.put(DELIVERY, json=FLAT_SOUTH, headers=headers)
    assert money((await api.get(quote_url(profile.id, "tozeur"))).json()["fee"]) == Decimal("10.5")
    await api.put(DELIVERY, json=PER_GOVERNORATE, headers=headers)
    assert (await api.get(quote_url(profile.id, "tozeur"))).json()["served"] is False


async def test_quote_only_for_a_verified_store(api, store, session):
    """An ownership that ended (the store changed hands, or its time ran out) shows no fees:
    nobody but the verified owner's set-up is ever quoted."""
    from app.models.ownership import OwnershipPeriod

    headers, _, profile = await store()
    await api.put(DELIVERY, json=FLAT, headers=headers)
    assert (await api.get(quote_url(profile.id, "tunis"))).status_code == 200
    await session.execute(
        update(OwnershipPeriod)
        .where(OwnershipPeriod.profile_id == profile.id)
        .values(ended_at=datetime.now(UTC))
    )
    await session.commit()
    r = await api.get(quote_url(profile.id, "tunis"))
    assert r.status_code == 404


async def test_a_code_switched_off_later_stays_where_it_is_saved(api, store, session):
    """The whole set-up goes back on every change: a governorate or mode an admin switched off
    after the store saved it must not make every later save fail."""
    headers, _, _ = await store()
    r = await api.put(DELIVERY, json={**FLAT, "ships_from": "kef"}, headers=headers)
    assert r.status_code == 200, r.text
    await session.execute(update(Governorate).where(Governorate.code == "kef").values(active=False))
    await session.execute(
        update(DeliveryMode).where(DeliveryMode.code == "pickup").values(active=False)
    )
    await session.commit()
    try:
        r = await api.put(
            DELIVERY, json={**FLAT, "ships_from": "kef", "flat_fee": 8}, headers=headers
        )
        assert r.status_code == 200, r.text  # kept as saved
        r = await api.put(
            DELIVERY,
            json={**FLAT, "ships_from": "kef", "modes": ["own", "pickup"]},
            headers=headers,
        )
        assert r.status_code == 200, r.text  # "pickup" was already there
        r = await api.put(DELIVERY, json={**FLAT, "ships_from": "jendouba"}, headers=headers)
        assert r.status_code == 200
        r = await api.put(DELIVERY, json={**FLAT, "ships_from": "kef"}, headers=headers)
        assert r.status_code == 422 and err(r)["code"] == "unknown_code"  # new again: refused
    finally:
        await session.execute(
            update(DeliveryMode).where(DeliveryMode.code == "pickup").values(active=True)
        )
        await session.commit()


# ---------- what a bigger parcel adds (section 6, part A) ----------


def quote_size_url(profile_id, governorate: str, size: str) -> str:
    return f"{quote_url(profile_id, governorate)}&parcel_size={size}"


async def test_parcel_supplements_are_saved_whole_and_logged(api, store, session):
    headers, _, profile = await store()
    body = {**FLAT, "parcel_supplements": {"medium": "3", "large": "15.5"}}
    r = await api.put(DELIVERY, json=body, headers=headers)
    assert r.status_code == 200, r.text
    assert r.json()["parcel_supplements"] == {"medium": "3.000", "large": "15.500"}
    got = (await api.get(DELIVERY, headers=headers)).json()
    assert got["parcel_supplements"] == {"large": "15.500", "medium": "3.000"}
    log = [
        c for c in await changes(session, profile.id) if c.field == "delivery.parcel_supplements"
    ]
    assert len(log) == 1 and log[0].old_value == {}
    assert log[0].new_value == {"large": "15.500", "medium": "3.000"}
    # the same set-up again changes nothing; a smaller one replaces it (sent whole, like zones)
    await api.put(DELIVERY, json=body, headers=headers)
    assert (
        len(
            [
                c
                for c in await changes(session, profile.id)
                if c.field == "delivery.parcel_supplements"
            ]
        )
        == 1
    )
    r = await api.put(
        DELIVERY, json={**FLAT, "parcel_supplements": {"large": "9"}}, headers=headers
    )
    assert r.json()["parcel_supplements"] == {"large": "9.000"}
    r = await api.put(DELIVERY, json=FLAT, headers=headers)  # left out = none
    assert r.json()["parcel_supplements"] == {}


async def test_parcel_supplements_need_real_sizes_and_no_negative_money(api, store):
    headers, _, _ = await store()
    r = await api.put(DELIVERY, json={**FLAT, "parcel_supplements": {"huge": "3"}}, headers=headers)
    assert r.status_code == 422 and err(r)["code"] == "unknown_code"
    assert err(r)["field"] == "parcel_supplements"
    for bad in ("-1", "3.0001", "abc"):
        r = await api.put(
            DELIVERY, json={**FLAT, "parcel_supplements": {"medium": bad}}, headers=headers
        )
        assert r.status_code == 422 and err(r)["code"] == "invalid_input", bad
    assert (await api.get(DELIVERY, headers=headers)).json()["parcel_supplements"] == {}


async def test_the_quote_adds_the_supplement_of_the_parcel_size(api, store):
    headers, _, profile = await store()
    await api.put(
        DELIVERY,
        json={**FLAT, "parcel_supplements": {"medium": "3", "large": "15.5"}},
        headers=headers,
    )
    for size, fee in (("small", "7"), ("medium", "10"), ("large", "22.5")):
        out = (await api.get(quote_size_url(profile.id, "sfax", size))).json()
        assert out["served"] is True and money(out["fee"]) == Decimal(fee), size
    plain = (await api.get(quote_url(profile.id, "sfax"))).json()  # no size: the fee as before
    assert money(plain["fee"]) == Decimal("7")
    assert (await api.get(quote_size_url(profile.id, "sfax", "MEDIUM"))).json()["fee"] == "10.000"
    r = await api.get(quote_size_url(profile.id, "sfax", "huge"))
    assert r.status_code == 422 and err(r)["code"] == "unknown_code"
    assert err(r)["field"] == "parcel_size"


async def test_the_supplement_follows_every_fee_plan(api, store):
    headers, _, profile = await store()
    extra = {"parcel_supplements": {"large": "5"}}
    await api.put(DELIVERY, json={**FLAT_SOUTH, **extra}, headers=headers)
    north = (await api.get(quote_size_url(profile.id, "tunis", "large"))).json()
    south = (await api.get(quote_size_url(profile.id, "tozeur", "large"))).json()
    assert money(north["fee"]) == Decimal("12") and money(south["fee"]) == Decimal("15.5")
    await api.put(DELIVERY, json={**PER_GOVERNORATE, **extra}, headers=headers)
    tunis = (await api.get(quote_size_url(profile.id, "tunis", "large"))).json()
    assert money(tunis["fee"]) == Decimal("10") and tunis["delay_days"] == 1
    free = (await api.get(quote_size_url(profile.id, "ariana", "large"))).json()
    assert money(free["fee"]) == Decimal("5")  # a free zone still pays the bigger parcel
    unserved = (await api.get(quote_size_url(profile.id, "tozeur", "large"))).json()
    assert unserved["served"] is False and unserved["fee"] is None  # nothing to add to
