"""Changing the e-mail and the sign-in phone (ACC-3).

Hard rules under test: an e-mail address changes only once the new one is confirmed; a phone moves
only with the SMS code sent to the NEW number, never to a number another account has, and the OLD
number is told; phones stay HMAC + encrypted; an audit row records each move (never the number or
the address); an SMS code never creates an account."""

import re
import uuid
from datetime import UTC, datetime

from sqlalchemy import select, update

from app.core.crypto import get_crypto
from app.models.identity import Identifier, IdentifierEdge, Profile
from app.models.system import AuditLog, Setting
from app.models.users import User
from app.services.email import EmailUnavailableError, email_hmac
from app.services.identity.normalize import mask_phone
from app.services.identity.service import IdentityService
from app.services.native_store import NativeStoreService
from tests.db.account_world import (
    API,
    AUTH,
    PHONE,
    SECOND_PHONE,
    Acct,
    code,
    make_account,
    settings_of,
)
from tests.signup_flow import SIGNUP_PASSWORD, bearer, sign_in, signup_flow

NEW_EMAIL = "brand.new@example.test"
NEW_PHONE = "+21622555666"
THIRD_PHONE = "+21622300402"
ARABIC_DIGITS = str.maketrans("0123456789", "٠١٢٣٤٥٦٧٨٩")


# ---------- helpers ----------


async def ask_email(api, a: Acct, email: str = NEW_EMAIL):
    return await api.post(f"{API}/email/change", json={"email": email}, headers=a.headers)


def read_mail(mail) -> tuple[str, str, str]:
    """(to, link token, 6-digit code) of the last e-mail."""
    to, _, text = mail.sent[-1]
    token = re.search(r"email_token=([A-Za-z0-9_-]+)", text).group(1)
    code_ = re.search(r"\b(\d{6})\b", re.sub(r"https?://\S+", "", text)).group(1)
    return to, token, code_


async def confirm(api, a: Acct, **body):
    return await api.post(f"{API}/email/confirm", json=body, headers=a.headers)


async def audit_rows(session, action: str) -> list[AuditLog]:
    return list(await session.scalars(select(AuditLog).where(AuditLog.action == action)))


async def ask_phone(api, a: Acct, phone: str = NEW_PHONE):
    return await api.post(f"{API}/phone/change/start", json={"phone": phone}, headers=a.headers)


async def verify_phone(api, a: Acct, challenge_id, code_: str):
    return await api.post(
        f"{API}/phone/change/verify",
        json={"challenge_id": str(challenge_id), "code": code_},
        headers=a.headers,
    )


# ---------- e-mail ----------


async def test_the_new_address_is_mailed_and_nothing_changes_until_it_is_confirmed(api, sms, mail):
    a = await make_account(api, sms)
    r = await ask_email(api, a)
    assert r.status_code == 200 and r.json() == {"sent": True}
    to, subject, body = mail.sent[-1]
    assert to == NEW_EMAIL  # the NEW address gets it, not the old one
    assert "TrustLinkTN" in subject and "/settings/account?email_token=" in body
    s = await settings_of(api, a.headers)
    assert s["email"] == a.email and s["email_verified"] is False  # still the old one


async def test_the_link_changes_the_address_and_confirms_it(api, sms, mail, session):
    a = await make_account(api, sms)
    await ask_email(api, a)
    _, token, _ = read_mail(mail)
    r = await confirm(api, a, token=token)
    assert r.status_code == 200, r.text
    assert r.json() == {
        "email": NEW_EMAIL,
        "email_verified": True,
        "native_store_verified": False,
    }
    s = await settings_of(api, a.headers)
    assert s["email"] == NEW_EMAIL and s["email_verified"] is True
    assert s["protection"]["email"] is True and s["protection"]["score"] == 4

    # the new address signs in, the old one no longer does
    ok = await api.post(
        f"{AUTH}/login", json={"identifier": NEW_EMAIL, "password": SIGNUP_PASSWORD}
    )
    assert ok.status_code == 200
    old = await api.post(f"{AUTH}/login", json={"identifier": a.email, "password": SIGNUP_PASSWORD})
    assert old.status_code == 401

    # stored the way every e-mail is: HMAC + ciphertext, never the address itself
    user = await session.get_one(User, a.user_id, populate_existing=True)
    assert user.email_hmac == email_hmac(get_crypto(), NEW_EMAIL)
    assert NEW_EMAIL.encode() not in user.email_encrypted
    rows = await audit_rows(session, "account.email_changed")
    assert len(rows) == 1 and rows[0].actor_id == a.user_id
    assert NEW_EMAIL not in str(rows[0].detail) and a.email not in str(rows[0].detail)


