"""The other lookup lists, worded by an admin in /moderation/system > Listes (GET / PATCH
/admin/lists/{list_key}): report reasons, post and reaction kinds, payment methods, platforms,
roles, store states, identifier types, edge reasons, verification kinds. Only the words and the
on/off flag change (roles: the words only), never a code; every change is in the audit log; a
label on a person or a phone number is refused in any word.

Lookup rows outlive a test (only data tables are emptied): every test puts back what it changed.
"""

import pytest
from sqlalchemy import select

from app.models.system import AuditLog
from app.services.lookup_words import ADMIN_LISTS, NAMED_LISTS, WORDED_LISTS
from tests.db.test_admin import with_role

ADMIN, MOD, USER = "22000001", "22000002", "22111111"
BASE = "/api/v1/admin/lists"


@pytest.fixture
async def admin(signup, session):
    return (await with_role(signup, session, ADMIN, "admin"))[0]


@pytest.fixture
async def mod(signup, session):
    return (await with_role(signup, session, MOD, "moderator"))[0]


async def row_of(api, headers, key, code):
    body = (await api.get(f"{BASE}/{key}", headers=headers)).json()
    return next(r for r in body["rows"] if r["code"] == code)


async def audit_rows(session, key, code):
    return list(
        await session.scalars(
            select(AuditLog)
            .where(AuditLog.target_type == key, AuditLog.target_id == code)
            .order_by(AuditLog.created_at)
        )
    )


async def test_every_registered_list_is_readable(api, admin):
    assert set(ADMIN_LISTS) <= set(NAMED_LISTS)
    for key in ADMIN_LISTS:
        r = await api.get(f"{BASE}/{key}", headers=admin)
        assert r.status_code == 200, (key, r.text)
        body = r.json()
        assert body["key"] == key and body["rows"], key
        assert body["descriptions"] is (key in WORDED_LISTS), key
        codes = [row["code"] for row in body["rows"]]
        assert codes == sorted(codes), key
        assert set(body["kept_active"]) <= set(codes), key
        for row in body["rows"]:
            assert all(row["name"].values()), (key, row)
            if body["descriptions"]:
                assert row["descriptions"] and all(row["descriptions"].values()), (key, row)
            else:
                assert row["descriptions"] is None, (key, row)
            if body["switchable"]:
                assert isinstance(row["active"], bool), (key, row)
    roles = (await api.get(f"{BASE}/roles", headers=admin)).json()
    assert roles["switchable"] is False and roles["kept_active"] == []
    assert {r["active"] for r in roles["rows"]} == {None}  # a role has no on/off flag
    payments = (await api.get(f"{BASE}/payment_methods", headers=admin)).json()
    assert payments["switchable"] is True and payments["kept_active"] == ["cod"]
    # The image fingerprint's English description lost its build note (migration 0046).
    image_hash = await row_of(api, admin, "identifier_types", "image_hash")
    assert image_hash["descriptions"]["en"] == "Perceptual image hash"


async def test_only_an_admin(api, signup, mod):
    user, _ = await signup(USER)
    for headers in (user, mod):
        assert (await api.get(f"{BASE}/platforms", headers=headers)).status_code == 403
        r = await api.patch(
            f"{BASE}/platforms/facebook", json={"name": {"fr": "Facebook"}}, headers=headers
        )
        assert r.status_code == 403
    assert (await api.get(f"{BASE}/platforms")).status_code == 401


async def test_unknown_list_or_code(api, admin):
    # The claim lists have their own routes; anything else is not a list.
    for key in ("claim_types", "carriers", "nope"):
        r = await api.get(f"{BASE}/{key}", headers=admin)
        assert r.status_code == 422 and r.json()["error"]["code"] == "invalid_input", key
    r = await api.patch(f"{BASE}/platforms/myspace", json={"active": False}, headers=admin)
    assert r.status_code == 404 and r.json()["error"]["code"] == "not_found"
    r = await api.patch(f"{BASE}/platforms/Bad-Code", json={"active": False}, headers=admin)
    assert r.status_code == 422


