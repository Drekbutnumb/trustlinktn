"""Section 9c, part F, the older open items: F3 a moderator frees a deleted account's number,
F4 a closed store's products stay in baskets as "plus en vente", F7 "Traduire" without an AI key.
(F1 masks are in test_section_9c_older_masks, F2 and F5 in test_section_9c_older_notices, F6 the
demo's community names in test_demo_seed.)

Hard rules under test: freeing a number needs staff and a written reason (audit log) and lets the
number sign up again as a new account, never as the old one; a closed store's product cannot be
ordered; a simple reading is never called a translation, never holds a phone number, and a text a
word list cannot read is still "not available". People and stores are invented."""

import uuid

import pytest
from sqlalchemy import select, update

from app.models.catalogue import Product
from app.models.commerce import BasketLine
from app.models.identity import Identifier
from app.models.system import AuditLog
from app.models.users import User
from tests.db.account_data_world import AUTH, code, make_person, relax_limits
from tests.db.catalogue_factory import make_product
from tests.db.market_world import buyer, next_phone, open_store
from tests.db.orders_world import order_body
from tests.db.store_settings_world import set_status
from tests.db.test_account_data_deletion import ask, fresh, past_due, run_job
from tests.db.test_moderation import staff
from tests.signup_flow import signup_flow

pytestmark = pytest.mark.integration

FREE = "/api/v1/moderation/users/{}/free-phone"


# ---------- F3: a moderator frees a deleted account's number ----------


async def delete_account(api, session, who, test_bucket) -> None:
    assert (await ask(api, who)).status_code == 200
    await past_due(session, who.user_id)
    assert await run_job(session, test_bucket) == 1


async def sign_up_attempt(api, sms, phone: str):
    r = await api.post(f"{AUTH}/signup/start", json={"phone": phone})
    assert r.status_code == 202, r.text
    return await api.post(
        f"{AUTH}/signup/verify-phone", json={"phone": phone, "code": sms.last_code()}
    )


async def test_a_moderator_frees_the_number_and_it_signs_up_again(
    api, session, signup, sms, test_bucket
):
    await relax_limits(session)
    amira = await make_person(session, signup)
    await delete_account(api, session, amira, test_bucket)
    r = await sign_up_attempt(api, sms, amira.phone)
    assert r.status_code == 409 and code(r) == "phone_account_deleted"

    mod, _ = await staff(signup, session, next_phone())
    old = await fresh(session, amira.user_id)
    old_identifier = old.phone_identifier_id
    r = await api.post(FREE.format(amira.user_id), json={"reason": "Elle revient"}, headers=mod)
    assert r.status_code == 200, r.text
    assert r.json() == {"user_id": str(amira.user_id), "phone_free": True}

    # the deleted account no longer holds the number: a placeholder no lookup finds
    old = await fresh(session, amira.user_id)
    placeholder = await session.get_one(Identifier, old.phone_identifier_id)
    assert old.status == "deleted" and old.phone_identifier_id != old_identifier
    assert placeholder.deleted_at is not None and placeholder.first_source == "phone_freed"
    # one audit line: who, why, which identifiers (never the number itself)
    [line] = list(
        await session.scalars(select(AuditLog).where(AuditLog.action == "user.free_phone"))
    )
    assert line.target_id == str(amira.user_id) and line.detail["reason"] == "Elle revient"
    assert line.detail["old_identifier_id"] == str(old_identifier)
    assert amira.phone not in str(line.detail)

    # the number signs up again, as a new account on the same number
    body = await signup_flow(api, sms, amira.phone)
    me = (
        await api.get("/api/v1/me", headers={"Authorization": f"Bearer {body['access_token']}"})
    ).json()
    new_user = await session.scalar(select(User).where(User.phone_identifier_id == old_identifier))
    assert new_user is not None and new_user.id != amira.user_id and new_user.status == "active"
    assert me["id"] == str(new_user.id)
    assert (await fresh(session, amira.user_id)).status == "deleted"  # the old one stays deleted

    # a second time: nothing left to free
    r = await api.post(FREE.format(amira.user_id), json={"reason": "Encore une fois"}, headers=mod)
    assert r.status_code == 409 and code(r) == "phone_already_free"


