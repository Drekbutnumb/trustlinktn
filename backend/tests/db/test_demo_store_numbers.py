from dataclasses import asdict

from sqlalchemy import select

from app.demo.seed import Seeder
from app.demo.store_numbers import LOOKALIKE, build_store_numbers
from app.models.images import Notification
from app.services.impact.service import compute
from app.services.lookalike.notices import KIND
from app.storage import create_s3_client


async def test_demo_lookalike_and_numbers(api, session, redis, test_bucket):
    seeder = Seeder(session, redis, create_s3_client(), test_bucket)
    await seeder.run()
    await build_store_numbers(seeder)
    await session.commit()

    r = await api.post("/api/v1/lookup/store", json={"url": LOOKALIKE})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["store"]["owner_verified"] is False
    assert body["photos"]["also_on_other_stores"] >= 1
    band = body["lookalikes"]
    assert [b["handle"] for b in band] == ["chic.store.demo"]
    assert band[0]["store_slug"] and band[0]["verification_kind"] == "social"

    notice = await session.scalar(select(Notification).where(Notification.kind == KIND))
    assert notice is not None
    assert notice.user_id == seeder.users["chic_owner"].id
    assert notice.payload["checks"] == 7 and notice.payload["pages"] == 2
    assert notice.payload["examples"] == [{"platform": "instagram", "handle": "chic.store.demo.tn"}]

    impact = await compute(session)
    print(asdict(impact))
    assert impact.abuse.label_words_refused == 25
    assert impact.abuse.numbers_refused == 11
    assert impact.abuse.refused_in_messages == 8
    assert impact.abuse.lookalike_checks == 8
    assert impact.lookups.orders and impact.lookups.checked_before
    assert impact.lookups.checked_before < impact.lookups.orders
    assert impact.answers.asked and impact.answers.answered
    assert impact.outcomes

    public = (await api.get("/api/v1/public/transparency")).json()
    print(public)
    assert public["min_count"] == 5
    assert public["abuse"]["label_words_refused"] == 25
