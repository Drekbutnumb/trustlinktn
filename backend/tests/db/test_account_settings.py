"""The settings page's account section (ACC-3): what she reads, and the changes that need no code
(full name, language, nickname once every `nickname_change_days`).

Hard rules under test: her full name, e-mail and phone are private (her own settings only); the
nickname follows the sign-up's rules and changes once in a while; nothing secret is ever in a
response; the whole change is checked before any part of it is written."""

import re
from datetime import UTC, datetime, timedelta

from fastapi.routing import APIRoute
from sqlalchemy import update

from app.core.crypto import get_crypto
from app.models.system import Setting
from app.models.users import User
from app.services.signup import decrypt_full_name
from tests.db.account_world import (
    API,
    PHONE,
    SECOND_PHONE,
    code,
    make_account,
    settings_of,
)

SETTINGS_KEYS = {
    "nickname",
    "nickname_change_after",
    "full_name",
    "email",
    "email_verified",
    "phone",
    "password_set",
    "password_changed_at",
    "language",
    "created_at",
    "protection",
}


async def patch(api, headers, **body):
    return await api.patch(f"{API}/settings", json=body, headers=headers)


async def user_of(session, acct) -> User:
    return await session.get_one(User, acct.user_id, populate_existing=True)


# ---------- reading ----------


async def test_the_settings_are_her_own_account_in_full(api, sms):
    a = await make_account(api, sms)
    s = await settings_of(api, a.headers)
    assert set(s) == SETTINGS_KEYS
    assert s["nickname"] == a.nickname
    assert s["nickname_change_after"] is None  # never changed: now
    assert s["full_name"] == "Test Member"
    assert s["email"] == a.email  # her own, decrypted
    assert s["email_verified"] is False
    assert s["phone"] == PHONE  # her own number, E.164
    assert s["password_set"] is True and s["password_changed_at"]
    assert s["language"] == "fr"
    assert s["created_at"]


async def test_protection_counts_four_facts_of_her_own_account(api, sms, session):
    a = await make_account(api, sms)
    start = (await settings_of(api, a.headers))["protection"]
    assert start == {"phone": True, "email": False, "password": True, "alert": True, "score": 3}

    await session.execute(
        update(User).where(User.id == a.user_id).values(email_verified_at=datetime.now(UTC))
    )
    await session.commit()
    assert (await settings_of(api, a.headers))["protection"]["score"] == 4

    r = await api.put(f"{API}/security", json={"alert_new_sign_in": False}, headers=a.headers)
    assert r.status_code == 200
    protection = (await settings_of(api, a.headers))["protection"]
    assert protection == {
        "phone": True,
        "email": True,
        "password": True,
        "alert": False,
        "score": 3,
    }

    await session.execute(update(User).where(User.id == a.user_id).values(password_hash=None))
    await session.commit()
    assert (await settings_of(api, a.headers))["protection"]["score"] == 2


async def test_it_needs_a_signed_in_account(api):
    assert (await api.get(f"{API}/settings")).status_code == 401
    assert (await api.patch(f"{API}/settings", json={"language": "ar"})).status_code == 401


async def test_a_suspended_account_reads_its_settings_but_changes_nothing(api, sms, session):
    a = await make_account(api, sms)
    await session.execute(update(User).where(User.id == a.user_id).values(status="suspended"))
    await session.commit()
    assert (await api.get(f"{API}/settings", headers=a.headers)).status_code == 200
    r = await patch(api, a.headers, language="ar")
    assert r.status_code == 403 and code(r) == "account_inactive"


async def test_the_other_accounts_never_see_her_private_fields(api, sms):
    a = await make_account(api, sms)
    b = await make_account(api, sms, SECOND_PHONE)
    mine = await settings_of(api, b.headers)
    assert mine["email"] == b.email and mine["phone"] == SECOND_PHONE
    assert mine["full_name"] == "Test Member"
    me = await api.get(f"{API}", headers=b.headers)  # the older /me keeps the phone masked
    assert me.json()["phone"] != SECOND_PHONE
    # the settings of one account never carry the other one's data
    text = (await api.get(f"{API}/settings", headers=b.headers)).text
    assert a.email not in text and PHONE not in text


# ---------- full name, language ----------


async def test_the_full_name_is_cleaned_and_kept_encrypted(api, sms, session):
    a = await make_account(api, sms)
    r = await patch(api, a.headers, full_name="  Amira   Ben  Salah ")
    assert r.status_code == 200, r.text
    assert r.json()["full_name"] == "Amira Ben Salah"
    user = await user_of(session, a)
    assert b"Amira" not in user.full_name_encrypted  # AES-GCM at rest, never in clear
    assert decrypt_full_name(get_crypto(), user) == "Amira Ben Salah"


