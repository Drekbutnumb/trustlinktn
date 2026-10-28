import re
import uuid

import pytest
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.cli import create_staff, set_staff_password
from app.core.crypto import get_crypto
from app.models.system import AuditLog, Setting
from app.models.users import Session, User
from app.services.staff_accounts.accounts import (
    LastAdminError,
    NotYourselfError,
    StaffAccountService,
)
from app.services.staff_accounts.codes import EmailCodeBox
from tests.db.test_guarantees import call_every_get, crashes
from tests.signup_flow import SIGNUP_PASSWORD, bearer, signup_form_for

pytestmark = pytest.mark.integration

API = "/api/v1"
STAFF_PASSWORD = "Lantern-Quiet-Harbor-42"
NEW_PASSWORD = "Copper-Meadow-Window-91"
ADMIN_EMAIL = "nour.team@exemple.tn"
MOD_EMAIL = "sana.team@exemple.tn"
BUYER_PHONE = "22111111"


async def make_staff(session, redis, email, nickname, role, password=STAFF_PASSWORD) -> User:
    row = await StaffAccountService(session, redis, get_crypto()).create(
        None,
        email=email,
        nickname=nickname,
        display_name=nickname.split(".")[0].title(),
        role=role,
        password=password,
    )
    await session.commit()
    return row.user


async def staff_in(api, email, password=STAFF_PASSWORD, **headers):
    return await api.post(
        f"{API}/auth/staff/sign-in", json={"email": email, "password": password}, headers=headers
    )


async def headers_of(api, email, password=STAFF_PASSWORD) -> dict[str, str]:
    r = await staff_in(api, email, password)
    assert r.status_code == 200, r.text
    return bearer(r.json())


def code_in(mail) -> str:
    return re.search(r"\b(\d{6})\b", mail.sent[-1][2]).group(1)


@pytest.fixture
async def admin(session, redis):
    return await make_staff(session, redis, ADMIN_EMAIL, "nour.team", "admin")


@pytest.fixture
async def moderator(session, redis):
    return await make_staff(session, redis, MOD_EMAIL, "sana.team", "moderator")


async def test_a_staff_account_has_no_phone_and_signs_in_without_a_code(api, session, moderator):
    assert moderator.phone_identifier_id is None and moderator.email_code_on_at is None
    r = await staff_in(api, MOD_EMAIL.upper())
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["role"] == "moderator" and body["refresh_token"] and body["user_id"]
    logged = await session.scalar(select(AuditLog).where(AuditLog.action == "auth.staff_sign_in"))
    assert logged.actor_id == moderator.id and logged.detail == {"second_factor": "none"}

    headers = bearer(body)
    me = await api.get(f"{API}/me", headers=headers)
    assert me.status_code == 200, me.text
    assert me.json()["phone"] == "" and me.json()["role"] == "moderator"
    assert me.json()["email"] == MOD_EMAIL
    assert (await api.get(f"{API}/me/counters", headers=headers)).status_code == 200
    assert (await api.get(f"{API}/moderation/claims", headers=headers)).status_code == 200


async def test_web_sign_in_sets_the_refresh_cookie(api, moderator):
    r = await staff_in(api, MOD_EMAIL, **{"X-Client-Type": "web"})
    assert r.status_code == 200
    assert r.json()["refresh_token"] is None and r.cookies.get("tl_refresh")


async def test_wrong_email_wrong_password_and_non_staff_get_the_same_answer(api, signup, moderator):
    answers = [
        await staff_in(api, MOD_EMAIL, "wrong-Pass-123"),
        await staff_in(api, "nobody@exemple.tn"),
    ]
    await signup(BUYER_PHONE)
    buyer_email = signup_form_for(BUYER_PHONE)["email"]
    answers.append(await staff_in(api, buyer_email, SIGNUP_PASSWORD))
    for r in answers:
        assert r.status_code == 401, r.text
        assert r.json()["error"]["code"] == "invalid_credentials"
    assert len({r.json()["error"]["message"] for r in answers}) == 1


async def test_failures_share_the_counter_and_the_lock_of_the_user_login(api, moderator):
    for _ in range(5):
        r = await api.post(
            f"{API}/auth/login", json={"identifier": MOD_EMAIL, "password": "wrong-Pass-123"}
        )
        assert r.json()["error"]["code"] == "invalid_credentials"
    r = await staff_in(api, MOD_EMAIL)
    assert r.status_code == 429 and r.json()["error"]["code"] == "rate_limited"
    assert r.json()["error"]["retry_after_seconds"] > 0