async def test_the_code_works_too_in_any_script_and_with_spaces(api, sms, mail):
    a = await make_account(api, sms)
    await ask_email(api, a)
    _, _, typed = read_mail(mail)
    arabic = typed[:3].translate(ARABIC_DIGITS) + " " + typed[3:].translate(ARABIC_DIGITS)
    r = await confirm(api, a, code=arabic)
    assert r.status_code == 200, r.text
    assert (await settings_of(api, a.headers))["email"] == NEW_EMAIL


async def test_a_wrong_token_or_code_changes_nothing_and_the_right_one_still_works(api, sms, mail):
    a = await make_account(api, sms)
    await ask_email(api, a)
    _, token, typed = read_mail(mail)
    wrong_code = "000000" if typed != "000000" else "111111"
    r = await confirm(api, a, token="x" * 43)
    assert r.status_code == 400 and code(r) == "email_token_invalid"
    r = await confirm(api, a, code=wrong_code)
    assert r.status_code == 400 and code(r) == "email_code_invalid"
    assert (await settings_of(api, a.headers))["email"] == a.email
    assert (await confirm(api, a, token=token)).status_code == 200


async def test_a_link_works_once(api, sms, mail):
    a = await make_account(api, sms)
    await ask_email(api, a)
    _, token, _ = read_mail(mail)
    assert (await confirm(api, a, token=token)).status_code == 200
    r = await confirm(api, a, token=token)
    assert r.status_code == 400 and code(r) == "email_token_invalid"


async def test_only_the_newest_e_mail_works(api, sms, mail):
    a = await make_account(api, sms)
    await ask_email(api, a, "first.try@example.test")
    _, old_token, old_code = read_mail(mail)
    await ask_email(api, a, "second.try@example.test")
    _, token, _ = read_mail(mail)
    assert (await confirm(api, a, token=old_token)).status_code == 400
    assert (await confirm(api, a, code=old_code)).status_code == 400
    assert (await confirm(api, a, token=token)).status_code == 200
    assert (await settings_of(api, a.headers))["email"] == "second.try@example.test"


async def test_a_link_only_works_for_the_account_that_asked(api, sms, mail):
    a = await make_account(api, sms)
    b = await make_account(api, sms, SECOND_PHONE)
    await ask_email(api, a)
    _, token, typed = read_mail(mail)
    assert (await confirm(api, b, token=token)).status_code == 400
    assert (await confirm(api, b, code=typed)).status_code == 400
    assert (await settings_of(api, b.headers))["email"] == b.email
    assert (await confirm(api, a, token=token)).status_code == 200  # hers still works


async def test_confirming_needs_exactly_the_token_or_the_code(api, sms):
    a = await make_account(api, sms)
    for body in ({}, {"token": "t" * 20, "code": "123456"}, {"code": "12"}, {"token": "short"}):
        r = await confirm(api, a, **body)
        assert r.status_code == 422 and code(r) == "invalid_input", body
    assert (await api.post(f"{API}/email/confirm", json={"code": "123456"})).status_code == 401


async def test_an_address_that_is_hers_or_taken_or_wrong_is_refused(api, sms, mail):
    a = await make_account(api, sms)
    b = await make_account(api, sms, SECOND_PHONE)
    r = await ask_email(api, a, a.email.upper())  # hers already (any case)
    assert r.status_code == 409 and code(r) == "email_unchanged"
    r = await ask_email(api, a, b.email)
    assert r.status_code == 409 and code(r) == "email_taken"
    for bad in ("not-an-address", "a@b", "a..b@example.test"):
        r = await ask_email(api, a, bad)
        assert r.status_code == 422 and code(r) == "email_invalid", bad
    assert mail.sent == []  # nothing was sent for any of them


