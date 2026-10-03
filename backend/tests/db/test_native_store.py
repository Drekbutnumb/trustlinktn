"""A store born on TrustLinkTN (build map STO-1, STO-2, STO-3, STO-9): sign-up, e-mail
verification (link or code), guards, "verification_kind" in every store answer, the order
limit of a new store, a page elsewhere added later, and a native period never re-checked."""

import re
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select, update

from app.core.config import get_settings
from app.core.crypto import get_crypto
from app.core.errors import AppError
from app.models.commerce import Order
from app.models.identity import Identifier, Profile
from app.models.images import Notification
from app.models.ownership import NATIVE_VALID_UNTIL, OwnershipChallenge, OwnershipPeriod
from app.models.stores import StoreDetails
from app.models.system import Setting
from app.models.users import EmailToken, User
from app.services import maintenance
from app.services.email_verification import EmailVerificationService
from app.services.identity.normalize import mask_phone, normalize_phone
from app.services.identity.service import IdentityService
from app.services.my_store import resolve_my_store
from app.services.native_store import (
    NativeStoreExistsError,
    NativeStoreService,
    name_key,
    name_similarity,
    slug_for,
)
from app.services.ownership import OwnershipService
from tests.db.test_guarantees import phone_leaks, phone_pattern
from tests.signup_flow import bearer, signup_flow, signup_form_for, signup_token

API = "/api/v1"
OWNER, OTHER, THIRD, BUYER = "22 123 456", "23 456 789", "24 555 666", "29 111 222"
NAME = "Maison Yasmine"
SLUG = "maison-yasmine"
NATIVE_URL = f"https://trustlink.tn/stores/{SLUG}"
IG_URL = "https://www.instagram.com/chic_corner_tn/"


def err(r) -> str:
    return r.json()["error"]["code"]


async def born_here(api, sms, phone: str = OWNER, name: str | None = NAME, **extra) -> dict:
    """Sign up a store born here; returns the sign-up answer."""
    return await signup_flow(
        api, sms, phone, account_type="store", store_kind="here", store_name=name, **extra
    )


def link_and_code(text: str) -> tuple[str, str]:
    token = re.search(r"/verify-email\?token=(\S+)", text).group(1)
    code = re.search(r"^(?!.*https?://).*?(\d{6})\s*$", text, re.M).group(1)
    return token, code


async def send_mail(session, mail, user_id: str) -> tuple[str, str]:
    """Run the sign-up's `email.verify` job: (link token, 6-digit code) of the e-mail."""
    svc = EmailVerificationService(session, get_crypto(), mail, get_settings())
    assert await svc.run_job(uuid.UUID(user_id)) == "sent"
    await session.commit()
    return link_and_code(mail.sent[-1][2])


async def verified_native(api, sms, session, mail, phone: str = OWNER, name: str = NAME) -> dict:
    body = await born_here(api, sms, phone, name)
    token, _ = await send_mail(session, mail, body["user_id"])
    r = await api.post(f"{API}/auth/email/verify", json={"token": token})
    assert r.status_code == 200, r.text
    assert r.json() == {"verified": True, "native_store_verified": True}
    return body


async def challenges_of(session, profile_id) -> list[OwnershipChallenge]:
    return list(
        await session.scalars(
            select(OwnershipChallenge)
            .where(OwnershipChallenge.profile_id == uuid.UUID(str(profile_id)))
            .order_by(OwnershipChallenge.created_at, OwnershipChallenge.id)
            .execution_options(populate_existing=True)
        )
    )


async def periods_of(session, profile_id) -> list[OwnershipPeriod]:
    return list(
        await session.scalars(
            select(OwnershipPeriod)
            .where(OwnershipPeriod.profile_id == uuid.UUID(str(profile_id)))
            .execution_options(populate_existing=True)
        )
    )


async def user_row(session, user_id) -> User:
    return await session.scalar(
        select(User)
        .where(User.id == uuid.UUID(str(user_id)))
        .execution_options(populate_existing=True)
    )


# ---------- helpers ----------


def test_names_compare_on_a_matching_key():
    assert name_key("Chic-Côrner_TN !") == "chiccornertn"
    assert name_similarity(name_key("Chic Corner"), name_key("chic_corner_tn")) >= 0.85
    assert name_similarity(name_key("Maison Yasmine"), name_key("Dar Zina")) < 0.5
    assert name_similarity("", "abc") == 0.0
    assert slug_for("  Chic Côrner !! Boutique ") == "chic-corner-boutique"
    assert slug_for("متجر الياسمين") == "store"  # no latin letter: a neutral slug


