"""The account's security (ACC-3 password, ACC-6 devices and the alert on a new sign-in).

Hard rules under test: a password is argon2id and follows the sign-up's strength rules; changing it
needs the current one and signs the other devices out at once (their access AND refresh tokens);
a device is named by browser and system, never by address or token; the alert fires only for a
device never seen on an account that has another one, and only while it is on."""

import hashlib
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update

from app.models.images import Notification
from app.models.system import AuditLog, Setting
from app.models.users import Device, Session, User
from app.services.account.alerts import alert_enabled
from tests.db.account_world import (
    API,
    AUTH,
    CHROME_ANDROID,
    FIREFOX_WINDOWS,
    PHONE,
    SECOND_PHONE,
    code,
    device_key,
    make_account,
    sessions_of,
    settings_of,
    sign_in_again,
)
from tests.signup_flow import SIGNUP_PASSWORD, bearer, sign_in

NEW_PASSWORD = "another-Harbor-lamp-99"
ITEM_KEYS = {"id", "device", "first_seen", "last_used_at", "current"}


async def change_password(api, headers, current, new=NEW_PASSWORD):
    body = {"new": new} if current is None else {"current": current, "new": new}
    return await api.post(f"{API}/password", json=body, headers=headers)


async def status_of(api, body: dict) -> int:
    """What this sign-in's access token gets from an endpoint that needs a signed-in account."""
    return (await api.get(f"{API}/settings", headers=bearer(body))).status_code


async def refresh(api, body: dict):
    return await api.post(f"{AUTH}/refresh", json={"refresh_token": body["refresh_token"]})


async def alerts_of(session, user_id) -> list[Notification]:
    rows = await session.scalars(
        select(Notification)
        .where(Notification.user_id == user_id, Notification.kind == "account.new_sign_in")
        .order_by(Notification.created_at)
    )
    return list(rows)


# ---------- password ----------


async def test_a_new_password_replaces_the_old_one_argon2id(api, sms, session):
    a = await make_account(api, sms)
    before = (await settings_of(api, a.headers))["password_changed_at"]
    r = await change_password(api, a.headers, SIGNUP_PASSWORD)
    assert r.status_code == 200, r.text
    assert r.json() == {"changed": True, "other_sessions_revoked": 0}
    after = (await settings_of(api, a.headers))["password_changed_at"]
    assert datetime.fromisoformat(after) > datetime.fromisoformat(before)

    user = await session.get_one(User, a.user_id, populate_existing=True)
    assert user.password_hash.startswith("$argon2id$")
    assert NEW_PASSWORD not in user.password_hash
    old = await api.post(f"{AUTH}/login", json={"identifier": PHONE, "password": SIGNUP_PASSWORD})
    assert old.status_code == 401
    new = await api.post(f"{AUTH}/login", json={"identifier": PHONE, "password": NEW_PASSWORD})
    assert new.status_code == 200
    rows = list(
        await session.scalars(select(AuditLog).where(AuditLog.action.like("account.pass%")))
    )
    assert len(rows) == 1 and rows[0].actor_id == a.user_id
    assert NEW_PASSWORD not in str(rows[0].detail) and SIGNUP_PASSWORD not in str(rows[0].detail)


async def test_the_current_password_must_be_right(api, sms, session):
    a = await make_account(api, sms)
    for wrong in ("not-the-password-1", "", None):
        r = await change_password(api, a.headers, wrong)
        assert r.status_code == 400 and code(r) == "wrong_password", wrong
    user = await session.get_one(User, a.user_id, populate_existing=True)
    login = await api.post(f"{AUTH}/login", json={"identifier": PHONE, "password": SIGNUP_PASSWORD})
    assert login.status_code == 200 and user.password_hash


