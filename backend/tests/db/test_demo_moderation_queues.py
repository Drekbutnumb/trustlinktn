"""The moderators' working day (app/demo/moderation.py): after the demo seed, every staff queue the
moderator pages read holds at least two items, read through the API as the moderator persona (the
admin-only lists as the seed's `--admin-phone` account), and the items show what the demo script's
"Moderator scenes" promise (assigned claims, a reused receipt, the buyer's own masks, a hidden
comment, an active and a lifted sanction, a failing and a parked job).

Runs what `seed.main` runs, on the test database: `Seeder.run`, the outbox emptied, then
`build_moderation` (main() itself would wipe the dev database).
"""

from sqlalchemy import select, text

from app.demo.moderation import build_moderation
from app.demo.seed import Seeder
from app.models.claims import Claim
from app.storage import create_s3_client

API = "/api/v1"
ADMIN_PHONE = "20 500 100"

# (who reads it, route, query, what the page shows)
QUEUES = [
    ("moderator", "/moderation/claims", {"stage": "submitted"}, "new claims"),
    ("moderator", "/moderation/claims", {"stage": "submitted", "mine": "true"}, "assigned to me"),
    ("moderator", "/moderation/claims", {"stage": "evidence_requested"}, "evidence asked"),
    ("moderator", "/moderation/claims", {"stage": "final_review"}, "fast-tracked"),
    ("moderator", "/moderation/claims", {"stage": "disputed"}, "both sides answered"),
    ("moderator", "/moderation/evidence/to-review", {}, "evidence to review"),
    ("moderator", "/admin/tickets", {}, "tickets"),
    ("moderator", "/admin/tickets", {"status": "open"}, "open tickets"),
    ("moderator", "/moderation/market", {}, "Marché reports"),
    ("moderator", "/admin/products/review", {}, "products to review"),
    ("moderator", "/moderation/content", {}, "community reports"),
    ("admin", "/admin/community-proposals", {}, "community proposals"),
    ("moderator", "/moderation/review-photos", {}, "review photos"),
    ("moderator", "/moderation/ratings", {}, "ratings to check"),
    ("moderator", "/moderation/ownership", {}, "stores to verify"),
    ("moderator", "/moderation/appeals", {}, "appeals"),
    ("moderator", "/moderation/scores/pending", {}, "top tiers to confirm"),
    ("moderator", "/ai/admin/predictions", {}, "AI predictions"),
    ("moderator", "/ai/admin/watcher", {}, "open watcher alerts"),
    ("moderator", "/ai/admin/glossary", {}, "glossary"),
    ("moderator", "/ai/admin/glossary", {"active": "false"}, "words to confirm"),
    ("admin", "/admin/jobs", {"state": "all"}, "background jobs"),
    ("admin", "/admin/audit", {}, "audit log"),
]


def _items(body) -> list:
    return body["items"] if isinstance(body, dict) else body


async def test_every_staff_queue_holds_items(api, signup, session, redis, test_bucket):
    seeder = Seeder(session, redis, create_s3_client(), test_bucket)
    await seeder.run(admin_phones=[ADMIN_PHONE])
    await session.execute(text("TRUNCATE outbox"))  # as seed.main does before the moderators' day
    await build_moderation(seeder)
    await session.commit()
    assert not seeder.mismatches, seeder.mismatches

    heads = {}
    for who in ("moderator", "moderator2"):
        r = await api.post(f"{API}/dev/login-as", json={"key": who})
        assert r.status_code == 200, r.text
        heads[who] = {"Authorization": f"Bearer {r.json()['access_token']}"}
    heads["admin"], _ = await signup(ADMIN_PHONE)

    async def get(who: str, path: str, **params):
        r = await api.get(f"{API}{path}", headers=heads[who], params=params)
        assert r.status_code == 200, f"{path} {params} as {who}: {r.status_code} {r.text[:300]}"
        return r.json()

    short = []
    for who, path, params, what in QUEUES:
        n = len(_items(await get(who, path, **params)))
        if n < 2:
            short.append(f"{what} ({path} {params}): {n}")
    assert not short, "queues with fewer than 2 items:\n" + "\n".join(short)

    # Claims: the ones assigned to the moderator are hers; a reused receipt is flagged.
    mine = await get("moderator", "/moderation/claims", stage="submitted", mine="true")
    assert all(i["assigned_to_me"] for i in mine)
    new = await get("moderator", "/moderation/claims", stage="submitted")
    assert sum(1 for i in new if i["reused_evidence"]) >= 2

    # Evidence: the buyer's own masks wait next to the boxes the system proposed.
    masked = seeder.evidence_of[
        await session.scalar(select(Claim.id).where(Claim.title.like("Bracelet doré%")))
    ][0]
    review = await get("moderator", f"/moderation/evidence/{masked}")
    assert len([m for m in review["reporter_masks"] if m["decision"] is None]) == 2
    queue = await get("moderator", "/moderation/evidence/to-review")
    assert any(i["evidence"]["id"] == str(masked) and i["suggested_boxes"] >= 2 for i in queue)

    # Community: a comment hidden by members' reports waits for a moderator.
    stats = await get("moderator", "/moderation/content/stats")
    assert stats["auto_hidden"] >= 1 and stats["open_items"] >= 4

    # Appeals: moderator2 decided both, so they are the moderator's (and not moderator2's).
    appeals = await get("moderator", "/moderation/appeals")
    assert {a["target_type"] for a in appeals} >= {"claim_outcome", "sanction"}
    sanction_appeal = next(a for a in appeals if a["target_type"] == "sanction")
    theirs = await get("moderator2", "/moderation/appeals")
    assert sanction_appeal["id"] not in {a["id"] for a in theirs}

    # The appellant's account: one lifted sanction, one active.
    user = await get("moderator", f"/moderation/users/{sanction_appeal['appellant_id']}")
    assert user["active_sanctions"] == ["filing_suspended"]
    assert [s["lifted_at"] is not None for s in user["sanctions"]].count(True) == 1
    assert len(user["sanctions"]) == 2

    # Tickets: one assigned to the moderator, one to moderator2.
    tickets = _items(await get("moderator", "/admin/tickets"))
    assigned = [t["assigned_to"] for t in tickets if t["assigned_to"]]
    assert len(assigned) >= 2

    # AI and system: the planned watcher alert and the failing job's; a failing and a parked job.
    kinds = {a["kind"] for a in _items(await get("moderator", "/ai/admin/watcher"))}
    assert {"claim_spike", "outbox_failing", "claims_backlog"} <= kinds, kinds
    assert len(await get("admin", "/admin/jobs", state="failing")) == 1
    assert len(await get("admin", "/admin/jobs", state="parked")) == 1
    actions = {a["action"] for a in await get("admin", "/admin/audit", limit=200)}
    assert any(a.startswith("sanction.lift") for a in actions), actions
