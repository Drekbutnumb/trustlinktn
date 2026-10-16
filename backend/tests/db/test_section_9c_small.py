"""Section 9c, part C, the small gaps with a choice taken: C1 the owner's preview of a store in
preparation, C3 the old e-mail is told, C4 quiet hours let the new sign-in alert through, C5
"Retirer tout ce qui n'est plus en vente", C7 "Afficher le numéro".

Hard rules under test: a store in preparation has no page for anyone but its owner; the notice to
the old e-mail has no link and does not name the new address; only a store's own business number is
given, every display is logged and limited, and the owner's own phone never shows; the saved page
only loses what the Marché no longer shows."""

import re
from datetime import UTC, datetime

import pytest
from sqlalchemy import select, update

from app.models.catalogue import Product, ProductView
from app.models.community import Reaction
from app.models.ownership import OwnershipPeriod
from app.models.saved import SavedDetail
from app.models.stores import StoreDetails
from app.models.system import AuditLog, Setting
from app.models.users import User
from app.services.preferences.choices import QuietHours, write_choices
from app.services.preferences.delivery import plan_for
from tests.db.account_world import make_account, sign_in_again
from tests.db.catalogue_factory import make_product
from tests.db.market_world import buyer, code, open_store
from tests.db.saved_items_world import build, item, keys, page, put, save_post, save_product
from tests.db.saved_items_world import follow_store as follow
from tests.db.store_settings_world import owner_phone, patch_settings
from tests.db.test_account_contacts import NEW_EMAIL, ask_email, confirm, read_mail
from tests.db.test_preferences import account, around_now, jobs_of, local, tell
from tests.db.test_store_settings_market import publish_number

pytestmark = pytest.mark.integration

API = "/api/v1"
PAGE = f"{API}/public/stores"


# ---------- C1: the owner's preview of a store in preparation ----------


@pytest.fixture
async def prep(session, signup, verified_stores):
    return await open_store(
        session, signup, verified_stores, name="Chic Store", status="in_preparation"
    )


async def get_page(api, headers=None, slug="chic-store"):
    return await api.get(f"{PAGE}/{slug}", headers=headers or {})


async def test_the_owner_sees_her_store_in_preparation_as_a_preview(api, session, prep):
    live = await make_product(session, prep.profile.id, prep.user_id, name="Robe lin beige")
    await make_product(session, prep.profile.id, prep.user_id, name="Brouillon", status="draft")
    r = await get_page(api, prep.headers)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "in_preparation" and body["slug"] == "chic-store"
    assert body["viewer"]["preview"] is True and body["viewer"]["is_owner"] is True
    # nothing to follow, nothing about "vous et cette boutique": it is her own store
    assert body["viewer"]["follows"] is False and body["viewer"]["you_and_store"] is None
    # her published product shows (as it will once the store opens), a draft does not
    assert body["counts"]["products"] == 1
    assert [c["id"] for c in body["showcase"]["new"]] == [str(live.id)]
    assert str(prep.user_id) not in str(body)

    r = await api.get(f"{PAGE}/chic-store/products", headers=prep.headers)
    assert r.status_code == 200, r.text
    cards = r.json()["items"]
    assert [c["name"] for c in cards] == ["Robe lin beige"]
    assert cards[0]["orderable"] is False  # nobody can order from a store in preparation


async def test_nobody_else_sees_a_store_in_preparation(api, session, signup, verified_stores, prep):
    await make_product(session, prep.profile.id, prep.user_id)
    stranger, _ = await buyer(session, signup)
    # not even another verified store's owner: her own store is not this one
    other = await open_store(session, signup, verified_stores, name="Dar Jasmin")
    for headers in ({}, stranger, other.headers):
        r = await get_page(api, headers)
        assert r.status_code == 404 and code(r) == "store_not_found"
        r = await api.get(f"{PAGE}/chic-store/products", headers=headers)
        assert r.status_code == 404 and code(r) == "store_not_found"


async def test_the_preview_changes_nothing_else_and_ends_with_the_verification(api, session, prep):
    # the reviews and disputes of a store in preparation stay closed, even to her
    for tail in ("reviews", "disputes"):
        assert (await api.get(f"{PAGE}/chic-store/{tail}", headers=prep.headers)).status_code == 404
    # the Marché does not show it: no window, no view recorded
    product = await make_product(session, prep.profile.id, prep.user_id)
    assert (await api.get(f"{API}/market/products/{product.id}")).status_code == 404
    r = await api.post(
        f"{API}/market/views",
        json={"place": "store_page", "product_ids": [str(product.id)]},
        headers=prep.headers,
    )
    assert r.status_code == 204
    assert not list(await session.scalars(select(ProductView)))

    # a lapsed verification ends the preview too
    await session.execute(
        update(OwnershipPeriod)
        .where(OwnershipPeriod.profile_id == prep.profile.id)
        .values(ended_at=datetime.now(UTC), ended_reason="test")
    )
    await session.commit()
    assert (await get_page(api, prep.headers)).status_code == 404