# ---------- sign-up ----------


async def test_signup_here_creates_the_store_waiting_for_the_email(api, sms, session):
    body = await born_here(api, sms, name="  Maison    Yasmine ")
    assert body["store_challenge"] is None
    native = body["native_store"]
    assert native["slug"] == SLUG and native["url"] == NATIVE_URL
    assert native["name"] == NAME

    profile = await session.get(Profile, uuid.UUID(native["profile_id"]))
    assert (profile.platform_code, profile.current_handle, profile.url) == (
        "trustlinktn",
        SLUG,
        NATIVE_URL,
    )
    ident = await session.get(Identifier, profile.identifier_id)
    crypto = get_crypto()
    assert ident.type_code == "profile"
    assert ident.value_hmac == crypto.hmac("profile", f"trustlinktn:handle:{SLUG}")
    details = await session.get(StoreDetails, profile.id)
    assert details.name == NAME and str(details.owner_user_id) == body["user_id"]
    assert details.status == "in_preparation"

    [challenge] = await challenges_of(session, profile.id)
    assert (challenge.method, challenge.status) == ("email", "pending")
    assert challenge.code.startswith("TL-") and str(challenge.user_id) == body["user_id"]
    hours = 48  # setting email_token_ttl_hours
    left = challenge.expires_at - datetime.now(UTC)
    assert timedelta(hours=hours) - timedelta(minutes=5) < left <= timedelta(hours=hours)
    assert await periods_of(session, profile.id) == []

    user = await user_row(session, body["user_id"])
    assert user.account_type == "store" and user.email_verified_at is None
    ref = await resolve_my_store(session, user)
    assert ref.kind == "here" and ref.profile.id == profile.id and not ref.verified
    r = await api.get(f"{API}/stores/mine", headers=bearer(body))
    assert r.status_code == 200 and r.json() == []
    # Its challenge says what to do (no code to put in a bio).
    r = await api.get(f"{API}/me/ownership-challenges", headers=bearer(body))
    [mine] = r.json()
    assert mine["method"] == "email" and "e-mail" in mine["instructions"]


async def test_signup_here_errors_write_nothing(api, sms, session, signup, verified_stores):
    # A verified store with a page elsewhere, and a verified store born here.
    _, other_id = await signup(OTHER)
    ident, _ = await IdentityService(session, get_crypto()).add("profile", IG_URL)
    ig = await session.scalar(select(Profile).where(Profile.identifier_id == ident.id))
    challenge = OwnershipChallenge(
        user_id=uuid.UUID(other_id),
        profile_id=ig.id,
        code="TL-AAAAAA",
        status="verified",
        method="bio_code",
        expires_at=datetime.now(UTC),
    )
    session.add(challenge)
    await session.flush()
    session.add(
        OwnershipPeriod(
            profile_id=ig.id,
            user_id=uuid.UUID(other_id),
            challenge_id=challenge.id,
            started_at=datetime.now(UTC),
            valid_until=datetime.now(UTC) + timedelta(days=90),
        )
    )
    await session.commit()
    users = await session.scalar(select(func.count()).select_from(User))
    profiles = await session.scalar(select(func.count()).select_from(Profile))

    token = await signup_token(api, sms, OWNER)

    async def submit(**fields):
        form = signup_form_for(OWNER, account_type="store", store_kind="here", **fields)
        return await api.post(f"{API}/auth/signup", json={"signup_token": token, **form})

    for fields, status, code in (
        ({}, 422, "store_name_required"),
        ({"store_name": "    "}, 422, "store_name_required"),
        ({"store_name": "ab"}, 422, "store_name_invalid"),
        ({"store_name": "!!! ???"}, 422, "store_name_invalid"),
        ({"store_name": "Maison 22 123 456"}, 422, "phone_number_not_allowed"),
        ({"store_name": "Not a scammer shop"}, 422, "accusation_not_allowed"),
        ({"store_name": "Chic Corner"}, 409, "store_name_taken"),  # @chic_corner_tn
        ({"store_name": "CHIC-CORNER.TN"}, 409, "store_name_taken"),
        ({"store_name": NAME, "store_url": IG_URL}, 422, "store_url_not_allowed"),
    ):
        r = await submit(**fields)
        assert r.status_code == status, (fields, r.text)
        assert err(r) == code, (fields, r.text)
        field = "store_url" if code == "store_url_not_allowed" else "store_name"
        assert r.json()["error"]["field"] == field, (fields, r.text)

    session.add(Setting(key="store_name_max_length", value=10))
    await session.commit()
    r = await submit(store_name="Maison Yasmine")  # 14 > 10
    assert r.status_code == 422 and err(r) == "store_name_invalid"
    assert await session.scalar(select(func.count()).select_from(User)) == users
    assert await session.scalar(select(func.count()).select_from(Profile)) == profiles
    # "page" (or no kind) with a TrustLinkTN store link: not a page elsewhere.
    r = await api.post(
        f"{API}/auth/signup",
        json={
            "signup_token": token,
            **signup_form_for(OWNER, account_type="store", store_url=NATIVE_URL),
        },
    )
    assert r.status_code == 422 and err(r) == "not_a_store"
    assert await session.scalar(select(func.count()).select_from(Profile)) == profiles