async def test_the_new_password_follows_the_signup_rules(api, sms):
    a = await make_account(api, sms)
    cases = {
        "short1": "password_too_short",
        "123456789": "password_too_common",
        a.nickname + "-xyz-2026": "password_contains_personal",
        "my-22300400-pass": "password_contains_personal",  # the phone's digits
        "x" * 129: "password_too_long",
        SIGNUP_PASSWORD: "password_unchanged",
    }
    for new, expected in cases.items():
        r = await change_password(api, a.headers, SIGNUP_PASSWORD, new)
        assert r.status_code == 422, (new, r.text)
        assert code(r) == expected, new
    ok = await api.post(f"{AUTH}/login", json={"identifier": PHONE, "password": SIGNUP_PASSWORD})
    assert ok.status_code == 200  # nothing was written


async def test_the_other_devices_are_signed_out_and_this_one_stays(api, sms):
    a = await make_account(api, sms)
    phone = await sign_in_again(api, a, device="phone")
    tablet = await sign_in_again(api, a, device="tablet")
    r = await change_password(api, a.headers, SIGNUP_PASSWORD)
    assert r.status_code == 200 and r.json()["other_sessions_revoked"] == 2
    assert await status_of(api, a.body) == 200  # this one stays
    for other in (phone, tablet):
        assert await status_of(api, other) == 401  # the access token dies now
        assert (await refresh(api, other)).status_code == 401  # and so does the refresh token
    assert len((await sessions_of(api, a.headers))["items"]) == 1


async def test_an_access_token_from_before_a_refresh_is_signed_out_too(api, sms):
    a = await make_account(api, sms)
    phone = await sign_in_again(api, a, device="phone")
    r = await refresh(api, phone)  # the token rotates: the first access token is from an old row
    assert r.status_code == 200
    rotated = r.json()
    assert await status_of(api, phone) == 200 and await status_of(api, rotated) == 200
    await change_password(api, a.headers, SIGNUP_PASSWORD)
    assert await status_of(api, phone) == 401
    assert await status_of(api, rotated) == 401
    assert (await refresh(api, rotated)).status_code == 401


async def test_an_account_without_a_password_sets_its_first_one(api, sms, session):
    a = await make_account(api, sms)
    await session.execute(update(User).where(User.id == a.user_id).values(password_hash=None))
    await session.commit()
    assert (await settings_of(api, a.headers))["password_set"] is False
    r = await change_password(api, a.headers, None)
    assert r.status_code == 200, r.text
    s = await settings_of(api, a.headers)
    assert s["password_set"] is True and s["protection"]["password"] is True
    login = await api.post(f"{AUTH}/login", json={"identifier": PHONE, "password": NEW_PASSWORD})
    assert login.status_code == 200


async def test_guessing_the_current_password_is_limited(api, sms, session):
    a = await make_account(api, sms)
    session.add(Setting(key="password_change_tries_per_hour", value=3))
    await session.commit()
    for _ in range(3):
        assert (await change_password(api, a.headers, "guess-number-1")).status_code == 400
    r = await change_password(api, a.headers, SIGNUP_PASSWORD)  # even the right one waits
    assert r.status_code == 429 and code(r) == "rate_limited"
    assert r.json()["error"]["retry_after_seconds"] > 0


async def test_a_password_change_needs_a_signed_in_account(api):
    r = await api.post(f"{API}/password", json={"current": "x", "new": NEW_PASSWORD})
    assert r.status_code == 401


# ---------- the devices ----------


async def test_the_list_names_each_device_and_marks_the_one_in_use(api, sms):
    a = await make_account(api, sms)
    phone = await sign_in_again(api, a, device="phone", agent=CHROME_ANDROID)
    out = await sessions_of(api, bearer(phone), agent=CHROME_ANDROID)
    assert set(out) == {"items", "alert_new_sign_in"} and out["alert_new_sign_in"] is True
    items = out["items"]
    assert len(items) == 2
    assert all(set(i) == ITEM_KEYS for i in items)
    assert all(set(i["device"]) == {"platform", "browser", "system"} for i in items)
    here, other = items  # the device making the request comes first
    assert here["current"] is True and other["current"] is False
    assert here["device"] == {"platform": "web", "browser": "Chrome", "system": "Android"}
    assert other["device"] == {"platform": "web", "browser": "Chrome", "system": "Windows"}
    assert here["id"] != other["id"]

    out = await sessions_of(api, a.headers)  # from the laptop
    assert [i["current"] for i in out["items"]] == [True, False]
    assert out["items"][0]["device"]["system"] == "Windows"