async def test_staff_are_sent_to_the_console_by_the_user_app_doors(api, moderator):
    r = await api.post(
        f"{API}/auth/login", json={"identifier": MOD_EMAIL, "password": STAFF_PASSWORD}
    )
    assert r.status_code == 403 and r.json()["error"]["code"] == "staff_use_console"
    assert "access_token" not in r.json()
    r = await api.post(
        f"{API}/auth/login", json={"identifier": MOD_EMAIL, "password": "wrong-Pass-123"}
    )
    assert r.status_code == 401 and r.json()["error"]["code"] == "invalid_credentials"


async def test_a_suspended_staff_account_cannot_sign_in(api, session, moderator):
    await session.execute(update(User).where(User.id == moderator.id).values(status="suspended"))
    await session.commit()
    r = await staff_in(api, MOD_EMAIL)
    assert r.status_code == 403 and r.json()["error"]["code"] == "account_inactive"


async def test_the_email_code_is_opt_in_then_asked_at_every_sign_in(
    api, session, redis, mail, moderator
):
    first = await staff_in(api, MOD_EMAIL)
    headers = bearer(first.json())
    access = (await api.get(f"{API}/staff/me/access", headers=headers)).json()
    assert access["email"] == MOD_EMAIL and access["nickname"] == "sana.team"
    assert access["role"] == "moderator" and access["first_sign_in"] is True
    assert access["email_code_on"] is False and access["email_code_on_at"] is None
    assert access["password_changed_at"]
    refreshed = await api.post(
        f"{API}/auth/refresh", json={"refresh_token": first.json()["refresh_token"]}
    )
    assert refreshed.status_code == 200
    again = await api.get(f"{API}/staff/me/access", headers=bearer(refreshed.json()))
    assert again.json()["first_sign_in"] is True

    started = await api.post(f"{API}/staff/me/email-code/start", headers=headers)
    assert started.status_code == 200, started.text
    assert started.json() == {"expires_in": 600, "sent_to": "s***@exemple.tn"}
    to, subject, _ = mail.sent[-1]
    assert to == MOD_EMAIL and "TrustLinkTN" in subject
    code = code_in(mail)
    wrong = "000000" if code != "000000" else "111111"
    bad = await api.post(
        f"{API}/staff/me/email-code/confirm", json={"code": wrong}, headers=headers
    )
    assert bad.status_code == 422 and bad.json()["error"]["code"] == "code_invalid"
    assert bad.json()["error"]["attempts_left"] == 4
    ok = await api.post(f"{API}/staff/me/email-code/confirm", json={"code": code}, headers=headers)
    assert ok.status_code == 200, ok.text
    assert ok.json()["email_code_on"] is True and ok.json()["email_code_on_at"]
    await session.refresh(moderator)
    assert moderator.email_verified_at is not None
    assert await session.scalar(select(AuditLog).where(AuditLog.action == "staff.email_code_on"))
    spent = await api.post(
        f"{API}/staff/me/email-code/confirm", json={"code": code}, headers=headers
    )
    assert spent.json()["error"]["code"] == "code_expired"
    twice = await api.post(f"{API}/staff/me/email-code/start", headers=headers)
    assert twice.status_code == 409 and twice.json()["error"]["code"] == "email_code_already_on"

    r = await staff_in(api, MOD_EMAIL)
    assert r.status_code == 401, r.text
    error = r.json()["error"]
    assert error["code"] == "staff_code_required" and "access_token" not in r.json()
    assert error["expires_in"] == 600 and error["sent_to"] == "s***@exemple.tn"
    assert len(mail.sent) == 2
    code = code_in(mail)
    wrong = "000000" if code != "000000" else "111111"
    token = error["staff_token"]
    bad = await api.post(f"{API}/auth/staff/verify", json={"staff_token": token, "code": wrong})
    assert bad.status_code == 401 and bad.json()["error"]["code"] == "code_invalid"
    assert bad.json()["error"]["attempts_left"] == 4
    done = await api.post(f"{API}/auth/staff/verify", json={"staff_token": token, "code": code})
    assert done.status_code == 200, done.text
    assert done.json()["role"] == "moderator" and done.json()["refresh_token"]
    sign_ins = (
        await session.scalars(
            select(AuditLog.detail)
            .where(AuditLog.action == "auth.staff_sign_in")
            .order_by(AuditLog.created_at)
        )
    ).all()
    assert sign_ins == [{"second_factor": "none"}, {"second_factor": "email"}]
    reused = await api.post(f"{API}/auth/staff/verify", json={"staff_token": token, "code": code})
    assert reused.json()["error"]["code"] == "staff_token_invalid"
    later = await api.get(f"{API}/staff/me/access", headers=bearer(done.json()))
    assert later.json()["first_sign_in"] is False and later.json()["email_code_on"] is True