async def test_once_the_store_opens_it_is_a_normal_page_and_the_preview_is_gone(api, session, prep):
    await session.execute(
        update(StoreDetails).where(StoreDetails.profile_id == prep.profile.id).values(status="open")
    )
    await session.commit()
    for headers in (prep.headers, {}):
        r = await get_page(api, headers)
        assert r.status_code == 200 and r.json()["viewer"]["preview"] is False
        assert r.json()["status"] == "open"


# ---------- C3: the old e-mail is told ----------


async def test_the_old_address_is_told_when_the_change_is_confirmed(api, sms, mail):
    a = await make_account(api, sms)
    await ask_email(api, a)
    _, token, _ = read_mail(mail)
    assert len(mail.sent) == 1  # only the new address was mailed so far
    r = await confirm(api, a, token=token)
    assert r.status_code == 200, r.text
    to, subject, body = mail.sent[-1]
    assert len(mail.sent) == 2 and to == a.email  # the OLD address, not the new one
    assert "TrustLinkTN" in subject and "modérateur" in body
    assert re.search(r"le \d{2}/\d{2}/\d{4} \d{2}:\d{2}", body)  # the date of the change
    # no link that undoes it, no code, and the new address is not named
    assert "http" not in body and "email_token" not in body
    assert NEW_EMAIL not in body and not re.search(r"\b\d{6}\b", body)


@pytest.mark.parametrize(
    ("language", "word"), [("en", "contact a TrustLinkTN moderator"), ("ar", "مشرفي")]
)
async def test_the_notice_is_in_her_language(api, sms, mail, session, language, word):
    a = await make_account(api, sms)
    await session.execute(update(User).where(User.id == a.user_id).values(language=language))
    await session.commit()
    await ask_email(api, a)
    _, token, _ = read_mail(mail)
    assert (await confirm(api, a, token=token)).status_code == 200
    to, _, body = mail.sent[-1]
    assert to == a.email and word in body


async def test_nothing_is_sent_to_the_old_address_before_the_change_is_confirmed(api, sms, mail):
    a = await make_account(api, sms)
    await ask_email(api, a)
    real = read_mail(mail)[2]
    r = await confirm(api, a, code="000000" if real != "000000" else "111111")
    assert r.status_code == 400
    assert [to for to, _, _ in mail.sent] == [NEW_EMAIL]  # the wrong code told nobody


async def test_a_notice_that_cannot_be_sent_never_undoes_the_change(
    api, sms, mail, session, monkeypatch
):
    a = await make_account(api, sms)
    await ask_email(api, a)
    _, token, _ = read_mail(mail)
    original = mail.send

    async def flaky(to, subject, text):
        if to == a.email:
            raise RuntimeError("smtp down")
        await original(to, subject, text)

    monkeypatch.setattr(mail, "send", flaky)
    r = await confirm(api, a, token=token)
    assert r.status_code == 200 and r.json()["email"] == NEW_EMAIL
    user = await session.get_one(User, a.user_id, populate_existing=True)
    assert user.email_verified_at is not None


# ---------- C4: quiet hours let the new sign-in alert through ----------


async def test_the_sign_in_alert_does_not_wait_for_the_end_of_quiet_hours(session, signup):
    _, user = await account(session, signup, confirmed=True)
    write_choices(user, quiet=QuietHours(22, 7), set_quiet=True)
    await session.commit()
    night = local(23, 30)
    alert = await plan_for(session, user.id, "account.new_sign_in", now=night)
    assert alert.external == ("whatsapp",) and alert.run_after is None  # now, not at 07:00
    other = await plan_for(session, user.id, "order.confirmed", now=night)
    assert other.external and other.run_after == local(7, 0, day=6)  # every other notice waits


async def test_a_new_device_inside_quiet_hours_sends_the_alert_at_once(api, sms, session):
    a = await make_account(api, sms)
    user = await session.get_one(User, a.user_id)
    write_choices(user, quiet=around_now(), set_quiet=True)
    await session.commit()
    await sign_in_again(api, a, device="phone")  # a device never seen: the alert
    [job] = [j for j in await jobs_of(session, user) if j.payload["kind"] == "account.new_sign_in"]
    assert job.payload["channel"] == "whatsapp" and "run_after" not in job.payload
    # another notice of hers, in the same quiet hours, is held
    await tell(session, user, "order.confirmed")
    held = await jobs_of(session, user, "order.confirmed")
    assert held and all("run_after" in j.payload for j in held)