async def test_names_close_to_a_verified_native_store_are_taken(api, sms, session, mail):
    await verified_native(api, sms, session, mail)
    token = await signup_token(api, sms, OTHER)
    for name in ("maison-yasmine", "Maison Yasmina", "MAISON  YÂSMINE!"):
        form = signup_form_for(OTHER, account_type="store", store_kind="here", store_name=name)
        r = await api.post(f"{API}/auth/signup", json={"signup_token": token, **form})
        assert r.status_code == 409 and err(r) == "store_name_taken", (name, r.text)
    body = await born_here(api, sms, OTHER, "Dar Zina")
    assert body["native_store"]["slug"] == "dar-zina"


async def test_a_name_holding_a_verified_name_is_taken(api, sms, session, mail):
    """ "Chic Store Officiel" is "Chic Store" plus a word: it looks like that store; Arabic
    letter variants and the stretching stroke don't make a different name either."""
    await verified_native(api, sms, session, mail, OWNER, "Maison Yasmine")
    await verified_native(api, sms, session, mail, THIRD, "مكتبة النور")
    token = await signup_token(api, sms, OTHER)
    for name in ("Maison Yasmine Officiel", "La Maison Yasmine Tunis", "مكتبــه النور"):
        form = signup_form_for(OTHER, account_type="store", store_kind="here", store_name=name)
        r = await api.post(f"{API}/auth/signup", json={"signup_token": token, **form})
        assert r.status_code == 409 and err(r) == "store_name_taken", name
    body = await born_here(api, sms, OTHER, "Maison Kenza")  # a different name is free
    assert body["native_store"]["slug"] == "maison-kenza"


async def test_the_code_typed_with_arabic_digits_works(api, sms, session, mail):
    body = await born_here(api, sms)
    _, code = await send_mail(session, mail, body["user_id"])
    arabic = code.translate(str.maketrans("0123456789", "٠١٢٣٤٥٦٧٨٩"))
    r = await api.post(f"{API}/auth/email/verify-code", json={"code": arabic}, headers=bearer(body))
    assert r.status_code == 200, r.text
    assert r.json() == {"verified": True, "native_store_verified": True}


async def test_slugs_are_unique(api, sms, session):
    # A store waiting for its e-mail holds its name; once its e-mail link has run out it
    # doesn't any more, but its link stays its own: the second one gets "-2".
    first = await born_here(api, sms, OWNER, NAME)
    token = await signup_token(api, sms, OTHER)
    form = signup_form_for(OTHER, account_type="store", store_kind="here", store_name=NAME)
    r = await api.post(f"{API}/auth/signup", json={"signup_token": token, **form})
    assert r.status_code == 409 and err(r) == "store_name_taken"
    await session.execute(
        update(OwnershipChallenge)
        .where(OwnershipChallenge.profile_id == uuid.UUID(first["native_store"]["profile_id"]))
        .values(expires_at=datetime.now(UTC) - timedelta(minutes=1))
    )
    await session.commit()
    second = await born_here(api, sms, OTHER, NAME + " ")
    assert first["native_store"]["slug"] == SLUG
    assert second["native_store"]["slug"] == f"{SLUG}-2"
    # A link someone already used (e.g. in a claim) is never given to a new store.
    await IdentityService(session, get_crypto()).add(
        "profile", "https://trustlink.tn/stores/dar-zina"
    )
    await session.commit()
    third = await born_here(api, sms, THIRD, "Dar Zina")
    assert third["native_store"]["slug"] == "dar-zina-2"
    assert third["native_store"]["url"] == "https://trustlink.tn/stores/dar-zina-2"