async def test_an_admin_words_a_row_and_it_is_logged(api, admin, session):
    before = await row_of(api, admin, "platforms", "facebook")
    try:
        r = await api.patch(
            f"{BASE}/platforms/facebook",
            json={"name": {"fr": "  Facebook (Meta) ", "ar": None}},
            headers=admin,
        )
        assert r.status_code == 200, r.text
        assert r.json() == {
            "code": "facebook",
            "name": {**before["name"], "fr": "Facebook (Meta)"},
            "descriptions": None,
            "active": True,
        }
        # Every page reads the new word from the reference.
        ref = (await api.get("/api/v1/reference")).json()
        assert ref["names"]["platforms"]["facebook"]["fr"] == "Facebook (Meta)"
        logged = await audit_rows(session, "platforms", "facebook")
        assert len(logged) == 1
        assert logged[0].action == "lookup.update"
        assert logged[0].detail == {
            "from": {"name_fr": before["name"]["fr"]},
            "to": {"name_fr": "Facebook (Meta)"},
        }
        # The same words again change nothing: nothing more in the log.
        r = await api.patch(
            f"{BASE}/platforms/facebook", json={"name": {"fr": "Facebook (Meta)"}}, headers=admin
        )
        assert r.status_code == 200
        assert len(await audit_rows(session, "platforms", "facebook")) == 1
        # The audit log reads it by its action.
        rows = (await api.get("/api/v1/admin/audit?action=lookup.", headers=admin)).json()
        assert rows[0]["target_type"] == "platforms" and rows[0]["target_id"] == "facebook"
    finally:
        await api.patch(f"{BASE}/platforms/facebook", json={"name": before["name"]}, headers=admin)
    assert (await row_of(api, admin, "platforms", "facebook")) == before


async def test_descriptions_of_a_worded_list(api, admin, session):
    before = await row_of(api, admin, "store_statuses", "paused")
    try:
        r = await api.patch(
            f"{BASE}/store_statuses/paused",
            json={
                "name": {"en": "On pause"},
                "descriptions": {"fr": "En pause : visible, aucune nouvelle commande.", "en": "x"},
            },
            headers=admin,
        )
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["name"] == {**before["name"], "en": "On pause"}
        assert body["descriptions"] == {
            "fr": "En pause : visible, aucune nouvelle commande.",
            "ar": before["descriptions"]["ar"],
            "en": "x",
        }
        assert body["active"] is None  # store states have no on/off flag
        ref = (await api.get("/api/v1/reference")).json()
        # The English description is the older `description` column.
        assert ref["descriptions"]["store_statuses"]["paused"]["en"] == "x"
        (logged,) = await audit_rows(session, "store_statuses", "paused")
        assert set(logged.detail["to"]) == {"name_en", "description_fr", "description"}
        assert logged.detail["from"]["description"] == before["descriptions"]["en"]
    finally:
        await api.patch(
            f"{BASE}/store_statuses/paused",
            json={"name": before["name"], "descriptions": before["descriptions"]},
            headers=admin,
        )
    assert (await row_of(api, admin, "store_statuses", "paused")) == before


async def test_roles_words_only(api, admin, session):
    before = await row_of(api, admin, "roles", "moderator")
    try:
        r = await api.patch(
            f"{BASE}/roles/moderator",
            json={"name": {"fr": "Modératrice ou modérateur"}},
            headers=admin,
        )
        assert r.status_code == 200 and r.json()["name"]["fr"] == "Modératrice ou modérateur"
        r = await api.patch(f"{BASE}/roles/moderator", json={"active": False}, headers=admin)
        assert r.status_code == 422 and r.json()["error"]["code"] == "invalid_input"
    finally:
        await api.patch(f"{BASE}/roles/moderator", json={"name": before["name"]}, headers=admin)
    assert (await row_of(api, admin, "roles", "moderator")) == before
    # Store states have no flag at all; a named list has no description.
    r = await api.patch(f"{BASE}/store_statuses/open", json={"active": False}, headers=admin)
    assert r.status_code == 422 and r.json()["error"]["code"] == "invalid_input"
    r = await api.patch(
        f"{BASE}/payment_methods/d17", json={"descriptions": {"fr": "Par D17"}}, headers=admin
    )
    assert r.status_code == 422 and r.json()["error"]["code"] == "invalid_input"


