"""The thread under a product (CAT-8): comments, questions, the store's answers as the store,
replies, the text guard, the pay-first warning (never a block), "Utile", edit and delete, pictures,
reports. Hard rules: no phone numbers or label words, a store's message that asks to be paid first
is flagged and stays, nothing here touches a store's level, buyers are never listed."""

import uuid
from datetime import UTC, datetime, timedelta

import httpx
import pytest
from sqlalchemy import select, update

from app.models.catalogue import Product, ProductComment
from app.models.community import ContentReport, Media, Reaction
from app.models.images import Notification
from app.models.system import Setting
from tests.db.catalogue_factory import make_product
from tests.db.market_world import API, buyer, code, open_store, relax_limits
from tests.images import make_image

pytestmark = pytest.mark.integration


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def shop(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Chic Store")


@pytest.fixture
async def veste(session, shop):
    return await make_product(session, shop.profile.id, shop.user_id, name="Veste en jean")


async def say(api, headers, product, body="Elle taille normalement ?", **extra):
    r = await api.post(
        f"{API}/market/products/{product.id}/comments",
        json={"body": body, **extra},
        headers=headers,
    )
    return r


async def thread(api, product, headers=None, **params):
    r = await api.get(
        f"{API}/market/products/{product.id}/comments", params=params, headers=headers or {}
    )
    assert r.status_code == 200, r.text
    return r.json()


async def kinds_of(session, user_id) -> list[str]:
    rows = await session.scalars(
        select(Notification.kind)
        .where(Notification.user_id == uuid.UUID(str(user_id)))
        .order_by(Notification.created_at)
    )
    return list(rows)


# ---------- writing ----------


async def test_a_reader_asks_and_the_store_answers_as_the_store(api, session, signup, shop, veste):
    headers, uid = await buyer(session, signup)
    r = await say(api, headers, veste, kind="question")
    assert r.status_code == 201, r.text
    q = r.json()
    assert q["kind"] == "question" and q["parent_id"] is None and q["status"] == "visible"
    assert q["author"]["kind"] == "user" and q["author"]["user_id"] == str(uid)
    assert q["author"]["store_profile_id"] is None
    assert q["ordered"] is None  # no order of it (test_market_holes.py: "a commandé")
    assert q["flags"] == {"pay_first": False} and q["warning"] is None
    assert q["counts"] == {"upvotes": 0, "replies": 0}
    assert q["viewer"] == {"upvoted": False, "is_author": True, "reported": False}
    # The store is told; its answer is the store's own (in its colour), never the person.
    assert await kinds_of(session, shop.user_id) == ["product.comment"]
    r = await say(api, shop.headers, veste, "Oui, prenez votre taille.", parent_id=q["id"])
    assert r.status_code == 201, r.text
    a = r.json()
    assert a["author"] == {
        "kind": "store",
        "display_name": "Chic Store",
        "user_id": None,
        "nickname": None,
        "store_profile_id": str(shop.profile.id),
        "store_slug": "chic-store",
    }
    assert a["kind"] == "comment" and a["parent_id"] == q["id"]
    assert await kinds_of(session, uid) == ["product.reply"]  # the asker is told, once
    out = await thread(api, veste)
    assert out["counts"] == {"all": 2, "questions": 1, "buyers": 0}
    root = out["items"][0]
    assert root["id"] == q["id"] and root["counts"]["replies"] == 1
    assert [x["author"]["kind"] for x in root["replies"]] == ["store"]
    assert str(shop.user_id) not in str(out)  # the person behind the store stays private


async def test_a_store_does_not_ask_and_a_reply_is_always_a_comment(
    api, session, signup, shop, veste
):
    r = await say(api, shop.headers, veste, "Question de la boutique", kind="question")
    assert r.status_code == 422 and code(r) == "invalid_kind"
    headers, _ = await buyer(session, signup)
    q = (await say(api, headers, veste, kind="question")).json()
    r = await say(api, headers, veste, "Merci !", kind="question", parent_id=q["id"])
    assert r.status_code == 201 and r.json()["kind"] == "comment"
    assert (await thread(api, veste))["counts"]["questions"] == 1  # the reply is not one


async def test_a_reply_to_a_reply_goes_under_the_same_comment(api, session, signup, veste):
    headers, root_author = await buyer(session, signup)
    other, other_id = await buyer(session, signup)
    third, _ = await buyer(session, signup)
    root = (await say(api, headers, veste, "Premier")).json()
    first = (await say(api, other, veste, "Réponse", parent_id=root["id"])).json()
    deeper = (await say(api, headers, veste, "Réponse à la réponse", parent_id=first["id"])).json()
    assert deeper["parent_id"] == root["id"]
    # The author of the reply answered is told, and the author of the comment it sits under.
    assert await kinds_of(session, root_author) == ["product.reply"]  # the first reply only
    assert await kinds_of(session, other_id) == ["product.reply"]  # the answer to their reply
    await say(api, third, veste, "Et moi aussi", parent_id=first["id"])
    assert await kinds_of(session, root_author) == ["product.reply", "product.reply"]
    assert await kinds_of(session, other_id) == ["product.reply", "product.reply"]
    out = await thread(api, veste)
    assert len(out["items"]) == 1 and len(out["items"][0]["replies"]) == 3
    assert out["items"][0]["counts"]["replies"] == 3
    r = await say(api, headers, veste, "x", parent_id=str(uuid.uuid4()))
    assert r.status_code == 404 and code(r) == "comment_not_found"


async def test_the_text_guard_applies(api, session, signup, veste):
    headers, _ = await buyer(session, signup)
    r = await say(api, headers, veste, "Appelez-moi au 22 123 456 pour le prix")
    assert r.status_code == 422 and code(r) == "phone_number_not_allowed"
    assert r.json()["error"]["suggest"] == "remove_phone"
    r = await say(api, headers, veste, "Cette boutique est une arnaque")
    assert r.status_code == 422 and code(r) == "accusation_not_allowed"
    assert r.json()["error"]["suggest"] == "file_claim"
    r = await say(api, headers, veste, "   ")
    assert r.status_code == 422 and code(r) == "invalid_body"
    session.add(Setting(key="product_comment_max", value=20))
    await session.commit()
    r = await say(api, headers, veste, "x" * 21)
    assert r.status_code == 422 and code(r) == "invalid_body"
    assert (await thread(api, veste))["items"] == []  # nothing was kept


async def test_writing_needs_an_account_and_a_product_on_the_marche(
    api, session, signup, shop, veste
):
    r = await api.post(f"{API}/market/products/{veste.id}/comments", json={"body": "Bonjour"})
    assert r.status_code == 401
    headers, _ = await buyer(session, signup)
    await session.execute(update(Product).where(Product.id == veste.id).values(status="paused"))
    await session.commit()
    r = await say(api, headers, veste)
    assert r.status_code == 404 and code(r) == "product_not_found"
    r = await api.get(f"{API}/market/products/{veste.id}/comments")
    assert r.status_code == 404


# ---------- the pay-first warning ----------


async def test_a_store_that_asks_to_be_paid_first_is_flagged_never_blocked(
    api, session, signup, shop, veste
):
    headers, _ = await buyer(session, signup)
    q = (await say(api, headers, veste, "Je peux payer à la livraison ?", kind="question")).json()
    r = await say(
        api,
        shop.headers,
        veste,
        "Non, il faut payer d'avance par virement, après on envoie.",
        parent_id=q["id"],
    )
    assert r.status_code == 201, r.text  # not blocked
    a = r.json()
    assert a["flags"] == {"pay_first": True} and a["warning"] == "pay_first"
    assert "avance" in a["body"]  # the message stays as it was written
    out = await thread(api, veste)
    reply = out["items"][0]["replies"][0]
    assert reply["warning"] == "pay_first" and reply["body"] == a["body"]
    # Derja, Arabic and English phrases are caught too.
    for text in ("khalles 9bal el livraison", "الدفع المسبق فقط", "Please pay first, then we ship"):
        r = await say(api, shop.headers, veste, text, parent_id=q["id"])
        assert r.json()["warning"] == "pay_first", text
    # A normal answer, and a buyer's own words, are not flagged.
    r = await say(api, shop.headers, veste, "Oui, paiement à la livraison.", parent_id=q["id"])
    assert r.json()["warning"] is None
    r = await say(
        api, headers, veste, "Il faut payer d'avance chez eux, méfiez-vous", parent_id=q["id"]
    )
    assert r.json()["warning"] is None  # only a store's message is flagged
    # Editing a flagged message so it no longer asks removes the warning.
    r = await api.patch(
        f"{API}/market/comments/{a['id']}",
        json={"body": "Paiement à la livraison."},
        headers=shop.headers,
    )
    assert r.status_code == 200 and r.json()["warning"] is None and r.json()["edited_at"]


# ---------- the thread: filters, sort, pages ----------


async def test_filters_sort_and_pages(api, session, signup, veste):
    headers, _ = await buyer(session, signup)
    old = datetime.now(UTC) - timedelta(days=3)
    ids = {}
    for i, (kind, body) in enumerate(
        [("comment", "Très jolie"), ("question", "Quelle longueur ?"), ("question", "Lavable ?")]
    ):
        r = await say(api, headers, veste, body, kind=kind)
        ids[body] = r.json()["id"]
        await session.execute(
            update(ProductComment)
            .where(ProductComment.id == uuid.UUID(r.json()["id"]))
            .values(created_at=old + timedelta(hours=i))
        )
    await session.commit()
    out = await thread(api, veste, filter="questions")
    assert [c["body"] for c in out["items"]] == ["Quelle longueur ?", "Lavable ?"]
    assert out["counts"] == {"all": 3, "questions": 2, "buyers": 0}
    assert (await thread(api, veste, filter="buyers"))["items"] == []  # nobody ordered it
    assert [c["body"] for c in (await thread(api, veste, sort="new"))["items"]] == [
        "Lavable ?",
        "Quelle longueur ?",
        "Très jolie",
    ]
    # Pages: never endless.
    seen, cursor = [], None
    for _ in range(3):
        params = {"limit": 2, **({"cursor": cursor} if cursor else {})}
        out = await thread(api, veste, sort="new", **params)
        seen += [c["body"] for c in out["items"]]
        cursor = out["next_cursor"]
        if cursor is None:
            break
    assert seen == ["Lavable ?", "Quelle longueur ?", "Très jolie"]
    r = await api.get(f"{API}/market/products/{veste.id}/comments", params={"cursor": "zz!"})
    assert r.status_code == 422 and code(r) == "invalid_cursor"


async def test_utile_sorts_the_thread_and_counts_only_when_it_should(api, session, signup, veste):
    author, _ = await buyer(session, signup)
    fan1, _ = await buyer(session, signup)
    fan2, _ = await buyer(session, signup)
    newbie, _ = await buyer(session, signup, age_days=0)  # a brand-new account
    first = (await say(api, author, veste, "Premier")).json()
    second = (await say(api, author, veste, "Deuxième")).json()
    url = lambda c: f"{API}/market/comments/{c['id']}/reactions/upvote"  # noqa: E731
    r = await api.put(url(second), headers=fan1)
    assert r.status_code == 200 and r.json()["counted"] is True
    assert r.json()["counts"]["upvotes"] == 1 and r.json()["viewer"]["upvoted"] is True
    await api.put(url(second), headers=fan2)
    assert (await api.put(url(second), headers=fan2)).json()["counts"]["upvotes"] == 2  # idempotent
    # Own comment and a brand-new account are kept but do not count.
    r = await api.put(url(first), headers=author)
    assert r.json()["counted"] is False and r.json()["counts"]["upvotes"] == 0
    r = await api.put(url(first), headers=newbie)
    assert r.json()["counted"] is False and r.json()["counts"]["upvotes"] == 0
    out = await thread(api, veste, fan1)
    assert [c["body"] for c in out["items"]] == ["Deuxième", "Premier"]  # best first
    assert out["items"][0]["viewer"]["upvoted"] is True
    r = await api.delete(url(second), headers=fan1)
    assert r.json()["counts"]["upvotes"] == 1 and r.json()["viewer"]["upvoted"] is False
    assert (await api.delete(url(second), headers=fan1)).json()["counts"]["upvotes"] == 1
    assert (await api.put(url(second))).status_code == 401
    rows = await session.scalars(select(Reaction).where(Reaction.target_type == "pcomment"))
    assert len(list(rows)) == 3  # kept: fan2 (counted) and two that do not count


# ---------- edit and delete ----------


async def test_only_the_author_edits_or_deletes_and_replies_stay(api, session, signup, veste):
    headers, _ = await buyer(session, signup)
    other, _ = await buyer(session, signup)
    root = (await say(api, headers, veste, "Mon avis")).json()
    await say(api, other, veste, "Merci du retour", parent_id=root["id"])
    url = f"{API}/market/comments/{root['id']}"
    r = await api.patch(url, json={"body": "Mon avis, corrigé"}, headers=other)
    assert r.status_code == 404 and code(r) == "comment_not_found"
    assert (await api.delete(url, headers=other)).status_code == 404
    r = await api.patch(url, json={"body": "Mon avis, corrigé"}, headers=headers)
    assert (
        r.status_code == 200 and r.json()["body"] == "Mon avis, corrigé" and r.json()["edited_at"]
    )
    r = await api.patch(url, json={"body": "Rappelez le 22 123 456"}, headers=headers)
    assert r.status_code == 422 and code(r) == "phone_number_not_allowed"
    assert (await api.delete(url, headers=headers)).status_code == 204
    assert (await api.delete(url, headers=headers)).status_code == 204  # idempotent
    out = await thread(api, veste)
    # The comment is gone, its reply stays under a placeholder.
    assert len(out["items"]) == 1
    placeholder = out["items"][0]
    assert placeholder["status"] == "removed" and placeholder["body"] == ""
    assert placeholder["author"] is None and len(placeholder["replies"]) == 1
    assert out["counts"]["all"] == 1
    r = await api.patch(url, json={"body": "Trop tard"}, headers=headers)
    assert r.status_code == 404
    # A comment with no reply that its author deletes disappears.
    lone = (await say(api, headers, veste, "Seul")).json()
    await api.delete(f"{API}/market/comments/{lone['id']}", headers=headers)
    assert [c["id"] for c in (await thread(api, veste))["items"]] == [root["id"]]


async def test_deleting_a_reply_lowers_the_count(api, session, signup, veste):
    headers, _ = await buyer(session, signup)
    root = (await say(api, headers, veste, "Question", kind="question")).json()
    reply = (await say(api, headers, veste, "Précision", parent_id=root["id"])).json()
    assert (await thread(api, veste))["items"][0]["counts"]["replies"] == 1
    await api.delete(f"{API}/market/comments/{reply['id']}", headers=headers)
    out = await thread(api, veste)
    assert out["items"][0]["counts"]["replies"] == 0 and out["items"][0]["replies"] == []


# ---------- pictures ----------


async def test_a_buyers_own_photo_can_join_a_comment(api, session, signup, veste):
    headers, _ = await buyer(session, signup)
    data = make_image(seed=3)
    r = await api.post(
        f"{API}/media/uploads",
        json={"mime": "image/jpeg", "size_bytes": len(data)},
        headers=headers,
    )
    ticket = r.json()
    async with httpx.AsyncClient() as raw:
        await raw.put(ticket["upload_url"], content=data, headers=ticket["headers"])
    r = await api.post(f"{API}/media/{ticket['media']['id']}/complete", headers=headers)
    assert r.status_code == 200, r.text
    media_id = ticket["media"]["id"]
    r = await say(api, headers, veste, "Voilà ce que j'ai reçu", media_ids=[media_id])
    assert r.status_code == 201, r.text
    assert [m["id"] for m in r.json()["media"]] == [media_id] and r.json()["media"][0]["url"]
    media = await session.get(Media, uuid.UUID(media_id), populate_existing=True)
    assert str(media.product_comment_id) == r.json()["id"] and media.post_id is None
    # The same picture can't be put on a second comment, nor on someone else's.
    r = await say(api, headers, veste, "Encore", media_ids=[media_id])
    assert r.status_code == 422 and code(r) == "media_invalid"
    out = await thread(api, veste)
    assert out["items"][0]["media"][0]["id"] == media_id


# ---------- reports ----------


async def test_reports_hide_a_comment_after_enough_and_queue_a_product(
    api, session, signup, shop, veste
):
    author, author_id = await buyer(session, signup)
    c = (await say(api, author, veste, "Un avis")).json()
    url = f"{API}/content-reports"
    # Not your own comment; reasons are the community's.
    r = await api.post(
        url,
        json={"target_type": "pcomment", "target_id": c["id"], "reason": "spam"},
        headers=author,
    )
    assert r.status_code == 403 and code(r) == "own_content"
    reporters = [(await buyer(session, signup))[0] for _ in range(3)]
    for i, h in enumerate(reporters):
        r = await api.post(
            url, json={"target_type": "pcomment", "target_id": c["id"], "reason": "spam"}, headers=h
        )
        assert r.status_code == 201, r.text
        assert r.json()["target_type"] == "pcomment"
        assert r.json()["content_hidden"] is (i == 2)  # the third report hides it
    again = await api.post(
        url,
        json={"target_type": "pcomment", "target_id": c["id"], "reason": "spam"},
        headers=reporters[0],
    )
    assert again.status_code == 409 and code(again) == "already_reported"
    # Hidden for strangers (no reply: gone), still the author's, and the author was told.
    assert (await thread(api, veste))["items"] == []
    mine = await thread(api, veste, author)
    assert mine["items"][0]["status"] == "hidden"
    assert "content.hidden" in await kinds_of(session, author_id)
    # A product can be reported too: it is queued, never hidden by reports.
    for h in reporters:
        r = await api.post(
            url,
            json={
                "target_type": "product",
                "target_id": str(veste.id),
                "reason": "other",
                "note": "Photos qui ne correspondent pas",
            },
            headers=h,
        )
        assert r.status_code == 201 and r.json()["content_hidden"] is False
    assert (await api.get(f"{API}/market/products/{veste.id}")).status_code == 200
    r = await api.post(
        url,
        json={"target_type": "product", "target_id": str(veste.id), "reason": "spam"},
        headers=shop.headers,
    )
    assert r.status_code == 403 and code(r) == "own_content"
    draft = await make_product(session, shop.profile.id, shop.user_id, status="draft")
    r = await api.post(
        url,
        json={"target_type": "product", "target_id": str(draft.id), "reason": "spam"},
        headers=reporters[0],
    )
    assert r.status_code == 404  # a draft is nobody's to report
    open_reports = await session.scalars(
        select(ContentReport).where(ContentReport.target_type == "product")
    )
    assert len(list(open_reports)) == 3


async def test_the_community_queue_is_untouched_by_market_reports(api, session, signup, veste):
    from tests.db.test_moderation import staff

    mod, _ = await staff(signup, session, "22000777")
    author, _ = await buyer(session, signup)
    c = (await say(api, author, veste, "Un avis")).json()
    reporter, _ = await buyer(session, signup)
    await api.post(
        f"{API}/content-reports",
        json={"target_type": "pcomment", "target_id": c["id"], "reason": "spam"},
        headers=reporter,
    )
    r = await api.get(f"{API}/moderation/content", headers=mod)
    assert r.status_code == 200 and r.json()["items"] == []
    r = await api.get(f"{API}/moderation/content/stats", headers=mod)
    assert r.json()["open_items"] == 0
    r = await api.get(f"{API}/moderation/content/pcomment/{c['id']}", headers=mod)
    assert r.status_code == 422  # the community's queue decides on posts and comments only