async def test_a_full_name_too_short_or_too_long_is_refused(api, sms):
    a = await make_account(api, sms)
    for bad in ("x", " " * 5 + "y", "z" * 90):
        r = await patch(api, a.headers, full_name=bad)
        assert r.status_code == 422 and code(r) == "full_name_invalid", bad
    assert (await settings_of(api, a.headers))["full_name"] == "Test Member"


async def test_the_language_changes_and_an_unknown_one_is_refused(api, sms):
    a = await make_account(api, sms)
    r = await patch(api, a.headers, language="ar")
    assert r.status_code == 200 and r.json()["language"] == "ar"
    r = await patch(api, a.headers, language="de")
    assert r.status_code == 422 and code(r) == "invalid_input"
    assert (await settings_of(api, a.headers))["language"] == "ar"


async def test_a_change_sends_only_what_changes(api, sms):
    a = await make_account(api, sms)
    r = await patch(api, a.headers)  # nothing: unchanged
    assert r.status_code == 200 and r.json()["full_name"] == "Test Member"
    r = await patch(api, a.headers, language=None, nickname=None, full_name=None)
    assert r.status_code == 200
    assert r.json()["language"] == "fr" and r.json()["nickname"] == a.nickname


# ---------- nickname ----------


async def test_a_nickname_changes_in_lowercase_and_starts_the_wait(api, sms, session):
    a = await make_account(api, sms)
    before = datetime.now(UTC)
    r = await patch(api, a.headers, nickname="  Amira.B ")
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["nickname"] == "amira.b"
    wait = datetime.fromisoformat(out["nickname_change_after"])
    assert before + timedelta(days=29, hours=23) < wait < before + timedelta(days=30, hours=1)
    user = await user_of(session, a)
    assert user.nickname == "amira.b" and user.nickname_changed_at is not None
    assert user.display_name == "amira.b"  # the older readers' mirror follows


async def test_a_second_change_too_soon_says_when(api, sms, session):
    a = await make_account(api, sms)
    assert (await patch(api, a.headers, nickname="first.name")).status_code == 200
    r = await patch(api, a.headers, nickname="second.name")
    assert r.status_code == 409 and code(r) == "nickname_too_soon"
    next_at = datetime.fromisoformat(r.json()["error"]["next_at"])
    assert timedelta(days=29) < next_at - datetime.now(UTC) < timedelta(days=31)
    assert (await settings_of(api, a.headers))["nickname"] == "first.name"  # unchanged

    await session.execute(
        update(User)
        .where(User.id == a.user_id)
        .values(nickname_changed_at=datetime.now(UTC) - timedelta(days=31))
    )
    await session.commit()
    r = await patch(api, a.headers, nickname="second.name")
    assert r.status_code == 200 and r.json()["nickname"] == "second.name"


async def test_the_wait_is_a_setting(api, sms, session):
    a = await make_account(api, sms)
    session.add(Setting(key="nickname_change_days", value=2))
    await session.commit()
    assert (await patch(api, a.headers, nickname="first.name")).status_code == 200
    r = await patch(api, a.headers, nickname="second.name")
    assert r.status_code == 409
    assert (
        timedelta(days=1)
        < datetime.fromisoformat(r.json()["error"]["next_at"]) - datetime.now(UTC)
        < timedelta(days=3)
    )
    await session.execute(
        update(User)
        .where(User.id == a.user_id)
        .values(nickname_changed_at=datetime.now(UTC) - timedelta(days=3))
    )
    await session.commit()
    assert (await patch(api, a.headers, nickname="second.name")).status_code == 200


async def test_the_same_nickname_again_is_not_a_change(api, sms):
    a = await make_account(api, sms)
    assert (await patch(api, a.headers, nickname="first.name")).status_code == 200
    r = await patch(api, a.headers, nickname="FIRST.name")  # in the wait, but nothing changes
    assert r.status_code == 200
    assert r.json()["nickname"] == "first.name"


async def test_a_nickname_someone_has_is_refused_and_costs_nothing(api, sms, session):
    a = await make_account(api, sms)
    b = await make_account(api, sms, SECOND_PHONE)
    r = await patch(api, a.headers, nickname=b.nickname.upper())
    assert r.status_code == 409 and code(r) == "nickname_taken"
    user = await user_of(session, a)
    assert user.nickname == a.nickname and user.nickname_changed_at is None
    assert (await settings_of(api, a.headers))["nickname_change_after"] is None


