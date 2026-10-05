"""Saved delivery addresses (ACC-5): up to five, one default, a second number, a word for the
delivery person.

Hard rules under test: the address, the name on the parcel and the second number are encrypted at
rest (read in clear only by their owner, never by another account); the governorate is a code of
the 24; a second number is normalized (E.164) and is never the account's own; one default per
account (the first address is it); deleting is soft and the default never ends up missing; the
limit is a setting (`addresses_max`)."""

import json
import re
import uuid

import pytest
from cryptography.exceptions import InvalidTag
from sqlalchemy import select, update

from app.core.crypto import get_crypto
from app.models.stores import Governorate
from app.models.system import Setting
from app.models.users import User, UserAddress
from app.services.addresses.details import ADDRESS_AAD, decrypt_details, encrypt_details
from app.services.addresses.service import AddressService

URL = "/api/v1/me/addresses"
NOTE_URL = "/api/v1/me/delivery-note"
AMIRA = "22510101"
OTHER = "23510102"
SECOND = "98123456"

HOME = {
    "label": "Maison",
    "governorate_code": "sfax",
    "city": "Sfax Ville",
    "address": "12 rue Habib Bourguiba, appartement 3",
    "recipient": "Amira B.",
    "phone2": "98 123 456",
    "note": "Sonner deux fois",
}
WORK = {
    "label": "Travail",
    "governorate_code": "tunis",
    "address": "Immeuble Lac 2, bureau 14",
    "recipient": "Amira B.",
}