async def test_a_device_is_never_named_by_an_address_or_a_token(api, sms):
    a = await make_account(api, sms)
    await sign_in_again(api, a, device="phone")
    text = (await api.get(f"{API}/sessions", headers=a.headers)).text
    for word in ("ip", "hash", "token", "key", "user_agent", "Mozilla", "127.0.0.1"):
        assert word not in text.replace("first_seen", "").replace("last_used_at", ""), word


async def test_the_dates_say_when_the_device_came_and_when_it_was_last_used(api, sms, session):
    a = await make_account(api, sms)
    phone = await sign_in_again(api, a, device="phone")
    long_ago = datetime.now(UTC) - timedelta(days=12)
    key_hash = hashlib.sha256(device_key("phone").encode()).digest()
    device_id = await session.scalar(select(Device.id).where(Device.device_key_hash == key_hash))
    await session.execute(update(Device).where(Device.id == device_id).values(first_seen=long_ago))
    await session.execute(
        update(Session).where(Session.device_id == device_id).values(created_at=long_ago)
    )
    await session.commit()

    def phone_item(items):
        return next(i for i in items if not i["current"])

    item = phone_item((await sessions_of(api, a.headers))["items"])
    assert abs(datetime.fromisoformat(item["first_seen"]) - long_ago) < timedelta(minutes=1)
    assert abs(datetime.fromisoformat(item["last_used_at"]) - long_ago) < timedelta(minutes=1)

    assert (await refresh(api, phone)).status_code == 200  # used again: its token rotates now
    item = phone_item((await sessions_of(api, a.headers))["items"])
    assert abs(datetime.fromisoformat(item["first_seen"]) - long_ago) < timedelta(minutes=1)
    assert datetime.now(UTC) - datetime.fromisoformat(item["last_used_at"]) < timedelta(minutes=1)


async def test_a_sign_in_without_a_device_key_is_named_by_the_request_agent_when_current(api, sms):
    a = await make_account(api, sms)
    nameless = await sign_in_again(api, a, device=None, agent=FIREFOX_WINDOWS)
    out = await sessions_of(api, bearer(nameless), agent=FIREFOX_WINDOWS)
    here = next(i for i in out["items"] if i["current"])
    assert here["device"] == {"platform": "web", "browser": "Firefox", "system": "Windows"}
    # seen from the laptop, the nameless one is a device the account cannot describe
    other = next(i for i in (await sessions_of(api, a.headers))["items"] if not i["current"])
    assert other["device"] == {"platform": "other", "browser": None, "system": None}


async def test_the_sign_in_keeps_one_id_while_its_refresh_token_rotates(api, sms):
    a = await make_account(api, sms)
    phone = await sign_in_again(api, a, device="phone")
    before = (await sessions_of(api, a.headers))["items"]
    phone_id = next(i["id"] for i in before if not i["current"])
    rotated = (await refresh(api, phone)).json()
    after = (await sessions_of(api, bearer(rotated)))["items"]
    assert len(after) == 2  # one sign-in is one row, not one per token
    assert next(i["id"] for i in after if i["current"]) == phone_id
    # the access token from before the refresh still belongs to the same sign-in
    old = (await sessions_of(api, bearer(phone)))["items"]
    assert next(i["id"] for i in old if i["current"]) == phone_id


async def test_signed_out_and_expired_sign_ins_are_not_listed(api, sms, session):
    a = await make_account(api, sms)
    phone = await sign_in_again(api, a, device="phone")
    await sign_in_again(api, a, device="tablet")
    assert len((await sessions_of(api, a.headers))["items"]) == 3
    assert (await api.post(f"{AUTH}/logout", headers=bearer(phone))).status_code == 204
    assert len((await sessions_of(api, a.headers))["items"]) == 2
    key_hash = hashlib.sha256(device_key("tablet").encode()).digest()
    tablet_device = select(Device.id).where(Device.device_key_hash == key_hash)
    await session.execute(
        update(Session)
        .where(Session.device_id.in_(tablet_device))
        .values(expires_at=datetime.now(UTC) - timedelta(minutes=1))
    )
    await session.commit()
    items = (await sessions_of(api, a.headers))["items"]
    assert len(items) == 1 and items[0]["current"] is True  # only the laptop is left


