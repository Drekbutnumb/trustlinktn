"""A post that shares a public dispute (COM-3): who may share, once per community, the live public
card (masked), what the post may not carry, the other side told, the store's reply first, and the
"Litiges partagés" tab. Hard rules: only a party shares, under their own nickname; a private,
pulled back or unknown dispute can't be shared; the post shows the public projection only."""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

import pytest
from sqlalchemy import select, update

from app.models.claims import Claim
from app.models.commerce import CarrierRepresentative
from app.models.community import Post
from app.models.identity import Profile
from app.models.images import Notification
from app.models.system import Setting
from app.models.users import User
from tests.db.test_claims import DIFFERENT_PRODUCT, claim_body, evidence_ids
from tests.db.test_moderation import staff
from tests.db.test_public_disputes import STORY, approve, file, write
from tests.signup_flow import nickname_for

API = "/api/v1"
OWNER, BUYER, STRANGER, MOD, ADMIN = "98765432", "22111111", "23456777", "22000888", "22000999"
COMPANY_BUYER, COMPANY_REP = "22444222", "55777333"


@pytest.fixture(autouse=True)
async def relaxed_limits(session):
    for key, value in {
        "community_posts_per_hour": 1000,
        "community_posts_per_day": 1000,
        "community_comments_per_hour": 1000,
        "community_comments_per_day": 1000,
        "community_new_account_limit_factor": 1.0,
    }.items():
        session.add(Setting(key=key, value=value))
    await session.commit()


def code(r) -> str:
    return r.json()["error"]["code"]


@dataclass
class World:
    h: dict[str, dict[str, str]]
    users: dict[str, str]
    store: Profile
    case: str
    claim_id: str


async def world(api, signup, session, verified_stores) -> World:
    """A verified store (owner), a buyer with a public dispute against it (approved: it has a case
    number), a stranger, a moderator, and two communities."""
    h, users = {}, {}
    for name, phone in (("owner", OWNER), ("buyer", BUYER), ("stranger", STRANGER)):
        h[name], users[name] = await signup(phone)
    h["mod"], users["mod"] = await staff(signup, session, MOD)
    _, users["admin"] = await signup(ADMIN)
    await session.execute(update(User).where(User.id == users["admin"]).values(role_code="admin"))
    await session.commit()
    h["admin"], _ = await signup(ADMIN)
    for slug, name in (("avant-achat", "Avant d'acheter"), ("livraison", "Livraison")):
        r = await api.post(
            f"{API}/communities", json={"slug": slug, "name": name}, headers=h["admin"]
        )
        assert r.status_code == 201, r.text
    store = await verified_stores.add(uuid.UUID(users["owner"]))
    ids = await evidence_ids(api, h["buyer"], *DIFFERENT_PRODUCT)
    claim_id = await file(
        api,
        h["buyer"],
        claim_body(
            ids,
            title="Robe reçue dans une autre couleur",
            text=STORY,
            target={"type": "profile", "value": store.url},
        ),
    )
    await approve(api, h["mod"], claim_id)
    claim = await session.get(Claim, uuid.UUID(claim_id), populate_existing=True)
    assert claim.case_number and claim.visibility == "public"
    return World(h, users, store, claim.case_number, claim_id)


async def share(api, headers, case, community="avant-achat", **extra):
    body = {"community": community, "kind": "shared_dispute", "case_number": case, **extra}
    return await api.post(f"{API}/posts", json=body, headers=headers)


async def kinds_of(session, user_id) -> list[Notification]:
    return list(
        await session.scalars(
            select(Notification)
            .where(Notification.user_id == uuid.UUID(str(user_id)))
            .order_by(Notification.created_at)
        )
    )


# ---------- sharing ----------