async def test_the_sign_in_code_expires_and_is_spent_after_too_many_tries(
    api, session, redis, mail, moderator
):
    await session.execute(
        update(User).where(User.id == moderator.id).values(email_code_on_at=moderator.created_at)
    )
    await session.commit()
    r = await staff_in(api, MOD_EMAIL)
    token = r.json()["error"]["staff_token"]
    await redis.delete(EmailCodeBox._name(token))
    gone = await api.post(
        f"{API}/auth/staff/verify", json={"staff_token": token, "code": code_in(mail)}
    )
    assert gone.status_code == 401 and gone.json()["error"]["code"] == "staff_token_invalid"

    r = await staff_in(api, MOD_EMAIL)
    token = r.json()["error"]["staff_token"]
    code = code_in(mail)
    wrong = "000000" if code != "000000" else "111111"
    left = []
    for _ in range(5):
        bad = await api.post(f"{API}/auth/staff/verify", json={"staff_token": token, "code": wrong})
        assert bad.json()["error"]["code"] == "code_invalid"
        left.append(bad.json()["error"]["attempts_left"])
    assert left == [4, 3, 2, 1, 0]
    spent = await api.post(f"{API}/auth/staff/verify", json={"staff_token": token, "code": code})
    assert spent.status_code == 401 and spent.json()["error"]["code"] == "staff_token_invalid"
    unknown = await api.post(
        f"{API}/auth/staff/verify", json={"staff_token": "x" * 40, "code": "123456"}
    )
    assert unknown.json()["error"]["code"] == "staff_token_invalid"


async def test_a_new_code_replaces_the_previous_one_and_sending_is_limited(
    api, session, mail, moderator
):
    session.add(Setting(key="staff_email_codes_per_hour", value=2))
    await session.commit()
    headers = await headers_of(api, MOD_EMAIL)
    await api.post(f"{API}/staff/me/email-code/start", headers=headers)
    first = code_in(mail)
    await api.post(f"{API}/staff/me/email-code/start", headers=headers)
    second = code_in(mail)
    if first != second:
        old = await api.post(
            f"{API}/staff/me/email-code/confirm", json={"code": first}, headers=headers
        )
        assert old.json()["error"]["code"] == "code_invalid"
    limited = await api.post(f"{API}/staff/me/email-code/start", headers=headers)
    assert limited.status_code == 429 and limited.json()["error"]["code"] == "rate_limited"


async def test_the_code_is_turned_off_with_the_password(api, session, mail, moderator):
    headers = await headers_of(api, MOD_EMAIL)
    await api.post(f"{API}/staff/me/email-code/start", headers=headers)
    await api.post(
        f"{API}/staff/me/email-code/confirm", json={"code": code_in(mail)}, headers=headers
    )
    wrong = await api.post(
        f"{API}/staff/me/email-code/off", json={"password": "wrong-Pass-123"}, headers=headers
    )
    assert wrong.status_code == 400 and wrong.json()["error"]["code"] == "wrong_password"
    off = await api.post(
        f"{API}/staff/me/email-code/off", json={"password": STAFF_PASSWORD}, headers=headers
    )
    assert off.status_code == 200 and off.json()["email_code_on"] is False
    assert (await staff_in(api, MOD_EMAIL)).status_code == 200
    actions = set(await session.scalars(select(AuditLog.action)))
    assert {"staff.email_code_on", "staff.email_code_off"} <= actions


