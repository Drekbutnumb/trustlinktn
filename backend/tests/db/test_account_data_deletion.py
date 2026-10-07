"""Settings > Confidentialité > "Supprimer mon compte" (ACC-7): the request (her nickname and her
password), signing in again cancels it (password or SMS code), the nightly job that deletes the
account once the 14 days are over, and what stays. People and stores are invented."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select, update

from app.core.config import get_settings
from app.core.crypto import get_crypto
from app.models.community import Post
from app.models.users import Session, User
from app.services.account_data.deletion import DeletionService
from app.storage import create_s3_client
from tests.db.account_data_world import (
    AUTH,
    PASSWORD,
    Person,
    code,
    make_community,
    make_person,
    new_post,
    relax_limits,
)
from tests.signup_flow import sign_in

pytestmark = pytest.mark.integration

API = "/api/v1/me"


async def ask(api, who: Person, nickname: str | None = None, password: str | None = PASSWORD):
    return await api.post(
        f"{API}/deletion",
        json={"nickname": nickname or who.nickname, "password": password},
        headers=who.headers,
    )


async def login(api, who: Person, password: str = PASSWORD):
    return await api.post(f"{AUTH}/login", json={"identifier": who.phone, "password": password})


async def fresh(session, user_id: uuid.UUID) -> User:
    return await session.scalar(
        select(User).where(User.id == user_id).execution_options(populate_existing=True)
    )


async def past_due(session, user_id: uuid.UUID) -> None:
    """As if the 14 days were over."""
    await session.execute(
        update(User)
        .where(User.id == user_id)
        .values(deletion_due_at=datetime.now(UTC) - timedelta(minutes=1))
    )
    await session.commit()


async def run_job(session, test_bucket) -> int:
    done = await DeletionService(session, None, get_crypto(), get_settings()).finish_due(
        create_s3_client(), test_bucket
    )
    await session.commit()
    return done


async def test_she_types_her_nickname_and_her_password(api, session, signup):
    amira = await make_person(session, signup)
    r = await ask(api, amira, nickname="quelqu_un")
    assert r.status_code == 422 and code(r) == "nickname_mismatch"
    r = await ask(api, amira, password="pas-le-bon-mot-1")
    assert r.status_code == 400 and code(r) == "wrong_password"
    assert (await fresh(session, amira.user_id)).deletion_requested_at is None

    r = await ask(api, amira, nickname=f"@{amira.nickname.upper()}")  # "@" and case ignored
    assert r.status_code == 200, r.text
    due = datetime.fromisoformat(r.json()["due_at"])
    assert timedelta(days=13, hours=23) < due - datetime.now(UTC) <= timedelta(days=14)
    user = await fresh(session, amira.user_id)
    assert user.deletion_requested_at is not None and user.status == "active"
    # every device is signed out
    live = await session.scalars(
        select(Session).where(Session.user_id == amira.user_id, Session.revoked_at.is_(None))
    )
    assert list(live) == []


async def test_signing_in_again_with_the_password_cancels_it_once(api, session, signup):
    amira = await make_person(session, signup)
    assert (await ask(api, amira)).status_code == 200
    r = await login(api, amira)
    assert r.status_code == 200, r.text
    assert r.json()["deletion_cancelled"] is True
    user = await fresh(session, amira.user_id)
    assert user.deletion_requested_at is None and user.deletion_due_at is None
    r = await login(api, amira)
    assert r.status_code == 200 and r.json()["deletion_cancelled"] is False


async def test_an_sms_sign_in_cancels_it_too(api, session, signup, sms):
    amira = await make_person(session, signup)
    assert (await ask(api, amira)).status_code == 200
    body = await sign_in(api, sms, amira.phone)
    assert body["deletion_cancelled"] is True
    assert (await fresh(session, amira.user_id)).deletion_requested_at is None


async def test_past_the_date_she_cannot_sign_in_even_before_the_job(api, session, signup):
    amira = await make_person(session, signup)
    assert (await ask(api, amira)).status_code == 200
    await past_due(session, amira.user_id)
    r = await login(api, amira)
    assert r.status_code == 401 and code(r) == "account_deleted"


async def test_the_job_deletes_the_account_and_keeps_what_must_stay(
    api, session, signup, sms, test_bucket
):
    await relax_limits(session)
    await make_community(session)
    amira = await make_person(session, signup)
    leila = await make_person(session, signup)
    post = await new_post(api, amira, title="Une robe en lin ?")
    assert (await ask(api, amira)).status_code == 200

    assert await run_job(session, test_bucket) == 0  # not yet: 14 days to change her mind
    await past_due(session, amira.user_id)
    assert await run_job(session, test_bucket) == 1
    assert await run_job(session, test_bucket) == 0  # done once

    user = await fresh(session, amira.user_id)
    assert user.status == "deleted" and user.deleted_at is not None
    assert user.nickname is None and user.full_name_encrypted is None
    assert user.email_encrypted is None and user.password_hash is None
    removed = await session.scalar(
        select(Post)
        .where(Post.id == uuid.UUID(post["id"]))
        .execution_options(populate_existing=True)
    )
    assert removed is not None and removed.status == "removed"  # the row stays, hidden

    # she cannot come back: no sign-in, and her old token no longer opens anything
    r = await login(api, amira)
    assert r.status_code == 401
    r = await api.get(API, headers=amira.headers)
    assert r.status_code in (401, 403)
    # her nickname is free again; her number cannot sign up until a moderator frees it
    r = await api.post(f"{AUTH}/signup/start", json={"phone": amira.phone})
    assert r.status_code == 202, r.text
    r = await api.post(
        f"{AUTH}/signup/verify-phone", json={"phone": amira.phone, "code": sms.last_code()}
    )
    assert r.status_code == 409 and code(r) == "phone_account_deleted"
    # the others are not touched
    assert (await fresh(session, leila.user_id)).status == "active"


async def test_a_store_owner_closes_her_store_first(api, session, signup, verified_stores):
    owner = await make_person(session, signup)
    await verified_stores.add(owner.user_id)
    r = await ask(api, owner)
    assert r.status_code == 409 and code(r) == "store_must_close_first"