async def test_the_reporter_shares_a_public_dispute_under_their_nickname(
    api, signup, session, verified_stores
):
    w = await world(api, signup, session, verified_stores)
    r = await share(api, w.h["buyer"], w.case, body="Voilà ce qui s'est passé pour moi.")
    assert r.status_code == 201, r.text
    post = r.json()
    assert post["kind"] == "shared_dispute"
    assert post["body"] == "Voilà ce qui s'est passé pour moi."
    # Their own nickname, never "Acheteur" and never a store (no choice: the composer says so).
    assert post["author"]["kind"] == "user" and post["author"]["display_name"] == nickname_for(
        BUYER
    )
    assert post["author"]["user_id"] == w.users["buyer"]
    # The dispute's public title (masked) is the post's title; the card is the live projection.
    assert post["title"] == "Robe reçue dans une autre couleur"
    shared = post["shared_dispute"]
    assert shared["available"] is True and shared["poster_role"] == "reporter"
    card = shared["card"]
    assert card["case_number"] == w.case
    assert card["claimant"]["kind"] == "buyer"  # the buyer is "Acheteur" in the card
    assert card["respondent"]["kind"] == "store" and card["respondent"]["owner_verified"] is True
    assert card["public_state"] in ("unverified", "final_review", "verified")
    assert card["mine"] == "reporter"  # the reader is the buyer
    # What the dispute hides, the post hides: the number in the story is masked, no claim id.
    assert "98 100 200" not in r.text and "98100200" not in r.text
    assert w.claim_id not in r.text

    # A stranger reads the same card (no `mine`), signed in or not.
    r = await api.get(f"{API}/posts/{post['id']}")
    assert r.status_code == 200 and r.json()["shared_dispute"]["card"]["mine"] is None
    r = await api.get(f"{API}/posts/{post['id']}", headers=w.h["stranger"])
    assert r.json()["shared_dispute"]["card"]["mine"] is None

    # The reported store is told; the reporter is not (it is theirs).
    [told] = [
        n for n in await kinds_of(session, w.users["owner"]) if n.kind.startswith("community.")
    ]
    assert told.kind == "community.dispute_shared"
    assert told.payload == {
        "post_id": post["id"],
        "case_number": w.case,
        "community": "avant-achat",
    }
    assert not [
        n for n in await kinds_of(session, w.users["buyer"]) if n.kind.startswith("community.")
    ]


async def test_the_reported_store_can_share_too_and_the_buyer_is_told(
    api, signup, session, verified_stores
):
    w = await world(api, signup, session, verified_stores)
    r = await share(api, w.h["owner"], w.case)
    assert r.status_code == 201, r.text
    post = r.json()
    assert post["shared_dispute"]["poster_role"] == "store"
    assert post["author"]["kind"] == "user"  # under their own nickname, not as the store
    assert post["shared_dispute"]["card"]["mine"] == "store"
    [told] = [
        n for n in await kinds_of(session, w.users["buyer"]) if n.kind.startswith("community.")
    ]
    assert told.kind == "community.dispute_shared" and told.payload["post_id"] == post["id"]


async def test_only_a_party_shares_a_public_dispute_that_exists(
    api, signup, session, verified_stores
):
    w = await world(api, signup, session, verified_stores)
    r = await share(api, w.h["stranger"], w.case)
    assert r.status_code == 403 and code(r) == "not_a_party"
    r = await api.post(
        f"{API}/posts",
        json={"community": "avant-achat", "kind": "shared_dispute", "case_number": w.case},
    )
    assert r.status_code == 401
    # Unknown, or not public (a pulled back claim): the same answer, nothing revealed.
    for case in ("TL-2026-9999", "nonsense"):
        r = await share(api, w.h["buyer"], case)
        assert r.status_code == 404 and code(r) == "dispute_not_found", case
    await session.execute(
        update(Claim).where(Claim.id == uuid.UUID(w.claim_id)).values(visibility="private")
    )
    await session.commit()
    r = await share(api, w.h["buyer"], w.case)
    assert r.status_code == 404 and code(r) == "dispute_not_found"
    assert (await session.scalar(select(Post.id).limit(1))) is None


async def test_a_private_report_is_never_shareable(api, signup, session, verified_stores):
    """A report against a phone number, and a store's claim against a buyer, have no case number
    and are not public: nothing can name them in a post."""
    w = await world(api, signup, session, verified_stores)
    ids = await evidence_ids(api, w.h["buyer"], *DIFFERENT_PRODUCT)
    claim_id = await file(
        api,
        w.h["buyer"],
        claim_body(ids, title="Sac payé", target={"type": "phone", "value": "97000333"}),
    )
    await approve(api, w.h["mod"], claim_id)
    claim = await session.get(Claim, uuid.UUID(claim_id), populate_existing=True)
    assert claim.case_number is None
    # a private claim has no case number: a number no dispute has is refused (not TL-2026-0001,
    # which the world's own public dispute gets on a fresh database)
    assert w.case != "TL-1999-0001"
    r = await share(api, w.h["buyer"], "TL-1999-0001")
    assert r.status_code == 404 and code(r) == "dispute_not_found"
    r = await share(api, w.h["buyer"], "")
    assert r.status_code == 422 and code(r) == "case_number_required"