async def test_a_staff_member_changes_their_own_password(api, session, moderator):
    other = await staff_in(api, MOD_EMAIL)
    headers = await headers_of(api, MOD_EMAIL)
    path = f"{API}/staff/me/password"
    r = await api.post(
        path,
        json={"current_password": "wrong-Pass-123", "new_password": NEW_PASSWORD},
        headers=headers,
    )
    assert r.status_code == 400 and r.json()["error"]["code"] == "wrong_password"
    r = await api.post(
        path, json={"current_password": STAFF_PASSWORD, "new_password": "short"}, headers=headers
    )
    assert r.status_code == 422 and r.json()["error"]["code"] == "password_too_short"
    r = await api.post(
        path,
        json={"current_password": STAFF_PASSWORD, "new_password": STAFF_PASSWORD},
        headers=headers,
    )
    assert r.json()["error"]["code"] == "password_unchanged"
    r = await api.post(
        path,
        json={"current_password": STAFF_PASSWORD, "new_password": NEW_PASSWORD},
        headers=headers,
    )
    assert r.status_code == 200, r.text
    assert (await api.get(f"{API}/me", headers=headers)).status_code == 200
    assert (await api.get(f"{API}/me", headers=bearer(other.json()))).status_code == 401
    assert (await staff_in(api, MOD_EMAIL, STAFF_PASSWORD)).status_code == 401
    assert (await staff_in(api, MOD_EMAIL, NEW_PASSWORD)).status_code == 200


async def test_users_and_anonymous_callers_cannot_use_the_staff_routes(api, signup, moderator):
    user, _ = await signup(BUYER_PHONE)
    calls = [
        ("get", "/staff/me/access", None),
        ("post", "/staff/me/email-code/start", None),
        ("post", "/staff/me/email-code/confirm", {"code": "123456"}),
        ("post", "/staff/me/email-code/off", {"password": "x"}),
        ("post", "/staff/me/password", {"current_password": "x", "new_password": "y"}),
    ]
    for method, path, body in calls:
        r = await getattr(api, method)(
            f"{API}{path}", headers=user, **({"json": body} if body else {})
        )
        assert r.status_code == 403, (path, r.text)
        r = await getattr(api, method)(f"{API}{path}", **({"json": body} if body else {}))
        assert r.status_code == 401, (path, r.text)
    mod = await headers_of(api, MOD_EMAIL)
    for method, path, body in (
        ("get", "/admin/staff-accounts", None),
        (
            "post",
            "/admin/staff-accounts",
            {
                "email": "a@exemple.tn",
                "nickname": "abc",
                "display_name": "Abc",
                "role": "moderator",
                "password": STAFF_PASSWORD,
            },
        ),
        ("patch", f"/admin/staff-accounts/{uuid.uuid4()}", {"status": "suspended"}),
        ("post", f"/admin/staff-accounts/{uuid.uuid4()}/password", {"password": NEW_PASSWORD}),
    ):
        r = await getattr(api, method)(
            f"{API}{path}", headers=mod, **({"json": body} if body else {})
        )
        assert r.status_code == 403, (path, r.text)


async def test_an_admin_lists_creates_and_the_new_member_signs_in(api, session, admin, moderator):
    headers = await headers_of(api, ADMIN_EMAIL)
    rows = (await api.get(f"{API}/admin/staff-accounts", headers=headers)).json()
    assert [(r["email"], r["role"], r["status"], r["email_code_on"]) for r in rows] == [
        (ADMIN_EMAIL, "admin", "active", False),
        (MOD_EMAIL, "moderator", "active", False),
    ]
    assert set(rows[0]) == {
        "id",
        "email",
        "nickname",
        "display_name",
        "role",
        "status",
        "email_code_on",
        "created_at",
        "last_active_at",
    }
    assert rows[0]["last_active_at"] is not None

    body = {
        "email": "Hedi.Team@Exemple.tn",
        "nickname": "Hedi.Team",
        "display_name": "  Hedi   B.  ",
        "role": "moderator",
        "password": STAFF_PASSWORD,
    }
    r = await api.post(f"{API}/admin/staff-accounts", json=body, headers=headers)
    assert r.status_code == 201, r.text
    made = r.json()
    assert made["email"] == "hedi.team@exemple.tn" and made["nickname"] == "hedi.team"
    assert made["display_name"] == "Hedi B." and made["status"] == "active"
    user = await session.get(User, uuid.UUID(made["id"]))
    assert user.phone_identifier_id is None and user.role_code == "moderator"
    assert user.email_encrypted and user.email_hmac and user.password_hash.startswith("$argon2id$")
    logged = await session.scalar(
        select(AuditLog).where(AuditLog.action == "staff.create", AuditLog.target_id == made["id"])
    )
    assert logged.actor_id == uuid.UUID(str(rows[0]["id"])) and logged.detail["via"] == "console"
    assert (await staff_in(api, "hedi.team@exemple.tn")).status_code == 200

    taken = await api.post(f"{API}/admin/staff-accounts", json=body, headers=headers)
    assert taken.status_code == 409 and taken.json()["error"]["code"] == "email_taken"
    same_nick = await api.post(
        f"{API}/admin/staff-accounts",
        json={**body, "email": "other@exemple.tn"},
        headers=headers,
    )
    assert same_nick.status_code == 409 and same_nick.json()["error"]["code"] == "nickname_taken"