async def test_an_address_taken_while_the_link_waits_is_refused_at_confirmation(api, sms, mail):
    a = await make_account(api, sms)
    await ask_email(api, a)
    _, token, _ = read_mail(mail)
    # someone signs up with that address before she confirms
    await signup_flow(api, sms, SECOND_PHONE, email=NEW_EMAIL)
    r = await confirm(api, a, token=token)
    assert r.status_code == 409 and code(r) == "email_taken"
    assert (await settings_of(api, a.headers))["email"] == a.email


async def test_asking_too_often_is_limited(api, sms, mail, session):
    a = await make_account(api, sms)
    session.add(Setting(key="email_change_per_user_hour", value=2))
    await session.commit()
    for i in range(2):
        assert (await ask_email(api, a, f"try{i}@example.test")).status_code == 200
    r = await ask_email(api, a, "try3@example.test")
    assert r.status_code == 429 and code(r) == "rate_limited"
    assert r.json()["error"]["retry_after_seconds"] > 0


async def test_wrong_tries_at_the_confirmation_are_limited(api, sms, mail):
    a = await make_account(api, sms)
    await ask_email(api, a)
    for _ in range(5):
        assert (await confirm(api, a, code="000000")).status_code == 400
    r = await confirm(api, a, code="000000")
    assert r.status_code == 429


async def test_an_e_mail_server_that_fails_leaves_no_pending_change(api, sms, mail):
    a = await make_account(api, sms)

    async def broken(to, subject, text):
        raise EmailUnavailableError("down")

    mail.send, working = broken, mail.send
    r = await ask_email(api, a)
    assert r.status_code == 503 and code(r) == "email_unavailable"
    mail.send = working
    assert (await confirm(api, a, code="123456")).status_code == 400  # nothing to confirm


async def test_the_e_mail_is_in_her_language(api, sms, mail):
    a = await make_account(api, sms, language="en")
    await ask_email(api, a)
    assert mail.sent[-1][1].startswith("Confirm your new email address")
    r = await api.patch(f"{API}/settings", json={"language": "ar"}, headers=a.headers)
    assert r.status_code == 200
    await ask_email(api, a, "other.try@example.test")
    assert "TrustLinkTN" in mail.sent[-1][1] and "Confirm" not in mail.sent[-1][1]


async def test_a_new_address_verifies_a_store_born_here_that_waited_for_its_e_mail(
    api, sms, mail, session
):
    body = await signup_flow(
        api,
        sms,
        PHONE,
        account_type="store",
        store_kind="here",
        store_name="Maison Yasmine",
    )
    a = Acct(PHONE, uuid.UUID(body["user_id"]), "", "", body)
    user = await session.get_one(User, a.user_id)
    native = NativeStoreService(session, get_crypto())
    assert await native.is_verified(user) is False
    await ask_email(api, a)
    _, token, _ = read_mail(mail)
    r = await confirm(api, a, token=token)
    assert r.status_code == 200 and r.json()["native_store_verified"] is True
    assert await native.is_verified(user) is True


# ---------- phone: the code goes to the NEW number ----------


async def test_the_code_goes_to_the_new_number_and_the_account_keeps_the_old_one(api, sms):
    a = await make_account(api, sms)
    before = len(sms.sent)
    r = await ask_phone(api, a, "22 555 666")  # any usual writing
    assert r.status_code == 200, r.text
    out = r.json()
    assert set(out) == {"challenge_id", "expires_at"}
    assert datetime.fromisoformat(out["expires_at"]) > datetime.now(UTC)
    assert len(sms.sent) == before + 1
    to, text = sms.sent[-1]
    assert to == NEW_PHONE and re.search(r"\d{6}", text)
    assert (await settings_of(api, a.headers))["phone"] == PHONE  # not moved yet