# ---------- C5: "Retirer tout ce qui n'est plus en vente" ----------

GONE = f"{API}/me/saved/gone"


@pytest.fixture
async def saved(session, signup, verified_stores):
    return await build(session, signup, verified_stores)


async def test_everything_no_longer_for_sale_leaves_the_saved_page_at_once(
    api, session, signup, verified_stores, saved
):
    w = saved
    shop = w.shop
    removed = await make_product(session, shop.profile.id, shop.user_id, name="Retirée")
    paused = await make_product(session, shop.profile.id, shop.user_id, name="En pause")
    draft = await make_product(session, shop.profile.id, shop.user_id, name="Brouillon")
    closed = await open_store(session, signup, verified_stores, name="Dar Jasmin")
    in_closed = await make_product(session, closed.profile.id, closed.user_id, name="Bougie")
    resting = await open_store(session, signup, verified_stores, name="Mode Sfax")
    in_paused_store = await make_product(session, resting.profile.id, resting.user_id, name="Veste")

    # saved while everything was on sale (the Marché refuses to save anything else)
    everything = [w.robe, w.jupe, w.panier, removed, paused, draft, in_closed, in_paused_store]
    for product in everything:
        await save_product(api, w.member, product)
        await save_product(api, w.other, product)  # another member saved them too
    await save_post(api, w.member, w.post)
    await follow(api, w.member, shop)
    # a note on a thing that will be gone: it goes with it
    r = await put(api, w.member, "product", removed.id, note="pour Leila")
    assert r.status_code == 200, r.text

    # then the store takes some off, pauses one, a whole store closes, another pauses
    await session.execute(
        update(Product)
        .where(Product.id == removed.id)
        .values(status="removed", removed_at=datetime.now(UTC))
    )
    await session.execute(update(Product).where(Product.id == paused.id).values(status="paused"))
    await session.execute(update(Product).where(Product.id == draft.id).values(status="draft"))
    for profile_id, status in ((closed.profile.id, "closed"), (resting.profile.id, "paused")):
        await session.execute(
            update(StoreDetails).where(StoreDetails.profile_id == profile_id).values(status=status)
        )
    await session.commit()

    r = await api.delete(GONE, headers=w.member)
    # removed, paused, draft, and the product of a closed store
    assert r.status_code == 200 and r.json() == {"removed": 4}
    left = await keys(api, w.member, limit=60)
    assert sorted(left) == sorted(
        [
            f"product:{w.robe.id}",
            f"product:{w.jupe.id}",
            f"product:{w.panier.id}",  # sold out stays: it can come back in stock
            f"product:{in_paused_store.id}",  # a paused store's products are still on the Marché
            f"post:{w.post.id}",
            f"store:{shop.profile.id}",
        ]
    )
    sold_out = await item(api, w.member, f"product:{w.panier.id}")
    assert sold_out["available"] is True and sold_out["changes"]["sold_out"] is True

    # her note went with the save; nothing of hers is left on a thing that is gone
    gone_ids = [removed.id, paused.id, draft.id, in_closed.id]
    assert not list(
        await session.scalars(
            select(SavedDetail).where(
                SavedDetail.user_id == w.member_id, SavedDetail.target_id.in_(gone_ids)
            )
        )
    )
    # only her own saves: the other member still has all eight
    mine = await session.scalar(
        select(Reaction.id).where(Reaction.user_id == w.member_id, Reaction.target_id == removed.id)
    )
    assert mine is None
    other_saves = list(
        await session.scalars(
            select(Reaction.target_id).where(
                Reaction.user_id == w.other_id,
                Reaction.kind == "save",
                Reaction.target_type == "product",
            )
        )
    )
    assert len(other_saves) == 8

    # again: nothing is left to take off
    r = await api.delete(GONE, headers=w.member)
    assert r.status_code == 200 and r.json() == {"removed": 0}
    assert len((await page(api, w.member))["items"]) == 6


async def test_the_clean_up_needs_an_account_and_touches_only_hers(api, saved):
    assert (await api.delete(GONE)).status_code == 401
    r = await api.delete(GONE, headers=saved.member)  # nothing saved yet
    assert r.status_code == 200 and r.json() == {"removed": 0}


# ---------- C7: "Afficher le numéro" ----------


