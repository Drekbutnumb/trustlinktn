"""Sign-up form: phone code -> signup token -> form (one transaction)."""

import hashlib
import uuid

from sqlalchemy import func, select

from app.core.crypto import get_crypto
from app.models.identity import Identifier
from app.models.ownership import OwnershipChallenge
from app.models.system import OutboxJob, Setting
from app.models.users import User
from app.services.email import email_hmac
from app.services.signup import decrypt_full_name, user_email
from tests.signup_flow import SIGNUP_PASSWORD, bearer, sign_in, signup_form_for, signup_token

API = "/api/v1/auth"
PHONE = "22 123 456"
OTHER = "23 456 789"
STORE_URL = "https://www.instagram.com/chic_corner_tn/"


async def submit(api, token, phone=PHONE, headers=None, **overrides):
    return await api.post(
        f"{API}/signup",
        json={"signup_token": token, **signup_form_for(phone, **overrides)},
        headers=headers or {},
    )


def err(r) -> str:
    return r.json()["error"]["code"]


async def count(session, model) -> int:
    return await session.scalar(select(func.count()).select_from(model))


# ---------- steps 1-2 ----------


async def test_start_answers_the_same_with_or_without_account(api, sms, signup):
    fresh = await api.post(f"{API}/signup/start", json={"phone": PHONE})
    assert fresh.status_code == 202 and fresh.json()["expires_in"] > 0
    await signup(OTHER)
    known = await api.post(f"{API}/signup/start", json={"phone": OTHER})
    assert known.status_code == 202 and known.json().keys() == fresh.json().keys()
    assert sms.sent[-1][0] == "+21623456789"


async def test_start_refuses_foreign_and_invalid_numbers(api):
    r = await api.post(f"{API}/signup/start", json={"phone": "+33 6 12 34 56 78"})
    assert r.status_code == 422 and err(r) == "phone_not_tunisian"
    r = await api.post(f"{API}/signup/start", json={"phone": "12345678"})
    assert r.status_code == 422 and err(r) == "invalid_identifier"


async def test_verify_phone_needs_the_signup_code(api, sms):
    r = await api.post(f"{API}/signup/verify-phone", json={"phone": PHONE, "code": "123456"})
    assert r.status_code == 401 and err(r) == "otp_invalid"
    # A sign-in code doesn't open the sign-up (purposes are isolated).
    await api.post(f"{API}/otp/request", json={"phone": PHONE})
    r = await api.post(f"{API}/signup/verify-phone", json={"phone": PHONE, "code": sms.last_code()})
    assert r.status_code == 401 and err(r) == "otp_invalid"


async def test_existing_account_is_told_only_after_the_code(api, sms, signup):
    await signup(PHONE)
    await api.post(f"{API}/signup/start", json={"phone": PHONE})
    r = await api.post(f"{API}/signup/verify-phone", json={"phone": PHONE, "code": sms.last_code()})
    assert r.status_code == 409 and err(r) == "account_exists"


async def test_token_lives_in_redis_hashed_with_the_setting_ttl(api, sms, session, redis):
    session.add(Setting(key="signup_token_ttl_seconds", value=120))
    await session.commit()
    token = await signup_token(api, sms, PHONE)
    key = "signup:" + hashlib.sha256(token.encode()).hexdigest()
    assert await redis.get(key) == "+21622123456"
    assert 0 < await redis.ttl(key) <= 120
    assert not any(token in k for k in await redis.keys("*"))  # only its hash


# ---------- step 3 ----------