async def test_one_store_born_here_per_account(api, sms, session):
    body = await born_here(api, sms)
    user = await user_row(session, body["user_id"])
    with pytest.raises(NativeStoreExistsError) as exc:
        await NativeStoreService(session, get_crypto()).create(user, "Another Name")
    assert exc.value.status_code == 409 and exc.value.code == "native_store_exists"
    await session.rollback()


async def test_a_later_store_of_a_confirmed_account_is_verified_at_once(
    api, sms, session, mail, signup
):
    _, user_id = await signup(OTHER)  # a buyer
    token, _ = await send_mail(session, mail, user_id)
    assert (await api.post(f"{API}/auth/email/verify", json={"token": token})).status_code == 200
    user = await user_row(session, user_id)
    store = await NativeStoreService(session, get_crypto()).create(user, "Dar Zina")
    await session.commit()
    [period] = await periods_of(session, store.profile.id)
    assert (period.verification_kind, period.valid_until) == ("native", NATIVE_VALID_UNTIL)


# ---------- e-mail confirmation ----------


async def test_the_email_link_verifies_the_store(api, sms, session, mail):
    body = await born_here(api, sms)
    profile_id = uuid.UUID(body["native_store"]["profile_id"])
    token, code = await send_mail(session, mail, body["user_id"])
    assert len(code) == 6 and code.isdigit()
    # The challenge lives as long as the e-mail's link.
    link_row = await session.scalar(
        select(EmailToken).where(EmailToken.user_id == uuid.UUID(body["user_id"])).limit(1)
    )
    [challenge] = await challenges_of(session, profile_id)
    assert challenge.expires_at == link_row.expires_at

    r = await api.post(f"{API}/auth/email/verify", json={"token": token})
    assert r.status_code == 200, r.text
    assert r.json() == {"verified": True, "native_store_verified": True}

    [challenge] = await challenges_of(session, profile_id)
    assert challenge.status == "verified" and challenge.decided_at is not None
    [period] = await periods_of(session, profile_id)
    assert period.verification_kind == "native" and period.valid_until == NATIVE_VALID_UNTIL
    assert str(period.user_id) == body["user_id"] and period.challenge_id == challenge.id
    assert period.ended_at is None
    assert datetime.now(UTC) - period.started_at < timedelta(minutes=5)
    [note] = (
        await session.scalars(
            select(Notification).where(Notification.user_id == uuid.UUID(body["user_id"]))
        )
    ).all()
    assert (note.kind, note.payload) == ("store.verified", {"profile_id": str(profile_id)})

    [mine] = (await api.get(f"{API}/stores/mine", headers=bearer(body))).json()
    assert mine["verification_kind"] == "native" and mine["valid_until"] is None
    assert mine["active"] is True and mine["store"]["platform"] == "trustlinktn"
    user = await user_row(session, body["user_id"])
    ref = await resolve_my_store(session, user)
    assert ref.kind == "here" and ref.verified

    # Second click: still confirmed, nothing changes.
    r = await api.post(f"{API}/auth/email/verify", json={"token": token})
    assert r.json() == {"verified": True, "native_store_verified": True}
    assert len(await periods_of(session, profile_id)) == 1
    # The code of the same e-mail: the address is already confirmed.
    r = await api.post(f"{API}/auth/email/verify-code", json={"code": code}, headers=bearer(body))
    assert r.status_code == 409 and err(r) == "email_already_verified"


async def test_the_email_code_verifies_the_store(api, sms, session, mail):
    body = await born_here(api, sms)
    profile_id = body["native_store"]["profile_id"]
    _, code = await send_mail(session, mail, body["user_id"])
    r = await api.post(f"{API}/auth/email/verify-code", json={"code": code}, headers=bearer(body))
    assert r.status_code == 200, r.text
    assert r.json() == {"verified": True, "native_store_verified": True}
    user = await user_row(session, body["user_id"])
    assert user.email_verified_at is not None
    [period] = await periods_of(session, profile_id)
    assert period.verification_kind == "native"
    r = await api.post(f"{API}/auth/email/verify-code", json={"code": code}, headers=bearer(body))
    assert r.status_code == 409 and err(r) == "email_already_verified"
    # Signed-in only, 6 digits only.
    r = await api.post(f"{API}/auth/email/verify-code", json={"code": code})
    assert r.status_code == 401
    r = await api.post(
        f"{API}/auth/email/verify-code", json={"code": "12a456"}, headers=bearer(body)
    )
    assert r.status_code == 422