async def test_once_per_dispute_per_community(api, signup, session, verified_stores):
    w = await world(api, signup, session, verified_stores)
    first = (await share(api, w.h["buyer"], w.case)).json()
    r = await share(api, w.h["owner"], w.case)  # the other party can't share it again here
    assert r.status_code == 409 and code(r) == "already_shared"
    assert r.json()["error"]["post_id"] == first["id"]
    r = await share(api, w.h["buyer"], w.case, community="livraison")  # another community: fine
    assert r.status_code == 201, r.text
    # The author deletes the first post: the dispute can be shared there again.
    assert (await api.delete(f"{API}/posts/{first['id']}", headers=w.h["buyer"])).status_code == 204
    r = await share(api, w.h["owner"], w.case)
    assert r.status_code == 201, r.text


async def test_two_shares_at_once_lose_to_the_unique_index(
    api, signup, session, verified_stores, monkeypatch
):
    """The pre-check can be raced: the unique index decides, and the loser gets the same 409."""
    from app.services.community import posts as posts_module
    from app.services.community.shared_disputes import Shareable

    w = await world(api, signup, session, verified_stores)
    first = (await share(api, w.h["buyer"], w.case)).json()
    claim = await session.get(Claim, uuid.UUID(w.claim_id))

    async def no_pre_check(session, user, community, case_number):
        return Shareable(claim, "reporter", "Robe reçue dans une autre couleur")

    monkeypatch.setattr(posts_module, "claim_to_share", no_pre_check)
    r = await share(api, w.h["buyer"], w.case)
    assert r.status_code == 409 and code(r) == "already_shared"
    assert r.json()["error"]["post_id"] == first["id"]
    assert len(list(await session.scalars(select(Post.id)))) == 1


async def test_what_a_shared_post_cannot_carry(api, signup, session, verified_stores):
    w = await world(api, signup, session, verified_stores)
    store = str(w.store.id)
    r = await share(api, w.h["owner"], w.case, store_profile_id=store)
    assert r.status_code == 422 and code(r) == "store_not_allowed"
    r = await share(api, w.h["buyer"], w.case, media_ids=[str(uuid.uuid4())])
    assert r.status_code == 422 and code(r) == "media_not_allowed"
    r = await share(api, w.h["buyer"], w.case, price="10.000")
    assert r.status_code == 422 and code(r) == "price_not_allowed"
    # Words follow the community rules: no number, no label.
    r = await share(api, w.h["buyer"], w.case, body="Appelez le 22 111 111")
    assert r.status_code == 422 and code(r) == "phone_number_not_allowed"
    r = await share(api, w.h["buyer"], w.case, title="Une arnaque de plus")
    assert r.status_code == 422 and code(r) == "accusation_not_allowed"
    assert r.json()["error"]["suggest"] == "file_claim"
    # A case number belongs to the kind that shares a dispute, nothing else.
    r = await api.post(
        f"{API}/posts",
        json={"community": "avant-achat", "title": "Une question", "case_number": w.case},
        headers=w.h["buyer"],
    )
    assert r.status_code == 422 and code(r) == "case_number_not_allowed"
    # Nothing was created by the refusals; a title typed by the member is kept as typed.
    assert (await session.scalar(select(Post.id).limit(1))) is None
    r = await share(api, w.h["buyer"], w.case, title="Ma commande de septembre")
    assert r.status_code == 201 and r.json()["title"] == "Ma commande de septembre"


async def test_the_title_stays_required_for_every_other_kind(api, signup, session, verified_stores):
    w = await world(api, signup, session, verified_stores)
    for extra in ({}, {"title": ""}, {"title": "ab"}, {"kind": "question"}):
        r = await api.post(
            f"{API}/posts", json={"community": "avant-achat", **extra}, headers=w.h["buyer"]
        )
        assert r.status_code == 422 and code(r) == "invalid_title", extra


async def test_a_shared_post_can_be_edited_and_counts_in_its_community(
    api, signup, session, verified_stores
):
    w = await world(api, signup, session, verified_stores)
    post = (await share(api, w.h["buyer"], w.case, body="Premier texte")).json()
    r = await api.patch(
        f"{API}/posts/{post['id']}", json={"body": "Texte corrigé"}, headers=w.h["buyer"]
    )
    assert r.status_code == 200 and r.json()["body"] == "Texte corrigé"
    assert r.json()["shared_dispute"]["card"]["case_number"] == w.case
    r = await api.get(f"{API}/communities/avant-achat")
    assert r.json()["post_count"] == 1


# ---------- the live card, the tab, the dispute going back to private ----------


