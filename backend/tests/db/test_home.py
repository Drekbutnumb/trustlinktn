"""The home's Litiges side (build map section 3, HOME-1 to HOME-7): what the reader has to do
(À vous, Pour info), what is due, the week on the platform, what changed at the stores they
follow, the scan box's one line for a store link, the feed marks and "why", the guided tours.

The rules under test: one item per dispute at most, the same rule as the menu badge; whose turn and
the clocks come from services/turns.py; a reader sees only their own disputes' content; the public
endpoints answer counts and public facts only (never a person, a number or a user id)."""

import re
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select, update

from app.core.crypto import get_crypto
from app.core.tz import TUNIS, tunis_today
from app.models.claims import Claim, ClaimEntry, ClaimResolution
from app.models.commerce import Order
from app.models.community import StoreFollow
from app.models.home import DisputeFeedMark, UserTour
from app.models.identity import Profile
from app.models.images import Image, Notification
from app.models.system import Lookup, Setting
from app.models.users import User
from app.services import maintenance
from app.services.identity.service import IdentityService
from tests.db.test_claims import DIFFERENT_PRODUCT, claim_body, evidence_ids
from tests.db.test_commerce import SCORES, move, new_order, token_of
from tests.db.test_moderation import staff
from tests.db.test_outcomes import propose
from tests.db.test_public_disputes import approve, published_unverified, write
from tests.db.test_threads import approve as open_directly

API = "/api/v1"
OWNER, BUYER, BUYER_B, BUYER_C, STRANGER, MOD = (
    "98765432",
    "22111111",
    "22444222",
    "22555333",
    "23456777",
    "22000888",
)
SELLER_A, SELLER_B = "97000333", "97000444"
CASE = re.compile(r"^TL-\d{4}-\d{4,}$")
TITLE = "Robe reçue dans une autre couleur"
STORY = "Commandée en beige, la robe reçue est rose. Photos du colis à l'ouverture jointes."


def at(raw: str) -> datetime:
    return datetime.fromisoformat(raw)


class World:
    """A verified store with its owner, three buyers, a stranger and a moderator."""

    def __init__(self, h: dict, ids: dict, store: Profile):
        self.h, self.ids, self.store = h, ids, store

    def __getattr__(self, name: str) -> dict:
        return self.h[name]


@pytest.fixture
async def world(api, signup, session, verified_stores):
    h, ids = {}, {}
    for name, phone in (
        ("owner", OWNER),
        ("buyer", BUYER),
        ("buyer_b", BUYER_B),
        ("buyer_c", BUYER_C),
        ("stranger", STRANGER),
    ):
        h[name], ids[name] = await signup(phone)
    h["mod"], ids["mod"] = await staff(signup, session, MOD)
    store = await verified_stores.add(uuid.UUID(ids["owner"]))
    return World(h, ids, store)