async def test_buyer_signup_creates_a_signed_in_account(api, sms, session):
    token = await signup_token(api, sms, PHONE)
    r = await submit(
        api, token, full_name="  Amira   Ben Salah ", nickname="Amira.B", email="Amira@Mail.TN"
    )
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["is_new"] is True and body["role"] == "user"
    assert body["refresh_token"] and body["email_verification_sent"] is True
    assert body["store_challenge"] is None

    user = await session.get(User, uuid.UUID(body["user_id"]))
    crypto = get_crypto()
    assert (user.nickname, user.display_name, user.account_type) == ("amira.b", "amira.b", "buyer")
    assert user.language == "fr"
    assert decrypt_full_name(crypto, user) == "Amira Ben Salah"
    assert user_email(crypto, user) == "amira@mail.tn"
    assert user.email_hmac == email_hmac(crypto, "amira@mail.tn")
    assert b"amira" not in user.email_encrypted.lower() and b"Amira" not in user.full_name_encrypted
    assert user.email_verified_at is None
    assert user.password_hash.startswith("$argon2id$") and user.password_changed_at
    ident = await session.get(Identifier, user.phone_identifier_id)
    assert ident.type_code == "phone" and ident.value_hmac == crypto.hmac("phone", "+21622123456")

    [job] = (await session.scalars(select(OutboxJob))).all()
    assert (job.job_type, job.payload) == ("email.verify", {"user_id": str(user.id)})

    me = await api.get("/api/v1/me", headers=bearer(body))
    data = me.json()
    assert data["nickname"] == "amira.b" and data["full_name"] == "Amira Ben Salah"
    assert data["email"] == "amira@mail.tn" and data["email_verified"] is False
    assert data["account_type"] == "buyer" and data["has_password"] is True
    assert data["phone"] == "+216 •••••456" and "22123456" not in me.text


async def test_sms_sign_in_works_after_signup(api, sms):
    token = await signup_token(api, sms, PHONE)
    created = (await submit(api, token)).json()
    again = await sign_in(api, sms, PHONE)
    assert again["user_id"] == created["user_id"] and again["is_new"] is False


async def test_token_is_single_use_and_must_exist(api, sms):
    token = await signup_token(api, sms, PHONE)
    assert (await submit(api, token)).status_code == 201
    r = await submit(api, token)
    assert r.status_code == 401 and err(r) == "signup_token_invalid"
    r = await submit(api, "x" * 43)
    assert r.status_code == 401 and err(r) == "signup_token_invalid"


async def test_expired_token_is_refused(api, sms, redis):
    token = await signup_token(api, sms, PHONE)
    await redis.delete("signup:" + hashlib.sha256(token.encode()).hexdigest())  # TTL ran out
    r = await submit(api, token)
    assert r.status_code == 401 and err(r) == "signup_token_invalid"


async def test_a_refused_form_writes_nothing_and_keeps_the_token(api, sms, session):
    token = await signup_token(api, sms, PHONE)
    idents = await count(session, Identifier)
    r = await submit(api, token, nickname="admin_tn")
    assert r.status_code == 422 and err(r) == "nickname_reserved"
    assert await count(session, User) == 0 and await count(session, Identifier) == idents
    assert await count(session, OutboxJob) == 0
    assert (await submit(api, token)).status_code == 201  # fix the field, same token


async def test_two_tokens_for_one_number_make_one_account(api, sms):
    first = await signup_token(api, sms, PHONE)
    second = await signup_token(api, sms, PHONE)
    assert (await submit(api, first)).status_code == 201
    r = await submit(api, second, nickname="other.name", email="other@mail.tn")
    assert r.status_code == 409 and err(r) == "account_exists"


async def test_nickname_and_email_are_unique(api, sms):
    token = await signup_token(api, sms, PHONE)
    assert (await submit(api, token, nickname="sami.b", email="sami@mail.tn")).status_code == 201
    token = await signup_token(api, sms, OTHER)
    r = await submit(api, token, phone=OTHER, nickname="Sami.B")
    assert r.status_code == 409 and err(r) == "nickname_taken"
    r = await submit(api, token, phone=OTHER, email=" SAMI@mail.tn")
    assert r.status_code == 409 and err(r) == "email_taken"