async def test_only_staff_free_a_number_and_only_with_a_reason(
    api, session, signup, sms, test_bucket
):
    await relax_limits(session)
    amira = await make_person(session, signup)
    leila = await make_person(session, signup)
    await delete_account(api, session, amira, test_bucket)
    url = FREE.format(amira.user_id)

    assert (await api.post(url, json={"reason": "Elle revient"})).status_code == 401
    r = await api.post(url, json={"reason": "Elle revient"}, headers=leila.headers)
    assert r.status_code == 403  # a member is not staff

    mod, _ = await staff(signup, session, next_phone())
    r = await api.post(url, json={"reason": "     "}, headers=mod)
    assert r.status_code == 422 and code(r) == "reason_required"
    r = await api.post(url, json={"reason": "ok"}, headers=mod)
    assert r.status_code == 422  # too short for the form
    r = await api.post(FREE.format(uuid.uuid4()), json={"reason": "Inconnu ici"}, headers=mod)
    assert r.status_code == 404
    r = await api.post(FREE.format(leila.user_id), json={"reason": "Elle est active"}, headers=mod)
    assert r.status_code == 409 and code(r) == "account_not_deleted"
    # nothing was freed by the refusals: the number still answers phone_account_deleted
    r = await sign_up_attempt(api, sms, amira.phone)
    assert r.status_code == 409 and code(r) == "phone_account_deleted"
    assert not list(
        await session.scalars(select(AuditLog).where(AuditLog.action == "user.free_phone"))
    )


# ---------- F4: a closed store's products stay in baskets as "plus en vente" ----------


async def test_a_closed_stores_product_stays_unavailable_and_comes_back_on_reopening(
    api, session, signup, verified_stores
):
    await relax_limits(session)
    chic = await open_store(session, signup, verified_stores, name="Chic Store")
    robe = await make_product(session, chic.profile.id, chic.user_id, name="Robe lin beige")
    headers, user_id = await buyer(session, signup)
    session.add(
        BasketLine(
            user_id=user_id,
            product_id=robe.id,
            options={"colour": "beige", "size_clothes": "m"},
            quantity=1,
        )
    )
    await session.commit()

    def only_line(basket: dict) -> tuple[dict, dict]:
        [group] = basket["groups"]
        [line] = group["lines"]
        return group, line

    group, line = only_line((await api.get("/api/v1/me/basket", headers=headers)).json())
    assert line["product"]["available"] is True and line["product"]["unavailable_reason"] is None
    assert group["can_order"] is True

    await set_status(session, chic.profile.id, "closed")
    group, line = only_line((await api.get("/api/v1/me/basket", headers=headers)).json())
    assert line["product"]["available"] is False
    assert line["product"]["unavailable_reason"] == "store_closed"
    assert (group["can_order"], group["blocked"]) == (False, "store_closed")

    # it cannot be ordered, whatever the buyer sends
    r = await api.post("/api/v1/me/orders/market", json=order_body(chic, robe), headers=headers)
    assert r.status_code == 409 and code(r) == "store_closed"

    # a product the Marché stopped showing for another reason says so
    await set_status(session, chic.profile.id, "open")
    await session.execute(update(Product).where(Product.id == robe.id).values(status="paused"))
    await session.commit()
    _, line = only_line((await api.get("/api/v1/me/basket", headers=headers)).json())
    assert line["product"]["unavailable_reason"] == "not_shown"
    await session.execute(update(Product).where(Product.id == robe.id).values(status="published"))
    await session.commit()

    # closing and reopening: the line was never removed, it is back
    await set_status(session, chic.profile.id, "closed")
    await set_status(session, chic.profile.id, "open")
    group, line = only_line((await api.get("/api/v1/me/basket", headers=headers)).json())
    assert line["product"]["available"] is True and group["can_order"] is True


# ---------- F7: "Traduire" without an AI key ----------

TRANSLATE = "/api/v1/ai/translate"


async def test_translate_without_a_key_gives_the_simple_reading_of_derja(api):
    r = await api.post(
        TRANSLATE, json={"text": "ma3andich flous barcha, nestanna fil coli", "target": "fr"}
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert (body["engine"], body["note"], body["reason"]) == ("internal", "simple_reading", None)
    assert body["translated"] == "maaandich flous barcha nestanna fil colis"
    assert (body["source_language"], body["cached"], body["target"]) == ("derja", False, "fr")
    # what the glossary says the words mean, so the reading is of some use
    meanings = {t["term"]: t["meaning"] for t in body["terms"]}
    assert meanings["flous"] == "money / argent" and "colis" in meanings


async def test_arabic_script_is_read_too_and_a_number_is_never_given_back(api):
    r = await api.post(TRANSLATE, json={"text": "ما عنديش فلوس", "target": "fr"})
    body = r.json()
    assert (body["engine"], body["source_language"]) == ("internal", "ar")
    assert "flous" in body["translated"]
    r = await api.post(TRANSLATE, json={"text": "3aslema, kallamni 98 765 432", "target": "en"})
    body = r.json()
    assert body["engine"] == "internal" and "98" not in body["translated"]
    assert "765" not in body["translated"] and "432" not in body["translated"]


async def test_a_text_a_word_list_cannot_read_is_still_not_available(api):
    for text in ("Bonjour, ca va ?", "Hello, is it still for sale?"):
        r = await api.post(TRANSLATE, json={"text": text, "target": "ar"})
        body = r.json()
        assert body["translated"] is None and body["engine"] == "none"
        assert (body["reason"], body["note"], body["terms"]) == ("unavailable", None, [])