async def test_the_card_is_live_and_the_post_leaves_every_list_when_the_dispute_does(
    api, signup, session, verified_stores
):
    w = await world(api, signup, session, verified_stores)
    post = (await share(api, w.h["buyer"], w.case)).json()
    assert post["shared_dispute"]["card"]["answered"] is False
    # The store answers in the dispute: the post's card moves with it.
    await write(api, w.h["owner"], w.claim_id, "response", "La robe est du modèle lin beige.")
    r = await api.get(f"{API}/posts/{post['id']}")
    card = r.json()["shared_dispute"]["card"]
    assert card["answered"] is True and "lin beige" in card["reply"]["text"]["text"]

    # "Litiges partagés" lists it, and so do the other tabs.
    for tab in ("shared", "latest", "hot"):
        r = await api.get(f"{API}/feed", params={"tab": tab})
        assert [p["id"] for p in r.json()["items"]] == [post["id"]], tab
    items = (await api.get(f"{API}/feed", params={"tab": "shared"})).json()["items"]
    assert items[0]["shared_dispute"]["card"]["case_number"] == w.case
    # Posts that share nothing are not in the tab.
    other = await api.post(
        f"{API}/posts",
        json={"community": "avant-achat", "title": "Une question"},
        headers=w.h["owner"],
    )
    assert other.status_code == 201
    r = await api.get(f"{API}/feed", params={"tab": "shared"})
    assert [p["id"] for p in r.json()["items"]] == [post["id"]]
    r = await api.get(f"{API}/feed", params={"tab": "shared", "community": "livraison"})
    assert r.json()["items"] == []

    # A moderator pulls the claim back (it is private again): no card, in no list.
    await session.execute(
        update(Claim).where(Claim.id == uuid.UUID(w.claim_id)).values(visibility="private")
    )
    await session.commit()
    for tab in ("shared", "latest", "hot"):
        r = await api.get(f"{API}/feed", params={"tab": tab})
        assert post["id"] not in [p["id"] for p in r.json()["items"]], tab
    r = await api.get(f"{API}/posts/{post['id']}")  # a direct link still answers, without a card
    assert r.status_code == 200
    assert r.json()["shared_dispute"] == {
        "available": False,
        "poster_role": "reporter",
        "card": None,
    }
    r = await api.get(f"{API}/search", params={"q": "Robe", "type": "posts"})
    assert post["id"] not in [p["id"] for p in (r.json()["posts"] or {"items": []})["items"]]


async def test_an_unknown_tab_still_answers_422(api):
    r = await api.get(f"{API}/feed", params={"tab": "nope"})
    assert r.status_code == 422


# ---------- the store's reply first ----------


async def test_the_reported_stores_replies_come_first_under_the_post(
    api, signup, session, verified_stores
):
    w = await world(api, signup, session, verified_stores)
    post = (await share(api, w.h["buyer"], w.case)).json()
    pid = post["id"]

    async def comment(headers, text, **extra):
        r = await api.post(
            f"{API}/posts/{pid}/comments", json={"body": text, **extra}, headers=headers
        )
        assert r.status_code == 201, r.text
        return r.json()

    await comment(w.h["stranger"], "Même chose pour moi, je crois.")
    mine = await comment(w.h["buyer"], "Je précise : la robe était marron.")
    as_member = await comment(
        w.h["owner"], "Je suis le gérant, je réponds ici."
    )  # not as the store
    first = await comment(
        w.h["owner"], "Notre réponse : la robe est lin beige.", store_profile_id=str(w.store.id)
    )
    second = await comment(
        w.h["owner"], "Nous proposons un échange.", store_profile_id=str(w.store.id)
    )
    await comment(w.h["stranger"], "Merci de répondre.")

    for sort in ("best", "new", "old"):
        r = await api.get(f"{API}/posts/{pid}/comments", params={"sort": sort})
        items = r.json()["items"]
        # The store's own replies first, oldest first, whatever the sort.
        assert [c["id"] for c in items[:2]] == [first["id"], second["id"]], sort
        assert items[0]["dispute_side"] == "store" and items[0]["author"]["kind"] == "store"
        by_id = {c["id"]: c for c in items}
        assert by_id[mine["id"]]["dispute_side"] == "reporter"  # the post's author, as the buyer
        assert by_id[as_member["id"]]["dispute_side"] is None  # the owner as a member: no mark
        others = [c for c in items if c["id"] not in (first["id"], second["id"], mine["id"])]
        assert all(c["dispute_side"] is None for c in others)
        assert len(items) == 6

    # A setting caps how many are pinned; the others fall back into the list.
    session.add(Setting(key="community_dispute_store_replies_pinned", value=1))
    await session.commit()
    r = await api.get(f"{API}/posts/{pid}/comments", params={"sort": "old"})
    items = r.json()["items"]
    assert items[0]["id"] == first["id"] and items[1]["id"] != second["id"]
    assert second["id"] in [c["id"] for c in items] and len(items) == 6

    # The mark is also on the single comment's thread.
    r = await api.get(f"{API}/comments/{second['id']}")
    assert r.json()["dispute_side"] == "store"
    # And a post that shares nothing has no mark at all.
    plain = (
        await api.post(
            f"{API}/posts",
            json={"community": "avant-achat", "title": "Question libre"},
            headers=w.h["owner"],
        )
    ).json()
    c = await api.post(
        f"{API}/posts/{plain['id']}/comments",
        json={"body": "Voici ma réponse", "store_profile_id": str(w.store.id)},
        headers=w.h["owner"],
    )
    assert c.json()["dispute_side"] is None