async def test_a_buyer_confirms_by_code_without_a_store(api, sms, session, mail, signup):
    headers, user_id = await signup(OTHER)
    _, code = await send_mail(session, mail, user_id)
    r = await api.post(f"{API}/auth/email/verify-code", json={"code": code}, headers=headers)
    assert r.status_code == 200 and r.json() == {"verified": True, "native_store_verified": False}


async def test_wrong_expired_and_replaced_codes(api, sms, session, mail):
    body = await born_here(api, sms)
    headers, user_id = bearer(body), uuid.UUID(body["user_id"])
    first_link, first = await send_mail(session, mail, body["user_id"])

    async def post(code):
        return await api.post(f"{API}/auth/email/verify-code", json={"code": code}, headers=headers)

    wrong = f"{(int(first) + 1) % 10**6:06d}"
    r = await post(wrong)
    assert r.status_code == 400 and err(r) == "email_code_invalid"

    # Replaced by a new e-mail: the old link and code stop working, the new ones work.
    r = await api.post(f"{API}/auth/email/resend", headers=headers)
    assert r.status_code == 202, r.text
    second_link, second = link_and_code(mail.sent[-1][2])
    if second != first:  # (one chance in a million to get the same code again)
        r = await post(first)
        assert r.status_code == 400 and err(r) == "email_code_invalid"
    r = await api.post(f"{API}/auth/email/verify", json={"token": first_link})
    assert r.status_code == 400 and err(r) == "email_token_invalid"
    # The store's challenge follows the newest e-mail.
    [challenge] = await challenges_of(session, body["native_store"]["profile_id"])
    newest = await session.scalar(
        select(func.max(EmailToken.expires_at)).where(EmailToken.user_id == user_id)
    )
    assert challenge.expires_at == newest and challenge.status == "pending"

    # Expired: refused.
    await session.execute(
        update(EmailToken)
        .where(EmailToken.user_id == user_id)
        .values(expires_at=datetime.now(UTC) - timedelta(minutes=1))
    )
    await session.commit()
    r = await post(second)
    assert r.status_code == 400 and err(r) == "email_code_invalid"
    r = await api.post(f"{API}/auth/email/verify", json={"token": second_link})
    assert r.status_code == 400 and err(r) == "email_token_invalid"
    user = await user_row(session, user_id)
    assert user.email_verified_at is None
    assert await periods_of(session, body["native_store"]["profile_id"]) == []


async def test_codes_are_rate_limited_per_account(api, sms, session, mail):
    body = await born_here(api, sms)
    headers = bearer(body)
    _, code = await send_mail(session, mail, body["user_id"])
    wrong = f"{(int(code) + 1) % 10**6:06d}"
    for _ in range(5):
        r = await api.post(f"{API}/auth/email/verify-code", json={"code": wrong}, headers=headers)
        assert r.status_code == 400 and err(r) == "email_code_invalid"
    # The 6th try in the hour is refused, even with the right code.
    r = await api.post(f"{API}/auth/email/verify-code", json={"code": code}, headers=headers)
    assert r.status_code == 429 and err(r) == "rate_limited"
    assert r.headers["Retry-After"]
    assert (await user_row(session, body["user_id"])).email_verified_at is None


async def test_another_accounts_code_does_nothing(api, sms, session, mail):
    a = await born_here(api, sms, OWNER, NAME)
    b = await born_here(api, sms, OTHER, "Dar Zina")
    _, code_a = await send_mail(session, mail, a["user_id"])
    _, code_b = await send_mail(session, mail, b["user_id"])
    while code_b == code_a:  # make sure B's own code is a different one
        r = await api.post(f"{API}/auth/email/resend", headers=bearer(b))
        _, code_b = link_and_code(mail.sent[-1][2])
    r = await api.post(f"{API}/auth/email/verify-code", json={"code": code_a}, headers=bearer(b))
    assert r.status_code == 400 and err(r) == "email_code_invalid"
    # Nor can a code be sent as a link ("<user_id>:<code>" is how codes are kept).
    r = await api.post(f"{API}/auth/email/verify", json={"token": f"{a['user_id']}:{code_a}"})
    assert r.status_code == 400 and err(r) == "email_token_invalid"
    for body in (a, b):
        assert (await user_row(session, body["user_id"])).email_verified_at is None
        assert await periods_of(session, body["native_store"]["profile_id"]) == []
    # A's own code still works for A.
    r = await api.post(f"{API}/auth/email/verify-code", json={"code": code_a}, headers=bearer(a))
    assert r.status_code == 200 and r.json()["native_store_verified"] is True