async def test_switching_a_row_off_and_on(api, admin, session):
    try:
        r = await api.patch(f"{BASE}/payment_methods/mandat", json={"active": False}, headers=admin)
        assert r.status_code == 200 and r.json()["active"] is False
        ref = (await api.get("/api/v1/reference")).json()
        assert "mandat" not in {m["code"] for m in ref["payment_methods"]}
        assert "mandat" in ref["names"]["payment_methods"]  # an older order still reads it
        (logged,) = await audit_rows(session, "payment_methods", "mandat")
        assert logged.detail == {"from": {"active": True}, "to": {"active": False}}
    finally:
        r = await api.patch(f"{BASE}/payment_methods/mandat", json={"active": True}, headers=admin)
        assert r.json()["active"] is True
    # A code the app relies on stays on.
    for key, code in (
        ("payment_methods", "cod"),
        ("platforms", "trustlinktn"),
        ("identifier_types", "phone"),
        ("content_report_reasons", "other"),
    ):
        r = await api.patch(f"{BASE}/{key}/{code}", json={"active": False}, headers=admin)
        assert r.status_code == 422 and r.json()["error"]["code"] == "kept_active", (key, code)
        assert (await row_of(api, admin, key, code))["active"] is True


@pytest.mark.parametrize(
    ("body", "code", "field"),
    [
        ({"name": {"fr": "   "}}, "invalid_input", None),
        ({"name": {"en": "x" * 81}}, "invalid_input", None),
        ({"name": {"fr": "Arnaque probable"}}, "accusation_not_allowed", "name.fr"),
        ({"name": {"en": "Scammer report"}}, "accusation_not_allowed", "name.en"),
        ({"name": {"fr": "Fraude"}}, "accusation_not_allowed", "name.fr"),
        ({"name": {"ar": "نصاب"}}, "accusation_not_allowed", "name.ar"),
        (
            {"descriptions": {"fr": "Un escroc connu"}},
            "accusation_not_allowed",
            "descriptions.fr",
        ),
        ({"name": {"fr": "Appeler le 98 765 432"}}, "phone_number_not_allowed", "name.fr"),
        (
            {"descriptions": {"en": "Call +216 20 123 456"}},
            "phone_number_not_allowed",
            "descriptions.en",
        ),
        ({"descriptions": {"fr": "y" * 301}}, "invalid_input", None),
    ],
)
async def test_words_are_checked(api, admin, session, body, code, field):
    before = await row_of(api, admin, "edge_reasons", "same_claim")
    r = await api.patch(f"{BASE}/edge_reasons/same_claim", json=body, headers=admin)
    assert r.status_code == 422, r.text
    error = r.json()["error"]
    assert error["code"] == code
    if field:
        assert error["field"] == field and error["spans"]
    assert (await row_of(api, admin, "edge_reasons", "same_claim")) == before
    assert await audit_rows(session, "edge_reasons", "same_claim") == []


async def test_the_claim_lists_refuse_labels_and_numbers_too(api, admin):
    r = await api.patch(
        "/api/v1/admin/claim-outcomes/refunded", json={"name": {"fr": "Escroc"}}, headers=admin
    )
    assert r.status_code == 422 and r.json()["error"]["code"] == "accusation_not_allowed"
    r = await api.put(
        "/api/v1/admin/evidence-kinds/item_photo",
        json={"descriptions": {"fr": "Photo envoyée au 98 765 432"}},
        headers=admin,
    )
    assert r.status_code == 422 and r.json()["error"]["code"] == "phone_number_not_allowed"
    r = await api.put(
        "/api/v1/admin/claim-types/wrong_variant",
        json={"description": "The fraud of a scammer"},
        headers=admin,
    )
    assert r.status_code == 422 and r.json()["error"]["field"] == "descriptions.en"