async def test_each_account_lists_only_its_own_devices(api, sms):
    a = await make_account(api, sms)
    b = await make_account(api, sms, SECOND_PHONE)
    await sign_in_again(api, a, device="phone")
    assert len((await sessions_of(api, a.headers))["items"]) == 2
    assert len((await sessions_of(api, b.headers))["items"]) == 1


async def test_one_device_is_signed_out_at_once(api, sms):
    a = await make_account(api, sms)
    phone = await sign_in_again(api, a, device="phone")
    phone_id = next(
        i["id"] for i in (await sessions_of(api, a.headers))["items"] if not i["current"]
    )
    assert await status_of(api, phone) == 200
    r = await api.delete(f"{API}/sessions/{phone_id}", headers=a.headers)
    assert r.status_code == 204 and r.content == b""
    assert await status_of(api, phone) == 401  # the access token stops now
    assert (await refresh(api, phone)).status_code == 401  # and no new one can be made
    items = (await sessions_of(api, a.headers))["items"]
    assert len(items) == 1 and items[0]["current"] is True
    assert await status_of(api, a.body) == 200  # the laptop is untouched


async def test_a_device_whose_token_rotated_is_signed_out_whole(api, sms):
    a = await make_account(api, sms)
    phone = await sign_in_again(api, a, device="phone")
    rotated = (await refresh(api, phone)).json()
    phone_id = next(
        i["id"] for i in (await sessions_of(api, a.headers))["items"] if not i["current"]
    )
    assert (await api.delete(f"{API}/sessions/{phone_id}", headers=a.headers)).status_code == 204
    for body in (phone, rotated):  # the token before the rotation and the one after
        assert await status_of(api, body) == 401
    assert (await refresh(api, rotated)).status_code == 401


async def test_the_device_in_use_cannot_be_signed_out_this_way(api, sms):
    a = await make_account(api, sms)
    here = (await sessions_of(api, a.headers))["items"][0]
    r = await api.delete(f"{API}/sessions/{here['id']}", headers=a.headers)
    assert r.status_code == 409 and code(r) == "current_session"
    assert await status_of(api, a.body) == 200


async def test_an_unknown_foreign_or_ended_device_is_a_404(api, sms):
    a = await make_account(api, sms)
    b = await make_account(api, sms, SECOND_PHONE)
    phone = await sign_in_again(api, a, device="phone")
    foreign = (await sessions_of(api, b.headers))["items"][0]["id"]
    r = await api.delete(f"{API}/sessions/{foreign}", headers=a.headers)
    assert r.status_code == 404 and code(r) == "session_not_found"
    assert await status_of(api, b.body) == 200  # not touched
    r = await api.delete(f"{API}/sessions/{uuid.uuid4()}", headers=a.headers)
    assert r.status_code == 404 and code(r) == "session_not_found"
    r = await api.delete(f"{API}/sessions/not-an-id", headers=a.headers)
    assert r.status_code == 422
    phone_id = next(
        i["id"] for i in (await sessions_of(api, a.headers))["items"] if not i["current"]
    )
    assert (await api.delete(f"{API}/sessions/{phone_id}", headers=a.headers)).status_code == 204
    r = await api.delete(f"{API}/sessions/{phone_id}", headers=a.headers)  # already out
    assert r.status_code == 404 and code(r) == "session_not_found"
    assert await status_of(api, phone) == 401