async def test_the_signup_rules_hold_for_a_new_nickname(api, sms):
    a = await make_account(api, sms)
    cases = {
        "ab": "nickname_invalid",
        "has space": "nickname_invalid",
        "x" * 21: "nickname_invalid",
        "scammer.tn": "nickname_not_allowed",  # a label word
        "22123456": "nickname_not_allowed",  # a phone number
        "admin.tn": "nickname_reserved",
    }
    for nickname, expected in cases.items():
        r = await patch(api, a.headers, nickname=nickname)
        assert r.status_code == 422, (nickname, r.text)
        assert code(r) == expected, nickname
    assert (await settings_of(api, a.headers))["nickname"] == a.nickname


async def test_one_refused_part_writes_nothing_of_the_others(api, sms, session):
    a = await make_account(api, sms)
    r = await patch(api, a.headers, full_name="Someone Else", language="en", nickname="admin.tn")
    assert r.status_code == 422
    user = await user_of(session, a)
    assert decrypt_full_name(get_crypto(), user) == "Test Member"
    assert user.language == "fr"


async def test_an_account_without_a_nickname_picks_its_first_one_at_once(api, sms, session):
    """Accounts made before the sign-up form have none: the wait starts with the first pick."""
    a = await make_account(api, sms)
    await session.execute(
        update(User).where(User.id == a.user_id).values(nickname=None, display_name=None)
    )
    await session.commit()
    s = await settings_of(api, a.headers)
    assert s["nickname"] is None and s["nickname_change_after"] is None
    r = await patch(api, a.headers, nickname="my.first")
    assert r.status_code == 200 and r.json()["nickname"] == "my.first"
    user = await user_of(session, a)
    assert user.display_name is None  # a display name she never had is not invented


async def test_a_custom_display_name_is_not_overwritten_by_a_new_nickname(api, sms, session):
    a = await make_account(api, sms)
    await session.execute(update(User).where(User.id == a.user_id).values(display_name="Amira B."))
    await session.commit()
    assert (await patch(api, a.headers, nickname="new.name")).status_code == 200
    assert (await user_of(session, a)).display_name == "Amira B."


# ---------- nothing secret ----------


async def test_no_secret_is_in_any_response(api, sms, session):
    a = await make_account(api, sms)
    user = await user_of(session, a)
    secrets = [
        user.password_hash,
        "argon2",
        a.body["access_token"],
        a.body.get("refresh_token") or "refresh-token-not-in-body",
    ]
    texts = [
        (await api.get(f"{API}/settings", headers=a.headers)).text,
        (await patch(api, a.headers, language="en")).text,
        (await api.get(f"{API}/sessions", headers=a.headers)).text,
        (
            await api.put(f"{API}/security", json={"alert_new_sign_in": True}, headers=a.headers)
        ).text,
    ]
    for text in texts:
        for secret in secrets:
            assert secret not in text
        for word in ("hash", "password_hash", "ip_hash", "device_key", "token"):
            assert word not in text, word
        assert not re.search(r"\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b", text)  # no address


# ---------- the API's contract ----------


def _routes() -> list[APIRoute]:
    from app.api.v1 import account

    return [r for r in account.router.routes if isinstance(r, APIRoute)]


def test_openapi_names_summaries_and_errors():
    from app.main import app

    spec = app.openapi()
    routes = _routes()
    assert len(routes) == 11
    ops = {}
    for route in routes:
        method = next(iter(route.methods)).lower()
        op = spec["paths"][route.path][method]
        ops[op["operationId"]] = op
        auto = route.name.replace("_", " ").title()
        assert route.summary and route.summary != auto, f"{route.name}: explicit summary"
        assert (route.description or "").startswith("Signed-in"), f"{route.name}: who can call it"
        if route.status_code != 204:
            assert route.response_model is not None, f"{route.name}: response_model"
    assert len(ops) == len(routes)  # unique operation ids
    for name in (
        "getAccountSettings",
        "updateAccountSettings",
        "startEmailChange",
        "confirmEmailChange",
        "startPhoneChange",
        "verifyPhoneChange",
        "changeMyPassword",
        "listMySessions",
        "revokeMyOtherSessions",
        "revokeMySession",
        "setMySecurity",
    ):
        assert name in ops, name
    schemas = spec["components"]["schemas"]
    assert not [n for n in schemas if n.startswith("app__")]  # one schema per model name
    assert {"MySettingsOut", "MySessionsOut", "PhoneChangeStartOut"} <= set(schemas)


def test_the_error_codes_are_documented_where_they_can_happen():
    docs = {r.name: r.description or "" for r in _routes()}
    assert "nickname_too_soon" in docs["update_account_settings"]
    assert "email_taken" in docs["start_email_change"]
    assert "email_token_invalid" in docs["confirm_email_change"]
    assert "phone_taken" in docs["start_phone_change"]
    assert "otp_invalid" in docs["verify_phone_change"]
    assert "wrong_password" in docs["change_my_password"]
    assert "current_session" in docs["revoke_my_session"]