async def test_a_delivery_company_dispute_pins_its_official_representatives(
    api, signup, session, verified_stores
):
    w = await world(api, signup, session, verified_stores)
    buyer, buyer_id = await signup(COMPANY_BUYER)
    rep, rep_id = await signup(COMPANY_REP)
    claim_id = await file(
        api,
        buyer,
        {
            "title": "Colis abîmé à la livraison",
            "type": "parcel_damaged",
            "direction": "to_delivery",
            "carrier_code": "intigo",
            "target": {"type": "carrier", "value": "intigo"},
            "incident_date": datetime.now(UTC).date().isoformat(),
            "amount": "45.000",
            "text": "Carton écrasé, vase cassé à l'ouverture.",
            "evidence_ids": await evidence_ids(api, buyer, "item_photo"),
        },
    )
    await approve(api, w.h["mod"], claim_id)
    case = (await session.get(Claim, uuid.UUID(claim_id), populate_existing=True)).case_number
    session.add(CarrierRepresentative(user_id=uuid.UUID(rep_id), carrier_code="intigo"))
    await session.commit()

    r = await share(api, buyer, case)
    assert r.status_code == 201, r.text
    post = r.json()
    assert post["shared_dispute"]["card"]["respondent"]["kind"] == "company"
    # The representative is told; the post is theirs to answer.
    [told] = [n for n in await kinds_of(session, rep_id) if n.kind.startswith("community.")]
    assert told.kind == "community.dispute_shared"
    pid = post["id"]
    await api.post(
        f"{API}/posts/{pid}/comments", json={"body": "Une autre voix"}, headers=w.h["stranger"]
    )
    r = await api.post(f"{API}/posts/{pid}/comments", json={"body": "Nous regardons."}, headers=rep)
    assert r.status_code == 201 and r.json()["dispute_side"] == "store"
    items = (await api.get(f"{API}/posts/{pid}/comments", params={"sort": "new"})).json()["items"]
    assert items[0]["id"] == r.json()["id"] and items[0]["dispute_side"] == "store"
    # The buyer who shared it is the post's author: marked as the reporter in their own post.
    r = await api.post(f"{API}/posts/{pid}/comments", json={"body": "Merci."}, headers=buyer)
    assert r.json()["dispute_side"] == "reporter"
    assert buyer_id  # (the buyer's id is the author's: it is theirs to show)


async def test_a_shared_post_moves_no_level_and_nobody_else_is_marked(
    api, signup, session, verified_stores
):
    """Comments under a shared dispute are talk: they never mark a person as the buyer, and the
    claim itself is untouched by the post (status, state, outcome)."""
    w = await world(api, signup, session, verified_stores)
    before = await session.get(Claim, uuid.UUID(w.claim_id), populate_existing=True)
    snapshot = (before.status, before.visibility, before.outcome_code, before.reviewed_by)
    # The store shares: the buyer's comments are NOT marked as the reporter (they did not post it).
    post = (await share(api, w.h["owner"], w.case)).json()
    r = await api.post(
        f"{API}/posts/{post['id']}/comments",
        json={"body": "Voici mon récit."},
        headers=w.h["buyer"],
    )
    assert r.status_code == 201 and r.json()["dispute_side"] is None
    after = await session.get(Claim, uuid.UUID(w.claim_id), populate_existing=True)
    assert (after.status, after.visibility, after.outcome_code, after.reviewed_by) == snapshot