async def test_creating_a_staff_account_checks_every_field(api, admin):
    headers = await headers_of(api, ADMIN_EMAIL)
    base = {
        "email": "new@exemple.tn",
        "nickname": "new.member",
        "display_name": "New",
        "role": "moderator",
        "password": STAFF_PASSWORD,
    }
    cases = [
        ({"email": "not-an-email"}, "email_invalid"),
        ({"nickname": "x"}, "nickname_invalid"),
        ({"nickname": "bad nick!"}, "nickname_invalid"),
        ({"display_name": "N"}, "display_name_invalid"),
        ({"password": "short"}, "password_too_short"),
        ({"password": "password123"}, "password_too_common"),
        ({"password": "new.member-2026"}, "password_contains_personal"),
    ]
    for change, code in cases:
        r = await api.post(f"{API}/admin/staff-accounts", json={**base, **change}, headers=headers)
        assert r.status_code == 422 and r.json()["error"]["code"] == code, (change, r.text)
    r = await api.post(
        f"{API}/admin/staff-accounts", json={**base, "role": "user"}, headers=headers
    )
    assert r.status_code == 422 and r.json()["error"]["code"] == "invalid_input"


async def test_changing_a_rank_signs_the_member_out(api, session, admin, moderator):
    admin_headers = await headers_of(api, ADMIN_EMAIL)
    mod_headers = await headers_of(api, MOD_EMAIL)
    r = await api.patch(
        f"{API}/admin/staff-accounts/{moderator.id}", json={"role": "admin"}, headers=admin_headers
    )
    assert r.status_code == 200 and r.json()["role"] == "admin", r.text
    assert (await api.get(f"{API}/me", headers=mod_headers)).status_code == 401
    assert (
        await api.get(f"{API}/admin/stats", headers=await headers_of(api, MOD_EMAIL))
    ).status_code == 200
    update = await session.scalar(select(AuditLog).where(AuditLog.action == "staff.update"))
    assert update.detail["role"] == {"from": "moderator", "to": "admin"}


async def test_suspending_signs_the_member_out_and_blocks_the_sign_in(api, admin, moderator):
    admin_headers = await headers_of(api, ADMIN_EMAIL)
    mod_headers = await headers_of(api, MOD_EMAIL)
    r = await api.patch(
        f"{API}/admin/staff-accounts/{moderator.id}",
        json={"status": "suspended"},
        headers=admin_headers,
    )
    assert r.status_code == 200 and r.json()["status"] == "suspended"
    assert (await api.get(f"{API}/me", headers=mod_headers)).status_code == 401
    blocked = await staff_in(api, MOD_EMAIL)
    assert blocked.status_code == 403 and blocked.json()["error"]["code"] == "account_inactive"
    r = await api.patch(
        f"{API}/admin/staff-accounts/{moderator.id}",
        json={"status": "active"},
        headers=admin_headers,
    )
    assert r.json()["status"] == "active"
    assert (await staff_in(api, MOD_EMAIL)).status_code == 200


async def test_an_admin_cannot_suspend_or_demote_themself(api, admin):
    headers = await headers_of(api, ADMIN_EMAIL)
    for change in ({"status": "suspended"}, {"role": "moderator"}, {"email_code_on": False}):
        r = await api.patch(f"{API}/admin/staff-accounts/{admin.id}", json=change, headers=headers)
        assert r.status_code == 400 and r.json()["error"]["code"] == "not_yourself", change
    r = await api.post(
        f"{API}/admin/staff-accounts/{admin.id}/password",
        json={"password": NEW_PASSWORD},
        headers=headers,
    )
    assert r.status_code == 400 and r.json()["error"]["code"] == "not_yourself"
    r = await api.patch(
        f"{API}/admin/staff-accounts/{admin.id}", json={"role": "admin"}, headers=headers
    )
    assert r.status_code == 200