async def test_a_late_confirmation_still_verifies_the_store(api, sms, session, mail):
    body = await born_here(api, sms)
    profile_id = body["native_store"]["profile_id"]
    token, _ = await send_mail(session, mail, body["user_id"])
    # The hourly job expired the challenge (its time is up) before the link was used.
    await session.execute(
        update(OwnershipChallenge)
        .where(OwnershipChallenge.profile_id == uuid.UUID(profile_id))
        .values(expires_at=datetime.now(UTC) - timedelta(minutes=1))
    )
    await session.commit()
    assert await maintenance.expire_ownership_challenges(session) == 1
    await session.commit()
    r = await api.post(f"{API}/auth/email/verify", json={"token": token})
    assert r.json() == {"verified": True, "native_store_verified": True}
    old, new = await challenges_of(session, profile_id)
    assert (old.status, new.status, new.method) == ("expired", "verified", "email")
    [period] = await periods_of(session, profile_id)
    assert period.challenge_id == new.id and period.verification_kind == "native"


async def test_a_resend_reopens_an_expired_challenge(api, sms, session, mail):
    body = await born_here(api, sms)
    profile_id = body["native_store"]["profile_id"]
    await send_mail(session, mail, body["user_id"])
    await session.execute(
        update(OwnershipChallenge)
        .where(OwnershipChallenge.profile_id == uuid.UUID(profile_id))
        .values(status="expired")
    )
    await session.commit()
    r = await api.post(f"{API}/auth/email/resend", headers=bearer(body))
    assert r.status_code == 202
    _, code = link_and_code(mail.sent[-1][2])
    old, new = await challenges_of(session, profile_id)
    assert (old.status, new.status, new.method) == ("expired", "pending", "email")
    r = await api.post(f"{API}/auth/email/verify-code", json={"code": code}, headers=bearer(body))
    assert r.json()["native_store_verified"] is True
    [period] = await periods_of(session, profile_id)
    assert period.challenge_id == new.id


# ---------- verification_kind in store answers ----------


async def test_every_store_answer_says_how_it_was_verified(
    api, sms, session, mail, signup, verified_stores
):
    body = await verified_native(api, sms, session, mail)
    owner = bearer(body)
    social_headers, social_id = await signup(OTHER)
    social = await verified_stores.add(uuid.UUID(social_id))
    pending = await born_here(api, sms, THIRD, "Dar Zina")

    async def lookup(url):
        r = await api.post(f"{API}/lookup/store", json={"url": url})
        assert r.status_code == 200, r.text
        return r.json()["store"]

    facts = await lookup(NATIVE_URL)
    assert facts["owner_verified"] is True and facts["verification_kind"] == "native"
    assert facts["current_handle"] == SLUG
    facts = await lookup(social.url)
    assert facts["owner_verified"] is True and facts["verification_kind"] == "social"
    facts = await lookup(pending["native_store"]["url"])
    assert facts["owner_verified"] is False and facts["verification_kind"] is None

    [mine] = (await api.get(f"{API}/stores/mine", headers=social_headers)).json()
    assert mine["verification_kind"] == "social" and mine["valid_until"] is not None

    # Trust card.
    r = await api.post(f"{API}/stores/cards", json={}, headers=owner)
    assert r.status_code == 201, r.text
    card = (await api.get(f"{API}/public/cards/{r.json()['slug']}")).json()
    assert card["verification_kind"] == "native" and card["verified_until"] is None
    r = await api.post(f"{API}/stores/cards", json={}, headers=social_headers)
    card = (await api.get(f"{API}/public/cards/{r.json()['slug']}")).json()
    assert card["verification_kind"] == "social" and card["verified_until"] is not None

    # Community store page (header card + facts).
    profile_id = body["native_store"]["profile_id"]
    r = await api.get(f"{API}/stores/{profile_id}/page", headers=owner)
    assert r.status_code == 200, r.text
    page = r.json()
    assert page["store"]["verified"] is True and page["store"]["verification_kind"] == "native"
    assert page["facts"]["verification_kind"] == "native"