async def test_every_other_device_is_signed_out_and_this_one_stays(api, sms):
    a = await make_account(api, sms)
    phone = await sign_in_again(api, a, device="phone")
    tablet = await sign_in_again(api, a, device="tablet")
    r = await api.post(f"{API}/sessions/revoke-others", headers=a.headers)
    assert r.status_code == 200 and r.json() == {"revoked": 2}
    assert await status_of(api, a.body) == 200
    for other in (phone, tablet):
        assert await status_of(api, other) == 401
        assert (await refresh(api, other)).status_code == 401
    items = (await sessions_of(api, a.headers))["items"]
    assert len(items) == 1 and items[0]["current"] is True
    r = await api.post(f"{API}/sessions/revoke-others", headers=a.headers)
    assert r.json() == {"revoked": 0}  # nothing left to sign out


async def test_signing_the_others_out_never_touches_another_account(api, sms):
    a = await make_account(api, sms)
    b = await make_account(api, sms, SECOND_PHONE)
    await sign_in_again(api, a, device="phone")
    await api.post(f"{API}/sessions/revoke-others", headers=a.headers)
    assert await status_of(api, b.body) == 200
    assert len((await sessions_of(api, b.headers))["items"]) == 1


async def test_the_devices_need_a_signed_in_account(api):
    assert (await api.get(f"{API}/sessions")).status_code == 401
    assert (await api.post(f"{API}/sessions/revoke-others")).status_code == 401
    assert (
        await api.delete(f"{API}/sessions/{'0' * 8}-0000-0000-0000-{'0' * 12}")
    ).status_code == 401
    assert (await api.put(f"{API}/security", json={"alert_new_sign_in": True})).status_code == 401


async def test_a_suspended_account_can_still_sign_its_devices_out(api, sms, session):
    a = await make_account(api, sms)
    phone = await sign_in_again(api, a, device="phone")
    await session.execute(update(User).where(User.id == a.user_id).values(status="suspended"))
    await session.commit()
    r = await api.post(f"{API}/sessions/revoke-others", headers=a.headers)
    assert r.status_code == 200 and r.json() == {"revoked": 1}
    assert await status_of(api, phone) == 401


# ---------- the alert on a new sign-in ----------


async def test_the_alert_is_on_until_she_turns_it_off(api, sms, session):
    a = await make_account(api, sms)
    user = await session.get_one(User, a.user_id)
    assert await alert_enabled(session, user) is True  # nothing chosen: the default
    r = await api.put(f"{API}/security", json={"alert_new_sign_in": False}, headers=a.headers)
    assert r.status_code == 200 and r.json() == {"alert_new_sign_in": False}
    assert (await sessions_of(api, a.headers))["alert_new_sign_in"] is False
    assert (await settings_of(api, a.headers))["protection"]["alert"] is False
    user = await session.get_one(User, a.user_id, populate_existing=True)
    assert user.preferences["security"] == {"alert_new_sign_in": False}
    r = await api.put(f"{API}/security", json={"alert_new_sign_in": True}, headers=a.headers)
    assert r.json() == {"alert_new_sign_in": True}
    assert (await settings_of(api, a.headers))["protection"]["alert"] is True


async def test_the_choice_keeps_her_other_preferences_and_they_keep_it(api, sms, session):
    a = await make_account(api, sms)
    r = await api.patch(
        f"{API}", json={"preferences": {"personalization": False}}, headers=a.headers
    )
    assert r.status_code == 200
    await api.put(f"{API}/security", json={"alert_new_sign_in": False}, headers=a.headers)
    user = await session.get_one(User, a.user_id, populate_existing=True)
    assert user.preferences["personalization"] is False
    assert user.preferences["security"]["alert_new_sign_in"] is False
    await api.patch(f"{API}", json={"preferences": {"personalization": True}}, headers=a.headers)
    user = await session.get_one(User, a.user_id, populate_existing=True)
    assert user.preferences["security"]["alert_new_sign_in"] is False


async def test_the_default_is_a_setting_until_she_chooses(api, sms, session):
    a = await make_account(api, sms)
    b = await make_account(api, sms, SECOND_PHONE)
    await api.put(f"{API}/security", json={"alert_new_sign_in": True}, headers=b.headers)
    session.add(Setting(key="security_alert_new_sign_in_default", value=False))
    await session.commit()
    assert (await settings_of(api, a.headers))["protection"]["alert"] is False  # the default
    assert (await settings_of(api, b.headers))["protection"]["alert"] is True  # her choice wins