async def test_form_rules(api, sms, session):
    session.add(Setting(key="password_min_length", value=10))
    await session.commit()
    token = await signup_token(api, sms, PHONE)
    for fields, code in (
        ({"nickname": "ab"}, "nickname_invalid"),
        ({"nickname": "amira shop"}, "nickname_invalid"),
        ({"nickname": "moderator.tn"}, "nickname_reserved"),
        ({"nickname": "scammer_tn"}, "nickname_not_allowed"),
        ({"nickname": "amira22123456"}, "nickname_not_allowed"),
        ({"email": "amira@mail"}, "email_invalid"),
        ({"full_name": "  a   "}, "full_name_invalid"),
        ({"password": "Harbor-73"}, "password_too_short"),  # 9 < setting 10
        ({"password": "azertyuiop"}, "password_too_common"),
        ({"password": "Amira.Shop-2026", "nickname": "amira.shop"}, "password_contains_personal"),
        ({"password": "call-22123456!"}, "password_contains_personal"),
        ({"account_type": "store"}, "store_url_required"),
        ({"account_type": "store", "store_url": "https://wa.me/21622123456"}, "not_a_store"),
        ({"account_type": "store", "store_url": "not a link at all"}, "invalid_identifier"),
    ):
        r = await submit(api, token, **fields)
        assert r.status_code == 422, (fields, r.text)
        assert err(r) == code, (fields, r.text)
    r = await submit(api, token, account_type="admin")
    assert r.status_code == 422 and err(r) == "invalid_input"
    assert await count(session, User) == 0
    assert (await submit(api, token, password=SIGNUP_PASSWORD)).status_code == 201


async def test_store_signup_starts_the_ownership_check(api, sms, session):
    token = await signup_token(api, sms, PHONE)
    r = await submit(api, token, account_type="store", store_url=STORE_URL, language="ar")
    assert r.status_code == 201, r.text
    body = r.json()
    challenge = body["store_challenge"]
    assert challenge["code"].startswith("TL-") and challenge["platform"] == "instagram"
    assert challenge["handle"] == "chic_corner_tn"
    row = await session.get(OwnershipChallenge, uuid.UUID(challenge["challenge_id"]))
    assert str(row.user_id) == body["user_id"] and row.code == challenge["code"]
    user = await session.get(User, uuid.UUID(body["user_id"]))
    assert (user.account_type, user.language) == ("store", "ar")
    # The usual verification endpoint knows it.
    r = await api.get(f"/api/v1/stores/ownership/{challenge['challenge_id']}", headers=bearer(body))
    assert r.status_code == 200 and r.json()["code"] == challenge["code"]


async def test_store_verified_by_someone_else_is_refused_before_writing(
    api, sms, session, signup, verified_stores
):
    _, owner_id = await signup(OTHER)
    store = await verified_stores.add(uuid.UUID(owner_id))
    users = await count(session, User)
    token = await signup_token(api, sms, PHONE)
    r = await submit(api, token, account_type="store", store_url=store.url)
    assert r.status_code == 409 and err(r) == "store_already_verified"
    assert await count(session, User) == users


async def test_web_signup_gets_the_refresh_cookie(api, sms):
    token = await signup_token(api, sms, PHONE)
    r = await submit(api, token, headers={"X-Client-Type": "web"})
    assert r.status_code == 201
    assert r.json()["refresh_token"] is None and r.cookies.get("tl_refresh")


# ---------- nickname check ----------


async def test_nickname_available(api, signup):
    async def check(nickname):
        r = await api.get(f"{API}/nickname-available", params={"nickname": nickname})
        assert r.status_code == 200, r.text
        return r.json()["available"], r.json()["reason"]

    await signup(PHONE, nickname="amira.b")
    assert await check("fresh.name") == (True, None)
    assert await check("Amira.B") == (False, "nickname_taken")
    assert await check("admin") == (False, "nickname_reserved")
    assert await check("x") == (False, "nickname_invalid")
    assert await check("liar_tn") == (False, "nickname_not_allowed")


async def test_nickname_check_is_rate_limited_per_ip(api):
    for _ in range(30):
        r = await api.get(f"{API}/nickname-available", params={"nickname": "fresh.name"})
        assert r.status_code == 200
    r = await api.get(f"{API}/nickname-available", params={"nickname": "fresh.name"})
    assert r.status_code == 429 and err(r) == "rate_limited"