# ---------- order limit (STO-3) ----------


def order_body(**extra) -> dict:
    return {
        "buyer_phone": BUYER,
        "items": [{"name": "Foulard en lin", "qty": 1, "unit_price": "35"}],
        "payment_method": "cod",
        "city": "Sousse",
        **extra,
    }


async def test_a_new_store_born_here_has_few_open_orders(api, sms, session, mail):
    body = await verified_native(api, sms, session, mail)
    owner = bearer(body)

    async def create():
        return await api.post(f"{API}/orders", json=order_body(), headers=owner)

    async def move(order_id, *statuses):
        for s in statuses:
            r = await api.post(f"{API}/orders/{order_id}/status", json={"status": s}, headers=owner)
            assert r.status_code == 200, r.text

    ids = []
    for _ in range(5):
        r = await create()
        assert r.status_code == 201, r.text
        ids.append(r.json()["order"]["id"])
    r = await create()
    assert r.status_code == 409 and err(r) == "new_store_order_limit"
    assert r.json()["error"]["open_orders_max"] == 5
    assert r.json()["error"]["finished_orders_to_unlock"] == 3

    # A cancelled order frees a place.
    await move(ids[0], "cancelled")
    r = await create()
    assert r.status_code == 201, r.text
    ids.append(r.json()["order"]["id"])
    assert err(await create()) == "new_store_order_limit"

    # Two delivered: still a new store (5 open at most).
    await move(ids[1], "confirmed", "shipped", "delivered")
    await move(ids[2], "confirmed", "shipped", "delivered")
    for _ in range(2):
        assert (await create()).status_code == 201
    assert err(await create()) == "new_store_order_limit"
    # Three marked delivered by the store alone are not enough: the buyers must say so
    # (else a new store could lift its own cap with orders to anyone).
    await move(ids[3], "confirmed", "shipped", "delivered")
    assert (await create()).status_code == 201  # one open place freed, the cap still holds
    assert err(await create()) == "new_store_order_limit"
    await session.execute(
        update(Order)
        .where(Order.id.in_([uuid.UUID(i) for i in ids[1:4]]))
        .values(buyer_received_at=datetime.now(UTC))
    )
    await session.commit()
    for _ in range(4):
        r = await create()
        assert r.status_code == 201, r.text
    running = await session.scalar(
        select(func.count())
        .select_from(Order)
        .where(Order.status.in_(("pending_confirmation", "confirmed", "shipped")))
    )
    assert running > 5


async def test_a_store_with_a_page_elsewhere_has_no_order_limit(api, signup, verified_stores):
    owner, owner_id = await signup(OWNER)
    await verified_stores.add(uuid.UUID(owner_id), days_ago=0)
    for _ in range(7):
        r = await api.post(f"{API}/orders", json=order_body(), headers=owner)
        assert r.status_code == 201, r.text


# ---------- a page elsewhere, later (STO-9) ----------


async def test_a_store_born_here_can_verify_a_page_elsewhere(api, sms, session, mail):
    body = await verified_native(api, sms, session, mail)
    owner = bearer(body)
    native_id = uuid.UUID(body["native_store"]["profile_id"])
    r = await api.post(f"{API}/stores/ownership", json={"url": IG_URL}, headers=owner)
    assert r.status_code == 201, r.text
    started = r.json()
    assert started["challenge"]["method"] is None
    assert "bio" in started["challenge"]["instructions"]
    challenge = await session.get(OwnershipChallenge, uuid.UUID(started["challenge"]["id"]))
    await OwnershipService(session, get_crypto()).record_check(
        challenge, "ok", f"Boutique en ligne - {challenge.code}"
    )
    await session.commit()

    ig = await session.get(Profile, challenge.profile_id)
    [social] = await periods_of(session, ig.id)
    days = (social.valid_until - social.started_at).days
    assert social.verification_kind == "social" and days == 90
    [native] = await periods_of(session, native_id)
    assert native.verification_kind == "native" and native.valid_until == NATIVE_VALID_UNTIL

    mine = {
        s["store"]["platform"]: s
        for s in (await api.get(f"{API}/stores/mine", headers=owner)).json()
    }
    assert mine["trustlinktn"]["verification_kind"] == "native"
    assert mine["instagram"]["verification_kind"] == "social"
    assert mine["instagram"]["valid_until"] is not None
    # The store's details stay on the store born here.
    user = await user_row(session, body["user_id"])
    ref = await resolve_my_store(session, user)
    assert ref.kind == "here" and ref.profile.id == native_id
    r = await api.post(f"{API}/lookup/store", json={"url": IG_URL})
    assert r.json()["store"]["verification_kind"] == "social"


