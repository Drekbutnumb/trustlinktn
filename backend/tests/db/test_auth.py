from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select, update

from app.api.deps import get_current_user, get_current_user_allow_suspended
from app.core.config import get_settings
from app.core.crypto import get_crypto
from app.models.system import Setting
from app.models.users import Session, User
from app.services.auth import ForbiddenError, decode_access_token
from app.services.identity.service import IdentityService
from tests.signup_flow import sign_in, signup_form_for, signup_token

PHONE = "22 123 456"
DEVICE = "device-key-0123456789abcdef"


async def new_account(api, sms, phone=PHONE, **headers):
    """Sign-up form (signed in right away, like a sign-in). Returns the response."""
    token = await signup_token(api, sms, phone)
    r = await api.post(
        "/api/v1/auth/signup",
        json={"signup_token": token, **signup_form_for(phone, device_key=DEVICE)},
        headers=headers,
    )
    assert r.status_code == 201, r.text
    return r


def bearer(token):
    return {"Authorization": f"Bearer {token}"}


async def test_signup_then_me(api, sms):
    r = await new_account(api, sms)
    body = r.json()
    assert body["is_new"] is True and body["role"] == "user"
    assert sms.sent[-1][0] == "+21622123456"

    me = await api.get("/api/v1/me", headers=bearer(body["access_token"]))
    assert me.status_code == 200
    assert me.json()["phone"] == "+216 •••••456"
    assert "22123456" not in me.text


async def test_sms_sign_in_never_creates_accounts(api, sms, session):
    """Unknown number: the code works, then `404 no_account` (never before the code)."""
    r = await api.post("/api/v1/auth/otp/request", json={"phone": PHONE})
    assert r.status_code == 202
    code = sms.last_code()
    r = await api.post("/api/v1/auth/otp/verify", json={"phone": PHONE, "code": code})
    assert r.status_code == 404 and r.json()["error"]["code"] == "no_account"
    assert await session.scalar(select(func.count()).select_from(User)) == 0
    # The code was used up: replaying it is just a wrong code.
    r = await api.post("/api/v1/auth/otp/verify", json={"phone": PHONE, "code": code})
    assert r.json()["error"]["code"] == "otp_invalid"


async def test_second_login_is_same_user(api, sms):
    first = (await new_account(api, sms)).json()
    second = await sign_in(api, sms, "+21622123456", device_key=DEVICE)
    assert second["is_new"] is False
    assert second["user_id"] == first["user_id"]


async def test_user_phone_is_the_same_node_others_report(api, sms, session):
    reported, _ = await IdentityService(session, get_crypto()).add("phone", "22123456")
    await session.commit()
    body = (await new_account(api, sms)).json()
    user = await session.get(User, body["user_id"])
    assert user.phone_identifier_id == reported.id


async def test_wrong_code_then_lockout(api, sms):
    await api.post("/api/v1/auth/otp/request", json={"phone": PHONE})
    good = sms.last_code()
    bad = "000000" if good != "000000" else "111111"
    for left in (4, 3, 2, 1, 0):
        r = await api.post("/api/v1/auth/otp/verify", json={"phone": PHONE, "code": bad})
        assert r.json()["error"]["code"] == "otp_invalid"
        assert r.json()["error"]["attempts_left"] == left
    r = await api.post("/api/v1/auth/otp/verify", json={"phone": PHONE, "code": good})
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "otp_locked"


async def test_verify_without_request(api):
    r = await api.post("/api/v1/auth/otp/verify", json={"phone": PHONE, "code": "123456"})
    assert r.json()["error"]["code"] == "otp_invalid"


async def test_new_code_invalidates_old(api, sms):
    await api.post("/api/v1/auth/otp/request", json={"phone": PHONE})
    old = sms.last_code()
    await api.post("/api/v1/auth/otp/request", json={"phone": PHONE})
    if old == sms.last_code():
        return  # 1-in-a-million identical codes
    r = await api.post("/api/v1/auth/otp/verify", json={"phone": PHONE, "code": old})
    assert r.status_code == 401


