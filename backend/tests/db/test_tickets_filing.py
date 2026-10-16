"""TKT-1: the lists the ticket window is built from, "Lequel, exactement ?", and sending a ticket:
reason and subject, which one, the text (no label words), proof, content reports, a message only by
a side of its conversation, the number, the daily limit. Facts only: no label ever comes back."""

import re
import uuid

import pytest
from sqlalchemy import select, update

from app.models.catalogue import ProductComment
from app.models.checks import StoreCheck
from app.models.commerce import BasketLine
from app.models.community import ContentReport, PostFollow, StoreFollow
from app.models.messaging import Ticket, TicketAttachment, TicketReason, TicketSubject
from app.models.users import User
from app.services.tickets import filing
from app.services.tickets.targets import carrier_ref_id
from tests.db.catalogue_factory import make_product
from tests.db.market_world import buyer, code, open_store, relax_limits
from tests.db.tickets_world import (
    ACCOUNT_TICKET,
    API,
    BODY,
    add_comment,
    add_conversation,
    add_order,
    add_post,
    add_rating,
    ago,
    make_staff,
    set_setting,
    tickets_of,
    upload_proof,
)

pytestmark = pytest.mark.integration

TICKETS = f"{API}/me/tickets"


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def shop(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Mode Sfax")


async def send(api, headers, **fields):
    return await api.post(TICKETS, json={**ACCOUNT_TICKET, **fields}, headers=headers)


async def targets(api, headers, subject: str) -> list[dict]:
    r = await api.get(f"{TICKETS}/targets", params={"subject": subject}, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()["items"]


def about_store(shop, proof: str, **fields) -> dict:
    return {
        "subject": "store",
        "reason": "store_pay_first",
        "target_type": "store",
        "target_id": str(shop.profile.id),
        "body": "La boutique demande un acompte avant d'envoyer le colis, captures jointes.",
        "evidence_ids": [proof],
        **fields,
    }


# ---------- the lists the window is built from ----------


async def test_the_reference_lists_subjects_with_reasons_and_statuses(api):
    r = await api.get(f"{API}/reference/tickets")  # no sign-in
    assert r.status_code == 200, r.text
    ref = r.json()
    subjects = {s["code"]: s for s in ref["subjects"]}
    assert list(subjects) == [
        "product", "store", "buyer", "post", "review", "message", "delivery", "personal_info",
        "account", "idea",
    ]  # fmt: skip
    assert {c: s["proof_required"] for c, s in subjects.items() if s["proof_required"]} == {
        "store": True,
        "buyer": True,
        "delivery": True,
    }
    assert subjects["product"]["target_type"] == "product"
    assert subjects["buyer"]["target_type"] == "user"
    assert subjects["post"]["target_type"] == "content"
    assert subjects["review"]["target_type"] == "rating"
    assert subjects["delivery"]["target_type"] == "delivery_company"
    assert subjects["account"]["target_type"] is None and subjects["idea"]["target_type"] is None
    reasons = [x["code"] for x in subjects["store"]["reasons"]]
    assert reasons[0] == "store_pay_first" and "store_other" in reasons
    assert set(subjects["product"]["reasons"][0]["name"]) == {"fr", "ar", "en"}
    assert [(s["code"], s["open"]) for s in ref["statuses"]] == [
        ("received", True),
        ("in_progress", True),
        ("handled", False),
    ]


async def test_the_reference_keeps_active_rows_only(api, session):
    await session.execute(
        update(TicketReason).where(TicketReason.code == "store_off_site").values(active=False)
    )
    await session.execute(
        update(TicketSubject).where(TicketSubject.code == "idea").values(active=False)
    )
    await session.commit()
    try:
        r = await api.get(f"{API}/reference/tickets")
        subjects = {s["code"]: s for s in r.json()["subjects"]}
        assert "idea" not in subjects
        assert "store_off_site" not in [x["code"] for x in subjects["store"]["reasons"]]
    finally:  # lookup rows are shared by every test of this database
        await session.execute(update(TicketReason).values(active=True))
        await session.execute(update(TicketSubject).values(active=True))
        await session.commit()


# ---------- "Lequel, exactement ?" ----------


async def test_targets_need_a_signed_in_account_and_a_known_subject(api, session, signup):
    assert (await api.get(f"{TICKETS}/targets", params={"subject": "store"})).status_code == 401
    headers, _ = await buyer(session, signup)
    r = await api.get(f"{TICKETS}/targets", params={"subject": "nope"}, headers=headers)
    assert r.status_code == 422 and code(r) == "invalid_subject"
    assert await targets(api, headers, "account") == []
    assert await targets(api, headers, "idea") == []
    assert await targets(api, headers, "store") == []  # nothing met yet


async def test_product_targets_are_what_the_account_met_newest_first(api, session, signup, shop):
    headers, uid = await buyer(session, signup)
    cheap = await make_product(session, shop.profile.id, shop.user_id, name="Robe lin")
    bag = await make_product(session, shop.profile.id, shop.user_id, name="Sac cuir")
    shoes = await make_product(session, shop.profile.id, shop.user_id, name="Sandales")
    hat = await make_product(session, shop.profile.id, shop.user_id, name="Chapeau")
    await make_product(session, shop.profile.id, shop.user_id, name="Brouillon", status="draft")
    await add_order(session, uid, shop, cheap, created_at=ago(days=5))
    session.add(BasketLine(user_id=uid, product_id=bag.id, quantity=1, updated_at=ago(hours=5)))
    session.add(
        ProductComment(
            product_id=shoes.id,
            author_user_id=uid,
            body="Taille normale ?",
            created_at=ago(hours=1),
        )
    )
    session.add(BasketLine(user_id=uid, product_id=hat.id, quantity=1, removed_at=ago(days=1)))
    await session.commit()
    items = await targets(api, headers, "product")
    assert [i["name"] for i in items] == [
        "Sandales",
        "Sac cuir",
        "Robe lin",
    ]  # not removed, not draft
    assert [i["via"] for i in items] == ["comment", "basket", "order"]
    assert all(i["type"] == "product" and i["sub"] == "Mode Sfax" for i in items)
    assert items[2]["id"] == str(cheap.id)
    # the store's own products are never offered to the store
    session.add(ProductComment(product_id=bag.id, author_user_id=shop.user_id, body="Merci !"))
    await session.commit()
    assert await targets(api, shop.headers, "product") == []


async def test_targets_stop_at_five(api, session, signup, shop):
    headers, uid = await buyer(session, signup)
    for n in range(7):
        product = await make_product(session, shop.profile.id, shop.user_id, name=f"Article {n}")
        session.add(BasketLine(user_id=uid, product_id=product.id, quantity=1))
    await session.commit()
    assert len(await targets(api, headers, "product")) == 5
    await set_setting(session, "ticket_targets_max", 2)
    assert len(await targets(api, headers, "product")) == 2


async def test_store_targets_are_orders_follows_and_checks_but_never_my_own(
    api, session, signup, verified_stores, shop
):
    headers, uid = await buyer(session, signup)
    ordered = shop
    followed = await open_store(session, signup, verified_stores, name="Dar Rayhana")
    checked = await open_store(session, signup, verified_stores, name="Tech Monastir")
    product = await make_product(session, ordered.profile.id, ordered.user_id)
    await add_order(session, uid, ordered, product, created_at=ago(days=9))
    session.add(StoreFollow(user_id=uid, profile_id=followed.profile.id, created_at=ago(days=2)))
    session.add(
        StoreCheck(user_id=uid, profile_id=checked.profile.id, snapshot={}, checked_at=ago(hours=1))
    )
    await session.commit()
    items = await targets(api, headers, "store")
    assert [(i["name"], i["via"]) for i in items] == [
        ("Tech Monastir", "check"),
        ("Dar Rayhana", "follow"),
        ("Mode Sfax", "order"),
    ]
    assert items[0]["type"] == "store" and items[0]["id"] == str(checked.profile.id)
    # a store account does not get its own store offered
    session.add(StoreFollow(user_id=followed.user_id, profile_id=followed.profile.id))
    session.add(StoreFollow(user_id=followed.user_id, profile_id=ordered.profile.id))
    await session.commit()
    assert [i["name"] for i in await targets(api, followed.headers, "store")] == ["Mode Sfax"]


async def test_buyer_targets_are_nicknames_of_orders_and_commenters(api, session, signup, shop):
    amira, amira_id = await buyer(session, signup)
    _, karim_id = await buyer(session, signup)
    product = await make_product(session, shop.profile.id, shop.user_id)
    await add_order(session, amira_id, shop, product)
    post = await add_post(session, shop.user_id)
    await add_comment(session, post, karim_id, "Insultes sous la publication")
    nicknames = {
        u.id: u.nickname
        for u in await session.scalars(select(User).where(User.nickname.is_not(None)))
    }
    items = await targets(api, shop.headers, "buyer")
    assert {(i["name"], i["via"]) for i in items} == {
        (nicknames[amira_id], "order"),
        (nicknames[karim_id], "my_post"),
    }
    assert all(i["type"] == "user" for i in items)
    assert str(shop.user_id) not in str(items)
    # an account without a verified store only gets the people who commented under its posts
    assert await targets(api, amira, "buyer") == []
    mine = await add_post(session, amira_id, "Mon avis sur Sfax")
    await add_comment(session, mine, karim_id, "Pas d'accord")
    assert [(i["name"], i["via"]) for i in await targets(api, amira, "buyer")] == [
        (nicknames[karim_id], "my_post")
    ]


async def test_post_targets_are_posts_around_the_account_and_comments_under_its_own(
    api, session, signup, shop
):
    headers, uid = await buyer(session, signup)
    _, other_id = await buyer(session, signup)
    commented = await add_post(session, other_id, "Premier colis à Sousse")
    followed = await add_post(session, other_id, "Avis sur la livraison")
    await add_comment(session, commented, uid, "Moi aussi.")
    session.add(PostFollow(user_id=uid, post_id=followed.id))
    mine = await add_post(session, uid, "Ma question")
    under_mine = await add_comment(session, mine, other_id, "Voici ma réponse détaillée.")
    await session.commit()
    items = await targets(api, headers, "post")
    by_type = {(i["type"], i["name"]) for i in items}
    assert by_type == {
        ("post", "Premier colis à Sousse"),
        ("post", "Avis sur la livraison"),
        ("comment", "Voici ma réponse détaillée."),
    }
    assert {i["id"] for i in items if i["type"] == "comment"} == {str(under_mine.id)}
    assert str(mine.id) not in {i["id"] for i in items}  # not my own post


async def test_review_targets_are_reviews_on_my_store_and_my_own(
    api, session, signup, verified_stores, shop
):
    headers, uid = await buyer(session, signup)
    other = await open_store(session, signup, verified_stores, name="Dar Rayhana")
    mine = await add_rating(session, other, uid, "Livraison rapide.")
    on_store = await add_rating(session, shop, uid, None)
    assert {(i["id"], i["via"]) for i in await targets(api, headers, "review")} == {
        (str(mine.id), "mine"),
        (str(on_store.id), "mine"),
    }
    items = await targets(api, shop.headers, "review")
    assert [(i["id"], i["via"], i["type"], i["name"]) for i in items] == [
        (str(on_store.id), "my_store", "rating", "Mode Sfax")
    ]


async def test_message_targets_are_the_last_message_of_the_other_side(api, session, signup, shop):
    headers, uid = await buyer(session, signup)
    product = await make_product(session, shop.profile.id, shop.user_id)
    order = await add_order(session, uid, shop, product)
    _, rows = await add_conversation(
        session,
        uid,
        shop,
        order,
        [
            ("buyer", "Bonjour, c'est bien expédié ?"),
            ("store", "Oui, envoyez un acompte avant."),
            ("buyer", "Pourquoi ?"),
        ],
    )
    items = await targets(api, headers, "message")
    assert [(i["id"], i["type"], i["name"], i["sub"]) for i in items] == [
        (str(rows[1].id), "message", order.reference, "Mode Sfax")
    ]
    mine = await targets(api, shop.headers, "message")  # the store: the buyer's last message
    assert [i["id"] for i in mine] == [str(rows[2].id)]
    assert mine[0]["sub"] is not None and str(uid) not in str(mine)
    assert await targets(api, (await buyer(session, signup))[0], "message") == []


async def test_delivery_targets_are_the_companies_of_my_orders(api, session, signup, shop):
    headers, uid = await buyer(session, signup)
    product = await make_product(session, shop.profile.id, shop.user_id)
    await add_order(session, uid, shop, product, carrier_code="aramex", created_at=ago(days=4))
    await add_order(session, uid, shop, product, carrier_code="intigo", created_at=ago(days=2))
    await add_order(session, uid, shop, product, carrier_code=None)
    items = await targets(api, headers, "delivery")
    assert [(i["name"], i["type"]) for i in items] == [
        ("Intigo", "delivery_company"),
        ("Aramex", "delivery_company"),
    ]
    assert items[1]["id"] == str(carrier_ref_id("aramex"))  # a stable id derived from the code


# ---------- sending: reason, subject ----------


async def test_a_ticket_is_sent_and_numbered(api, session, signup):
    headers, uid = await buyer(session, signup)
    r = await send(api, headers)
    assert r.status_code == 201, r.text
    out = r.json()
    assert re.fullmatch(r"T-\d{4,6}", out["number"])
    assert (out["subject"], out["reason"], out["status"]) == (
        "account",
        "account_change_number",
        "received",
    )
    assert out["target_label"] is None and out["created_at"]
    [row] = await tickets_of(session, uid)
    assert str(row.id) == out["id"] and row.number == out["number"] and row.handled_at is None
    assert row.body == ACCOUNT_TICKET["body"] and row.assigned_to is None


async def test_the_reason_must_belong_to_the_subject(api, session, signup):
    headers, uid = await buyer(session, signup)
    r = await send(api, headers, reason="store_pay_first")  # a reason of "store"
    assert r.status_code == 422 and code(r) == "reason_mismatch"
    assert code(await send(api, headers, reason="no_such_reason")) == "invalid_reason"
    assert code(await send(api, headers, subject="no_such_subject")) == "invalid_subject"
    await session.execute(
        update(TicketSubject).where(TicketSubject.code == "account").values(active=False)
    )
    await session.commit()
    try:
        assert code(await send(api, headers)) == "invalid_subject"  # a switched-off subject
    finally:
        await session.execute(update(TicketSubject).values(active=True))
        await session.commit()
    assert await tickets_of(session, uid) == []


# ---------- sending: which one ----------


async def test_a_subject_with_a_kind_needs_a_target_or_a_link(api, session, signup, shop):
    headers, _ = await buyer(session, signup)
    proof = await upload_proof(api, headers)
    body = {"subject": "product", "reason": "product_copied_photo", "body": BODY}
    r = await api.post(TICKETS, json=body, headers=headers)
    assert r.status_code == 422 and code(r) == "target_required"
    r = await api.post(TICKETS, json={**body, "target_url": "  "}, headers=headers)
    assert code(r) == "target_required"
    r = await api.post(
        TICKETS, json={**about_store(shop, proof), "target_id": None}, headers=headers
    )
    assert code(r) == "target_required"
    # my account and a bug point at nothing: a target is refused there
    r = await send(api, headers, target_id=str(shop.profile.id))
    assert r.status_code == 422 and code(r) == "invalid_target"
    assert (
        code(await send(api, headers, subject="idea", reason="idea_bug", target_url="https://x.tn"))
        == "invalid_target"
    )


async def test_the_target_must_exist_and_be_of_the_right_kind(api, session, signup, shop):
    headers, uid = await buyer(session, signup)
    product = await make_product(session, shop.profile.id, shop.user_id, name="Robe lin")
    draft = await make_product(session, shop.profile.id, shop.user_id, status="draft")
    base = {"subject": "product", "reason": "product_forbidden", "body": BODY}

    def about(target_id, **extra):
        return {**base, "target_id": str(target_id), **extra}

    for wrong in (uuid.uuid4(), shop.profile.id, draft.id):  # unknown, a store's id, a draft
        r = await api.post(TICKETS, json=about(wrong), headers=headers)
        assert r.status_code == 422 and code(r) == "invalid_target", wrong
    r = await api.post(TICKETS, json=about(product.id, target_type="store"), headers=headers)
    assert code(r) == "invalid_target"  # a product is not a store
    r = await api.post(TICKETS, json=about(product.id), headers=shop.headers)
    assert code(r) == "invalid_target"  # the store's own product
    r = await api.post(TICKETS, json=about(product.id), headers=headers)
    assert r.status_code == 201, r.text
    assert r.json()["target_label"] == "Robe lin"
    # a post or a comment needs to say which of the two it is
    post = await add_post(session, shop.user_id)
    body = {"subject": "post", "reason": "post_insult", "body": BODY, "target_id": str(post.id)}
    assert code(await api.post(TICKETS, json=body, headers=headers)) == "invalid_target"
    r = await api.post(TICKETS, json={**body, "target_type": "post"}, headers=headers)
    assert r.status_code == 201 and r.json()["target_label"] == "Livraison à Sfax ?"
    assert len(await tickets_of(session, uid)) == 2


async def test_a_pasted_link_names_the_thing_when_nothing_is_picked(api, session, signup):
    headers, uid = await buyer(session, signup)
    proof = await upload_proof(api, headers)
    link = "https://www.facebook.com/boutique.inconnue.tn"
    r = await api.post(
        TICKETS,
        json={
            "subject": "store",
            "reason": "store_impersonation",
            "target_url": link,
            "body": "Cette page se fait passer pour une autre boutique, captures jointes.",
            "evidence_ids": [proof],
        },
        headers=headers,
    )
    assert r.status_code == 201, r.text
    assert r.json()["target_label"] == link
    [row] = await tickets_of(session, uid)
    assert (row.target_type, row.target_id, row.target_url) == ("store", None, link)
    r = await api.post(
        TICKETS,
        json={
            "subject": "product",
            "reason": "product_other",
            "target_url": "not a link",
            "body": BODY,
        },
        headers=headers,
    )
    assert r.status_code == 422 and code(r) == "invalid_target_url"


async def test_a_ticket_about_my_own_store_or_myself_is_refused(api, session, signup, shop):
    proof = await upload_proof(api, shop.headers)
    r = await api.post(TICKETS, json=about_store(shop, proof), headers=shop.headers)
    assert r.status_code == 422 and code(r) == "invalid_target"
    headers, uid = await buyer(session, signup)
    proof = await upload_proof(api, headers)
    body = {
        "subject": "buyer",
        "reason": "buyer_spam",
        "target_type": "user",
        "target_id": str(uid),
        "body": BODY,
        "evidence_ids": [proof],
    }
    assert code(await api.post(TICKETS, json=body, headers=headers)) == "invalid_target"
    _, other_id = await buyer(session, signup)
    r = await api.post(TICKETS, json={**body, "target_id": str(other_id)}, headers=headers)
    assert r.status_code == 201, r.text  # a buyer: with proof
    nickname = await session.scalar(select(User.nickname).where(User.id == other_id))
    assert r.json()["target_label"] == nickname


# ---------- sending: the text ----------


async def test_the_text_needs_enough_words_and_no_label(api, session, signup):
    headers, uid = await buyer(session, signup)
    r = await send(api, headers, body="trop court")
    assert r.status_code == 422 and code(r) == "body_too_short"
    assert r.json()["error"]["min"] == 20
    assert code(await send(api, headers, body="a" * 4001)) == "body_too_long"
    r = await send(
        api, headers, body="Cette boutique est un arnaqueur, aucune réponse depuis 3 jours."
    )
    err = r.json()["error"]
    assert r.status_code == 422 and err["code"] == "accusation_not_allowed"
    assert err["suggest"] == "file_claim" and err["field"] == "body"
    assert "arnaqueur" in err["label_words"] and err["spans"]
    assert await tickets_of(session, uid) == []
    # a phone number is allowed here: only the moderators read a ticket
    r = await send(api, headers, body="Le commentaire donne le numéro 22 123 456 pour commander.")
    assert r.status_code == 201, r.text
    await set_setting(session, "ticket_body_min_chars", 5)
    assert (await send(api, headers, body="Court ok")).status_code == 201


# ---------- sending: proof ----------


async def test_a_store_a_buyer_and_a_delivery_company_need_a_proof(api, session, signup, shop):
    headers, uid = await buyer(session, signup)
    _, other_id = await buyer(session, signup)
    cases = [
        about_store(shop, "x"),
        {
            "subject": "buyer", "reason": "buyer_insults", "target_type": "user",
            "target_id": str(other_id), "body": BODY,
        },
        {
            "subject": "delivery", "reason": "delivery_damaged", "target_type": "delivery_company",
            "target_id": str(carrier_ref_id("aramex")), "body": BODY,
        },
    ]  # fmt: skip
    for body in cases:
        body["evidence_ids"] = []
        r = await api.post(TICKETS, json=body, headers=headers)
        assert r.status_code == 422 and code(r) == "proof_required", body["subject"]
        body["evidence_ids"] = [await upload_proof(api, headers)]
        r = await api.post(TICKETS, json=body, headers=headers)
        assert r.status_code == 201, r.text
    assert len(await tickets_of(session, uid)) == 3
    # a product ticket does not need one, but may carry some
    product = await make_product(session, shop.profile.id, shop.user_id)
    body = {
        "subject": "product", "reason": "product_counterfeit", "target_id": str(product.id),
        "target_type": "product", "body": BODY,
    }  # fmt: skip
    assert (await api.post(TICKETS, json=body, headers=headers)).status_code == 201
    proofs = [await upload_proof(api, headers), await upload_proof(api, headers)]
    r = await api.post(TICKETS, json={**body, "evidence_ids": proofs}, headers=headers)
    assert r.status_code == 201, r.text
    attached = await session.scalars(
        select(TicketAttachment.evidence_id).where(
            TicketAttachment.ticket_id == uuid.UUID(r.json()["id"])
        )
    )
    assert {str(e) for e in attached} == set(proofs)


async def test_a_proof_must_be_the_authors_own_uploaded_and_unused(api, session, signup, shop):
    headers, uid = await buyer(session, signup)
    other, _ = await buyer(session, signup)
    mine = await upload_proof(api, headers)
    theirs = await upload_proof(api, other)
    r = await api.post(
        f"{API}/evidence/uploads",
        json={"kind": "chat_screenshot", "mime": "image/jpeg", "size_bytes": 100},
        headers=headers,
    )
    pending = r.json()["evidence"]["id"]  # never completed
    for bad in (theirs, pending, str(uuid.uuid4())):
        r = await api.post(
            TICKETS, json=about_store(shop, mine, evidence_ids=[bad]), headers=headers
        )
        assert r.status_code == 422 and code(r) == "evidence_invalid", bad
    r = await api.post(
        TICKETS, json=about_store(shop, mine, evidence_ids=[mine, theirs]), headers=headers
    )
    assert code(r) == "evidence_invalid"  # one bad file refuses the lot
    assert await tickets_of(session, uid) == []
    assert (
        await api.post(TICKETS, json=about_store(shop, mine), headers=headers)
    ).status_code == 201
    # used by a ticket already: not twice
    r = await api.post(TICKETS, json=about_store(shop, mine), headers=headers)
    assert code(r) == "evidence_invalid"
    # a duplicated id in one request is one file
    again = await upload_proof(api, headers)
    r = await api.post(
        TICKETS, json=about_store(shop, again, evidence_ids=[again, again]), headers=headers
    )
    assert r.status_code == 201, r.text


async def test_a_proof_already_used_elsewhere_is_refused(api, session, signup, shop):
    from app.models.claims import Evidence

    headers, uid = await buyer(session, signup)
    proof = await upload_proof(api, headers)
    await add_rating_with_proof(session, shop, uid, proof)
    r = await api.post(TICKETS, json=about_store(shop, proof), headers=headers)
    assert r.status_code == 422 and code(r) == "evidence_invalid"
    assert await session.scalar(select(Evidence.id).where(Evidence.id == uuid.UUID(proof)))


async def add_rating_with_proof(session, shop, rater_id, proof: str) -> None:
    rating = await add_rating(session, shop, rater_id)
    await session.execute(
        update(type(rating))
        .where(type(rating).id == rating.id)
        .values(proof_evidence_id=uuid.UUID(proof))
    )
    await session.commit()


async def test_too_many_proofs_are_refused(api, session, signup, shop):
    headers, _ = await buyer(session, signup)
    await set_setting(session, "ticket_proofs_max", 2)
    proofs = [await upload_proof(api, headers) for _ in range(3)]
    r = await api.post(
        TICKETS, json=about_store(shop, proofs[0], evidence_ids=proofs), headers=headers
    )
    assert r.status_code == 422 and code(r) == "too_much_evidence"
    r = await api.post(
        TICKETS, json=about_store(shop, proofs[0], evidence_ids=proofs[:2]), headers=headers
    )
    assert r.status_code == 201, r.text


# ---------- content reports ----------


async def test_a_ticket_about_a_comment_files_a_content_report_and_links_it(
    api, session, signup, shop
):
    headers, uid = await buyer(session, signup)
    _, author_id = await buyer(session, signup)
    post = await add_post(session, shop.user_id)
    comment = await add_comment(session, post, author_id, "Appelez le 22 123 456 pour commander.")
    r = await api.post(
        TICKETS,
        json={
            "subject": "post",
            "reason": "post_contact",
            "target_type": "comment",
            "target_id": str(comment.id),
            "body": BODY,
        },
        headers=headers,
    )
    assert r.status_code == 201, r.text
    assert r.json()["target_label"] == "Appelez le 22 123 456 pour commander."
    [ticket] = await tickets_of(session, uid)
    report = await session.get(ContentReport, ticket.content_report_id)
    assert (report.target_type, report.target_id) == ("comment", comment.id)
    assert (report.reporter_user_id, report.reason_code, report.status, report.source) == (
        uid,
        "personal_info",
        "open",
        "user",
    )
    assert report.note == BODY
    # the same thing again, another reason: the member's earlier report stays the one
    r = await api.post(
        TICKETS,
        json={
            "subject": "post", "reason": "post_spam", "target_type": "comment",
            "target_id": str(comment.id), "body": BODY + " Encore.",
        },
        headers=headers,
    )  # fmt: skip
    assert r.status_code == 201, r.text
    again = (await tickets_of(session, uid))[1]
    assert again.content_report_id == ticket.content_report_id
    assert len(list(await session.scalars(select(ContentReport)))) == 1


async def test_a_ticket_about_a_post_or_a_product_comment_files_a_report_too(
    api, session, signup, shop
):
    headers, _ = await buyer(session, signup)
    _, author_id = await buyer(session, signup)
    post = await add_post(session, author_id, "Une publication")
    product = await make_product(session, shop.profile.id, shop.user_id)
    pcomment = ProductComment(
        product_id=product.id, author_user_id=author_id, body="Allez voir ailleurs"
    )
    session.add(pcomment)
    await session.commit()
    for kind, target, reason, expected in (
        ("post", post.id, "post_insult", "offensive"),
        ("post", post.id, "post_accusation", "accusation"),
        ("pcomment", pcomment.id, "post_other", "other"),
    ):
        user_headers = (
            headers
            if kind == "pcomment" or reason == "post_insult"
            else (await buyer(session, signup))[0]
        )
        body = {
            "subject": "post", "reason": reason, "target_type": kind, "target_id": str(target),
            "body": BODY,
        }  # fmt: skip
        r = await api.post(TICKETS, json=body, headers=user_headers)
        assert r.status_code == 201, r.text
        report = await session.scalar(
            select(ContentReport).where(
                ContentReport.target_id == target, ContentReport.reason_code == expected
            )
        )
        assert report is not None and report.target_type == kind
    assert (
        await session.scalar(
            select(Ticket.content_report_id).where(Ticket.reason_code == "post_other")
        )
        is not None
    )


async def test_other_subjects_and_a_pasted_link_file_no_content_report(api, session, signup, shop):
    headers, uid = await buyer(session, signup)
    product = await make_product(session, shop.profile.id, shop.user_id)
    body = {
        "subject": "product", "reason": "product_forbidden", "target_type": "product",
        "target_id": str(product.id), "body": BODY,
    }  # fmt: skip
    assert (await api.post(TICKETS, json=body, headers=headers)).status_code == 201
    r = await api.post(
        TICKETS,
        json={
            "subject": "post",
            "reason": "post_insult",
            "target_url": "https://x.tn/p/1",
            "body": BODY,
        },
        headers=headers,
    )
    assert r.status_code == 201, r.text
    assert all(t.content_report_id is None for t in await tickets_of(session, uid))
    assert await session.scalar(select(ContentReport.id)) is None


async def test_my_own_content_cannot_be_reported_and_costs_nothing(api, session, signup):
    headers, uid = await buyer(session, signup)
    post = await add_post(session, uid, "Ma publication")
    mine = await add_comment(session, post, uid, "Mon commentaire")
    await set_setting(session, "tickets_per_day", 1)
    for kind, target in (("post", post.id), ("comment", mine.id)):
        r = await api.post(
            TICKETS,
            json={
                "subject": "post", "reason": "post_other", "target_type": kind,
                "target_id": str(target), "body": BODY,
            },
            headers=headers,
        )  # fmt: skip
        assert r.status_code == 403 and code(r) == "own_content"
    assert await tickets_of(session, uid) == []
    assert (await send(api, headers)).status_code == 201  # the refusals did not use the day's quota


# ---------- messages ----------


async def test_a_message_ticket_is_for_a_side_of_the_conversation_only(api, session, signup, shop):
    headers, uid = await buyer(session, signup)
    outsider, _ = await buyer(session, signup)
    product = await make_product(session, shop.profile.id, shop.user_id)
    order = await add_order(session, uid, shop, product)
    _, rows = await add_conversation(
        session, uid, shop, order, [("buyer", "Bonjour"), ("store", "Payez avant la livraison")]
    )

    def about(message, **extra):
        return {
            "subject": "message", "reason": "message_pay_first", "target_type": "message",
            "target_id": str(message.id), "body": BODY, **extra,
        }  # fmt: skip

    r = await api.post(TICKETS, json=about(rows[1]), headers=outsider)
    assert r.status_code == 404 and code(r) == "not_found"  # not a side: nothing revealed
    r = await api.post(TICKETS, json=about(rows[0]), headers=headers)
    assert r.status_code == 422 and code(r) == "invalid_target"  # my own message
    r = await api.post(
        TICKETS,
        json={
            "subject": "message",
            "reason": "message_insult",
            "body": BODY,
            "target_url": "https://x.tn",
        },
        headers=headers,
    )
    assert code(r) == "target_required"  # a message can only be named, never linked
    assert (await api.post(TICKETS, json=about(rows[1]), headers=shop.headers)).status_code == 422
    r = await api.post(TICKETS, json=about(rows[1]), headers=headers)
    assert r.status_code == 201, r.text
    assert r.json()["target_label"] == order.reference
    # the store reports the buyer's message the same way
    r = await api.post(TICKETS, json=about(rows[0], reason="message_insult"), headers=shop.headers)
    assert r.status_code == 201, r.text
    ghost = await api.post(
        TICKETS, json={**about(rows[1]), "target_id": str(uuid.uuid4())}, headers=headers
    )
    assert ghost.status_code == 404


# ---------- the number, the limit, who may send ----------


async def test_numbers_are_one_sequence(api, session, signup):
    """The first ticket is T-1001, each next one follows the highest number given, the demo's
    seeded ones included (the rehearsal: a live "T-60408" next to the seeded T-1975…T-2055)."""
    headers, uid = await buyer(session, signup)
    assert (await send(api, headers)).json()["number"] == "T-1001"
    assert (await send(api, headers)).json()["number"] == "T-1002"
    # numbers written by the seed (the drawing's), and a row of another shape (not counted)
    for number in ("T-2055", "T-1975", "X-99999"):
        session.add(
            Ticket(
                number=number,
                author_user_id=uid,
                subject_code="account",
                reason_code="account_other",
                body=BODY,
            )
        )
    await session.commit()
    other, _ = await buyer(session, signup)
    assert (await send(api, other)).json()["number"] == "T-2056"
    assert await filing.next_number(session) == "T-2057"


async def test_a_number_taken_at_the_same_moment_is_tried_again(api, session, signup, monkeypatch):
    headers, uid = await buyer(session, signup)
    assert (await send(api, headers)).json()["number"] == "T-1001"
    real, calls = filing.next_number, []

    async def racing(s):  # another ticket took the number between the read and the insert
        calls.append(1)
        return "T-1001" if len(calls) == 1 else await real(s)

    monkeypatch.setattr(filing, "next_number", racing)
    assert (await send(api, headers)).json()["number"] == "T-1002"
    assert len(calls) == 2
    numbers = [t.number for t in await tickets_of(session, uid)]
    assert sorted(numbers) == ["T-1001", "T-1002"]


async def test_tickets_per_day_is_limited_and_refusals_cost_nothing(api, session, signup):
    headers, _ = await buyer(session, signup)
    await set_setting(session, "tickets_per_day", 2)
    assert code(await send(api, headers, reason="store_pay_first")) == "reason_mismatch"
    assert (await send(api, headers)).status_code == 201
    assert (await send(api, headers)).status_code == 201
    r = await send(api, headers)
    assert r.status_code == 429 and code(r) == "rate_limited"
    assert r.json()["error"]["retry_after_seconds"] > 0
    other, _ = await buyer(session, signup)
    assert (await send(api, other)).status_code == 201  # per account


async def test_the_defaults_are_the_contracts(session):
    from app.services.settings import get_setting

    assert await get_setting(session, "ticket_answer_hours") == 48
    assert await get_setting(session, "tickets_per_day") == 10
    assert await get_setting(session, "ticket_body_min_chars") == 20


async def test_signing_in_is_needed_and_a_suspended_account_can_still_write(api, session, signup):
    assert (await api.post(TICKETS, json=ACCOUNT_TICKET)).status_code == 401
    headers, uid = await buyer(session, signup)
    await session.execute(update(User).where(User.id == uid).values(status="suspended"))
    await session.commit()
    r = await send(
        api, headers, reason="account_contest", body="Je conteste la restriction sur mon compte."
    )
    assert r.status_code == 201, r.text  # to contest a decision
    r = await api.get(TICKETS, headers=headers)
    assert r.status_code == 200 and len(r.json()["items"]) == 1


async def test_staff_can_send_tickets_too(api, session, signup):
    headers, _ = await make_staff(signup, session)
    assert (await send(api, headers)).status_code == 201