async def test_the_choice_must_be_a_yes_or_a_no(api, sms):
    a = await make_account(api, sms)
    for body in ({}, {"alert_new_sign_in": "maybe"}, {"alert_new_sign_in": None}):
        r = await api.put(f"{API}/security", json=body, headers=a.headers)
        assert r.status_code == 422, body


async def test_a_device_never_seen_tells_her(api, sms, session):
    a = await make_account(api, sms)
    assert await alerts_of(session, a.user_id) == []  # the sign-up's own device: nothing to tell
    await sign_in_again(api, a, device="phone", agent=CHROME_ANDROID)
    rows = await alerts_of(session, a.user_id)
    assert len(rows) == 1
    assert rows[0].payload == {
        "device": {"platform": "web", "browser": "Chrome", "system": "Android"}
    }
    assert rows[0].read_at is None  # in the bell


async def test_it_tells_once_per_device_not_at_every_sign_in(api, sms, session):
    a = await make_account(api, sms)
    await sign_in_again(api, a, device="phone")
    await sign_in_again(api, a, device="phone")  # the same device again
    await sign_in_again(api, a, device="laptop")  # the device she signed up on
    assert len(await alerts_of(session, a.user_id)) == 1
    await sign_in_again(api, a, device="tablet", agent=FIREFOX_WINDOWS)
    rows = await alerts_of(session, a.user_id)
    assert len(rows) == 2
    assert rows[1].payload["device"] == {
        "platform": "web",
        "browser": "Firefox",
        "system": "Windows",
    }


async def test_a_sign_in_that_cannot_be_recognised_does_not_alert(api, sms, session):
    a = await make_account(api, sms)
    await sign_in_again(api, a, device=None)  # no device key: nothing to recognise it by
    assert await alerts_of(session, a.user_id) == []


async def test_it_stays_quiet_while_it_is_off(api, sms, session):
    a = await make_account(api, sms)
    await api.put(f"{API}/security", json={"alert_new_sign_in": False}, headers=a.headers)
    await sign_in_again(api, a, device="phone")
    assert await alerts_of(session, a.user_id) == []
    await api.put(f"{API}/security", json={"alert_new_sign_in": True}, headers=a.headers)
    await sign_in_again(api, a, device="tablet")
    assert len(await alerts_of(session, a.user_id)) == 1  # on again: told for the next one


async def test_an_account_whose_first_device_is_new_is_not_alerted(api, sms, session):
    """A device key is per account: the same key on a second account is that account's first."""
    a = await make_account(api, sms)
    b = await make_account(api, sms, SECOND_PHONE)  # the same `laptop` key as a
    assert await alerts_of(session, a.user_id) == [] and await alerts_of(session, b.user_id) == []


async def test_the_sms_sign_in_alerts_too(api, sms, session):
    a = await make_account(api, sms)
    await sign_in(
        api,
        sms,
        PHONE,
        headers={"user-agent": CHROME_ANDROID},
        device_key=device_key("phone"),
    )
    rows = await alerts_of(session, a.user_id)
    assert len(rows) == 1 and rows[0].payload["device"]["system"] == "Android"


async def test_the_alert_belongs_to_the_account_that_was_signed_in_to(api, sms, session):
    a = await make_account(api, sms)
    b = await make_account(api, sms, SECOND_PHONE)
    await sign_in_again(api, a, device="phone")
    assert len(await alerts_of(session, a.user_id)) == 1
    assert await alerts_of(session, b.user_id) == []


async def test_the_alert_carries_no_address_or_time_zone_or_token(api, sms, session):
    a = await make_account(api, sms)
    await sign_in_again(api, a, device="phone")
    (row,) = await alerts_of(session, a.user_id)
    assert set(row.payload) == {"device"} and set(row.payload["device"]) == {
        "platform",
        "browser",
        "system",
    }
    assert "127.0.0.1" not in str(row.payload)
