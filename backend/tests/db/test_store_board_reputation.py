"""A store's reputation page (DSH-9): exactly what the public sees (the evidence-state tier and the
facts record of its public page), month by month, its public disputes (masked, with the deadline of
its turn), its reviews as buyers wrote them, its trust cards. Hard rules: no trust score, no label,
nothing the store can edit or hide, a store reads only its own, a buyer is never named."""

import json
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select, update

from app.core.tz import TUNIS
from app.models.claims import Claim
from app.models.commerce import StoreRating
from app.models.system import Setting
from app.services.store_page.facts import month_keys
from tests.db.store_page_world import (
    API,
    buyer,
    finished_order,
    moderator,
    open_store,
    public_dispute,
    rate,
)

pytestmark = pytest.mark.integration

REPUTATION = f"{API}/me/store/reputation"
DAY = timedelta(days=1)


@pytest.fixture
async def chic(session, signup, verified_stores):
    return await open_store(session, signup, verified_stores, name="Chic Store")


async def reputation(api, headers) -> dict:
    r = await api.get(REPUTATION, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def keys_of(value):
    """Every key name in a JSON value."""
    if isinstance(value, dict):
        for k, v in value.items():
            yield k
            yield from keys_of(v)
    elif isinstance(value, list):
        for item in value:
            yield from keys_of(item)


def month_of(ago: timedelta) -> str:
    return (datetime.now(UTC) - ago).astimezone(TUNIS).strftime("%Y-%m")


# ---------- an empty page ----------


async def test_a_new_store_has_an_empty_reputation(api, chic):
    page = await reputation(api, chic.headers)
    assert page["public"]["tier"] == "no_reports"
    assert page["public"]["facts"]["orders"]["finished_total"] == 0
    assert page["disputes"] == [] and page["reviews"] == [] and page["cards"] == []
    keys = month_keys(datetime.now(TUNIS).date(), 6)
    assert [m["month"] for m in page["months"]] == keys  # six months, oldest first
    assert all(
        v == 0 for m in page["months"] for k, v in m.items() if k != "month"
    )  # zeros included


# ---------- what the public sees ----------


async def test_the_public_part_is_the_record_of_the_public_page(api, session, signup, chic):
    mod = await moderator(signup, session)
    _, buyer_id = await buyer(session, signup)
    await finished_order(session, chic, buyer_id, as_pictured=True, shown=True)
    await rate(session, chic, buyer_id, marks=(5, 4, 5, 4))
    await public_dispute(api, signup, session, chic, mod, reply=True)
    page = await reputation(api, chic.headers)
    public = (await api.get(f"{API}/public/stores/chic-store")).json()["facts"]
    assert page["public"]["facts"] == public
    assert page["public"]["tier"] == public["evidence_state"] != "no_reports"
    assert page["public"]["facts"]["disputes"] == {"public": 1, "answered": 1, "resolved": 0}
    assert page["public"]["facts"]["orders"]["finished_total"] == 1


async def test_no_trust_score_and_no_buyer_name_is_on_the_page(api, session, signup, chic):
    mod = await moderator(signup, session)
    reporter = await buyer(session, signup, age_days=40)
    d = await public_dispute(api, signup, session, chic, mod, reporter=reporter)
    _, rater = await buyer(session, signup)
    await rate(session, chic, rater)
    r = await api.get(REPUTATION, headers=chic.headers)
    assert r.status_code == 200
    names = set(keys_of(r.json()))
    assert not {n for n in names if "score" in n or "weight" in n or "rank" in n}
    # a review has no author, a dispute no claimant: nothing names or identifies a buyer
    assert not {"author", "nickname", "claimant", "rater_user_id", "user_id"} & names
    assert str(d["user_id"]) not in r.text and str(rater) not in r.text


async def test_a_store_reads_only_its_own_reputation(api, session, signup, verified_stores, chic):
    other = await open_store(session, signup, verified_stores, name="Autre boutique")
    mod = await moderator(signup, session)
    _, buyer_id = await buyer(session, signup)
    await public_dispute(api, signup, session, other, mod, title="Sac abîmé")
    await rate(session, other, buyer_id, comment="Autre avis")
    await finished_order(session, other, buyer_id)
    page = await reputation(api, chic.headers)
    assert page["disputes"] == [] and page["reviews"] == []
    assert page["public"]["facts"]["orders"]["finished_total"] == 0
    assert page["public"]["tier"] == "no_reports"
    theirs = await reputation(api, other.headers)
    assert len(theirs["disputes"]) == 1 and len(theirs["reviews"]) == 1


# ---------- month by month ----------


async def test_the_months_count_orders_and_disputes(api, session, signup, chic):
    mod = await moderator(signup, session)
    _, buyer_id = await buyer(session, signup)
    # this month: two orders received (one "like the picture", one not), one still unanswered
    await finished_order(
        session, chic, buyer_id, received_ago=timedelta(minutes=2), as_pictured=True, shown=True
    )
    await finished_order(
        session, chic, buyer_id, received_ago=timedelta(minutes=3), as_pictured=False, shown=True
    )
    await finished_order(session, chic, buyer_id, received_ago=timedelta(minutes=4))
    # an answer the other side has not given yet is not shown: it counts nowhere
    await finished_order(
        session, chic, buyer_id, received_ago=timedelta(minutes=5), as_pictured=False, shown=False
    )
    # 40 days ago: one order, liked
    await finished_order(
        session, chic, buyer_id, received_ago=40 * DAY, as_pictured=True, shown=True
    )
    # not received, or delivered but not finished: never counted
    await finished_order(session, chic, buyer_id, not_received=True)
    await finished_order(session, chic, buyer_id, status="returned")
    # disputes: two published 40 days ago (one answered), one now
    old = await public_dispute(api, signup, session, chic, mod, title="Sac abîmé", reply=True)
    older = await public_dispute(api, signup, session, chic, mod, title="Robe en marron")
    await public_dispute(api, signup, session, chic, mod, title="Chemise trop petite")
    for d in (old, older):
        await session.execute(
            update(Claim)
            .where(Claim.id == d["claim_id"])
            .values(reviewed_at=datetime.now(UTC) - 40 * DAY)
        )
    await session.execute(
        update(Claim).where(Claim.id == old["claim_id"]).values(status="resolved_by_agreement")
    )
    await session.commit()

    page = await reputation(api, chic.headers)
    months = {m["month"]: m for m in page["months"]}
    now_m, before_m = month_of(timedelta(0)), month_of(40 * DAY)
    assert months[now_m]["orders_finished"] == 4
    assert months[now_m]["as_pictured_yes"] == 1 and months[now_m]["as_pictured_no"] == 1
    assert months[now_m]["went_well"] == 3  # finished, minus the shown "not like the picture"
    assert months[now_m]["disputes_opened"] == 1
    assert (months[now_m]["disputes_answered"], months[now_m]["disputes_resolved"]) == (0, 0)
    assert months[before_m]["orders_finished"] == 1 and months[before_m]["went_well"] == 1
    assert months[before_m]["as_pictured_yes"] == 1 and months[before_m]["as_pictured_no"] == 0
    assert months[before_m]["disputes_opened"] == 2
    assert months[before_m]["disputes_answered"] == 1
    assert months[before_m]["disputes_resolved"] == 1


async def test_the_number_of_months_is_a_setting(api, session, chic):
    session.add(Setting(key="store_reputation_months", value=3))
    await session.commit()
    page = await reputation(api, chic.headers)
    assert [m["month"] for m in page["months"]] == month_keys(datetime.now(TUNIS).date(), 3)


# ---------- the public disputes ----------


async def test_the_disputes_are_the_public_masked_ones_with_the_stores_turn(
    api, session, signup, chic
):
    mod = await moderator(signup, session)
    waiting = await public_dispute(
        api, signup, session, chic, mod, title="Sac abîmé, rappelez le 98 123 456"
    )
    answered = await public_dispute(api, signup, session, chic, mod, title="Robe beige", reply=True)
    # a claim nobody approved is private: not here
    from tests.db.test_claims import DIFFERENT_PRODUCT, claim_body, evidence_ids

    headers, _ = await buyer(session, signup, age_days=40)
    ids = await evidence_ids(api, headers, *DIFFERENT_PRODUCT)
    r = await api.post(
        f"{API}/claims",
        json=claim_body(
            ids, title="Pas encore examiné", target={"type": "profile", "value": chic.profile.url}
        ),
        headers=headers,
    )
    assert r.status_code == 201

    page = await reputation(api, chic.headers)
    by_id = {d["claim_id"]: d for d in page["disputes"]}
    assert set(by_id) == {waiting["claim_id"], answered["claim_id"]}
    first = by_id[waiting["claim_id"]]
    assert first["case_number"].startswith("TL-") and first["public_state"] == "verified"
    assert first["answered"] is False and first["to_answer"] is True
    assert first["title"] and "98 123 456" not in first["title"] and "•••" in first["title"]
    assert first["title_withheld"] is False and first["status"] == "awaiting_response"
    claim = await session.get(Claim, waiting["claim_id"])
    assert first["deadline"] is not None
    assert datetime.fromisoformat(first["deadline"]) == claim.response_deadline
    assert datetime.fromisoformat(first["opened_at"]) <= datetime.now(UTC)
    second = by_id[answered["claim_id"]]
    assert second["answered"] is True and second["to_answer"] is False
    assert second["deadline"] is None  # the turn is the claimant's now
    assert second["title"] == "Robe beige"
    # the same disputes as the public page, with the same case numbers
    public = (await api.get(f"{API}/public/stores/chic-store/disputes")).json()["items"]
    assert {c["case_number"] for c in public} == {d["case_number"] for d in page["disputes"]}


async def test_a_title_with_a_label_word_stays_withheld_here_too(api, session, signup, chic):
    mod = await moderator(signup, session)
    await public_dispute(api, signup, session, chic, mod, title="Arnaque sur la robe")
    [dispute] = (await reputation(api, chic.headers))["disputes"]
    assert dispute["title"] is None and dispute["title_withheld"] is True


async def test_the_disputes_list_is_cut_at_the_setting(api, session, signup, chic):
    mod = await moderator(signup, session)
    for i in range(3):
        await public_dispute(api, signup, session, chic, mod, title=f"Dispute {i}")
    session.add(Setting(key="store_reputation_rows_max", value=2))
    await session.commit()
    page = await reputation(api, chic.headers)
    assert len(page["disputes"]) == 2
    assert page["public"]["facts"]["disputes"]["public"] == 3  # the record counts them all


# ---------- the reviews ----------


async def test_the_reviews_are_the_published_ones_as_buyers_wrote_them(api, session, signup, chic):
    _, amira = await buyer(session, signup)
    _, nour = await buyer(session, signup)
    order = await finished_order(session, chic, amira)
    old = await rate(
        session, chic, amira, marks=(5, 5, 5, 5), comment="Conforme, reçue vite.", order=order
    )
    await session.execute(
        update(StoreRating)
        .where(StoreRating.id == old.id)
        .values(created_at=datetime.now(UTC) - 2 * DAY)
    )
    await session.commit()
    new = await rate(
        session, chic, nour, marks=(4, 3, 4, 3), comment="Un peu plus claire que sur la photo."
    )
    await rate(session, chic, nour, status="pending", comment="en attente")
    await rate(session, chic, nour, status="rejected", comment="refusé")
    page = await reputation(api, chic.headers)
    assert [r["rating_id"] for r in page["reviews"]] == [str(new.id), str(old.id)]  # newest first
    first, second = page["reviews"]
    assert first["stars"] == 4 and first["criteria"] == {
        "matches_photos": 4,
        "delivery_time": 3,
        "communication": 4,
        "packaging": 3,
    }
    assert first["text"] == "Un peu plus claire que sur la photo." and first["text_hidden"] is False
    assert first["order_reference"] is None and first["replied"] is False
    assert first["reply_text"] is None
    assert second["order_reference"] == order.reference and second["stars"] == 5
    assert second["text"] == "Conforme, reçue vite."


async def test_a_review_the_store_answered_shows_its_answer(api, session, signup, chic):
    _, amira = await buyer(session, signup)
    rating = await rate(session, chic, amira)
    r = await api.post(
        f"{API}/ratings/{rating.id}/reply",
        json={"text": "Merci pour votre confiance !"},
        headers=chic.headers,
    )
    assert r.status_code == 200, r.text
    [review] = (await reputation(api, chic.headers))["reviews"]
    assert review["replied"] is True and review["reply_text"] == "Merci pour votre confiance !"


async def test_a_review_text_with_a_label_word_stays_hidden_the_marks_stay(
    api, session, signup, chic
):
    _, amira = await buyer(session, signup)
    await rate(session, chic, amira, marks=(1, 2, 1, 2), comment="C'est un escroc")
    [review] = (await reputation(api, chic.headers))["reviews"]
    assert review["text"] is None and review["text_hidden"] is True
    assert review["criteria"]["matches_photos"] == 1 and review["stars"] == 2
    assert "escroc" not in json.dumps(await reputation(api, chic.headers))


async def test_the_reviews_list_is_cut_at_the_setting(api, session, signup, chic):
    _, amira = await buyer(session, signup)
    for i in range(3):
        await rate(session, chic, amira, comment=f"Avis {i}")
    session.add(Setting(key="store_reputation_rows_max", value=2))
    await session.commit()
    page = await reputation(api, chic.headers)
    assert len(page["reviews"]) == 2
    assert page["public"]["facts"]["ratings"]["count"] == 3


# ---------- the trust cards ----------


async def test_the_cards_are_the_stores_live_ones(api, session, signup, verified_stores, chic):
    r = await api.post(f"{API}/stores/cards", json={}, headers=chic.headers)
    assert r.status_code == 201, r.text
    card = r.json()
    revoked = await api.post(f"{API}/stores/cards", json={}, headers=chic.headers)
    assert revoked.json()["id"] == card["id"]  # one live card per store
    other = await open_store(session, signup, verified_stores, name="Autre boutique")
    assert (
        await api.post(f"{API}/stores/cards", json={}, headers=other.headers)
    ).status_code == 201
    page = await reputation(api, chic.headers)
    assert page["cards"] == (await api.get(f"{API}/stores/cards", headers=chic.headers)).json()
    assert [c["id"] for c in page["cards"]] == [card["id"]]
    assert set(page["cards"][0]) == {"id", "slug", "url", "qr_url", "views"}
    assert (
        await api.delete(f"{API}/stores/cards/{card['id']}", headers=chic.headers)
    ).status_code == 204
    assert (await reputation(api, chic.headers))["cards"] == []


# ---------- the ids the page needs ----------


async def test_a_dispute_row_carries_the_claim_id_the_store_answers_on(api, session, signup, chic):
    mod = await moderator(signup, session)
    d = await public_dispute(api, signup, session, chic, mod)
    [row] = (await reputation(api, chic.headers))["disputes"]
    r = await api.get(f"{API}/claims/{row['claim_id']}", headers=chic.headers)
    assert r.status_code == 200 and r.json()["id"] == d["claim_id"]
    assert (await session.scalar(select(Claim.case_number).where(Claim.id == row["claim_id"]))) == (
        row["case_number"]
    )