# ---------- a native period is never re-checked ----------


async def test_a_native_period_never_expires_and_is_never_rechecked(
    api, sms, session, mail, signup
):
    session.add(Setting(key="ownership_valid_days", value=1))
    await session.commit()
    pending = await born_here(api, sms, THIRD, "Dar Zina")
    body = await verified_native(api, sms, session, mail)
    owner = bearer(body)
    profile_id = uuid.UUID(body["native_store"]["profile_id"])

    # No code verification of a store born here: not by its owner, not by anyone else.
    stranger, stranger_id = await signup(OTHER)
    for headers in (owner, stranger):
        r = await api.post(f"{API}/stores/ownership", json={"url": NATIVE_URL}, headers=headers)
        assert r.status_code == 422 and err(r) == "not_a_store", r.text
    # Its e-mail challenge can't be checked automatically or by a screenshot.
    [waiting] = await challenges_of(session, pending["native_store"]["profile_id"])
    third = bearer(pending)
    r = await api.post(f"{API}/stores/ownership/{waiting.id}/check", headers=third)
    assert r.status_code == 400 and err(r) == "challenge_closed"
    r = await api.post(
        f"{API}/stores/ownership/{waiting.id}/screenshot",
        json={"evidence_id": str(uuid.uuid4())},
        headers=third,
    )
    assert r.status_code == 400 and err(r) == "challenge_closed"

    # The jobs around ownership leave it alone.
    await maintenance.expire_ownership_challenges(session)
    await session.commit()
    # A re-grant never re-dates it (whatever ownership_valid_days says)...
    [challenge] = await challenges_of(session, profile_id)
    svc = OwnershipService(session, get_crypto())
    await svc._grant(challenge, decided_by=None)
    await session.commit()
    # ...and nobody else can take it.
    intruder = OwnershipChallenge(
        user_id=uuid.UUID(stranger_id),
        profile_id=profile_id,
        code="TL-ZZZZZZ",
        expires_at=datetime.now(UTC) + timedelta(hours=1),
    )
    session.add(intruder)
    await session.flush()
    with pytest.raises(AppError) as exc:
        await svc._grant(intruder, decided_by=None)
    assert exc.value.code == "store_already_verified"
    await session.rollback()

    [period] = await periods_of(session, profile_id)
    assert period.verification_kind == "native" and period.valid_until == NATIVE_VALID_UNTIL
    assert period.ended_at is None and period.ended_reason is None
    stores = await svc.my_stores(await user_row(session, body["user_id"]))
    assert [s.profile.id for s in stores] == [profile_id] and stores[0].active


# ---------- guarantee: no store answer shows the owner's phone ----------


async def test_no_store_answer_shows_the_owners_phone(api, sms, session, mail):
    body = await born_here(api, sms)
    owner = bearer(body)
    texts = [str(body["native_store"])]
    token, _ = await send_mail(session, mail, body["user_id"])
    r = await api.post(f"{API}/auth/email/verify", json={"token": token})
    texts.append(r.text)
    texts.append((await api.get(f"{API}/stores/mine", headers=owner)).text)
    texts.append((await api.get(f"{API}/me/ownership-challenges", headers=owner)).text)
    texts.append((await api.post(f"{API}/lookup/store", json={"url": NATIVE_URL})).text)
    card = (await api.post(f"{API}/stores/cards", json={}, headers=owner)).json()
    texts.append((await api.get(f"{API}/public/cards/{card['slug']}")).text)
    profile_id = body["native_store"]["profile_id"]
    texts.append((await api.get(f"{API}/stores/{profile_id}/page", headers=owner)).text)
    texts.append((await api.get(f"{API}/stores/{profile_id}/page")).text)

    known = phone_pattern([normalize_phone(OWNER).removeprefix("+216")])
    masked = mask_phone(normalize_phone(OWNER))
    for text in texts:
        assert phone_leaks(text, None, known) == [], text
        assert masked not in text and masked.split()[-1] not in text, text
