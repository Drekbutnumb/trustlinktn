from app.services.identity.normalize import normalize_phone

SIGNUP_PASSWORD = "quiet-Harbor-lamp-73"
DEMO_MODERATOR = "sana.team@demo.trustlink.test"
DEMO_MODERATOR2 = "hedi.team@demo.trustlink.test"
DEMO_ADMIN = "nour.team@demo.trustlink.test"
_DIGITS_AS_LETTERS = str.maketrans("0123456789", "abcdefghij")


def nickname_for(phone: str) -> str:
    return ("m" + normalize_phone(phone).lstrip("+").translate(_DIGITS_AS_LETTERS))[:20]


def signup_form_for(phone: str, **overrides) -> dict:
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
    token = await signup_token(api, sms, phone)
    r = await api.post(
        "/api/v1/auth/signup",
        json={"signup_token": token, **signup_form_for(phone, **overrides)},
        headers=headers or {},
    )
    assert r.status_code == 201, r.text
    return r.json()


async def sign_in(api, sms, phone: str, headers: dict | None = None, **extra) -> dict:
    r = await api.post("/api/v1/auth/otp/request", json={"phone": phone})
    assert r.status_code == 202, r.text
    r = await api.post(
        "/api/v1/auth/otp/verify",
        json={"phone": phone, "code": sms.last_code(), **extra},
        headers=headers or {},
    )
    if r.status_code == 403 and r.json()["error"]["code"] == "staff_use_console":
        return await staff_sign_in(api, sms, phone, headers, **extra)
    assert r.status_code == 200, r.text
    return r.json()


async def staff_sign_in(
    api, sms, phone: str, headers: dict | None = None, password: str = SIGNUP_PASSWORD, **extra
) -> dict:
    return await staff_email_sign_in(
        api, signup_form_for(phone)["email"], headers, password=password, **extra
    )


async def staff_email_sign_in(
    api, email: str, headers: dict | None = None, password: str | None = None, **extra
) -> dict:
    from app.demo.personas import DEMO_PASSWORD

    r = await api.post(
        "/api/v1/auth/staff/sign-in",
        json={"email": email, "password": password or DEMO_PASSWORD, **extra},
        headers=headers or {},
    )
    assert r.status_code == 200, r.text
    return r.json()


def bearer(body: dict) -> dict[str, str]:
    return {"Authorization": f"Bearer {body['access_token']}"}


async def clear_signup_jobs(session) -> None:
    from sqlalchemy import delete

    from app.models.system import OutboxJob

    await session.execute(delete(OutboxJob).where(OutboxJob.job_type == "email.verify"))
    await session.commit()
