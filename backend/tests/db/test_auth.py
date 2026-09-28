from sqlalchemy import update

from app.core.crypto import get_crypto
from app.models.users import User
from app.services.identity.service import IdentityService

PHONE = "22 123 456"
DEVICE = "device-key-0123456789abcdef"


async def login(api, sms, phone=PHONE, **headers):
    r = await api.post("/api/v1/auth/otp/request", json={"phone": phone})
    assert r.status_code == 202, r.text
    r = await api.post(
        "/api/v1/auth/otp/verify",
        json={"phone": phone, "code": sms.last_code(), "device_key": DEVICE},
        headers=headers,
    )
    assert r.status_code == 200, r.text
    return r


def bearer(token):
    return {"Authorization": f"Bearer {token}"}


async def test_signup_then_me(api, sms):
    r = await login(api, sms)
    body = r.json()
    assert body["is_new"] is True and body["role"] == "user"
    assert sms.sent[-1][0] == "+21622123456"

    me = await api.get("/api/v1/me", headers=bearer(body["access_token"]))
    assert me.status_code == 200
    assert me.json()["phone"] == "+216 •••••456"
    assert "22123456" not in me.text


async def test_second_login_is_same_user(api, sms):
    first = (await login(api, sms)).json()
    second = (await login(api, sms, phone="+21622123456")).json()
    assert second["is_new"] is False
    assert second["user_id"] == first["user_id"]


async def test_user_phone_is_the_same_node_others_report(api, sms, session):
    reported, _ = await IdentityService(session, get_crypto()).add("phone", "22123456")
    await session.commit()
    body = (await login(api, sms)).json()
    user = await session.get(User, body["user_id"])
    assert user.phone_identifier_id == reported.id


async def test_wrong_code_then_lockout(api, sms):
    await api.post("/api/v1/auth/otp/request", json={"phone": PHONE})
    good = sms.last_code()
    bad = "000000" if good != "000000" else "111111"
    for _ in range(5):
        r = await api.post("/api/v1/auth/otp/verify", json={"phone": PHONE, "code": bad})
        assert r.json()["error"]["code"] == "otp_invalid"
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


async def test_refresh_rotates_and_reuse_kills_family(api, sms):
    first = (await login(api, sms)).json()
    r = await api.post("/api/v1/auth/refresh", json={"refresh_token": first["refresh_token"]})
    assert r.status_code == 200
    second = r.json()
    assert second["refresh_token"] != first["refresh_token"]

    # Old token replayed -> rejected, and the new one dies too.
    r = await api.post("/api/v1/auth/refresh", json={"refresh_token": first["refresh_token"]})
    assert r.status_code == 401
    r = await api.post("/api/v1/auth/refresh", json={"refresh_token": second["refresh_token"]})
    assert r.status_code == 401
    me = await api.get("/api/v1/me", headers=bearer(second["access_token"]))
    assert me.status_code == 401


async def test_logout_revokes_access_token(api, sms):
    body = (await login(api, sms)).json()
    r = await api.post("/api/v1/auth/logout", headers=bearer(body["access_token"]))
    assert r.status_code == 204
    me = await api.get("/api/v1/me", headers=bearer(body["access_token"]))
    assert me.status_code == 401


async def test_web_client_gets_cookie_not_body_token(api, sms):
    r = await login(api, sms, **{"X-Client-Type": "web"})
    assert r.json()["refresh_token"] is None
    cookie = r.cookies.get("tl_refresh")
    assert cookie
    api.cookies.set("tl_refresh", cookie, path="/api/v1/auth")
    r = await api.post("/api/v1/auth/refresh", headers={"X-Client-Type": "web"})
    assert r.status_code == 200
    assert r.json()["refresh_token"] is None


async def test_suspended_user_cannot_login(api, sms, session):
    body = (await login(api, sms)).json()
    await session.execute(update(User).where(User.id == body["user_id"]).values(status="suspended"))
    await session.commit()
    await api.post("/api/v1/auth/otp/request", json={"phone": PHONE})
    r = await api.post("/api/v1/auth/otp/verify", json={"phone": PHONE, "code": sms.last_code()})
    assert r.status_code == 403
    me = await api.get("/api/v1/me", headers=bearer(body["access_token"]))
    assert me.status_code == 403


async def test_me_requires_valid_token(api, sms):
    assert (await api.get("/api/v1/me")).status_code == 401
    body = (await login(api, sms)).json()
    tampered = body["access_token"][:-4] + "abcd"
    assert (await api.get("/api/v1/me", headers=bearer(tampered))).status_code == 401


async def test_update_me(api, sms):
    body = (await login(api, sms)).json()
    r = await api.patch(
        "/api/v1/me",
        json={"language": "fr", "display_name": "Sami"},
        headers=bearer(body["access_token"]),
    )
    assert r.json()["language"] == "fr" and r.json()["display_name"] == "Sami"