async def test_the_code_moves_the_account_to_the_new_number(api, sms, session):
    a = await make_account(api, sms)
    out = (await ask_phone(api, a)).json()
    typed = sms.last_code()
    r = await verify_phone(api, a, out["challenge_id"], typed)
    assert r.status_code == 200, r.text
    assert r.json() == {"phone": NEW_PHONE}
    assert (await settings_of(api, a.headers))["phone"] == NEW_PHONE

    # the new number signs in to the same account; the old one has none
    again = await sign_in(api, sms, NEW_PHONE)
    assert again["user_id"] == str(a.user_id) and again["is_new"] is False
    old = await api.post(f"{AUTH}/otp/request", json={"phone": PHONE})
    assert old.status_code == 202
    r = await api.post(f"{AUTH}/otp/verify", json={"phone": PHONE, "code": sms.last_code()})
    assert r.status_code == 404 and code(r) == "no_account"  # a code never creates an account


async def test_the_phone_stays_hmac_and_encrypted(api, sms, session):
    a = await make_account(api, sms)
    out = (await ask_phone(api, a)).json()
    await verify_phone(api, a, out["challenge_id"], sms.last_code())
    user = await session.get_one(User, a.user_id, populate_existing=True)
    ident = await session.get_one(Identifier, user.phone_identifier_id)
    crypto = get_crypto()
    assert ident.type_code == "phone"
    assert ident.value_hmac == crypto.hmac("phone", NEW_PHONE)
    assert ident.hmac_key_version == crypto.hmac_version
    assert NEW_PHONE.encode() not in ident.value_encrypted
    assert crypto.decrypt(ident.value_encrypted, aad="phone") == NEW_PHONE


async def test_the_old_number_is_told_without_a_code(api, sms):
    a = await make_account(api, sms)
    out = (await ask_phone(api, a)).json()
    typed = sms.last_code()
    await verify_phone(api, a, out["challenge_id"], typed)
    to, text = sms.sent[-1]
    assert to == PHONE  # the OLD number
    assert mask_phone(NEW_PHONE) in text  # only the end of the new one
    assert NEW_PHONE not in text and typed not in text
    assert not re.search(r"\d{6}", text)  # no code in a notice


async def test_the_notice_is_in_her_language(api, sms):
    a = await make_account(api, sms, language="en")
    out = (await ask_phone(api, a)).json()
    await verify_phone(api, a, out["challenge_id"], sms.last_code())
    assert "sign-in number" in sms.sent[-1][1]


async def test_a_notice_that_fails_never_undoes_the_change(api, sms):
    a = await make_account(api, sms)
    out = (await ask_phone(api, a)).json()
    typed = sms.last_code()
    real_send = sms.send

    async def flaky(phone_e164, message):
        if phone_e164 == PHONE:
            raise RuntimeError("sms provider down")
        await real_send(phone_e164, message)

    sms.send = flaky
    r = await verify_phone(api, a, out["challenge_id"], typed)
    assert r.status_code == 200
    assert (await settings_of(api, a.headers))["phone"] == NEW_PHONE


async def test_the_move_is_audited_without_the_numbers(api, sms, session):
    a = await make_account(api, sms)
    old_id = (await session.get_one(User, a.user_id)).phone_identifier_id
    out = (await ask_phone(api, a)).json()
    await verify_phone(api, a, out["challenge_id"], sms.last_code())
    rows = await audit_rows(session, "account.phone_changed")
    assert len(rows) == 1
    row = rows[0]
    assert row.actor_id == a.user_id and row.target_type == "user"
    user = await session.get_one(User, a.user_id, populate_existing=True)
    assert row.detail == {
        "old_identifier_id": str(old_id),
        "new_identifier_id": str(user.phone_identifier_id),
    }
    assert PHONE[-8:] not in str(row.detail) and NEW_PHONE[-8:] not in str(row.detail)


# ---------- phone: the refusals ----------


async def test_a_number_that_is_not_tunisian_or_not_a_number_is_refused(api, sms):
    a = await make_account(api, sms)
    before = len(sms.sent)
    r = await ask_phone(api, a, "+33 6 12 34 56 78")
    assert r.status_code == 422 and code(r) == "phone_not_tunisian"
    r = await ask_phone(api, a, "hello there")
    assert r.status_code == 422 and code(r) == "invalid_identifier"
    assert len(sms.sent) == before


