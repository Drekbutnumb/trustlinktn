"""The demo's Chic Store inbox (section 9c, part J): the seed's order conversations, questions and
reviews all show, every thread opens, no phone or address is in any of them, and a draft never
breaks. Runs the demo seed once on the test database."""

import json
import re

from sqlalchemy import func, select

from app.demo.seed import Seeder
from app.models.messaging import ConversationMessage
from app.storage import create_s3_client

INBOX = "/api/v1/me/store/inbox"
PHONE = re.compile(r"(\+216|\b216)?[ .]?\b\d{2}[ .]?\d{3}[ .]?\d{3}\b")
# ids and timestamps are not numbers: a random uuid part can be eight digits
NOT_A_NUMBER = re.compile(
    r"\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b"
    r"|\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:\d{2})?"
)


async def test_chic_stores_inbox_shows_the_demo_and_leaks_nothing(
    api, signup, session, redis, test_bucket
):
    seeder = Seeder(session, redis, create_s3_client(), test_bucket)
    await seeder.run(moderator_phones=["20 111 222"])
    await session.commit()
    chic, _ = await signup("98 100 200")

    pages, cursor = [], None
    while True:
        params = {"limit": 50, **({"cursor": cursor} if cursor else {})}
        r = await api.get(INBOX, params=params, headers=chic)
        assert r.status_code == 200, r.text
        page = r.json()
        pages.append(page)
        cursor = page["next_cursor"]
        if cursor is None:
            break
    items = [i for p in pages for i in p["items"]]
    counts = pages[0]["counts"]
    assert len(items) == counts["all"] == len({i["key"] for i in items})  # no repeat, none skipped
    kinds = {i["kind"] for i in items}
    assert {"order", "review"} <= kinds and kinds & {"question", "comment"}
    assert counts["order"] + counts["question"] + counts["review"] == counts["all"]
    assert counts["todo"] == len([i for i in items if i["waiting"]])
    assert [i["waiting"] for i in items] == sorted((i["waiting"] for i in items), reverse=True)

    for item in items:
        r = await api.get(f"{INBOX}/{item['key']}", headers=chic)
        assert r.status_code == 200, (item["key"], r.text)
        thread = r.json()
        assert thread["key"] == item["key"] and thread["waiting"] == item["waiting"]
        assert thread["messages"], item["key"]
        text = json.dumps(thread, ensure_ascii=False)
        shown = NOT_A_NUMBER.sub("", text.replace("••", ""))
        assert not PHONE.search(shown), (item["key"], PHONE.search(shown))
        for forbidden in ("phone", "address", "recipient", "delivery_note"):
            assert forbidden not in thread["order"] if thread["order"] else True
        if item["kind"] == "order":
            assert item["who"] and item["public"] is False
        if item["kind"] == "question" and not item["public"]:
            assert item["who"] is None  # a private question stays anonymous for the store
        d = await api.post(f"{INBOX}/{item['key']}/draft", headers=chic)
        assert d.status_code == 200, (item["key"], d.text)
        assert set(d.json()) == {"text", "source", "engine"}

    # drafting wrote nothing
    before = await session.scalar(select(func.count()).select_from(ConversationMessage))
    await api.post(f"{INBOX}/{items[0]['key']}/draft", headers=chic)
    assert await session.scalar(select(func.count()).select_from(ConversationMessage)) == before
