"""The demo's tickets (step 23): the six tickets of the settings drawing, each with the platform's
answer, as the API shows them to their authors and to the moderators. A light seed (the accounts and
the two stores the tickets are about), not the whole demo world: that one is checked by
test_demo_seed.py, which runs this scene too."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select

from app.demo.seed import CHIC, MODE, Seeder
from app.demo.tickets import build_tickets
from app.models.community import Comment
from app.models.users import User
from app.storage import create_s3_client

pytestmark = pytest.mark.integration

API = "/api/v1"


@pytest.fixture
async def seeded(session, redis, test_bucket):
    seeder = Seeder(session, redis, create_s3_client(), test_bucket)
    await seeder.accounts()
    await seeder.verified_store(seeder.users["chic_owner"], CHIC, days_ago=120)
    await seeder.verified_store(seeder.users["mode_owner"], MODE, days_ago=90)
    seeder.ticket_ids = await build_tickets(seeder, {"chic": CHIC, "mode": MODE})
    await session.commit()
    return seeder


async def mine(api, headers) -> dict[str, dict]:
    r = await api.get(f"{API}/me/tickets", headers=headers)
    assert r.status_code == 200, r.text
    return {t["number"]: t for t in r.json()["items"]}


async def test_amiras_three_tickets(api, signup, seeded):
    headers, _ = await signup("22 510 101")
    rows = await mine(api, headers)
    assert set(rows) == {"T-2041", "T-2038", "T-1990"}
    assert {n: t["status"] for n, t in rows.items()} == {
        "T-2041": "handled",
        "T-2038": "in_progress",
        "T-1990": "handled",
    }
    assert {n: t["unread_answer"] for n, t in rows.items()} == {
        "T-2041": False,
        "T-2038": True,
        "T-1990": False,
    }
    assert (rows["T-2041"]["subject"], rows["T-2041"]["reason"]) == ("post", "post_contact")
    assert "mode" in rows["T-2038"]["target_label"].lower()
    now = datetime.now(UTC)
    assert now - datetime.fromisoformat(rows["T-1990"]["created_at"]) > timedelta(days=40)
    assert now - datetime.fromisoformat(rows["T-2038"]["created_at"]) < timedelta(days=2)
    detail = (await api.get(f"{API}/me/tickets/{rows['T-2038']['id']}", headers=headers)).json()
    assert detail["body"].startswith("Dans les messages de la commande")
    assert [(m["from_staff"], m["body"]) for m in detail["messages"]] == [
        (
            True,
            "Nous lisons les messages de cette commande. Vous aurez une réponse sous 48 heures.",
        )
    ]
    assert [p["kind"] for p in detail["proofs"]] == ["chat_screenshot"]
    assert [h["status"] for h in detail["history"]] == ["received", "in_progress"]
    old = (await api.get(f"{API}/me/tickets/{rows['T-1990']['id']}", headers=headers)).json()
    assert [h["status"] for h in old["history"]] == ["received", "in_progress", "handled"]
    assert old["messages"][0]["body"].startswith("Votre identité a été confirmée")


async def test_chics_three_tickets(api, signup, session, seeded):
    headers, _ = await signup("98 100 200")
    rows = await mine(api, headers)
    assert set(rows) == {"T-2040", "T-2011", "T-1975"}
    assert {n: t["status"] for n, t in rows.items()} == {
        "T-2040": "in_progress",
        "T-2011": "handled",
        "T-1975": "handled",
    }
    assert rows["T-2040"]["unread_answer"] is True and rows["T-2011"]["unread_answer"] is False
    mehdi = await session.scalar(select(User.nickname).where(User.nickname == "mehdi"))
    assert rows["T-2011"]["target_label"] == mehdi
    detail = (await api.get(f"{API}/me/tickets/{rows['T-2040']['id']}", headers=headers)).json()
    assert len(detail["proofs"]) == 2 and detail["reason"] == "store_copies"
    assert detail["messages"][0]["body"].startswith("Nos photos d'origine sont à votre nom")


async def test_the_moderators_queue_and_the_comment_removed_with_a_ticket(
    api, signup, session, seeded
):
    staff, _ = await signup("20 400 100")
    r = await api.get(f"{API}/admin/tickets", headers=staff)
    assert r.status_code == 200, r.text
    queue = r.json()
    assert [t["number"] for t in queue["items"][:2]] == ["T-2038", "T-2040"]  # open, oldest first
    assert queue["counts"]["open"] == 2 and queue["counts"]["handled"] == 4
    ticket = next(t for t in queue["items"] if t["number"] == "T-2041")
    detail = (await api.get(f"{API}/admin/tickets/{ticket['id']}", headers=staff)).json()
    assert detail["content_report"]["status"] == "actioned"  # through the community queue
    comment = await session.get(Comment, uuid.UUID(detail["target"]["id"]))
    assert comment.status == "removed"
    chic_detail = next(t for t in queue["items"] if t["number"] == "T-2040")
    full = (await api.get(f"{API}/admin/tickets/{chic_detail['id']}", headers=staff)).json()
    assert len(full["proofs"]) == 2 and all(p["url"] for p in full["proofs"])
    assert full["target"]["exists"] is True


async def test_the_cheat_sheet_has_the_step_23_lines(seeded):
    lines = [what for what, _ in seeded.cheat if what.startswith("Step 23:")]
    assert len(lines) == 5
    assert any("T-2038" in what for what in lines) and any("staff queue" in w for w in lines)
    assert set(seeded.ticket_ids) == {"T-2041", "T-2038", "T-1990", "T-2040", "T-2011", "T-1975"}