async def test_her_own_number_is_not_a_change(api, sms):
    a = await make_account(api, sms)
    before = len(sms.sent)
    r = await ask_phone(api, a, "22 300 400")  # hers, written another way
    assert r.status_code == 409 and code(r) == "phone_unchanged"
    assert len(sms.sent) == before


async def test_a_number_of_another_account_is_refused_before_any_code_is_sent(api, sms):
    a = await make_account(api, sms)
    await make_account(api, sms, SECOND_PHONE)
    before = len(sms.sent)
    r = await ask_phone(api, a, SECOND_PHONE)
    assert r.status_code == 409 and code(r) == "phone_taken"
    assert len(sms.sent) == before  # no code to a number that belongs to someone else


async def test_a_number_taken_while_the_code_waits_is_refused_at_verification(api, sms):
    a = await make_account(api, sms)
    out = (await ask_phone(api, a, THIRD_PHONE)).json()
    typed = sms.last_code()
    await make_account(api, sms, THIRD_PHONE)  # someone signs up with it meanwhile
    r = await verify_phone(api, a, out["challenge_id"], typed)
    assert r.status_code == 409 and code(r) == "phone_taken"
    assert (await settings_of(api, a.headers))["phone"] == PHONE


async def test_a_wrong_code_is_refused_then_locks_and_the_right_one_works_before(api, sms):
    a = await make_account(api, sms)
    out = (await ask_phone(api, a)).json()
    typed = sms.last_code()
    wrong = "000000" if typed != "000000" else "111111"
    r = await verify_phone(api, a, out["challenge_id"], wrong)
    assert r.status_code == 401 and code(r) == "otp_invalid"
    assert r.json()["error"]["attempts_left"] == 4
    assert (await settings_of(api, a.headers))["phone"] == PHONE
    assert (await verify_phone(api, a, out["challenge_id"], typed)).status_code == 200


async def test_too_many_wrong_codes_lock_the_challenge(api, sms):
    a = await make_account(api, sms)
    out = (await ask_phone(api, a)).json()
    typed = sms.last_code()
    wrong = "000000" if typed != "000000" else "111111"
    for _ in range(5):
        assert (await verify_phone(api, a, out["challenge_id"], wrong)).status_code == 401
    r = await verify_phone(api, a, out["challenge_id"], typed)  # even the right one
    assert r.status_code == 401 and code(r) == "otp_locked"
    assert (await settings_of(api, a.headers))["phone"] == PHONE


async def test_a_code_works_once(api, sms):
    a = await make_account(api, sms)
    out = (await ask_phone(api, a)).json()
    typed = sms.last_code()
    assert (await verify_phone(api, a, out["challenge_id"], typed)).status_code == 200
    r = await verify_phone(api, a, out["challenge_id"], typed)
    assert r.status_code == 401 and code(r) == "otp_invalid"


async def test_a_challenge_is_hers_only(api, sms):
    a = await make_account(api, sms)
    b = await make_account(api, sms, SECOND_PHONE)
    out = (await ask_phone(api, a)).json()
    typed = sms.last_code()
    r = await verify_phone(api, b, out["challenge_id"], typed)  # the right code, the wrong account
    assert r.status_code == 401 and code(r) == "otp_invalid"
    assert (await settings_of(api, b.headers))["phone"] == SECOND_PHONE
    assert (await verify_phone(api, a, out["challenge_id"], typed)).status_code == 200


async def test_an_unknown_challenge_is_refused(api, sms):
    a = await make_account(api, sms)
    r = await verify_phone(api, a, uuid.uuid4(), "123456")
    assert r.status_code == 401 and code(r) == "otp_invalid"


async def test_only_the_newest_code_works(api, sms):
    a = await make_account(api, sms)
    first = (await ask_phone(api, a)).json()
    first_code = sms.last_code()
    second = (await ask_phone(api, a)).json()
    second_code = sms.last_code()
    assert first["challenge_id"] != second["challenge_id"]
    r = await verify_phone(api, a, first["challenge_id"], first_code)
    assert r.status_code == 401 and code(r) == "otp_invalid"
    assert (await verify_phone(api, a, second["challenge_id"], second_code)).status_code == 200