@pytest.fixture
async def shop(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Chic Store")


def number(shop_slug="chic-store"):
    return f"{PAGE}/{shop_slug}/business-phone"


async def test_a_click_gives_the_stores_business_number_and_logs_it(
    api, session, sms, shop, signup
):
    await publish_number(api, sms, shop)
    # the page does not carry it (the owner did not switch "without a click" on), but says there
    # is one: the "Afficher le numéro" button
    page = (await get_page(api)).json()
    assert page["business_phone"] is None and page["has_business_phone"] is True

    r = await api.post(number(), headers={"X-Device-Key": "visitor-device-1"})
    assert r.status_code == 200, r.text
    assert r.json() == {"phone": "+216 22 123 456"}
    # never the owner's own phone
    own = await owner_phone(session, shop.user_id)
    assert own[-8:] not in r.text.replace(" ", "")

    # the display is logged: no account, so the keyed hash of the device (never the key itself)
    [row] = list(
        await session.scalars(select(AuditLog).where(AuditLog.action == "business_phone.shown"))
    )
    assert row.actor_id is None and row.target_id == str(shop.profile.id)
    assert re.fullmatch(r"[0-9a-f]{64}", row.detail["viewer_key"])
    assert "visitor-device-1" not in str(row.detail) and "22123456" not in str(row.detail)

    # signed in: the log names the account
    reader, reader_id = await buyer(session, signup)
    r = await api.post(number(), headers=reader)
    assert r.status_code == 200 and r.json() == {"phone": "+216 22 123 456"}
    rows = list(
        await session.scalars(
            select(AuditLog)
            .where(AuditLog.action == "business_phone.shown")
            .order_by(AuditLog.created_at)
        )
    )
    assert [x.actor_id for x in rows] == [None, reader_id] and rows[1].detail is None


async def test_a_store_without_a_number_has_none_to_show(api, session, shop):
    # no number: the page says so (no "Afficher le numéro" button, the rehearsal's dead chip)
    page = (await get_page(api)).json()
    assert page["has_business_phone"] is False and page["business_phone"] is None
    # the owner's own phone is private: it is not a number a store shows
    r = await api.post(number(), headers={"X-Device-Key": "visitor-device-2"})
    assert r.status_code == 404 and code(r) == "no_business_phone"
    assert not list(
        await session.scalars(select(AuditLog).where(AuditLog.action == "business_phone.shown"))
    )
    assert (await api.post(number("nobody"))).status_code == 404
    assert code(await api.post(number("nobody"))) == "store_not_found"


async def test_a_number_removed_by_the_owner_is_no_longer_given(api, sms, shop):
    await publish_number(api, sms, shop)
    assert (await api.post(number())).status_code == 200
    r = await api.delete(f"{API}/stores/{shop.profile.id}/business-phone", headers=shop.headers)
    assert r.status_code == 204, r.text
    assert code(await api.post(number())) == "no_business_phone"
    assert (await get_page(api)).json()["has_business_phone"] is False


async def test_a_store_in_preparation_gives_no_number(api, session, sms, signup, verified_stores):
    prep = await open_store(
        session, signup, verified_stores, name="Chic Store", status="in_preparation"
    )
    await publish_number(api, sms, prep)
    r = await api.post(number(), headers=prep.headers)  # even its owner: it has no page yet
    assert r.status_code == 404 and code(r) == "store_not_found"


async def test_one_reader_may_ask_only_so_often_an_hour(api, session, sms, shop):
    await publish_number(api, sms, shop)
    session.add(Setting(key="business_phone_views_per_hour", value=2))
    await session.commit()
    mine = {"X-Device-Key": "visitor-device-3"}
    assert (await api.post(number(), headers=mine)).status_code == 200
    assert (await api.post(number(), headers=mine)).status_code == 200
    r = await api.post(number(), headers=mine)
    assert r.status_code == 429 and code(r) == "rate_limited"
    # another reader is not held up by hers
    assert (
        await api.post(number(), headers={"X-Device-Key": "visitor-device-4"})
    ).status_code == 200
    # the refused one was not shown, so not logged
    shown = list(
        await session.scalars(select(AuditLog).where(AuditLog.action == "business_phone.shown"))
    )
    assert len(shown) == 3


async def test_the_switch_without_a_click_is_not_needed(api, session, sms, shop):
    await publish_number(api, sms, shop)
    await patch_settings(api, shop.headers, show_phone_without_click=True)
    assert (await get_page(api)).json()["business_phone"] == "+216 22 123 456"
    assert (await api.post(number())).json() == {"phone": "+216 22 123 456"}