async def store_claim(api, headers, store, title=TITLE, text=STORY, **extra) -> str:
    ids = await evidence_ids(api, headers, *DIFFERENT_PRODUCT)
    body = claim_body(
        ids, target={"type": "profile", "value": store.url}, title=title, text=text, **extra
    )
    r = await api.post(f"{API}/claims", json=body, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()["id"]


async def opened_claim(api, w: World, who="buyer", **extra) -> str:
    """A buyer's claim against the store, approved by a moderator (public, first answer due)."""
    claim_id = await store_claim(api, w.h[who], w.store, **extra)
    await approve(api, w.mod, claim_id)
    return claim_id


async def settle(api, proposer: dict, accepter: dict, claim_id: str) -> None:
    proposed = await propose(api, proposer, claim_id)
    assert proposed.status_code == 201, proposed.text
    r = await api.post(
        f"{API}/claims/{claim_id}/resolutions/{proposed.json()['id']}/accept", headers=accepter
    )
    assert r.status_code == 200, r.text


async def confirm_order(api, w: World, created: dict) -> None:
    """The buyer confirms the order from the store's WhatsApp link."""
    r = await api.post(f"{API}/public/orders/{token_of(created)}/confirm", headers=w.buyer)
    assert r.status_code == 200, r.text


async def claim_row(session, claim_id: str) -> Claim:
    return await session.get(Claim, uuid.UUID(claim_id), populate_existing=True)


async def set_claim(session, claim_id: str, **values) -> None:
    await session.execute(update(Claim).where(Claim.id == uuid.UUID(claim_id)).values(**values))
    await session.commit()


async def other_store(session) -> Profile:
    """A second store (not owned by anyone): where a copied photo shows up."""
    ident, _ = await IdentityService(session, get_crypto()).add(
        "profile", "https://www.facebook.com/copy.shop.tn"
    )
    return await session.scalar(select(Profile).where(Profile.identifier_id == ident.id))


async def photo_notice(session, owner_id: str, copy_store: Profile) -> Notification:
    image = Image(source="store_photo", status="indexed", profile_id=copy_store.id)
    session.add(image)
    await session.flush()
    notice = Notification(
        user_id=uuid.UUID(owner_id),
        kind="photo_used_elsewhere",
        payload={"copy_image_id": str(image.id), "store": {"handle": "ignored"}},
    )
    session.add(notice)
    await session.commit()
    return notice


async def todo(api, headers) -> dict:
    r = await api.get(f"{API}/me/todo", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


async def counters(api, headers) -> dict:
    return (await api.get(f"{API}/me/counters", headers=headers)).json()


def kinds(body: dict) -> list[str]:
    return [i["kind"] for i in body["items"]]


# ---------- HOME-1: À vous ----------


async def test_todo_needs_a_sign_in(api):
    r = await api.get(f"{API}/me/todo")
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "unauthorized"


async def test_a_new_account_has_nothing_to_do(api, world):
    assert await todo(api, world.stranger) == {
        "items": [],
        "info": [],
        "counts": {"all": 0, "dispute": 0, "orders": 0, "store": 0},
    }


async def test_the_stores_first_answer_with_the_buyers_story_and_its_clock(api, world, session):
    claim_id = await opened_claim(api, world)
    claim = await claim_row(session, claim_id)

    body = await todo(api, world.owner)
    [item] = body["items"]
    assert (item["kind"], item["category"]) == ("dispute_turn", "dispute")
    assert item["claim_id"] == claim_id and CASE.fullmatch(item["case_number"])
    assert item["title"] == TITLE
    # The clock is the claim's own first-answer window, started when it opened.
    assert at(item["deadline"]) == claim.response_deadline
    assert at(item["started_at"]) == claim.reviewed_at == at(item["at"])
    assert item["store"] == {
        "profile_id": str(world.store.id),
        "name": world.store.current_handle,
        "slug": None,
        "platform": "instagram",
        "verified": True,
    }
    # What it answers to: the buyer's story and its three proofs.
    assert item["quote"]["side"] == "claimant"
    assert item["quote"]["text"] == STORY and item["quote"]["proofs"] == 3
    assert body["counts"] == {"all": 1, "dispute": 1, "orders": 0, "store": 0}
    for empty in ("order_id", "order_reference", "rating_id", "count", "order_status"):
        assert item[empty] is None

    # The buyer waits: nothing to do, one piece of news (the claim is online).
    mine = await todo(api, world.buyer)
    assert mine["items"] == [] and mine["counts"]["all"] == 0
    [news] = mine["info"]
    assert (news["kind"], news["public_state"], news["claim_id"]) == (
        "claim_published",
        "verified",
        claim_id,
    )
    assert CASE.fullmatch(news["case_number"])


async def test_turns_pass_between_the_two_sides_like_the_menu_badge(api, world, session):
    claim_id = await opened_claim(api, world)
    assert (await counters(api, world.owner))["disputes_to_answer"] == 1

    await write(api, world.owner, claim_id, "response", "La robe est le modèle beige annoncé.")
    entry = await session.scalar(
        select(ClaimEntry)
        .where(ClaimEntry.claim_id == uuid.UUID(claim_id))
        .order_by(ClaimEntry.created_at.desc())
    )
    assert (await todo(api, world.owner))["items"] == []
    [item] = (await todo(api, world.buyer))["items"]
    assert item["kind"] == "dispute_turn"
    # A later turn lasts the window from the entry that passed it.
    assert at(item["started_at"]) == entry.created_at == at(item["at"])
    assert at(item["deadline"]) - at(item["started_at"]) == timedelta(days=10)
    assert item["quote"]["side"] == "respondent" and item["quote"]["proofs"] == 1
    assert item["quote"]["text"] == "La robe est le modèle beige annoncé."

    await write(api, world.buyer, claim_id, "rebuttal", "Elle est rose sur mes photos.")
    assert (await todo(api, world.buyer))["items"] == []
    [back] = (await todo(api, world.owner))["items"]
    assert back["quote"]["side"] == "claimant"
    assert back["quote"]["text"] == "Elle est rose sur mes photos."

    # The to-do list and the badge agree, side by side.
    for who in ("owner", "buyer"):
        assert (await todo(api, world.h[who]))["counts"]["dispute"] == (
            await counters(api, world.h[who])
        )["disputes_to_answer"]


async def test_the_other_sides_open_settlement_is_the_one_item_of_that_dispute(api, world, session):
    claim_id = await opened_claim(api, world)
    await write(api, world.owner, claim_id, "response", "La robe est bien beige.")
    assert (await propose(api, world.owner, claim_id)).status_code == 201

    # The buyer holds the turn too: one item, the proposal, carrying the turn's clock.
    [item] = (await todo(api, world.buyer))["items"]
    assert item["kind"] == "dispute_proposal" and item["claim_id"] == claim_id
    assert item["deadline"] is not None and item["started_at"] is not None
    assert item["quote"]["side"] == "respondent"
    # The proposer has nothing to do: they wait.
    assert (await todo(api, world.owner))["items"] == []
    assert (await todo(api, world.buyer))["counts"]["dispute"] == (
        await counters(api, world.buyer)
    )["disputes_to_answer"]

    resolution = await session.scalar(
        select(ClaimResolution).where(ClaimResolution.claim_id == uuid.UUID(claim_id))
    )
    r = await api.post(
        f"{API}/claims/{claim_id}/resolutions/{resolution.id}/accept", headers=world.buyer
    )
    assert r.status_code == 200, r.text
    assert (await todo(api, world.buyer))["items"] == []
    # The proposer hears it as news; nothing to do.
    owner = await todo(api, world.owner)
    assert owner["items"] == []
    [accepted] = [i for i in owner["info"] if i["kind"] == "proposal_accepted"]
    assert accepted["claim_id"] == claim_id and CASE.fullmatch(accepted["case_number"])


async def test_a_proposal_while_it_is_not_my_turn_has_no_clock(api, world):
    claim_id = await opened_claim(api, world)
    await write(api, world.owner, claim_id, "response", "La robe est bien beige.")
    await write(api, world.buyer, claim_id, "rebuttal", "Elle est rose sur mes photos.")
    # The store may write now; it proposes instead. The buyer answers the proposal: no clock.
    assert (await propose(api, world.owner, claim_id)).status_code == 201
    [item] = (await todo(api, world.buyer))["items"]
    assert item["kind"] == "dispute_proposal"
    assert item["deadline"] is None and item["started_at"] is None


async def test_a_moderators_request_for_evidence(api, world, session):
    claim_id = await store_claim(api, world.buyer, world.store)  # still in review
    asked = datetime.now(UTC)
    await set_claim(
        session, claim_id, more_evidence_note="Add the receipt.", more_evidence_requested_at=asked
    )
    [item] = (await todo(api, world.buyer))["items"]
    assert item["kind"] == "dispute_evidence" and at(item["at"]) == asked
    assert item["deadline"] is None and item["quote"] is None
    assert item["case_number"] is None  # not public yet: no code
    assert (await todo(api, world.owner))["items"] == []  # the store hears nothing yet


async def badge_and_tiles(api, headers) -> tuple[int, tuple[int, int, int]]:
    """The menu badge (`disputes_to_answer`) and the tiles À vous / En cours / Terminés."""
    badge = (await api.get(f"{API}/me/counters", headers=headers)).json()["disputes_to_answer"]
    c = (await api.get(f"{API}/me/claims/counts", headers=headers)).json()
    return badge, (c["to_answer"], c["open"], c["finished"])


async def test_a_store_can_still_answer_a_claim_closed_as_not_answered(api, world, session):
    claim_id = await opened_claim(api, world)
    await set_claim(session, claim_id, response_deadline=datetime.now(UTC) - timedelta(hours=1))
    assert await maintenance.close_unanswered(session) == 1
    await session.commit()

    [item] = (await todo(api, world.owner))["items"]
    claim = await claim_row(session, claim_id)
    assert item["kind"] == "dispute_late" and at(item["at"]) == claim.outcome_set_at
    assert item["deadline"] is None and item["quote"]["side"] == "claimant"
    assert (await todo(api, world.buyer))["items"] == []
    # one rule: the menu badge and the tile "À vous" of Mes litiges count the late answer too
    assert await badge_and_tiles(api, world.owner) == (1, (1, 0, 0))

    await write(api, world.owner, claim_id, "response", "Je l'apprends maintenant, voici la photo.")
    assert (await todo(api, world.owner))["items"] == []
    assert await badge_and_tiles(api, world.owner) == (0, (0, 1, 0))  # open again, the buyer's turn
    assert kinds(await todo(api, world.buyer)) == ["dispute_turn"]  # reopened: the buyer's turn


async def test_no_late_answer_when_the_buyer_filed_a_newer_claim(api, world, session):
    claim_id = await opened_claim(api, world)
    await set_claim(session, claim_id, response_deadline=datetime.now(UTC) - timedelta(hours=1))
    assert await maintenance.close_unanswered(session) == 1
    await session.commit()
    await store_claim(api, world.buyer, world.store, title="Un second signalement")
    # Reopening would give the buyer two open claims on the store: answer in the new one.
    assert (await todo(api, world.owner))["items"] == []


async def test_only_the_parties_get_a_dispute_item_and_a_number_has_no_store(
    api, world, signup, session
):
    # A buyer's claim against a seller's phone number: its owner answers, nobody else sees it.
    seller, _ = await signup(SELLER_A)
    ids = await evidence_ids(api, world.buyer, *DIFFERENT_PRODUCT)
    body = claim_body(ids, target={"type": "phone", "value": SELLER_A})
    claim_id = (await api.post(f"{API}/claims", json=body, headers=world.buyer)).json()["id"]
    await open_directly(session, claim_id)

    [item] = (await todo(api, seller))["items"]
    assert item["kind"] == "dispute_turn" and item["claim_id"] == claim_id
    assert item["store"] is None and item["case_number"] is None  # a number is never public
    for who in ("stranger", "buyer_b", "owner", "mod"):
        assert (await todo(api, world.h[who]))["items"] == []


async def test_a_sellers_report_about_a_buyer_stays_between_the_two(api, world):
    ids = await evidence_ids(api, world.owner, "chat_screenshot", "delivery_slip")
    r = await api.post(
        f"{API}/claims",
        json={
            "title": "Colis refusé à la porte",
            "type": "refused_on_delivery",
            "direction": "seller_to_buyer",
            "target": {"type": "phone", "value": BUYER},
            "incident_date": tunis_today().isoformat(),
            "text": "Commande confirmée par message puis refusée à la livraison.",
            "evidence_ids": ids,
        },
        headers=world.owner,
    )
    assert r.status_code == 201, r.text
    await approve(api, world.mod, r.json()["id"])

    [item] = (await todo(api, world.buyer))["items"]  # the buyer answers for their number
    assert item["kind"] == "dispute_turn" and item["store"] is None
    assert item["case_number"] is None and item["quote"]["side"] == "claimant"
    for who in ("owner", "stranger", "buyer_b"):
        assert (await todo(api, world.h[who]))["items"] == []


async def test_items_come_by_deadline_then_newest_and_the_quote_is_shortened(api, world, session):
    first = await opened_claim(api, world, "buyer", text="Un récit assez long. " * 30)
    second = await opened_claim(api, world, "buyer_b")
    await set_claim(session, first, response_deadline=datetime.now(UTC) + timedelta(days=5))
    await set_claim(session, second, response_deadline=datetime.now(UTC) + timedelta(days=1))
    # Two items without a clock: a photo notice and, newest, an order to ship.
    await photo_notice(session, world.ids["owner"], await other_store(session))
    created = await new_order(api, world.owner)
    await confirm_order(api, world, created)

    body = await todo(api, world.owner)
    assert kinds(body) == ["dispute_turn", "dispute_turn", "orders_to_ship", "photo_elsewhere"]
    assert [i["claim_id"] for i in body["items"][:2]] == [second, first]
    assert body["counts"] == {"all": 4, "dispute": 2, "orders": 1, "store": 1}
    long_quote = body["items"][1]["quote"]["text"]
    assert len(long_quote) == 280 and long_quote.endswith("…")

    session.add(Setting(key="home_quote_chars", value=40))
    await session.commit()
    short = (await todo(api, world.owner))["items"][1]["quote"]["text"]
    assert len(short) == 40 and short.endswith("…")


async def test_a_suspended_account_still_reads_its_todo(api, world, session):
    await opened_claim(api, world)
    await session.execute(
        update(User).where(User.id == uuid.UUID(world.ids["owner"])).values(status="suspended")
    )
    await session.commit()
    assert kinds(await todo(api, world.owner)) == ["dispute_turn"]


# ---------- HOME-1: orders, ratings, photo notices ----------


async def test_the_buyers_orders_to_confirm_then_to_say_received(api, world):
    created = await new_order(api, world.owner)
    order_id = created["order"]["id"]

    [item] = (await todo(api, world.buyer))["items"]
    assert (item["kind"], item["category"]) == ("order_confirm", "orders")
    assert item["order_status"] == "pending_confirmation" and item["order_id"] == order_id
    assert item["order_reference"] == created["order"]["reference"]
    assert item["title"] == "Nike Air Max" and item["amount"] == "199.500"
    assert item["currency"] == "TND" and item["store"]["profile_id"] == str(world.store.id)

    await confirm_order(api, world, created)
    assert (await todo(api, world.buyer))["items"] == []
    # The store's side: confirmed, to ship.
    [ship] = (await todo(api, world.owner))["items"]
    assert (ship["kind"], ship["category"], ship["count"]) == ("orders_to_ship", "orders", 1)
    assert ship["store"]["name"] == world.store.current_handle

    await move(api, world.owner, order_id, "shipped")
    assert (await todo(api, world.owner))["items"] == []
    [item] = (await todo(api, world.buyer))["items"]
    assert item["kind"] == "order_confirm" and item["order_status"] == "shipped"
    assert (await todo(api, world.buyer))["counts"]["orders"] == (await counters(api, world.buyer))[
        "orders_to_act"
    ]

    r = await api.post(f"{API}/me/orders/{order_id}/received", headers=world.buyer)
    assert r.status_code == 200, r.text
    assert (await todo(api, world.buyer))["items"] == []
    # The store hears it as news (nothing to do).
    [news] = [i for i in (await todo(api, world.owner))["info"] if i["kind"] == "order_received"]
    assert news["order_reference"] == created["order"]["reference"]


async def test_orders_to_ship_are_counted_per_store_not_listed_per_buyer(api, world):
    for _ in range(2):
        await confirm_order(api, world, await new_order(api, world.owner))
    [ship] = (await todo(api, world.owner))["items"]
    assert ship["kind"] == "orders_to_ship" and ship["count"] == 2
    assert ship["order_id"] is None and ship["order_reference"] is None  # no buyer, no number


async def test_ratings_without_a_reply(api, world):
    created = await new_order(api, world.owner)
    order_id = created["order"]["id"]
    await confirm_order(api, world, created)
    await move(api, world.owner, order_id, "shipped", "delivered")
    r = await api.post(
        f"{API}/ratings",
        json={"order_id": order_id, **SCORES, "comment": "Top"},
        headers=world.buyer,
    )
    assert r.status_code == 201, r.text
    rating_id = r.json()["id"]

    [item] = (await todo(api, world.owner))["items"]
    assert (item["kind"], item["category"], item["count"]) == ("rating_unanswered", "store", 1)
    assert item["rating_id"] == rating_id and item["store"]["profile_id"] == str(world.store.id)

    r = await api.post(
        f"{API}/ratings/{rating_id}/reply", json={"text": "Merci !"}, headers=world.owner
    )
    assert r.status_code == 200, r.text
    assert (await todo(api, world.owner))["items"] == []
    # The rater's own to-do is their order (say it arrived), never the store's rating.
    assert kinds(await todo(api, world.buyer)) == ["order_confirm"]


async def test_a_photo_used_elsewhere_closes_when_the_notice_is_read(api, world, session):
    other = await other_store(session)
    notice = await photo_notice(session, world.ids["owner"], other)

    [item] = (await todo(api, world.owner))["items"]
    assert (item["kind"], item["category"]) == ("photo_elsewhere", "store")
    assert item["notification_id"] == str(notice.id)
    assert item["store"]["profile_id"] == str(other.id) and item["store"]["verified"] is False
    assert (await todo(api, world.buyer))["items"] == []

    r = await api.post(f"{API}/me/notifications/{notice.id}/read", headers=world.owner)
    assert r.status_code == 204
    assert (await todo(api, world.owner))["items"] == []


# ---------- HOME-1: Pour info ----------


async def test_news_that_needs_nothing_the_published_claim_then_its_verification(
    api, world, session
):
    claim_id = await store_claim(api, world.buyer, world.store)
    await published_unverified(session, claim_id)
    [news] = (await todo(api, world.buyer))["info"]
    assert (news["kind"], news["public_state"]) == ("claim_published", "unverified")
    assert (await todo(api, world.buyer))["items"] == []  # nothing is asked of the filer

    r = await api.post(
        f"{API}/moderation/claims/{claim_id}/final-review",
        json={"decision": "confirm"},
        headers=world.mod,
    )
    assert r.status_code == 200, r.text
    info = (await todo(api, world.buyer))["info"]
    assert [i["kind"] for i in info] == ["claim_verified", "claim_published"]  # newest first
    assert {i["public_state"] for i in info} == {"verified"}
    # The store's side of it is a to-do (a first answer), not news.
    owner = await todo(api, world.owner)
    assert kinds(owner) == ["dispute_turn"] and owner["info"] == []


async def test_old_news_leaves(api, world, session):
    claim_id = await opened_claim(api, world)
    assert len((await todo(api, world.buyer))["info"]) == 1
    await set_claim(session, claim_id, reviewed_at=datetime.now(UTC) - timedelta(days=8))
    assert (await todo(api, world.buyer))["info"] == []  # past the 7 days (a setting)
    session.add(Setting(key="home_info_days", value=9))
    await session.commit()
    assert len((await todo(api, world.buyer))["info"]) == 1


async def test_the_news_list_is_capped(api, world, session):
    for _ in range(3):
        await new_order(api, world.owner)
    await session.execute(
        update(Order)
        .where(Order.seller_user_id == uuid.UUID(world.ids["owner"]))
        .values(buyer_received_at=datetime.now(UTC))
    )
    await session.commit()
    info = (await todo(api, world.owner))["info"]
    assert [i["kind"] for i in info] == ["order_received"] * 3
    assert all(i["order_reference"] for i in info)

    session.add(Setting(key="home_info_max", value=2))
    await session.commit()
    assert len((await todo(api, world.owner))["info"]) == 2


# ---------- HOME-2: the next days ----------


async def deadlines(api, headers, **params) -> dict:
    r = await api.get(f"{API}/me/deadlines", params=params, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def due(body: dict) -> list[dict]:
    return [i for d in body["days"] for i in d["items"]]


async def test_deadlines_need_a_sign_in_and_a_sane_range(api, world):
    assert (await api.get(f"{API}/me/deadlines")).status_code == 401
    for days in (0, 15):
        r = await api.get(f"{API}/me/deadlines", params={"days": days}, headers=world.buyer)
        assert r.status_code == 422 and r.json()["error"]["code"] == "invalid_input"


async def test_every_day_is_there_even_without_items(api, world):
    body = await deadlines(api, world.stranger)
    today = tunis_today()
    assert body["from"] == today.isoformat()
    assert body["to"] == (today + timedelta(days=6)).isoformat()
    assert [d["date"] for d in body["days"]] == [
        (today + timedelta(days=i)).isoformat() for i in range(7)
    ]
    assert due(body) == []
    short = await deadlines(api, world.stranger, days=3)
    assert len(short["days"]) == 3 and short["to"] == (today + timedelta(days=2)).isoformat()


async def test_the_first_answer_is_mine_for_the_store_and_a_wait_for_the_buyer(api, world, session):
    claim_id = await opened_claim(api, world)
    when = datetime.now(UTC) + timedelta(days=2, hours=3)
    await set_claim(session, claim_id, response_deadline=when)
    index = (when.astimezone(TUNIS).date() - tunis_today()).days

    for who, mine in (("owner", True), ("buyer", False)):
        body = await deadlines(api, world.h[who])
        [item] = due(body)
        assert body["days"][index]["items"] == [item]  # on the Tunis day of the deadline
        assert (item["kind"], item["mine"], item["claim_id"], item["title"]) == (
            "dispute_first_answer",
            mine,
            claim_id,
            TITLE,
        )
        assert at(item["deadline"]) == when and CASE.fullmatch(item["case_number"])
    assert due(await deadlines(api, world.stranger)) == []


async def test_a_later_turn_and_a_late_one_that_shows_today(api, world, session):
    claim_id = await opened_claim(api, world)
    await write(api, world.owner, claim_id, "response", "La robe est bien beige.")
    # The buyer's turn lasts 10 days: not in the next 7, in the next 14.
    assert due(await deadlines(api, world.buyer)) == []
    [mine] = due(await deadlines(api, world.buyer, days=14))
    assert (mine["kind"], mine["mine"]) == ("dispute_turn", True)
    [waits] = due(await deadlines(api, world.owner, days=14))
    assert (waits["kind"], waits["mine"]) == ("dispute_turn", False)

    # A turn already late is not hidden: it shows today, with its real time.
    session.add(Setting(key="thread_turn_window_days", value=0))
    await session.commit()
    body = await deadlines(api, world.buyer)
    [late] = body["days"][0]["items"]
    assert late["claim_id"] == claim_id and at(late["deadline"]) < datetime.now(UTC)


async def test_closed_and_unopened_claims_have_no_deadline(api, world):
    await store_claim(api, world.buyer, world.store)  # in review: no clock
    assert due(await deadlines(api, world.buyer)) == []
    assert due(await deadlines(api, world.owner)) == []


# ---------- HOME-3: the week on the platform ----------


async def week(api) -> dict:
    r = await api.get(f"{API}/stats/week")
    assert r.status_code == 200, r.text
    return r.json()


async def test_the_week_is_counts_only_and_public(api, world, signup, session, redis):
    today = tunis_today()
    empty = await week(api)  # no sign-in needed
    assert empty["from"] == (today - timedelta(days=6)).isoformat()
    assert empty["to"] == today.isoformat() and len(empty["days"]) == 7
    assert empty["days"][-1] == {"date": today.isoformat(), "filed": 0, "resolved": 0}
    assert (empty["filed"], empty["answers_due"], empty["answered_in_time"], empty["resolved"]) == (
        0,
        0,
        0,
        0,
    )
    await redis.flushdb()

    # Three open claims against three sellers' numbers (every kind of claim counts).
    claims = []
    for phone, who in ((SELLER_A, "buyer"), (SELLER_B, "buyer"), (OWNER, "buyer_b")):
        ids = await evidence_ids(api, world.h[who], *DIFFERENT_PRODUCT)
        body = claim_body(ids, target={"type": "phone", "value": phone})
        r = await api.post(f"{API}/claims", json=body, headers=world.h[who])
        assert r.status_code == 201, r.text
        await open_directly(session, r.json()["id"])
        claims.append(r.json()["id"])
    on_time, late, never = claims
    seller_a, _ = await signup(SELLER_A)
    seller_b, _ = await signup(SELLER_B)
    await write(api, seller_a, on_time, "response", "Voici la preuve de livraison.")
    await write(api, seller_b, late, "response", "Réponse après le délai.")
    now = datetime.now(UTC)
    await set_claim(session, late, response_deadline=now - timedelta(hours=2))  # answered after it
    await set_claim(session, on_time, response_deadline=now)  # answered before it
    await set_claim(session, never, response_deadline=now - timedelta(hours=1))  # never answered
    await settle(api, seller_a, world.buyer, on_time)  # one settled by both sides
    # One dismissed by a moderator: never counted.
    removed = await store_claim(api, world.buyer_c, world.store)
    r = await api.post(
        f"{API}/moderation/claims/{removed}/outcome",
        json={"outcome": "dismissed_manipulated", "reason": "Screenshot was edited (status bar)."},
        headers=world.mod,
    )
    assert r.status_code == 200, r.text
    await redis.flushdb()

    body = await week(api)
    assert (body["filed"], body["resolved"]) == (3, 1)
    assert (body["answers_due"], body["answered_in_time"]) == (3, 1)
    assert body["days"][-1] == {"date": today.isoformat(), "filed": 3, "resolved": 1}
    assert all(d["filed"] == d["resolved"] == 0 for d in body["days"][:-1])
    # Counts only: no claim, no user, no number anywhere.
    for secret in (*claims, *world.ids.values(), SELLER_A, OWNER, "+216"):
        assert secret not in str(body)


async def test_the_week_is_cached_a_few_minutes_under_a_versioned_key(api, world, session, redis):
    await store_claim(api, world.buyer, world.store)
    assert (await week(api))["filed"] == 1
    [key] = await redis.keys("home:week:v1:*")
    assert key.endswith(tunis_today().isoformat()) and 0 < await redis.ttl(key) <= 300

    await store_claim(api, world.buyer_b, world.store)
    assert (await week(api))["filed"] == 1  # still the cached numbers
    await redis.flushdb()
    assert (await week(api))["filed"] == 2

    # A damaged entry is recomputed, never an error.
    await redis.set(key, "not json")
    assert (await week(api))["filed"] == 2
    # How long it is cached is a setting.
    session.add(Setting(key="home_week_cache_seconds", value=30))
    await session.commit()
    await redis.flushdb()
    await week(api)
    assert 0 < await redis.ttl(key) <= 30


# ---------- HOME-4: what changed at the stores I follow ----------


async def news(api, headers, **params) -> list[dict]:
    r = await api.get(f"{API}/me/following/stores/news", params=params, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()["items"]


async def follow(session, world: World, who="stranger") -> None:
    session.add(StoreFollow(user_id=uuid.UUID(world.ids[who]), profile_id=world.store.id))
    await session.commit()


async def test_news_needs_a_sign_in_and_follows(api, world):
    assert (await api.get(f"{API}/me/following/stores/news")).status_code == 401
    assert await news(api, world.buyer) == []  # follows nobody
    await opened_claim(api, world, "buyer_b")
    assert await news(api, world.buyer) == []  # a dispute at a store I do not follow
    assert (
        await api.get(f"{API}/me/following/stores/news", params={"days": 0}, headers=world.buyer)
    ).status_code == 422


async def test_what_moved_at_a_followed_store_newest_first(api, world, session):
    await follow(session, world)
    claim_id = await opened_claim(api, world)
    case = (await claim_row(session, claim_id)).case_number
    await write(api, world.owner, claim_id, "response", "La robe est bien beige.")
    await settle(api, world.owner, world.buyer, claim_id)

    items = await news(api, world.stranger)
    assert [i["kind"] for i in items] == ["dispute_resolved", "dispute_answered", "dispute_new"]
    assert {i["case_number"] for i in items} == {case}
    assert items[0]["store"] == {
        "profile_id": str(world.store.id),
        "name": world.store.current_handle,
        "slug": None,
        "platform": "instagram",
        "verified": True,
    }
    stamps = [at(i["at"]) for i in items]
    assert stamps == sorted(stamps, reverse=True)
    assert await news(api, world.stranger, days=1) == items
    # Only the reader's own follows count.
    assert await news(api, world.buyer) == []


async def test_a_moderators_decision_and_the_window(api, world, session):
    await follow(session, world)
    claim_id = await opened_claim(api, world)
    await write(api, world.owner, claim_id, "response", "La robe est bien beige.")
    r = await api.post(
        f"{API}/moderation/claims/{claim_id}/outcome",
        json={"outcome": "contradicted", "reason": "The tracking shows the parcel as delivered."},
        headers=world.mod,
    )
    assert r.status_code == 200, r.text
    assert (await news(api, world.stranger))[0]["kind"] == "dispute_decided"

    # Older than the window: gone (the store's answer, written just now, stays).
    old = datetime.now(UTC) - timedelta(days=30)
    await set_claim(session, claim_id, reviewed_at=old, outcome_set_at=old)
    assert [i["kind"] for i in await news(api, world.stranger)] == ["dispute_answered"]


async def test_news_never_shows_a_private_or_pulled_back_dispute(api, world, session):
    await follow(session, world)
    await store_claim(api, world.buyer, world.store)  # filed, still private
    assert await news(api, world.stranger) == []
    claim_id = await opened_claim(api, world, "buyer_b")
    assert [i["kind"] for i in await news(api, world.stranger)] == ["dispute_new"]
    await set_claim(session, claim_id, visibility="private")
    assert await news(api, world.stranger) == []


async def test_news_is_capped_by_a_setting(api, world, session):
    await follow(session, world)
    claim_id = await opened_claim(api, world)
    await write(api, world.owner, claim_id, "response", "La robe est bien beige.")
    assert len(await news(api, world.stranger)) == 2
    session.add(Setting(key="home_news_max_items", value=1))
    await session.commit()
    assert [i["kind"] for i in await news(api, world.stranger)] == ["dispute_answered"]


# ---------- HOME-5: the scan box's one line ----------


async def brief(api, q: str, expect: int = 200) -> dict:
    r = await api.get(f"{API}/lookup/store/brief", params={"q": q})
    assert r.status_code == expect, r.text
    return r.json()


async def test_a_verified_store_with_its_public_disputes(api, world):
    body = await brief(api, world.store.url)  # no sign-in needed
    assert body["known"] is True and body["tier"] == "no_reports"
    assert body["store"] == {
        "profile_id": str(world.store.id),
        "name": world.store.current_handle,
        "slug": None,
        "platform": "instagram",
        "verified": True,
        "verification_kind": "social",
    }
    assert body["facts"] == {"public_disputes": 0, "resolved": 0, "unanswered": 0}
    assert body["link_unresolved"] is False

    claim_id = await opened_claim(api, world)
    body = await brief(api, world.store.url)
    assert body["facts"] == {"public_disputes": 1, "resolved": 0, "unanswered": 1}
    assert body["tier"] != "no_reports"
    await write(api, world.owner, claim_id, "response", "La robe est bien beige.")
    assert (await brief(api, world.store.url))["facts"]["unanswered"] == 0
    await settle(api, world.owner, world.buyer, claim_id)
    assert (await brief(api, world.store.url))["facts"] == {
        "public_disputes": 1,
        "resolved": 1,
        "unanswered": 0,
    }


async def test_an_unknown_store_and_a_store_with_only_a_private_claim_answer_alike(api, world):
    unknown = await brief(api, "https://www.instagram.com/never.seen.shop/")
    assert unknown == {
        "known": False,
        "store": None,
        "tier": "no_reports",
        "facts": {"public_disputes": 0, "resolved": 0, "unanswered": 0},
        "link_unresolved": False,
        "unresolved": None,
        "resolved_from": None,
    }
    # A private claim (filed, not published) must not reveal that the store is in our files.
    private = "https://www.instagram.com/only.private.shop/"
    ids = await evidence_ids(api, world.buyer, *DIFFERENT_PRODUCT)
    body = claim_body(ids, target={"type": "profile", "value": private})
    assert (await api.post(f"{API}/claims", json=body, headers=world.buyer)).status_code == 201
    assert await brief(api, private) == unknown


async def test_a_share_link_we_cannot_match_asks_for_the_page_address(api):
    body = await brief(api, "https://www.facebook.com/share/abc123xyz/")
    assert body["known"] is False and body["link_unresolved"] is True


@pytest.mark.parametrize(
    "q",
    [
        "22123456",
        "+216 22 123 456",
        "(+216) 22.123.456",
        "٢٢١٢٣٤٥٦",
        "d17 22123456",
        "Flouci: +216 22 123 456",
        "https://wa.me/21622123456",
    ],
)
async def test_a_number_a_wallet_or_a_whatsapp_link_never_answers_in_place(api, q):
    body = await brief(api, q, expect=400)
    assert body["error"]["code"] == "not_a_store"


async def test_not_a_store_link(api):
    body = await brief(api, "hello there", expect=422)
    assert body["error"]["code"] == "invalid_identifier"
    body = await brief(api, "ab", expect=422)
    assert body["error"]["code"] == "invalid_input"


async def test_the_brief_is_rate_limited_like_the_store_lookup(api, world, session):
    session.add(Setting(key="store_lookups_per_ip_per_hour", value=2))
    await session.commit()
    await brief(api, world.store.url)
    await brief(api, world.store.url)
    r = await api.get(f"{API}/lookup/store/brief", params={"q": world.store.url})
    assert r.status_code == 429 and r.json()["error"]["code"] == "rate_limited"
    assert int(r.headers["Retry-After"]) > 0


async def test_the_brief_is_logged_like_a_store_lookup(api, world, session):
    await brief(api, world.store.url)
    rows = list(await session.scalars(select(Lookup)))
    assert [(x.query_type, x.purpose, x.user_id) for x in rows] == [("store", "seller_check", None)]


# ---------- HOME-6: "pas intéressé" and "why" ----------


async def feed(api, headers=None, **params) -> list[str]:
    r = await api.get(f"{API}/public/disputes", params=params, headers=headers or {})
    assert r.status_code == 200, r.text
    return [i["case_number"] for i in r.json()["items"]]


async def test_a_marked_dispute_leaves_my_feed_only(api, world, session):
    first = await opened_claim(api, world, "buyer")
    second = await opened_claim(api, world, "buyer_b")
    cases = [(await claim_row(session, c)).case_number for c in (first, second)]
    assert set(await feed(api)) == set(cases)

    url = f"{API}/public/disputes/{cases[0]}/not-interested"
    r = await api.post(url, headers=world.stranger)
    assert r.status_code == 200, r.text
    assert r.json() == {"case_number": cases[0], "not_interested": True}
    assert await feed(api, world.stranger) == [cases[1]]
    # Everyone else, and the signed-out feed, are unchanged: it is a mark on one reader's feed.
    assert set(await feed(api)) == set(cases)
    assert set(await feed(api, world.buyer)) == set(cases)
    # The dispute itself and the store's own list are untouched.
    assert (await api.get(f"{API}/public/disputes/{cases[0]}")).status_code == 200
    page = (await api.get(f"{API}/public/stores/{world.store.id}/disputes")).json()
    assert len(page["items"]) == 2

    # Idempotent: one live mark. Undoing keeps the history (a removal date, no deletion).
    assert (await api.post(url, headers=world.stranger)).status_code == 200
    assert len(list(await session.scalars(select(DisputeFeedMark)))) == 1
    r = await api.delete(url, headers=world.stranger)
    assert r.json() == {"case_number": cases[0], "not_interested": False}
    assert set(await feed(api, world.stranger)) == set(cases)
    [mark] = list(await session.scalars(select(DisputeFeedMark)))
    assert mark.removed_at is not None and mark.kind == "not_interested"
    assert (await api.delete(url, headers=world.stranger)).status_code == 200
    # Marked again after an undo: a new live mark next to the old one.
    await api.post(url, headers=world.stranger)
    assert len(list(await session.scalars(select(DisputeFeedMark)))) == 2
    assert await feed(api, world.stranger) == [cases[1]]


async def test_marks_need_a_sign_in_and_a_public_dispute(api, world, session):
    case = (await claim_row(session, await opened_claim(api, world))).case_number
    assert (await api.post(f"{API}/public/disputes/{case}/not-interested")).status_code == 401
    assert (await api.delete(f"{API}/public/disputes/{case}/not-interested")).status_code == 401
    for method in (api.post, api.delete):
        r = await method(f"{API}/public/disputes/TL-2026-9999/not-interested", headers=world.buyer)
        assert r.status_code == 404 and r.json()["error"]["code"] == "not_found"
    # A claim that went back to private is not a public dispute any more.
    await session.execute(
        update(Claim).where(Claim.case_number == case).values(visibility="private")
    )
    await session.commit()
    r = await api.post(f"{API}/public/disputes/{case}/not-interested", headers=world.buyer)
    assert r.status_code == 404


async def why(api, case, headers=None, **params) -> list[dict]:
    r = await api.get(f"{API}/public/disputes/{case}/why", params=params, headers=headers or {})
    assert r.status_code == 200, r.text
    return r.json()["reasons"]


def codes(reasons: list[dict]) -> list[str]:
    return [r["code"] for r in reasons]


async def test_why_a_dispute_is_in_the_feed_as_facts(api, world, session):
    claim_id = await opened_claim(api, world)
    claim = await claim_row(session, claim_id)
    case = claim.case_number

    reasons = await why(api, case)  # public: no sign-in
    assert codes(reasons) == ["recent_activity", "unanswered"]
    day = claim.reviewed_at.astimezone(TUNIS).date().isoformat()
    assert reasons[0]["values"] == {"date": day, "move": "published"}
    assert reasons[1]["values"] == {"since": day}

    # The reader's own context adds facts: the platform they filtered by, a store they follow.
    assert codes(await why(api, case, platform="instagram")) == [
        "recent_activity",
        "same_platform",
        "unanswered",
    ]
    assert "same_platform" not in codes(await why(api, case, platform="tiktok"))
    await follow(session, world)
    signed = await why(api, case, world.stranger)
    assert codes(signed) == ["recent_activity", "followed_store", "unanswered"]
    assert signed[1]["values"] == {"store": world.store.current_handle}
    assert "followed_store" not in codes(await why(api, case, world.buyer))
    assert "followed_store" not in codes(await why(api, case))

    # Answered: no longer "unanswered". Settled: "resolved", the outcome as a fact.
    await write(api, world.owner, claim_id, "response", "La robe est bien beige.")
    after = await why(api, case)
    assert codes(after) == ["recent_activity"] and after[0]["values"]["move"] == "response"
    await settle(api, world.owner, world.buyer, claim_id)
    done = await why(api, case)
    assert codes(done) == ["recent_activity", "resolved"]
    assert done[1]["values"]["outcome"] == "refunded"
    # Never a rank, never a recommendation.
    assert "recommend" not in str(done).lower() and "score" not in str(done).lower()


async def test_why_is_for_public_disputes_only(api, world, session):
    assert (await api.get(f"{API}/public/disputes/TL-2026-9999/why")).status_code == 404
    case = (await claim_row(session, await opened_claim(api, world))).case_number
    await session.execute(
        update(Claim).where(Claim.case_number == case).values(visibility="private")
    )
    await session.commit()
    assert (await api.get(f"{API}/public/disputes/{case}/why")).status_code == 404


# ---------- HOME-7: guided tours ----------


async def test_tours_are_per_account_idempotent_and_replayable(api, world, session):
    assert (await api.get(f"{API}/me/tours")).status_code == 401
    assert (await api.get(f"{API}/me/tours", headers=world.buyer)).json() == {"seen": []}

    r = await api.put(f"{API}/me/tours/home", headers=world.buyer)
    assert r.status_code == 200 and r.json() == {"seen": ["home"]}
    assert (await api.put(f"{API}/me/tours/home", headers=world.buyer)).json() == {"seen": ["home"]}
    r = await api.put(f"{API}/me/tours/home.communities", headers=world.buyer)
    assert r.json() == {"seen": ["home", "home.communities"]}  # oldest first
    assert (await api.get(f"{API}/me/tours", headers=world.owner)).json() == {"seen": []}

    r = await api.delete(f"{API}/me/tours/home", headers=world.buyer)  # replay
    assert r.json() == {"seen": ["home.communities"]}
    assert (await api.delete(f"{API}/me/tours/home", headers=world.buyer)).status_code == 200
    rows = list(await session.scalars(select(UserTour)))
    assert [(t.key, str(t.user_id)) for t in rows] == [("home.communities", world.ids["buyer"])]


@pytest.mark.parametrize(
    "key", ["Home", "-home", ".home", "home tour", "a" * 49, "home_tour", "accueil/visite"]
)
async def test_tour_keys_are_codes(api, world, key):
    r = await api.put(f"{API}/me/tours/{key}", headers=world.buyer)
    assert r.status_code in (404, 422), r.text  # a "/" is another route
    if r.status_code == 422:
        assert r.json()["error"]["code"] == "invalid_input"
    assert (await api.get(f"{API}/me/tours", headers=world.buyer)).json() == {"seen": []}


async def test_tour_key_limits_are_accepted(api, world):
    for key in ("a", "0", "x" * 48, "a.b-c.d"):
        assert (await api.put(f"{API}/me/tours/{key}", headers=world.buyer)).status_code == 200
    assert len((await api.get(f"{API}/me/tours", headers=world.buyer)).json()["seen"]) == 4


# ---------- the public answers never name a person ----------


async def test_public_home_answers_carry_no_user_no_number_no_claim_id(api, world, session):
    claim_id = await opened_claim(api, world)
    case = (await claim_row(session, claim_id)).case_number
    answers = [
        (await api.get(f"{API}/stats/week")).text,
        (await api.get(f"{API}/lookup/store/brief", params={"q": world.store.url})).text,
        (await api.get(f"{API}/public/disputes/{case}/why", headers=world.stranger)).text,
    ]
    secrets = [claim_id, *world.ids.values(), BUYER, OWNER, "+216", "buyer", "acheteur"]
    for text in answers:
        assert not [s for s in secrets if s.lower() in text.lower()], text