async def test_a_code_of_another_purpose_does_not_move_the_account(api, sms):
    """The sign-in code of the new number is not a phone-change code."""
    a = await make_account(api, sms)
    out = (await ask_phone(api, a)).json()
    await api.post(f"{AUTH}/otp/request", json={"phone": NEW_PHONE})  # a "login" code, newer
    login_code = sms.last_code()
    r = await verify_phone(api, a, out["challenge_id"], login_code)
    assert r.status_code == 401
    assert (await settings_of(api, a.headers))["phone"] == PHONE


async def test_asking_for_too_many_numbers_is_limited(api, sms, session):
    a = await make_account(api, sms)
    session.add(Setting(key="phone_change_per_user_day", value=2))
    await session.commit()
    assert (await ask_phone(api, a, "22 555 001")).status_code == 200
    assert (await ask_phone(api, a, "22 555 002")).status_code == 200
    r = await ask_phone(api, a, "22 555 003")
    assert r.status_code == 429 and code(r) == "rate_limited"


async def test_a_phone_change_needs_an_active_signed_in_account(api, sms, session):
    a = await make_account(api, sms)
    assert (
        await api.post(f"{API}/phone/change/start", json={"phone": NEW_PHONE})
    ).status_code == 401
    await session.execute(update(User).where(User.id == a.user_id).values(status="suspended"))
    await session.commit()
    r = await ask_phone(api, a)
    assert r.status_code == 403 and code(r) == "account_inactive"
    r = await ask_email(api, a)
    assert r.status_code == 403 and code(r) == "account_inactive"


# ---------- phone: what moves with it ----------


async def test_the_link_between_her_phone_and_her_store_moves_to_the_new_number(api, sms, session):
    """ "This phone and this store are one person" (owner_linked) says it of the new number."""
    a = await make_account(api, sms)
    crypto = get_crypto()
    identity = IdentityService(session, crypto)
    user = await session.get_one(User, a.user_id)
    old_id = user.phone_identifier_id
    store_ident, _ = await identity.add("profile", "https://www.instagram.com/yasmine_shop/")
    await identity.add_edge(old_id, store_ident.id, "owner_linked", source_type="ownership")
    await session.commit()
    assert await identity.cluster_id_of(old_id) == await identity.cluster_id_of(store_ident.id)

    out = (await ask_phone(api, a)).json()
    r = await verify_phone(api, a, out["challenge_id"], sms.last_code())
    assert r.status_code == 200, r.text

    user = await session.get_one(User, a.user_id, populate_existing=True)
    new_id = user.phone_identifier_id
    assert new_id != old_id
    assert await identity.cluster_id_of(new_id) == await identity.cluster_id_of(store_ident.id)
    assert await identity.cluster_id_of(old_id) != await identity.cluster_id_of(store_ident.id)
    edges = list(
        await session.scalars(
            select(IdentifierEdge).where(
                IdentifierEdge.reason_code == "owner_linked", IdentifierEdge.status != "removed"
            )
        )
    )
    assert [{e.identifier_a_id, e.identifier_b_id} for e in edges] == [{new_id, store_ident.id}]
    assert await session.scalar(select(Profile.id).where(Profile.identifier_id == store_ident.id))


async def test_the_old_number_stays_a_number_nobody_owns(api, sms, session):
    """Claims about the old number are about the number: it is not deleted."""
    a = await make_account(api, sms)
    old_id = (await session.get_one(User, a.user_id)).phone_identifier_id
    out = (await ask_phone(api, a)).json()
    await verify_phone(api, a, out["challenge_id"], sms.last_code())
    old = await session.get_one(Identifier, old_id)
    assert old.deleted_at is None
    owner = await session.scalar(select(User.id).where(User.phone_identifier_id == old_id))
    assert owner is None


async def test_her_sessions_survive_a_phone_change(api, sms):
    a = await make_account(api, sms)
    out = (await ask_phone(api, a)).json()
    await verify_phone(api, a, out["challenge_id"], sms.last_code())
    assert (await api.get(f"{API}/settings", headers=a.headers)).status_code == 200
    me = await api.get(API, headers=bearer(a.body))
    assert me.status_code == 200 and me.json()["phone"] != NEW_PHONE  # /me stays masked
