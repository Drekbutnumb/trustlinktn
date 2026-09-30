"""Test helpers for the sign-up form (phone code -> signup token -> form)."""

from app.services.identity.normalize import normalize_phone

SIGNUP_PASSWORD = "quiet-Harbor-lamp-73"  # passes the sign-up password rules
_DIGITS_AS_LETTERS = str.maketrans("0123456789", "abcdefghij")


def nickname_for(phone: str) -> str:
    """The letter m, then the phone's digits as letters (digits read as a phone number)."""
    return ("m" + normalize_phone(phone).lstrip("+").translate(_DIGITS_AS_LETTERS))[:20]


def signup_form_for(phone: str, **overrides) -> dict:
    """A valid sign-up form derived from the phone; overrides replace or add fields
    (e.g. device_key, account_type="store", store_url=...)."""
    nickname = nickname_for(phone)
    form = {
        "full_name": "Test Member",
        "nickname": nickname,
        "email": f"{nickname}@example.test",
        "password": SIGNUP_PASSWORD,
        "account_type": "buyer",
    }
    return {**form, **overrides}


async def signup_token(api, sms, phone: str) -> str:
    r = await api.post("/api/v1/auth/signup/start", json={"phone": phone})
    assert r.status_code == 202, r.text
    r = await api.post(
        "/api/v1/auth/signup/verify-phone", json={"phone": phone, "code": sms.last_code()}
    )
    assert r.status_code == 200, r.text
    return r.json()["signup_token"]


async def signup_flow(api, sms, phone: str, headers: dict | None = None, **overrides) -> dict:
    """Create the account through the three steps; returns the sign-up response body."""
    token = await signup_token(api, sms, phone)
    r = await api.post(
        "/api/v1/auth/signup",
        json={"signup_token": token, **signup_form_for(phone, **overrides)},
        headers=headers or {},
    )
    assert r.status_code == 201, r.text
    return r.json()


async def sign_in(api, sms, phone: str, headers: dict | None = None, **extra) -> dict:
    """SMS sign-in of an existing account; returns the token body."""
    r = await api.post("/api/v1/auth/otp/request", json={"phone": phone})
    assert r.status_code == 202, r.text
    r = await api.post(
        "/api/v1/auth/otp/verify",
        json={"phone": phone, "code": sms.last_code(), **extra},
        headers=headers or {},
    )
    assert r.status_code == 200, r.text
    return r.json()


def bearer(body: dict) -> dict[str, str]:
    return {"Authorization": f"Bearer {body['access_token']}"}


async def clear_signup_jobs(session) -> None:
    """Drop the `email.verify` jobs that sign-ups queue, for tests that count jobs."""
    from sqlalchemy import delete

    from app.models.system import OutboxJob

    await session.execute(delete(OutboxJob).where(OutboxJob.job_type == "email.verify"))
    await session.commit()