async def test_there_is_always_one_active_admin(session, redis, admin, moderator):
    svc = StaffAccountService(session, redis, get_crypto())
    with pytest.raises(LastAdminError):
        await svc.update(moderator, admin.id, status="suspended")
    with pytest.raises(LastAdminError):
        await svc.update(moderator, admin.id, role="moderator")
    second = await make_staff(session, redis, "second@exemple.tn", "second.admin", "admin")
    row = await svc.update(moderator, admin.id, role="moderator")
    assert row.user.role_code == "moderator"
    with pytest.raises(LastAdminError):
        await svc.update(moderator, second.id, status="suspended")
    with pytest.raises(NotYourselfError):
        await svc.update(second, second.id, status="suspended")


async def test_an_admin_turns_a_members_email_code_off_but_never_on(
    api, session, mail, admin, moderator
):
    admin_headers = await headers_of(api, ADMIN_EMAIL)
    mod_headers = await headers_of(api, MOD_EMAIL)
    await api.post(f"{API}/staff/me/email-code/start", headers=mod_headers)
    await api.post(
        f"{API}/staff/me/email-code/confirm", json={"code": code_in(mail)}, headers=mod_headers
    )
    rows = (await api.get(f"{API}/admin/staff-accounts", headers=admin_headers)).json()
    assert {r["email"]: r["email_code_on"] for r in rows}[MOD_EMAIL] is True
    on = await api.patch(
        f"{API}/admin/staff-accounts/{moderator.id}",
        json={"email_code_on": True},
        headers=admin_headers,
    )
    assert on.status_code == 422 and on.json()["error"]["code"] == "invalid_input"
    off = await api.patch(
        f"{API}/admin/staff-accounts/{moderator.id}",
        json={"email_code_on": False},
        headers=admin_headers,
    )
    assert off.status_code == 200 and off.json()["email_code_on"] is False
    assert (await staff_in(api, MOD_EMAIL)).status_code == 200
    assert await session.scalar(
        select(AuditLog).where(
            AuditLog.action == "staff.email_code_off", AuditLog.detail == {"by": "admin"}
        )
    )


async def test_an_admin_sets_a_members_password(api, session, admin, moderator):
    admin_headers = await headers_of(api, ADMIN_EMAIL)
    mod_headers = await headers_of(api, MOD_EMAIL)
    path = f"{API}/admin/staff-accounts/{moderator.id}/password"
    weak = await api.post(path, json={"password": "short"}, headers=admin_headers)
    assert weak.status_code == 422 and weak.json()["error"]["code"] == "password_too_short"
    r = await api.post(path, json={"password": NEW_PASSWORD}, headers=admin_headers)
    assert r.status_code == 200 and r.json() == {"sessions_revoked": 1}
    assert (await api.get(f"{API}/me", headers=mod_headers)).status_code == 401
    assert (await staff_in(api, MOD_EMAIL, STAFF_PASSWORD)).status_code == 401
    assert (await staff_in(api, MOD_EMAIL, NEW_PASSWORD)).status_code == 200
    assert await session.scalar(select(AuditLog).where(AuditLog.action == "staff.password_reset"))
    missing = await api.post(
        f"{API}/admin/staff-accounts/{uuid.uuid4()}/password",
        json={"password": NEW_PASSWORD},
        headers=admin_headers,
    )
    assert missing.status_code == 404


async def test_a_regular_user_is_not_a_staff_account(api, signup, admin):
    _, user_id = await signup(BUYER_PHONE)
    headers = await headers_of(api, ADMIN_EMAIL)
    for call in (
        api.patch(
            f"{API}/admin/staff-accounts/{user_id}", json={"status": "suspended"}, headers=headers
        ),
        api.post(
            f"{API}/admin/staff-accounts/{user_id}/password",
            json={"password": NEW_PASSWORD},
            headers=headers,
        ),
    ):
        assert (await call).status_code == 404


