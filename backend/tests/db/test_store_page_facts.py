"""The facts record of a store (SPG-2): `facts(session, profile_id)`, the one function the store
page, Vérifier and the dashboard read. Hard rules: kept by TrustLinkTN (the store can neither edit
nor hide it), built from facts (orders, answers, ratings, disputes) and never the trust score; only
public disputes; an answer to "comme sur la photo ?" is never public before the other side's."""

import json
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select

from app.core.tz import TUNIS
from app.models.credibility import TrustScore
from app.models.identity import IdentifierLink
from app.models.messaging import Conversation, ConversationMessage
from app.models.system import Setting
from app.services.store_page.facts import facts, month_keys, record_number
from tests.db.catalogue_factory import make_product
from tests.db.market_world import relax_limits
from tests.db.store_page_world import (
    API,
    buyer,
    community,
    finished_order,
    make_post,
    moderator,
    open_store,
    public_dispute,
    rate,
)

pytestmark = pytest.mark.integration

PAGE = f"{API}/public/stores"


@pytest.fixture(autouse=True)
async def limits(session):
    await relax_limits(session)


@pytest.fixture
async def chic(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Chic Store")


async def record(api, slug="chic-store", **kw):
    r = await api.get(f"{PAGE}/{slug}", **kw)
    assert r.status_code == 200, r.text
    return r.json()["facts"]


def keys_of(value, path=""):
    """Every key name in a JSON value."""
    if isinstance(value, dict):
        for k, v in value.items():
            yield k
            yield from keys_of(v)
    elif isinstance(value, list):
        for item in value:
            yield from keys_of(item)


# ---------- the serial number ----------


def test_the_record_number_is_stable_and_one_per_store():
    a, b = uuid.uuid4(), uuid.uuid4()
    assert record_number(a) == record_number(a)
    assert record_number(a) != record_number(b)
    n = record_number(a)
    assert n.startswith("TL-") and len(n) == 9 and n[3:].isalnum() and n[3:].upper() == n[3:]
    assert not set("01OI") & set(n[3:])  # nothing to mix up when read aloud


async def test_the_number_never_changes_with_what_the_store_does(api, session, signup, chic):
    first = (await record(api))["record_number"]
    _, buyer_id = await buyer(session, signup)
    await finished_order(session, chic, buyer_id)
    await make_product(session, chic.profile.id, chic.user_id, name="Robe lin beige")
    assert (await record(api))["record_number"] == first == record_number(chic.profile.id)


# ---------- an empty record says nothing it does not know ----------


async def test_a_new_store_has_an_empty_record(api, session, chic):
    f = await facts(session, chic.profile.id)
    assert f.evidence_state == "no_reports"
    assert f.orders.finished_total == 0 and len(f.orders.by_month) == 12
    assert all(m.n == 0 for m in f.orders.by_month)
    assert f.as_pictured.yes == 0 and f.as_pictured.answered == 0
    assert f.reply_hours is None  # under the minimum of answers: nothing, not zero
    assert f.ratings.average is None and f.ratings.count == 0
    assert f.ratings.spread == {"1": 0, "2": 0, "3": 0, "4": 0, "5": 0}
    assert f.delivery_days_median is None and f.photos_elsewhere == 0
    assert f.disputes.public == f.disputes.answered == f.disputes.resolved == 0
    assert f.since is not None  # its first verification
    assert f.last_active_at is None


async def test_facts_of_something_that_is_not_a_store_is_a_404(session):
    from app.core.errors import NotFoundError

    with pytest.raises(NotFoundError):
        await facts(session, uuid.uuid4())


# ---------- orders ----------


def test_the_twelve_months_end_at_this_month_and_cross_the_year():
    from datetime import date

    assert month_keys(date(2026, 3, 9), 12) == [
        "2025-04",
        "2025-05",
        "2025-06",
        "2025-07",
        "2025-08",
        "2025-09",
        "2025-10",
        "2025-11",
        "2025-12",
        "2026-01",
        "2026-02",
        "2026-03",
    ]
    assert month_keys(date(2026, 1, 31), 1) == ["2026-01"]


async def test_finished_orders_are_counted_by_month_in_tunis_time(api, session, signup, chic):
    _, buyer_id = await buyer(session, signup)
    today = datetime.now(TUNIS)
    month = lambda ago: f"{(today - timedelta(days=ago)):%Y-%m}"  # noqa: E731
    for ago in (1, 1, 3, 40, 70):
        await finished_order(session, chic, buyer_id, received_ago=timedelta(days=ago))
    # An order from long ago counts in the total, not in the twelve months.
    await finished_order(session, chic, buyer_id, received_ago=timedelta(days=800))
    f = await record(api)
    assert f["orders"]["finished_total"] == 6
    months = f["orders"]["by_month"]
    assert len(months) == 12 and [m["month"] for m in months] == sorted(m["month"] for m in months)
    assert months[-1]["month"] == f"{today:%Y-%m}"
    by = {m["month"]: m["n"] for m in months}
    assert sum(by.values()) == 5
    assert by[month(40)] >= 1 and by[month(70)] >= 1
    assert sum(1 for m in months if m["n"] == 0) >= 6  # the empty months are there, as zeros


async def test_only_finished_orders_of_this_store_count(
    api, session, signup, verified_stores, chic
):
    _, buyer_id = await buyer(session, signup)
    other = await open_store(session, signup, verified_stores, name="Autre Boutique")
    await finished_order(session, chic, buyer_id)
    await finished_order(session, other, buyer_id)  # another store's
    await finished_order(session, chic, buyer_id, status="returned")  # the parcel came back
    await finished_order(session, chic, buyer_id, not_received=True)  # "pas reçue"
    await finished_order(session, chic, buyer_id, status="shipped", buyer_received_at=None)
    assert (await record(api))["orders"]["finished_total"] == 1


async def test_the_delivery_time_is_the_median_from_order_taken_to_parcel_received(
    api, session, signup, chic
):
    _, buyer_id = await buyer(session, signup)
    for days in (1, 2, 4):
        await finished_order(
            session,
            chic,
            buyer_id,
            received_ago=timedelta(days=5),
            took_ago=timedelta(days=5 + days),
            delivered_at=datetime.now(UTC) - timedelta(days=5),
        )
    assert (await record(api))["delivery_days_median"] == 2.0
    # An order older than the window does not count.
    await finished_order(
        session,
        chic,
        buyer_id,
        received_ago=timedelta(days=500),
        took_ago=timedelta(days=500 + 30),
        delivered_at=datetime.now(UTC) - timedelta(days=500),
    )
    assert (await record(api))["delivery_days_median"] == 2.0


# ---------- "comme sur la photo ?" ----------


async def test_an_answer_is_public_only_once_both_sides_answered(api, session, signup, chic):
    _, buyer_id = await buyer(session, signup)
    # The buyer said "yes" but the store has not answered: not shown, nowhere.
    await finished_order(session, chic, buyer_id, as_pictured=True, shown=False)
    # `min_answers`: below it the pages show the two counts, never a score out of ten
    none = {"yes": 0, "answered": 0, "min_answers": 5}
    f = await record(api)
    assert f["as_pictured"] == none
    r = await api.get(f"{PAGE}/chic-store/reviews")
    assert r.json()["summary"]["as_pictured"] == none
    # Both answered (or the timer counted): shown.
    await finished_order(
        session, chic, buyer_id, as_pictured=True, shown=True, store_went_well=True
    )
    await finished_order(
        session, chic, buyer_id, as_pictured=False, shown=True, store_went_well=True
    )
    await finished_order(
        session, chic, buyer_id, as_pictured=True, shown=True, store_went_well=True
    )
    assert (await record(api))["as_pictured"] == {"yes": 2, "answered": 3, "min_answers": 5}
    # the threshold is a setting
    session.add(Setting(key="store_facts_as_pictured_min_answers", value=2))
    await session.commit()
    assert (await record(api))["as_pictured"]["min_answers"] == 2


# ---------- the reply time ----------


async def test_the_reply_time_is_the_median_of_the_store_s_waits(api, session, signup, chic):
    product = await make_product(session, chic.profile.id, chic.user_id, name="Robe lin beige")
    now = datetime.now(UTC)
    for wait_hours in (1, 2, 5):
        _, buyer_id = await buyer(session, signup)
        conversation = Conversation(
            kind_code="question",
            buyer_user_id=buyer_id,
            store_profile_id=chic.profile.id,
            store_user_id=chic.user_id,
            product_id=product.id,
            last_message_at=now,
        )
        session.add(conversation)
        await session.flush()
        asked = now - timedelta(days=3)
        session.add_all(
            [
                ConversationMessage(
                    conversation_id=conversation.id,
                    author_user_id=buyer_id,
                    side="buyer",
                    body="Bonjour, la robe existe en L ?",
                    created_at=asked,
                ),
                ConversationMessage(
                    conversation_id=conversation.id,
                    author_user_id=chic.user_id,
                    side="store",
                    body="Oui, en stock.",
                    created_at=asked + timedelta(hours=wait_hours),
                ),
            ]
        )
    await session.commit()
    f = await record(api)
    assert f["reply_hours"] == 2.0
    assert f["last_active_at"] is not None  # its latest message to a buyer, at least


# ---------- ratings ----------


async def test_ratings_are_the_published_ones_with_their_spread(api, session, signup, chic):
    raters = [await buyer(session, signup) for _ in range(6)]
    await rate(session, chic, raters[0][1], marks=(5, 5, 5, 5))  # 5.0
    await rate(session, chic, raters[1][1], marks=(5, 5, 4, 4))  # 4.5 -> 5
    await rate(session, chic, raters[2][1], marks=(4, 4, 4, 4))  # 4.0
    await rate(session, chic, raters[3][1], marks=(2, 3, 2, 3))  # 2.5 -> 3
    await rate(session, chic, raters[4][1], marks=(1, 1, 1, 1), status="pending")  # not shown
    await rate(session, chic, raters[5][1], marks=(1, 1, 1, 1), status="rejected")  # not shown
    r = (await record(api))["ratings"]
    assert r["count"] == 4 and r["average"] == 4.0  # (5 + 4.5 + 4 + 2.5) / 4
    assert r["spread"] == {"1": 0, "2": 0, "3": 1, "4": 1, "5": 2}
    assert sum(r["spread"].values()) == r["count"]


# ---------- disputes ----------


async def test_disputes_are_the_public_ones_counted(api, session, signup, chic):
    mod = await moderator(signup, session)
    await public_dispute(api, signup, session, chic, mod, title="Robe reçue en marron")
    await public_dispute(api, signup, session, chic, mod, title="Sac abîmé", reply=True)
    # A claim nobody approved stays private: it is not counted, nor does it show.
    headers, _ = await buyer(session, signup, age_days=40)
    from tests.db.test_claims import DIFFERENT_PRODUCT, claim_body, evidence_ids

    ids = await evidence_ids(api, headers, *DIFFERENT_PRODUCT)
    r = await api.post(
        f"{API}/claims",
        json=claim_body(ids, target={"type": "profile", "value": chic.profile.url}),
        headers=headers,
    )
    assert r.status_code == 201
    d = (await record(api))["disputes"]
    assert d == {"public": 2, "answered": 1, "resolved": 0}


async def test_a_settlement_is_an_answer(api, session, signup, chic):
    """A store that proposed an outcome, or accepted the buyer's, has answered (the rehearsal:
    a dispute both sides settled read "La boutique a répondu : pas encore"): the facts record,
    the public card, the feed's "unanswered" tab and the lookup's response record agree."""
    mod = await moderator(signup, session)
    settled = await public_dispute(api, signup, session, chic, mod, title="Couleur différente")
    offered = await public_dispute(api, signup, session, chic, mod, title="Sac abîmé")
    await public_dispute(api, signup, session, chic, mod, title="Montre en retard")
    proposals = {}
    for key, dispute in (("settled", settled), ("offered", offered)):
        r = await api.post(
            f"{API}/claims/{dispute['claim_id']}/resolutions",
            json={"outcome": "refunded", "note": "Remboursé sur D17"},
            headers=chic.headers,
        )
        assert r.status_code == 201, r.text
        proposals[key] = r.json()["id"]
    r = await api.post(
        f"{API}/claims/{settled['claim_id']}/resolutions/{proposals['settled']}/accept",
        headers=settled["headers"],
    )
    assert r.status_code == 200, r.text

    assert (await record(api))["disputes"] == {"public": 3, "answered": 2, "resolved": 1}
    cards = (await api.get(f"{API}/public/disputes")).json()["items"]
    answered = {c["title"]["text"]: c["answered"] for c in cards}
    assert answered == {"Couleur différente": True, "Sac abîmé": True, "Montre en retard": False}
    unanswered = (await api.get(f"{API}/public/disputes", params={"tab": "unanswered"})).json()
    assert [c["title"]["text"] for c in unanswered["items"]] == ["Montre en retard"]
    r = await api.post(f"{API}/lookup/store", json={"url": chic.profile.url})
    assert r.status_code == 200, r.text
    store = r.json()["store"]
    assert (store["reviewed_claims"], store["answered"], store["settled"]) == (3, 2, 1)


# ---------- never the trust score, never the store's to write ----------


async def test_no_trust_score_is_in_the_page_or_the_record(api, session, signup, chic):
    mod = await moderator(signup, session)
    await public_dispute(api, signup, session, chic, mod)
    cluster = await session.scalar(
        select(IdentifierLink.cluster_id).where(
            IdentifierLink.identifier_id == chic.profile.identifier_id,
            IdentifierLink.removed_at.is_(None),
        )
    )
    session.add(
        TrustScore(
            cluster_id=cluster,
            side="seller",
            score=0.8123456,
            tier="multiple_reports",
            score_version="test",
            breakdown={"score": 0.8123456},
            computed_at=datetime.now(UTC),
        )
    )
    await session.commit()
    r = await api.get(f"{PAGE}/chic-store")
    assert r.status_code == 200
    body = r.json()
    assert not [k for k in keys_of(body) if "score" in k.lower() or "trust" in k.lower()]
    text = json.dumps(body)
    assert "0.81234" not in text  # the stored number is nowhere
    # What the page says is the public tier: what the evidence says, never a mark.
    assert body["facts"]["evidence_state"] == "multiple_reports"


async def test_the_store_cannot_edit_hide_or_curate_its_record(api, session, chic):
    before = await record(api)
    # No route writes the record: nothing but a GET mentions it.
    schema = (await api.get("/openapi.json")).json()["paths"]
    for path, ops in schema.items():
        for method in ops:
            if method != "get":
                # the proof locker's video recordings are not the store's record
                plain = path.replace("/me/record", "").replace("/me/proofs/recordings", "")
                assert "fact" not in path and "record" not in plain
    # Sending the record to the page's owner route changes nothing: its fields are not accepted.
    forged = {
        "facts": {"orders": {"finished_total": 999}},
        "record_number": "TL-FORGED",
        "evidence_state": "resolved",
    }
    r = await api.patch(f"{API}/me/store/page", json=forged, headers=chic.headers)
    assert r.status_code == 200, r.text
    assert await record(api) == before
    # The store's own details have no field for it either.
    r = await api.patch(f"{API}/me/store/details", json=forged, headers=chic.headers)
    assert r.status_code == 200
    assert await record(api) == before
    # And it is the same record for everybody, the owner included.
    r = await api.get(f"{PAGE}/chic-store", headers=chic.headers)
    assert r.json()["facts"] == before


async def test_the_record_is_the_one_function_the_page_reads(api, session, signup, chic):
    _, buyer_id = await buyer(session, signup)
    product = await make_product(session, chic.profile.id, chic.user_id, name="Robe lin beige")
    await finished_order(session, chic, buyer_id, product, as_pictured=True, shown=True)
    comm = await community(session)
    await make_post(session, chic.user_id, comm, shop=chic)
    page = (await api.get(f"{PAGE}/chic-store")).json()
    direct = await facts(session, chic.profile.id)
    assert page["facts"] == json.loads(direct.model_dump_json())
    assert page["counts"]["reviews"] == direct.ratings.count
    assert page["counts"]["disputes"] == direct.disputes.public
    assert page["counts"]["posts"] == 1
