"""The demo seed builds the world docs/demo-script.md promises (checked through the API).

Runs Seeder.run on the test DB (not main(), which wipes the dev DB).
"""

from sqlalchemy import func, select

from app.demo.personas import PERSONAS
from app.demo.seed import BESTDEALS, BESTDEALS_OLD, CHIC, MODE, Seeder
from app.models.claims import Claim
from app.models.commerce import TrustCard
from app.models.credibility import TrustScore
from app.models.images import Notification
from app.models.users import User
from app.storage import create_s3_client

EXTRA_MODERATOR = "20 111 222"


async def test_demo_world_matches_the_script(api, signup, session, redis, test_bucket):
    """One seed (~10 s), then every fact the demo script relies on."""
    seeder = Seeder(session, redis, create_s3_client(), test_bucket)
    await seeder.run(moderator_phones=[EXTRA_MODERATOR])
    await session.commit()
    await _accounts_come_from_personas(session, seeder)
    await _store_lookups(api)
    await _buyer_report_two_independent_stores(api, signup)
    await _identity_graph_and_carrier(api, signup)
    await _queues_card_and_links(api, signup, session, seeder)
    await _notifications_and_scores(session)


async def _store(api, url: str) -> dict:
    r = await api.post("/api/v1/lookup/store", json={"url": url})
    assert r.status_code == 200, r.text
    return r.json()


async def _accounts_come_from_personas(session, seeded):
    with_account = [p for p in PERSONAS if p.role]
    assert await session.scalar(select(func.count(User.id))) == len(with_account) + 1
    moderators = await session.scalar(
        select(func.count(User.id)).where(User.role_code == "moderator")
    )
    assert moderators == sum(p.role == "moderator" for p in PERSONAS) + 1  # + --moderator-phone
    assert seeded.cheat  # the presenter's ids are printed
    assert seeded.mismatches == []  # the seed's own tier check agrees with the script


async def _store_lookups(api):
    best = await _store(api, BESTDEALS)
    assert best["claims_by_buyers"]["tier"] == "corroborated"
    assert best["photos"]["also_on_other_stores"] == 4
    assert (await _store(api, BESTDEALS_OLD))["claims_by_buyers"]["tier"] == "corroborated"

    chic = await _store(api, CHIC)
    assert chic["claims_by_buyers"]["tier"] == "resolved"
    assert chic["photos"]["originals_registered"] == 6
    assert chic["commerce"]["orders_delivered_confirmed"] == 4
    assert chic["commerce"]["ratings"]["count"] == 4

    assert (await _store(api, MODE))["claims_by_buyers"]["tier"] == "disputed"


async def _buyer_report_two_independent_stores(api, signup):
    chic_owner, _ = await signup("98 100 200")
    r = await api.post("/api/v1/lookup/phone", json={"phone": "29 510 107"}, headers=chic_owner)
    assert r.status_code == 200, r.text
    report = r.json()["buyer_report"]
    assert report["total"] == 2
    assert report["distinct_stores"] == 2
    assert report["tier"] == "multiple_reports"  # each store has its own proof

    buyer, _ = await signup("22 510 101")  # regular buyer: agents are never public
    r = await api.post("/api/v1/lookup/phone", json={"phone": "53 700 301"}, headers=buyer)
    assert r.status_code == 200, r.text
    assert r.json()["delivery_agent_report"] is None


async def _identity_graph_and_carrier(api, signup):
    buyer, _ = await signup("26 510 105")
    r = await api.post("/api/v1/lookup/phone", json={"phone": "52 610 202"}, headers=buyer)
    assert r.json()["claims_by_buyers"]["tier"] == "corroborated"

    r = await api.post("/api/v1/lookup/carrier", json={"carrier": "colisexpress"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["claims_as_delivery"]["reviewed_total"] == 2
    # scored (not the "not computed yet" fallback); the settled report doesn't count
    assert body["claims_as_delivery"]["tier"] == "single_report"
    # Delivery rates shown (step 11): buyer-confirmed orders from 2 stores (Chic, Mode).
    stats = body["delivery_stats"]
    assert stats["enough_data"] is True and stats["orders"] >= 5, stats
    assert stats["delivered_rate"] is not None and stats["avg_days_to_deliver"], stats


async def _queues_card_and_links(api, signup, session, seeded):
    moderator, _ = await signup("20 400 100")
    r = await api.get("/api/v1/moderation/claims", headers=moderator)
    assert r.status_code == 200, r.text
    # Two Electro claims wait for the live demo; one title uses a label word.
    assert sorted(bool(c["label_words_found"]) for c in r.json()) == [False, True]
    for stage in ("evidence_requested", "disputed"):
        r = await api.get(f"/api/v1/moderation/claims?stage={stage}", headers=moderator)
        assert r.status_code == 200 and len(r.json()) == 1, (stage, r.text)

    moderator2, _ = await signup("20 400 200")
    r = await api.get("/api/v1/moderation/appeals", headers=moderator2)
    assert r.status_code == 200, r.text
    assert len(r.json()) == 1

    slug = await session.scalar(select(TrustCard.slug))
    check = f"/api/v1/public/cards/{slug}/check"
    assert (await api.post(check, json={"value": "50 610 201"})).json()["match"] is False
    assert (await api.post(check, json={"value": "98 100 200"})).json()["match"] is True

    # The agent report is linked to the refused-parcel claim the cheat sheet names.
    linked = seeded.refused_claims[0]
    agent = await session.scalar(select(Claim).where(Claim.related_claim_id == linked.id))
    assert agent is not None and agent.direction == "to_delivery"

    # The store (reported party) opens the buyer's receipt: the original; others can't.
    receipt = next(v for k, v in seeded.cheat if k.startswith("Step 7: buyer's receipt"))
    chic_owner, _ = await signup("98 100 200")
    r = await api.get(f"/api/v1/evidence/{receipt}/view", headers=chic_owner)
    assert r.status_code == 200, r.text
    assert str(receipt) in r.json()["url"] and "redacted/" not in r.json()["url"]
    other_buyer, _ = await signup("27 510 106")
    r = await api.get(f"/api/v1/evidence/{receipt}/view", headers=other_buyer)
    assert r.status_code == 404


async def _notifications_and_scores(session):
    photo_alerts = await session.scalar(
        select(func.count(Notification.id)).where(Notification.kind == "photo_used_elsewhere")
    )
    assert photo_alerts >= 1
    # Every side with reviewed claims is scored (buyers and delivery too, not only stores).
    sides = set(await session.scalars(select(TrustScore.side).distinct()))
    assert {"seller", "buyer", "delivery"} <= sides