async def test_otp_rate_limited(api):
    for _ in range(3):
        assert (
            await api.post("/api/v1/auth/otp/request", json={"phone": PHONE})
        ).status_code == 202
    r = await api.post("/api/v1/auth/otp/request", json={"phone": PHONE})
    assert r.status_code == 429
    assert r.json()["error"]["code"] == "rate_limited"


async def test_invalid_phone(api):
    r = await api.post("/api/v1/auth/otp/request", json={"phone": "12345678"})
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "invalid_identifier"


async def test_refresh_rotates_and_reuse_kills_family(api, sms, session):
    first = (await new_account(api, sms)).json()
    r = await api.post("/api/v1/auth/refresh", json={"refresh_token": first["refresh_token"]})
    assert r.status_code == 200
    second = r.json()
    assert second["refresh_token"] != first["refresh_token"]

    # Old token replayed after the grace window -> rejected, and the new one dies too.
    await session.execute(
        update(Session)
        .where(Session.revoked_reason == "rotated")
        .values(revoked_at=datetime.now(UTC) - timedelta(minutes=5))
    )
    await session.commit()
    r = await api.post("/api/v1/auth/refresh", json={"refresh_token": first["refresh_token"]})
    assert r.status_code == 401
    r = await api.post("/api/v1/auth/refresh", json={"refresh_token": second["refresh_token"]})
    assert r.status_code == 401
    me = await api.get("/api/v1/me", headers=bearer(second["access_token"]))
    assert me.status_code == 401


async def test_logout_revokes_access_token(api, sms):
    body = (await new_account(api, sms)).json()
    r = await api.post("/api/v1/auth/logout", headers=bearer(body["access_token"]))
    assert r.status_code == 204
    me = await api.get("/api/v1/me", headers=bearer(body["access_token"]))
    assert me.status_code == 401


async def test_web_client_gets_cookie_not_body_token(api, sms):
    r = await new_account(api, sms, **{"X-Client-Type": "web"})
    assert r.json()["refresh_token"] is None
    cookie = r.cookies.get("tl_refresh")
    assert cookie
    api.cookies.set("tl_refresh", cookie, path="/api/v1/auth")
    r = await api.post("/api/v1/auth/refresh", headers={"X-Client-Type": "web"})
    assert r.status_code == 200
    assert r.json()["refresh_token"] is None


async def test_suspended_user_signs_in_but_only_keeps_reply_and_appeal_routes(api, sms, session):
    body = (await new_account(api, sms)).json()
    await session.execute(update(User).where(User.id == body["user_id"]).values(status="suspended"))
    await session.commit()
    # Right of reply + appeals: a suspended account still gets a session...
    await api.post("/api/v1/auth/otp/request", json={"phone": PHONE})
    r = await api.post(
        "/api/v1/auth/otp/verify",
        json={"phone": PHONE, "code": sms.last_code(), "device_key": DEVICE},
    )
    assert r.status_code == 200, r.text
    again = await api.post(
        "/api/v1/auth/refresh", json={"refresh_token": r.json()["refresh_token"]}
    )
    assert again.status_code == 200
    # ...but only routes using CurrentUserAllowSuspended accept it.
    claims = decode_access_token(again.json()["access_token"], get_settings())
    with pytest.raises(ForbiddenError):
        await get_current_user(claims, session)
    user = await get_current_user_allow_suspended(claims, session)
    assert str(user.id) == body["user_id"]


async def test_deleted_user_cannot_login(api, sms, session):
    body = (await new_account(api, sms)).json()
    await session.execute(update(User).where(User.id == body["user_id"]).values(status="deleted"))
    await session.commit()
    await api.post("/api/v1/auth/otp/request", json={"phone": PHONE})
    r = await api.post("/api/v1/auth/otp/verify", json={"phone": PHONE, "code": sms.last_code()})
    # ACC-7: a deleted account answers 401 account_deleted (it was 403 account_inactive before)
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "account_deleted"
    me = await api.get("/api/v1/me", headers=bearer(body["access_token"]))
    assert me.status_code == 403


async def test_me_requires_valid_token(api, sms):
    assert (await api.get("/api/v1/me")).status_code == 401
    body = (await new_account(api, sms)).json()
    tampered = body["access_token"][:-4] + "abcd"
    assert (await api.get("/api/v1/me", headers=bearer(tampered))).status_code == 401