async def test_the_cli_creates_and_resets_staff_accounts(api, engine, redis, session):
    def factory():
        return AsyncSession(engine, expire_on_commit=False)

    said = await create_staff(
        "ali@exemple.tn",
        "ali.team",
        "Ali",
        "admin",
        STAFF_PASSWORD,
        session_factory=factory,
        redis=redis,
    )
    assert said == "a***@exemple.tn: admin created (ali.team)"
    assert (await staff_in(api, "ali@exemple.tn")).status_code == 200
    created = await session.scalar(select(AuditLog).where(AuditLog.action == "staff.create"))
    assert created.actor_id is None and created.detail == {"role": "admin", "via": "cli"}

    said = await set_staff_password(
        "ali@exemple.tn", NEW_PASSWORD, session_factory=factory, redis=redis
    )
    assert "password set" in said
    assert (await staff_in(api, "ali@exemple.tn", STAFF_PASSWORD)).status_code == 401
    assert (await staff_in(api, "ali@exemple.tn", NEW_PASSWORD)).status_code == 200
    assert "no staff account" in await set_staff_password(
        "nobody@exemple.tn", NEW_PASSWORD, session_factory=factory, redis=redis
    )


async def test_the_cli_refuses_a_user_account_as_staff(signup, engine, redis):
    await signup(BUYER_PHONE)

    def factory():
        return AsyncSession(engine, expire_on_commit=False)

    email = signup_form_for(BUYER_PHONE)["email"]
    assert "no staff account" in await set_staff_password(
        email, NEW_PASSWORD, session_factory=factory, redis=redis
    )
    with pytest.raises(Exception) as caught:
        await create_staff(
            email,
            "someone.new",
            "Someone",
            "moderator",
            STAFF_PASSWORD,
            session_factory=factory,
            redis=redis,
        )
    assert getattr(caught.value, "code", None) == "email_taken"


async def test_a_phoneless_staff_account_never_crashes_a_read(api, admin):
    headers = await headers_of(api, ADMIN_EMAIL)
    seen = await call_every_get(api, headers, {})
    assert crashes(seen) == []
    ok = {s.route for s in seen if s.status == 200}
    assert {"GET /api/v1/me", "GET /api/v1/me/counters", "GET /api/v1/staff/me/access"} <= ok


async def test_a_phoneless_staff_account_meets_the_user_routes_cleanly(api, session, admin):
    headers = await headers_of(api, ADMIN_EMAIL)
    r = await api.post(
        f"{API}/me/phone/change/start", json={"phone": "+21622999888"}, headers=headers
    )
    assert r.status_code == 422 and r.json()["error"]["code"] == "staff_has_no_phone", r.text
    assert (await api.get(f"{API}/me/settings", headers=headers)).status_code == 200
    me = await api.patch(f"{API}/me", json={"display_name": "Nour T."}, headers=headers)
    assert me.status_code == 200 and me.json()["phone"] == ""
    users = await api.get(f"{API}/admin/users/{admin.id}", headers=headers)
    assert users.status_code == 200 and users.json()["phone"] == ""
    reveal = await api.post(f"{API}/admin/users/{admin.id}/reveal-phone", headers=headers)
    assert reveal.status_code == 404 and reveal.json()["error"]["code"] == "no_phone"
    assert await session.scalar(select(Session.id).where(Session.user_id == admin.id).limit(1))


async def test_dev_personas_for_staff_have_an_email_and_sign_in(api, session):
    personas = {p["key"]: p for p in (await api.get(f"{API}/dev/personas")).json()}
    assert personas["moderator"]["email"] == "sana.team@demo.trustlink.test"
    assert personas["moderator2"]["email"] == "hedi.team@demo.trustlink.test"
    assert personas["admin"]["email"] == "nour.team@demo.trustlink.test"
    assert personas["moderator"]["phone"] == "" and personas["buyer_amira"]["email"] is None
    r = await api.post(f"{API}/dev/login-as", json={"key": "admin"})
    assert r.status_code == 200 and r.json()["role"] == "admin"
    assert (await api.get(f"{API}/me", headers=bearer(r.json()))).status_code == 200
    again = await staff_in(api, "nour.team@demo.trustlink.test", "TrustDemo#2026")
    assert again.status_code == 200
    mail = (await api.get(f"{API}/dev/inbox", params={"persona": "admin"})).json()
    assert mail == []