async def add(api, headers, body=None, **changes):
    r = await api.post(URL, json={**(body or HOME), **changes}, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()


async def listing(api, headers) -> dict:
    r = await api.get(URL, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


async def rows(session, user_id) -> list[UserAddress]:
    return list(
        await session.scalars(select(UserAddress).where(UserAddress.user_id == uuid.UUID(user_id)))
    )


@pytest.fixture(autouse=True)
async def governorates_on(session):
    """The lookup tables are not truncated between tests, and another test file switches a
    governorate off for good: every test of this file starts with all of them on."""
    await session.execute(update(Governorate).values(active=True))
    await session.commit()


def error(r) -> tuple[int, str]:
    return r.status_code, r.json()["error"]["code"]


# ---------- reading and creating ----------


async def test_signed_out_gets_401(api):
    for call in (
        api.get(URL),
        api.post(URL, json=HOME),
        api.put(NOTE_URL, json={"note": "x"}),
        api.delete(f"{URL}/{uuid.uuid4()}"),
    ):
        assert (await call).status_code == 401


async def test_a_new_account_has_no_address(api, signup):
    headers, _ = await signup(AMIRA)
    assert await listing(api, headers) == {"items": [], "default_note": None}


async def test_the_first_address_is_the_default_and_comes_back_in_clear(api, signup):
    headers, _ = await signup(AMIRA)
    made = await add(api, headers)
    assert made["is_default"] is True
    assert made["label"] == "Maison" and made["city"] == "Sfax Ville"
    assert made["address"] == HOME["address"] and made["recipient"] == "Amira B."
    assert made["phone2"] == "+21698123456"  # normalized
    assert made["note"] == "Sonner deux fois"
    assert made["governorate"] == {
        "code": "sfax",
        "name": {"fr": "Sfax", "ar": "صفاقس", "en": "Sfax"},
    }
    assert (await listing(api, headers))["items"] == [made]


async def test_the_second_address_is_not_the_default_and_the_default_comes_first(api, signup):
    headers, _ = await signup(AMIRA)
    home = await add(api, headers)
    work = await add(api, headers, WORK)
    assert (home["is_default"], work["is_default"]) == (True, False)
    assert work["phone2"] is None and work["note"] is None and work["city"] is None
    items = (await listing(api, headers))["items"]
    assert [i["label"] for i in items] == ["Maison", "Travail"]
    # asking for the default at creation moves it
    third = await add(api, headers, {**WORK, "label": "Bureau 2"}, is_default=True)
    assert third["is_default"] is True
    items = (await listing(api, headers))["items"]
    assert [(i["label"], i["is_default"]) for i in items] == [
        ("Bureau 2", True),
        ("Maison", False),
        ("Travail", False),
    ]


async def test_only_the_address_and_the_recipient_are_required(api, signup):
    headers, _ = await signup(AMIRA)
    made = await add(
        api,
        headers,
        {"governorate_code": "tunis", "address": "Rue 12, La Marsa", "recipient": "Amira"},
    )
    assert (made["label"], made["city"], made["phone2"], made["note"]) == (None, None, None, None)


async def test_text_is_trimmed_and_empty_optional_fields_are_nothing(api, signup):
    headers, _ = await signup(AMIRA)
    made = await add(
        api,
        headers,
        {
            "label": "  ",
            "governorate_code": "tunis",
            "city": "",
            "address": "  Rue 12, La Marsa  ",
            "recipient": "  Amira  ",
            "phone2": " ",
            "note": "",
        },
    )
    assert made["address"] == "Rue 12, La Marsa" and made["recipient"] == "Amira"
    assert (made["label"], made["city"], made["phone2"], made["note"]) == (None, None, None, None)


async def test_the_form_is_checked(api, signup):
    headers, _ = await signup(AMIRA)
    for missing in ("address", "recipient", "governorate_code"):
        body = {k: v for k, v in HOME.items() if k != missing}
        r = await api.post(URL, json=body, headers=headers)
        assert error(r) == (422, "invalid_input"), missing
    for bad in (
        {"address": "abc"},
        {"recipient": "A"},
        {"address": "x" * 301},
        {"label": "x" * 41},
    ):
        r = await api.post(URL, json={**HOME, **bad}, headers=headers)
        assert error(r) == (422, "invalid_input"), bad
    r = await api.post(URL, json={**HOME, "governorate_code": "atlantis"}, headers=headers)
    assert error(r) == (422, "invalid_governorate")
    assert (await listing(api, headers))["items"] == []


async def test_an_inactive_governorate_is_refused(api, signup, session):
    """(lookup tables are not truncated between tests: the row is switched back on.)"""
    headers, _ = await signup(AMIRA)
    await session.execute(
        update(Governorate).where(Governorate.code == "sfax").values(active=False)
    )
    await session.commit()
    try:
        r = await api.post(URL, json=HOME, headers=headers)
        assert error(r) == (422, "invalid_governorate")
        made = await add(api, headers, WORK)  # another one still works
        r = await api.patch(
            f"{URL}/{made['id']}", json={"governorate_code": "sfax"}, headers=headers
        )
        assert error(r) == (422, "invalid_governorate")
    finally:
        await session.execute(
            update(Governorate).where(Governorate.code == "sfax").values(active=True)
        )
        await session.commit()


# ---------- the second number ----------


async def test_the_second_number_is_normalized(api, signup):
    headers, _ = await signup(AMIRA)
    for raw in ("98123456", "+216 98 123 456", "0021698123456", "٩٨١٢٣٤٥٦"):
        made = await add(api, headers, {**WORK, "phone2": raw})
        assert made["phone2"] == "+21698123456", raw
        await api.delete(f"{URL}/{made['id']}", headers=headers)


async def test_a_bad_second_number_is_refused(api, signup):
    headers, _ = await signup(AMIRA)
    for raw in ("12", "not a number", "+216 1234"):
        r = await api.post(URL, json={**WORK, "phone2": raw}, headers=headers)
        assert error(r) == (422, "invalid_phone"), raw


async def test_the_second_number_is_never_the_accounts_own(api, signup):
    headers, _ = await signup(AMIRA)
    for own in (AMIRA, "+216 22 510 101", "0021622510101"):
        r = await api.post(URL, json={**WORK, "phone2": own}, headers=headers)
        assert error(r) == (422, "own_phone"), own
    made = await add(api, headers, WORK)
    r = await api.patch(f"{URL}/{made['id']}", json={"phone2": AMIRA}, headers=headers)
    assert error(r) == (422, "own_phone")
    assert (await listing(api, headers))["items"][0]["phone2"] is None
    # another account's number is fine (a relative's number)
    r = await api.patch(f"{URL}/{made['id']}", json={"phone2": OTHER}, headers=headers)
    assert r.status_code == 200 and r.json()["phone2"] == "+21623510102"


# ---------- encrypted at rest ----------


async def test_the_details_are_encrypted_at_rest(api, signup, session):
    headers, uid = await signup(AMIRA)
    made = await add(api, headers)
    [row] = await rows(session, uid)
    blob = bytes(row.details_encrypted)
    for secret in (HOME["address"], "Amira", "98123456", "+21698123456"):
        assert secret.encode() not in blob, secret
    data = json.loads(get_crypto().decrypt(blob, aad=ADDRESS_AAD))
    assert data == {
        "address": HOME["address"],
        "recipient": "Amira B.",
        "phone2": "+21698123456",
    }
    # only the governorate, the city, the label and the note stay readable (the fee needs them)
    assert (row.governorate_code, row.city, row.label, row.note) == (
        "sfax",
        "Sfax Ville",
        "Maison",
        "Sonner deux fois",
    )
    assert made["id"] == str(row.id)
    # another purpose, another aad: it cannot be read as an order's delivery
    with pytest.raises(InvalidTag):
        get_crypto().decrypt(blob, aad="order_delivery")


def test_details_round_trip():
    crypto = get_crypto()
    blob = encrypt_details(crypto, address="Rue du Lac, Tunis", recipient="Sana", phone2=None)
    assert decrypt_details(crypto, blob) == {
        "address": "Rue du Lac, Tunis",
        "recipient": "Sana",
        "phone2": None,
    }
    # a fresh nonce each time: the same details never give the same bytes
    assert blob != encrypt_details(
        crypto, address="Rue du Lac, Tunis", recipient="Sana", phone2=None
    )


async def test_nobody_else_reads_an_address(api, signup):
    amira, _ = await signup(AMIRA)
    other, _ = await signup(OTHER)
    made = await add(api, amira)
    assert (await listing(api, other))["items"] == []
    for call in (
        api.patch(f"{URL}/{made['id']}", json={"label": "Mienne"}, headers=other),
        api.delete(f"{URL}/{made['id']}", headers=other),
        api.post(f"{URL}/{made['id']}/default", headers=other),
    ):
        assert error(await call) == (404, "address_not_found")
    assert (await listing(api, amira))["items"][0]["label"] == "Maison"


# ---------- the limit ----------


async def test_at_most_five_addresses(api, signup):
    headers, _ = await signup(AMIRA)
    made = [await add(api, headers, {**WORK, "label": f"A{i}"}) for i in range(5)]
    r = await api.post(URL, json=WORK, headers=headers)
    assert error(r) == (409, "addresses_full")
    assert len((await listing(api, headers))["items"]) == 5
    # a deleted address frees a place
    await api.delete(f"{URL}/{made[4]['id']}", headers=headers)
    assert (await api.post(URL, json=WORK, headers=headers)).status_code == 201


async def test_the_limit_is_a_setting(api, signup, session):
    headers, _ = await signup(AMIRA)
    session.add(Setting(key="addresses_max", value=2))
    await session.commit()
    await add(api, headers)
    await add(api, headers, WORK)
    assert error(await api.post(URL, json=WORK, headers=headers)) == (409, "addresses_full")


async def test_the_limit_is_five_by_default(session):
    from app.services.settings import DEFAULTS, get_setting

    assert DEFAULTS["addresses_max"] == 5
    assert await get_setting(session, "addresses_max") == 5


# ---------- one default ----------


async def defaults(session, uid) -> list[str]:
    return [r.label for r in await rows(session, uid) if r.is_default and r.removed_at is None]


async def test_the_default_moves_and_there_is_always_exactly_one(api, signup, session):
    headers, uid = await signup(AMIRA)
    home = await add(api, headers)
    work = await add(api, headers, WORK)
    r = await api.post(f"{URL}/{work['id']}/default", headers=headers)
    assert r.status_code == 200 and r.json()["is_default"] is True and r.json()["id"] == work["id"]
    assert await defaults(session, uid) == ["Travail"]
    items = (await listing(api, headers))["items"]
    assert [(i["label"], i["is_default"]) for i in items] == [("Travail", True), ("Maison", False)]
    # twice is fine
    assert (await api.post(f"{URL}/{work['id']}/default", headers=headers)).status_code == 200
    assert await defaults(session, uid) == ["Travail"]
    await api.post(f"{URL}/{home['id']}/default", headers=headers)
    assert await defaults(session, uid) == ["Maison"]


async def test_deleting_the_default_promotes_the_oldest_left(api, signup, session):
    headers, uid = await signup(AMIRA)
    home = await add(api, headers)
    work = await add(api, headers, WORK)
    third = await add(api, headers, {**WORK, "label": "Chez maman"})
    assert (await api.delete(f"{URL}/{home['id']}", headers=headers)).status_code == 204
    assert await defaults(session, uid) == ["Travail"]  # the oldest left
    # deleting a non-default one leaves the default alone
    await api.delete(f"{URL}/{third['id']}", headers=headers)
    assert await defaults(session, uid) == ["Travail"]
    # the last one: nothing left, then the next one is the default again
    await api.delete(f"{URL}/{work['id']}", headers=headers)
    assert (await listing(api, headers))["items"] == []
    again = await add(api, headers)
    assert again["is_default"] is True


async def test_delete_is_soft_and_final(api, signup, session):
    headers, uid = await signup(AMIRA)
    made = await add(api, headers)
    assert (await api.delete(f"{URL}/{made['id']}", headers=headers)).status_code == 204
    [row] = await rows(session, uid)  # kept, out of sight
    assert row.removed_at is not None and row.is_default is False
    assert (await listing(api, headers))["items"] == []
    assert error(await api.delete(f"{URL}/{made['id']}", headers=headers)) == (
        404,
        "address_not_found",
    )
    assert error(await api.patch(f"{URL}/{made['id']}", json={"label": "x"}, headers=headers)) == (
        404,
        "address_not_found",
    )
    assert error(await api.post(f"{URL}/{made['id']}/default", headers=headers)) == (
        404,
        "address_not_found",
    )


async def test_an_unknown_id_is_a_404(api, signup):
    headers, _ = await signup(AMIRA)
    assert error(await api.delete(f"{URL}/{uuid.uuid4()}", headers=headers)) == (
        404,
        "address_not_found",
    )
    assert (await api.delete(f"{URL}/not-an-id", headers=headers)).status_code == 422


# ---------- changing an address ----------


async def test_patch_changes_only_what_is_sent(api, signup, session):
    headers, uid = await signup(AMIRA)
    made = await add(api, headers)
    r = await api.patch(
        f"{URL}/{made['id']}",
        json={"address": "5 avenue de la Liberté", "governorate_code": "tunis"},
        headers=headers,
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["address"] == "5 avenue de la Liberté" and body["governorate"]["code"] == "tunis"
    # the rest stayed
    assert (body["label"], body["recipient"], body["phone2"], body["note"], body["city"]) == (
        "Maison",
        "Amira B.",
        "+21698123456",
        "Sonner deux fois",
        "Sfax Ville",
    )
    assert body["is_default"] is True and body["id"] == made["id"]
    # the new details are encrypted again, together
    [row] = await rows(session, uid)
    data = decrypt_details(get_crypto(), row.details_encrypted)
    assert data["address"] == "5 avenue de la Liberté" and data["recipient"] == "Amira B."
    assert "Liberté".encode() not in bytes(row.details_encrypted)


async def test_patch_clears_the_optional_fields(api, signup):
    headers, _ = await signup(AMIRA)
    made = await add(api, headers)
    r = await api.patch(
        f"{URL}/{made['id']}",
        json={"label": None, "city": "", "phone2": None, "note": "  "},
        headers=headers,
    )
    body = r.json()
    assert (body["label"], body["city"], body["phone2"], body["note"]) == (None, None, None, None)
    assert (body["address"], body["recipient"]) == (HOME["address"], "Amira B.")


async def test_patch_refuses_what_cannot_be_empty(api, signup):
    headers, _ = await signup(AMIRA)
    made = await add(api, headers)
    for field in ("address", "recipient", "governorate_code"):
        r = await api.patch(f"{URL}/{made['id']}", json={field: None}, headers=headers)
        assert error(r) == (422, "address_required"), field
    r = await api.patch(f"{URL}/{made['id']}", json={"address": "abc"}, headers=headers)
    assert error(r) == (422, "invalid_input")
    r = await api.patch(
        f"{URL}/{made['id']}", json={"governorate_code": "atlantis"}, headers=headers
    )
    assert error(r) == (422, "invalid_governorate")
    r = await api.patch(f"{URL}/{made['id']}", json={"phone2": "12"}, headers=headers)
    assert error(r) == (422, "invalid_phone")
    assert (await listing(api, headers))["items"][0]["address"] == HOME["address"]


async def test_patch_does_not_move_the_default(api, signup):
    headers, _ = await signup(AMIRA)
    await add(api, headers)
    work = await add(api, headers, WORK)
    r = await api.patch(
        f"{URL}/{work['id']}", json={"is_default": True, "label": "Bureau"}, headers=headers
    )
    assert (
        r.status_code == 200 and r.json()["is_default"] is False and r.json()["label"] == "Bureau"
    )


# ---------- the default word for the delivery person ----------


async def test_the_default_note(api, signup, session):
    headers, uid = await signup(AMIRA)
    r = await api.put(NOTE_URL, json={"note": "  Appelez avant de monter  "}, headers=headers)
    assert r.status_code == 200 and r.json() == {"note": "Appelez avant de monter"}
    assert (await listing(api, headers))["default_note"] == "Appelez avant de monter"
    user = await session.get_one(User, uuid.UUID(uid))
    assert user.preferences["delivery"] == {"note": "Appelez avant de monter"}
    # it is its own thing: addresses keep their own note
    made = await add(api, headers)
    assert made["note"] == "Sonner deux fois"
    # empty or null removes it
    assert (await api.put(NOTE_URL, json={"note": ""}, headers=headers)).json() == {"note": None}
    assert (await listing(api, headers))["default_note"] is None
    assert "delivery" not in user.preferences
    await api.put(NOTE_URL, json={"note": "Laisser chez le voisin"}, headers=headers)
    assert (await api.put(NOTE_URL, json={"note": None}, headers=headers)).json() == {"note": None}


async def test_the_default_note_is_checked_and_keeps_other_preferences(api, signup, session):
    headers, uid = await signup(AMIRA)
    await api.put(
        "/api/v1/me/notification-settings",
        json={"groups": {"orders": {"app": False}}},
        headers=headers,
    )
    assert (await api.put(NOTE_URL, json={"note": "x" * 201}, headers=headers)).status_code == 422
    assert (
        await api.put(NOTE_URL, json={}, headers=headers)
    ).status_code == 422  # the key is required
    await api.put(NOTE_URL, json={"note": "Sonner"}, headers=headers)
    user = await session.get_one(User, uuid.UUID(uid))
    assert user.preferences["notifications"]["groups"] == {"orders": {"app": False}}
    assert user.preferences["delivery"] == {"note": "Sonner"}


async def test_the_default_note_is_hers_alone(api, signup):
    amira, _ = await signup(AMIRA)
    other, _ = await signup(OTHER)
    await api.put(NOTE_URL, json={"note": "Sonner"}, headers=amira)
    assert (await listing(api, other))["default_note"] is None


# ---------- the service, directly ----------


async def test_the_service_lists_creates_changes_and_removes(session, signup):
    from app.api.v1.preferences_schemas import SavedAddressIn, SavedAddressPatchIn

    _, uid = await signup(AMIRA)
    user = await session.get_one(User, uuid.UUID(uid))
    svc = AddressService(session, get_crypto())
    assert (await svc.listing(user)).items == []
    home = await svc.create(user, SavedAddressIn(**HOME))
    work = await svc.create(user, SavedAddressIn(**WORK))
    assert (home.is_default, work.is_default) == (True, False)
    changed = await svc.update(user, work.id, SavedAddressPatchIn(label="Bureau"))
    assert changed.label == "Bureau"
    made_default = await svc.make_default(user, work.id)
    assert made_default.is_default is True
    assert [i.label for i in (await svc.listing(user)).items] == ["Bureau", "Maison"]
    await svc.remove(user, work.id)
    [left] = (await svc.listing(user)).items
    assert (left.label, left.is_default) == ("Maison", True)
    assert svc.default_note(user) is None
    assert await svc.set_default_note(user, " Sonner ") == "Sonner"
    assert svc.default_note(user) == "Sonner"
    assert await svc.set_default_note(user, None) is None
    assert svc.default_note(user) is None


# ---------- the OpenAPI contract ----------


def test_the_address_routes_are_documented():
    from fastapi.routing import APIRoute

    from app.api.v1 import preferences
    from app.main import app

    who = re.compile(r"^(Public|Signed-in|Admin only|Moderator or admin|The author|The uploader)")
    spec = app.openapi()
    routes = [
        r
        for r in preferences.router.routes
        if isinstance(r, APIRoute) and ("address" in r.path or "delivery-note" in r.path)
    ]
    assert len(routes) == 6
    for route in routes:
        method = next(iter(route.methods)).lower()
        assert spec["paths"][route.path][method]["tags"] == (["saved addresses"]), route.name
        assert route.summary and route.summary != route.name.replace("_", " ").title()
        assert who.match(route.description or ""), route.name
        if route.status_code != 204:
            assert route.response_model is not None
    errors = " ".join(r.description for r in routes)
    for code in ("addresses_full", "own_phone", "address_not_found", "invalid_governorate"):
        assert code in errors
