from app.services.identity.normalize import normalize_phone

SIGNUP_PASSWORD = "quiet-Harbor-lamp-73"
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
    if r.status_code == 403 and r.json()["error"]["code"] == "staff_password_required":
        return await staff_sign_in(api, sms, phone, headers, **extra)
    assert r.status_code == 200, r.text
    return r.json()


async def staff_sign_in(
    api, sms, phone: str, headers: dict | None = None, password: str = SIGNUP_PASSWORD, **extra
) -> dict:
    from app.demo.personas import DEMO_PASSWORD

    for tried in (password, DEMO_PASSWORD):
        r = await api.post(
            "/api/v1/auth/login",
            json={"identifier": phone, "password": tried, **extra},
            headers=headers or {},
        )
        if r.json()["error"]["code"] != "invalid_credentials":
            break
    assert r.status_code == 401, r.text
    error = r.json()["error"]
    assert error["code"] == "staff_code_required", r.text
    r = await api.post(
        "/api/v1/auth/staff/verify",
        json={"staff_token": error["staff_token"], "code": sms.last_code(), **extra},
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