async def test_update_me(api, sms):
    body = (await new_account(api, sms)).json()
    r = await api.patch(
        "/api/v1/me",
        json={"language": "fr", "display_name": "Sami"},
        headers=bearer(body["access_token"]),
    )
    assert r.json()["language"] == "fr" and r.json()["display_name"] == "Sami"


async def test_lost_rotation_is_recovered_within_grace(api, sms):
    """A reload aborted the refresh response, so the browser still sends the old cookie while
    the rotated token was never used: the old token gets a fresh session, nobody is signed out."""
    first = (await new_account(api, sms)).json()
    r = await api.post("/api/v1/auth/refresh", json={"refresh_token": first["refresh_token"]})
    assert r.status_code == 200
    lost = r.json()
    r = await api.post("/api/v1/auth/refresh", json={"refresh_token": first["refresh_token"]})
    assert r.status_code == 200
    fresh = r.json()
    assert fresh["refresh_token"] not in (lost["refresh_token"], first["refresh_token"])
    # The lost refresh token is retired; its access token just expires (still usable now).
    r = await api.post("/api/v1/auth/refresh", json={"refresh_token": lost["refresh_token"]})
    assert r.status_code == 401
    assert (await api.get("/api/v1/me", headers=bearer(lost["access_token"]))).status_code == 200
    r = await api.post("/api/v1/auth/refresh", json={"refresh_token": fresh["refresh_token"]})
    assert r.status_code == 200


async def test_parallel_refresh_after_the_winner_moved_on_is_superseded(api, sms):
    """Two tabs: the winner already used its new token, then the old one comes back within the
    grace window -> refresh_superseded (session kept, the client retries with its cookie)."""
    first = (await new_account(api, sms)).json()
    winner = (
        await api.post("/api/v1/auth/refresh", json={"refresh_token": first["refresh_token"]})
    ).json()
    r = await api.post("/api/v1/auth/refresh", json={"refresh_token": winner["refresh_token"]})
    assert r.status_code == 200
    latest = r.json()
    r = await api.post("/api/v1/auth/refresh", json={"refresh_token": first["refresh_token"]})
    assert r.status_code == 401
    assert r.json()["error"]["code"] in ("refresh_superseded", "unauthorized")
    r = await api.post("/api/v1/auth/refresh", json={"refresh_token": latest["refresh_token"]})
    assert r.status_code == 200


async def test_otp_limit_is_a_setting(api, session):
    session.add(Setting(key="otp_per_phone_10min", value=5))
    await session.commit()
    for _ in range(5):
        r = await api.post("/api/v1/auth/otp/request", json={"phone": PHONE})
        assert r.status_code == 202, r.text
    r = await api.post("/api/v1/auth/otp/request", json={"phone": PHONE})
    assert r.status_code == 429


async def test_otp_ip_limit_is_a_setting(api, session):
    session.add(Setting(key="otp_per_ip_hour", value=2))
    await session.commit()
    for phone in ("22 123 456", "23 123 456"):
        assert (
            await api.post("/api/v1/auth/otp/request", json={"phone": phone})
        ).status_code == 202
    r = await api.post("/api/v1/auth/otp/request", json={"phone": "24 123 456"})
    assert r.status_code == 429
    assert r.json()["error"]["code"] == "rate_limited"


async def test_rate_limit_counter_always_expires(redis):
    from app.core.rate_limit import RateLimitedError, hit

    await hit(redis, "t", limit=2, window_seconds=60)
    await hit(redis, "t", limit=2, window_seconds=60)
    with pytest.raises(RateLimitedError) as err:
        await hit(redis, "t", limit=2, window_seconds=60)
    ttl = await redis.ttl("rl:t:60")
    assert 0 < ttl <= 60
    # The refusal says how long the window has left (what the 429 sends as Retry-After).
    assert err.value.retry_after_seconds == err.value.extra["retry_after_seconds"]
    assert ttl <= err.value.retry_after_seconds <= 60  # read before `ttl`, so never smaller
