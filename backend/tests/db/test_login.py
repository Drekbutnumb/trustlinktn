"""Password sign-in (phone or e-mail) and password reset by SMS code."""

import pytest

from tests.signup_flow import SIGNUP_PASSWORD, bearer, signup_flow

pytestmark = pytest.mark.integration

API = "/api/v1/auth"
PHONE = "+21622300400"
EMAIL = "login.user@exemple.tn"


async def account(api, sms, phone: str = PHONE, email: str = EMAIL) -> dict:
    return await signup_flow(api, sms, phone, email=email)


async def login(api, identifier: str, password: str = SIGNUP_PASSWORD, **extra):
    return await api.post(
        f"{API}/login", json={"identifier": identifier, "password": password, **extra}
    )


async def test_sign_in_with_phone_or_email(api, sms):
    await account(api, sms)
    for identifier in ("22 300 400", PHONE, EMAIL, "  Login.User@Exemple.TN "):
        r = await login(api, identifier)
        assert r.status_code == 200, (identifier, r.text)
        me = await api.get("/api/v1/me", headers=bearer(r.json()))
        assert me.status_code == 200


async def test_web_client_gets_the_refresh_cookie(api, sms):
    await account(api, sms)
    r = await api.post(
        f"{API}/login",
        json={"identifier": EMAIL, "password": SIGNUP_PASSWORD},
        headers={"X-Client-Type": "web"},
    )
    assert r.status_code == 200
    assert r.json()["refresh_token"] is None
    assert "tl_refresh" in r.headers.get("set-cookie", "")


async def test_unknown_account_and_wrong_password_look_the_same(api, sms):
    await account(api, sms)
    wrong = await login(api, EMAIL, "not-the-password-1")
    unknown = await login(api, "nobody@exemple.tn", "whatever-password-1")
    unknown_phone = await login(api, "22 999 888", "whatever-password-1")
    for r in (wrong, unknown, unknown_phone):
        assert r.status_code == 401
        assert r.json()["error"]["code"] == "invalid_credentials"
    assert wrong.json()["error"]["message"] == unknown.json()["error"]["message"]


async def test_account_without_password_uses_sms(api, sms, session):
    """Accounts from before the sign-up form have no password: same neutral error."""
    from sqlalchemy import update

    from app.models.users import User

    body = await account(api, sms)
    await session.execute(update(User).where(User.id == body["user_id"]).values(password_hash=None))
    await session.commit()
    r = await login(api, EMAIL)
    assert r.json()["error"]["code"] == "invalid_credentials"


async def test_too_many_failures_lock_the_identifier_with_a_countdown(api, sms):
    await account(api, sms)
    for _ in range(5):
        r = await login(api, EMAIL, "wrong-password-xx")
        assert r.status_code == 401
    r = await login(api, EMAIL)  # even the right password waits for the lock to end
    assert r.status_code == 429
    assert r.json()["error"]["code"] == "rate_limited"
    assert 0 < r.json()["error"]["retry_after_seconds"] <= 300
    assert r.headers.get("retry-after")
    # The lock is per identifier: another account is not affected.
    await account(api, sms, "+21622300401", "other.user@exemple.tn")
    assert (await login(api, "other.user@exemple.tn")).status_code == 200


async def test_a_success_clears_the_failure_count(api, sms):
    await account(api, sms)
    for _ in range(4):
        await login(api, EMAIL, "wrong-password-xx")
    assert (await login(api, EMAIL)).status_code == 200
    for _ in range(4):
        assert (await login(api, EMAIL, "wrong-password-xx")).status_code == 401
    assert (await login(api, EMAIL)).status_code == 200


async def test_password_reset_by_sms_signs_other_sessions_out(api, sms):
    first = await account(api, sms)
    other = (await login(api, EMAIL)).json()

    r = await api.post(f"{API}/password/reset/start", json={"phone": "22 300 400"})
    assert r.status_code == 202
    r = await api.post(
        f"{API}/password/reset/verify", json={"phone": "22 300 400", "code": sms.last_code()}
    )
    assert r.status_code == 200, r.text
    token = r.json()["reset_token"]

    r = await api.post(
        f"{API}/password/reset", json={"reset_token": token, "password": "123456789"}
    )
    assert r.json()["error"]["code"] == "password_too_common"
    r = await api.post(
        f"{API}/password/reset", json={"reset_token": token, "password": "new-Jasmin-2026"}
    )
    assert r.status_code == 200, r.text
    fresh = r.json()

    # The token is single use; the new password works, the old one no longer does.
    r = await api.post(
        f"{API}/password/reset", json={"reset_token": token, "password": "other-Jasmin-2026"}
    )
    assert r.json()["error"]["code"] == "reset_token_invalid"
    assert (await login(api, EMAIL, "new-Jasmin-2026")).status_code == 200
    assert (await login(api, EMAIL)).json()["error"]["code"] == "invalid_credentials"
    # Every older session is signed out; the reset one works.
    for old in (first, other):
        assert (await api.get("/api/v1/me", headers=bearer(old))).status_code == 401
    assert (await api.get("/api/v1/me", headers=bearer(fresh))).status_code == 200


async def test_reset_does_not_reveal_numbers_before_the_code(api, sms):
    r = await api.post(f"{API}/password/reset/start", json={"phone": "22 777 666"})
    assert r.status_code == 202  # same answer: no account behind this number
    r = await api.post(
        f"{API}/password/reset/verify", json={"phone": "22 777 666", "code": sms.last_code()}
    )
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "no_account"


async def test_reset_codes_are_not_login_or_signup_codes(api, sms):
    await account(api, sms)
    await api.post(f"{API}/password/reset/start", json={"phone": PHONE})
    code = sms.last_code()
    r = await api.post(f"{API}/otp/verify", json={"phone": PHONE, "code": code})
    assert r.json()["error"]["code"] == "otp_invalid"


async def test_reset_is_tunisian_only(api):
    r = await api.post(f"{API}/password/reset/start", json={"phone": "+33612345678"})
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "phone_not_tunisian"
