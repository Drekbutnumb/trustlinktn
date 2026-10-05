"""Thread turns (THR-1..4): who writes now, the ajout, a deadline per turn, the settlement block."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select, update

from app.models.claims import Claim, ClaimEntry, ClaimResolution
from app.models.images import Notification
from app.models.system import Setting
from app.services import maintenance, turns
from app.services.settings import DEFAULTS
from tests.db.test_admin import with_role
from tests.db.test_claims import DIFFERENT_PRODUCT, claim_body, evidence_ids
from tests.db.test_credibility_appeals import appeal, dismiss
from tests.db.test_credibility_appeals import file as file_against
from tests.db.test_moderation import reviewed
from tests.db.test_outcomes import propose
from tests.db.test_threads import reply

BUYER, SELLER, MOD1, MOD2 = "22111111", "98765432", "22000002", "22000003"


@pytest.fixture
async def thread(api, signup):
    buyer, _ = await signup(BUYER)
    ids = await evidence_ids(api, buyer, *DIFFERENT_PRODUCT)
    body = claim_body(ids, target={"type": "phone", "value": SELLER})
    claim_id = (await api.post("/api/v1/claims", json=body, headers=buyer)).json()["id"]
    seller, _ = await signup(SELLER)
    return buyer, seller, claim_id


async def open_claim(session, claim_id, days=10):
    """What a moderator's approval does: public, awaiting the reported side's answer."""
    await session.execute(
        update(Claim)
        .where(Claim.id == uuid.UUID(str(claim_id)))
        .values(
            status="awaiting_response",
            visibility="public",
            response_deadline=datetime.now(UTC) + timedelta(days=days),
        )
    )
    await session.commit()


async def view(api, headers, claim_id) -> dict:
    r = await api.get(f"/api/v1/claims/{claim_id}", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


async def post(api, headers, claim_id, entry_type) -> dict:
    r = await reply(api, headers, claim_id, entry_type)
    assert r.status_code == 201, r.text
    return r.json()


async def code(api, headers, claim_id, entry_type) -> str:
    r = await reply(api, headers, claim_id, entry_type)
    assert r.status_code != 201, "expected a refusal"
    return r.json()["error"]["code"]


def mine(body: dict) -> dict:
    """The viewer's part of the turn block, for short asserts."""
    t = body["turn"]
    return {k: t[k] for k in ("can_write", "can_add", "next_entry")} | {
        "allowed": body["allowed_entry_types"]
    }


# ---------- THR-1: turns and the ajout ----------


async def test_turn_block_follows_the_claim(api, thread, session):
    buyer, seller, claim_id = thread

    # Still in review: nobody writes, no clock.
    t = (await view(api, buyer, claim_id))["turn"]
    assert (t["state"], t["holder"], t["deadline"], t["can_write"], t["can_add"]) == (
        "in_review",
        None,
        None,
        False,
        False,
    )

    await open_claim(session, claim_id)
    body = await view(api, buyer, claim_id)
    t = body["turn"]
    assert (t["state"], t["holder"], t["number"], t["overdue"]) == ("open", "respondent", 1, False)
    assert (t["turns_per_side"], t["entries_per_turn"]) == (3, 2)
    assert t["turns_used"] == {"claimant": 0, "respondent": 0}
    assert t["deadline"] == body["response_deadline"]  # the first answer's clock
    # The claimant's claim already passed the turn: they only hold their ajout.
    assert mine(body) == {
        "can_write": False,
        "can_add": True,
        "next_entry": 2,
        "allowed": ["correction"],
    }
    assert [(e["turn"], e["slot"]) for e in body["entries"]] == [(0, "opening")]
    # The reported side writes its answer.
    assert mine(await view(api, seller, claim_id)) == {
        "can_write": True,
        "can_add": False,
        "next_entry": 1,
        "allowed": ["response"],
    }


async def test_a_reply_passes_the_turn_and_one_ajout_stays(api, thread, session):
    buyer, seller, claim_id = thread
    await open_claim(session, claim_id)

    body = await post(api, seller, claim_id, "response")
    t = body["turn"]
    assert (t["holder"], t["number"], t["turns_used"]["respondent"]) == ("claimant", 1, 1)
    assert (body["entries"][-1]["turn"], body["entries"][-1]["slot"]) == (1, "reply")
    started = t["started_at"]
    # The seller keeps its ajout, the buyer holds the turn.
    assert mine(body) == {
        "can_write": False,
        "can_add": True,
        "next_entry": 2,
        "allowed": ["correction"],
    }
    assert mine(await view(api, buyer, claim_id)) == {
        "can_write": True,
        "can_add": False,
        "next_entry": 1,
        "allowed": ["rebuttal"],
    }

    # The ajout is written during the buyer's turn; it does not move the turn or the clock.
    body = await post(api, seller, claim_id, "correction")
    last = body["entries"][-1]
    assert (last["turn"], last["slot"], last["round"]) == (1, "ajout", 1)
    assert (body["turn"]["holder"], body["turn"]["started_at"]) == ("claimant", started)
    assert mine(body) == {"can_write": False, "can_add": False, "next_entry": None, "allowed": []}
    assert await code(api, seller, claim_id, "correction") == "ajout_used"
    assert await code(api, seller, claim_id, "rebuttal") == "not_your_turn"

    # The buyer's reply passes the turn back; the seller can't use an ajout on its own turn.
    body = await post(api, buyer, claim_id, "rebuttal")
    assert (body["turn"]["holder"], body["turn"]["number"]) == ("respondent", 2)
    assert body["turn"]["turns_used"] == {"claimant": 1, "respondent": 1}
    assert mine(body)["can_add"] is True  # the buyer's fresh ajout for turn 1
    assert await code(api, seller, claim_id, "correction") == "invalid_entry_type"

    # Taking its turn gives the seller a new ajout.
    body = await post(api, seller, claim_id, "rebuttal")
    assert (body["entries"][-1]["turn"], body["entries"][-1]["round"]) == (2, 2)
    assert mine(body)["can_add"] is True
    # The buyer holds the turn again: the ajout of its previous turn has lapsed.
    assert (await view(api, buyer, claim_id))["turn"]["can_add"] is False
    assert [e["slot"] for e in body["entries"]] == [
        "opening",
        "reply",
        "ajout",
        "reply",
        "reply",
    ]


async def test_the_claimant_has_an_ajout_before_the_answer(api, thread, session):
    buyer, seller, claim_id = thread
    await open_claim(session, claim_id)

    body = await post(api, buyer, claim_id, "correction")
    last = body["entries"][-1]
    assert (last["turn"], last["slot"], last["round"]) == (0, "ajout", 0)
    assert body["turn"]["holder"] == "respondent"  # an ajout never passes the turn
    assert await code(api, buyer, claim_id, "correction") == "ajout_used"
    assert await code(api, buyer, claim_id, "rebuttal") == "not_your_turn"

    await post(api, seller, claim_id, "response")
    # The lapsed ajout is gone; a new turn brings a new one.
    body = await post(api, buyer, claim_id, "rebuttal")
    assert mine(body)["can_add"] is True
    assert (await post(api, buyer, claim_id, "correction"))["entries"][-1]["turn"] == 1


async def test_every_turn_used_hands_the_thread_to_a_moderator(api, thread, session):
    session.add(Setting(key="thread_max_rounds_per_side", value=1))
    await session.commit()
    buyer, seller, claim_id = thread
    await open_claim(session, claim_id)
    await post(api, seller, claim_id, "response")
    body = await post(api, buyer, claim_id, "rebuttal")

    t = body["turn"]
    assert (t["state"], t["holder"], t["number"], t["deadline"]) == (
        "limit_reached",
        None,
        None,
        None,
    )
    assert mine(body) == {
        "can_write": False,
        "can_add": True,
        "next_entry": 2,
        "allowed": ["correction"],
    }
    assert mine(await view(api, seller, claim_id))["allowed"] == []
    assert await code(api, seller, claim_id, "rebuttal") == "rounds_exhausted"
    assert await code(api, buyer, claim_id, "rebuttal") == "rounds_exhausted"
    # The last turn's ajout is still theirs.
    await post(api, buyer, claim_id, "correction")
    assert await code(api, buyer, claim_id, "correction") == "ajout_used"


async def test_a_hidden_reply_does_not_pass_the_turn_but_still_counts(api, thread, session):
    session.add(Setting(key="thread_max_rounds_per_side", value=2))
    await session.commit()
    buyer, seller, claim_id = thread
    await open_claim(session, claim_id)
    await post(api, seller, claim_id, "response")
    # A moderator hid it: the claim waits for an answer again.
    await session.execute(
        update(ClaimEntry)
        .where(ClaimEntry.claim_id == uuid.UUID(claim_id), ClaimEntry.role == "respondent")
        .values(status="hidden_by_moderation")
    )
    await session.execute(
        update(Claim).where(Claim.id == uuid.UUID(claim_id)).values(status="awaiting_response")
    )
    await session.commit()

    body = await view(api, seller, claim_id)
    assert (body["turn"]["holder"], body["turn"]["number"]) == ("respondent", 1)
    assert mine(body)["allowed"] == ["response"]  # it must be written again
    assert await code(api, buyer, claim_id, "rebuttal") == "not_your_turn"

    await post(api, seller, claim_id, "response")
    body = await post(api, buyer, claim_id, "rebuttal")
    # Two replies of the seller used (one hidden): its second and last turn is gone.
    assert body["turn"]["turns_used"] == {"claimant": 1, "respondent": 1}
    assert body["turn"]["state"] == "limit_reached"


async def test_an_answer_to_a_request_for_evidence_is_not_the_ajout(api, thread, session):
    buyer, _, claim_id = thread
    await session.execute(
        update(Claim)
        .where(Claim.id == uuid.UUID(claim_id))
        .values(more_evidence_note="Add the receipt.", more_evidence_requested_at=func.now())
    )
    await session.commit()
    body = await view(api, buyer, claim_id)
    assert body["turn"]["state"] == "in_review" and mine(body)["can_write"] is True
    assert mine(body)["allowed"] == ["correction"] and mine(body)["can_add"] is False

    body = await post(api, buyer, claim_id, "correction")
    last = body["entries"][-1]
    assert (last["turn"], last["slot"], last["round"]) == (0, "review", 0)
    assert mine(body)["can_write"] is False

    # Approved afterwards: the ajout of the first turn is still free.
    await session.execute(
        update(Claim)
        .where(Claim.id == uuid.UUID(claim_id))
        .values(
            status="awaiting_response",
            visibility="public",
            reviewed_at=func.now(),
            response_deadline=datetime.now(UTC) + timedelta(days=10),
        )
    )
    await session.commit()
    body = await view(api, buyer, claim_id)
    assert mine(body)["can_add"] is True
    body = await post(api, buyer, claim_id, "correction")
    assert [e["slot"] for e in body["entries"]] == ["opening", "review", "ajout"]


async def test_a_late_response_is_flagged_in_the_turn_block(api, thread, session):
    buyer, seller, claim_id = thread
    await open_claim(session, claim_id)
    await session.execute(
        update(Claim)
        .where(Claim.id == uuid.UUID(claim_id))
        .values(status="unanswered", outcome_code="unanswered")
    )
    await session.commit()
    t = (await view(api, seller, claim_id))["turn"]
    assert (t["state"], t["can_write"], t["late_reply"]) == ("closed", True, True)
    assert (await view(api, seller, claim_id))["allowed_entry_types"] == ["response"]
    buyer_view = await view(api, buyer, claim_id)
    assert mine(buyer_view)["allowed"] == [] and buyer_view["turn"]["late_reply"] is False
    assert (await post(api, seller, claim_id, "response"))["status"] == "disputed"


# ---------- THR-2: a deadline per turn ----------


async def test_every_turn_has_its_own_deadline(api, thread, session):
    session.add(Setting(key="thread_turn_window_days", value=4))
    await session.commit()
    buyer, seller, claim_id = thread
    await open_claim(session, claim_id, days=6)

    body = await view(api, seller, claim_id)
    assert body["turn"]["deadline"] == body["response_deadline"]  # first answer: the claim's

    body = await post(api, seller, claim_id, "response")
    t = body["turn"]
    started, deadline = (datetime.fromisoformat(t[k]) for k in ("started_at", "deadline"))
    assert deadline - started == timedelta(days=4)
    assert t["overdue"] is False and t["holder"] == "claimant"
    # Both sides see the same clock.
    assert (await view(api, buyer, claim_id))["turn"]["deadline"] == t["deadline"]


async def test_a_turn_past_its_deadline_is_overdue(api, thread, session):
    _, seller, claim_id = thread
    await open_claim(session, claim_id)
    await post(api, seller, claim_id, "response")
    claim = await session.get(Claim, uuid.UUID(claim_id))
    entries = await turns.entries_of(session, [claim.id])
    t = turns.compute_turns(claim, entries[claim.id], 3)
    later = datetime.now(UTC) + timedelta(days=11)
    assert turns.turn_info(claim, "claimant", t, turn_days=10).overdue is False
    info = turns.turn_info(claim, "claimant", t, turn_days=10, now=later)
    assert info.overdue is True and info.can_write is True  # late, not locked


async def test_an_overdue_turn_tells_the_moderators_once(api, thread, signup, session):
    buyer, seller, claim_id = thread
    _, mod1 = await with_role(signup, session, MOD1, "moderator")
    _, mod2 = await with_role(signup, session, MOD2, "moderator")
    await open_claim(session, claim_id)
    later = datetime.now(UTC) + timedelta(days=11)

    # The first answer has its own job (close_unanswered): no alert here.
    assert await turns.alert_overdue_turns(session, later) == 0

    await post(api, seller, claim_id, "response")
    assert await turns.alert_overdue_turns(session) == 0  # on time
    assert await turns.alert_overdue_turns(session, later) == 2  # both moderators
    await session.commit()
    assert await turns.alert_overdue_turns(session, later) == 0  # once per turn
    notices = list(
        await session.scalars(select(Notification).where(Notification.kind == "claim.turn_overdue"))
    )
    # Only the moderators are told, never the parties.
    assert {str(n.user_id) for n in notices} == {mod1, mod2}
    assert notices[0].payload["claim_id"] == claim_id
    assert (notices[0].payload["side"], notices[0].payload["turn"]) == ("claimant", 1)

    # The next turn has its own clock and its own alert.
    await post(api, buyer, claim_id, "rebuttal")
    assert await turns.alert_overdue_turns(session, later + timedelta(days=11)) == 2
    await session.commit()
    n = await session.scalar(select(func.count()).where(Notification.kind == "claim.turn_overdue"))
    assert n == 4


async def test_no_alert_while_the_late_side_proposes(api, thread, signup, session):
    buyer, seller, claim_id = thread
    await with_role(signup, session, MOD1, "moderator")
    await open_claim(session, claim_id)
    await post(api, seller, claim_id, "response")
    later = datetime.now(UTC) + timedelta(days=11)
    # The buyer (late) proposed a settlement: engaging, so no alert.
    assert (await propose(api, buyer, claim_id)).status_code == 201
    assert await turns.alert_overdue_turns(session, later) == 0
    resolution = await session.scalar(select(ClaimResolution))
    resolution.cancelled_at = datetime.now(UTC)
    await session.commit()
    assert await turns.alert_overdue_turns(session, later) == 1


async def test_no_alert_when_every_turn_is_used(api, thread, signup, session):
    session.add(Setting(key="thread_max_rounds_per_side", value=1))
    await session.commit()
    buyer, seller, claim_id = thread
    await with_role(signup, session, MOD1, "moderator")
    await open_claim(session, claim_id)
    await post(api, seller, claim_id, "response")
    await post(api, buyer, claim_id, "rebuttal")  # nobody can write: a moderator decides
    later = datetime.now(UTC) + timedelta(days=30)
    assert await turns.alert_overdue_turns(session, later) == 0


def test_the_worker_runs_the_overdue_job():
    from app.workers.main import WorkerSettings, alert_overdue_turns

    assert any(job.coroutine is alert_overdue_turns for job in WorkerSettings.cron_jobs)
    assert callable(maintenance.alert_overdue_turns)


# ---------- THR-3: the windows ----------


def test_default_windows():
    assert DEFAULTS["default_response_window_days"] == 10
    assert DEFAULTS["appeal_window_days"] == 7
    assert DEFAULTS["thread_max_rounds_per_side"] == 3
    assert DEFAULTS["thread_turn_window_days"] == 10


async def test_a_claim_without_a_type_gets_ten_days_to_answer(api, signup, session):
    mod, _ = await with_role(signup, session, MOD1, "moderator")
    buyer, _ = await signup(BUYER)
    ids = await evidence_ids(api, buyer, *DIFFERENT_PRODUCT)
    body = claim_body(ids, target={"type": "phone", "value": SELLER}, type=None)
    claim_id = (await api.post("/api/v1/claims", json=body, headers=buyer)).json()["id"]
    await reviewed(session)
    r = await api.post(
        f"/api/v1/moderation/claims/{claim_id}/approve",
        json={"target_confirmed": True},
        headers=mod,
    )
    assert r.status_code == 200, r.text
    claim = await session.get(Claim, uuid.UUID(claim_id))
    await session.refresh(claim)
    assert (claim.response_deadline - datetime.now(UTC)).days in (9, 10)


async def test_the_appeal_window_is_seven_days(api, signup, session):
    mod, _ = await with_role(signup, session, MOD1, "moderator")
    buyer, _ = await signup(BUYER)
    claim_id = await file_against(api, buyer, SELLER)
    await dismiss(api, mod, claim_id, "dismissed_insufficient")

    await session.execute(
        update(Claim).values(outcome_set_at=datetime.now(UTC) - timedelta(days=8))
    )
    await session.commit()
    r = await appeal(api, buyer, "claim_outcome", claim_id)
    assert r.json()["error"]["code"] == "appeal_window_passed"

    await session.execute(
        update(Claim).values(outcome_set_at=datetime.now(UTC) - timedelta(days=6))
    )
    await session.commit()
    assert (await appeal(api, buyer, "claim_outcome", claim_id)).status_code == 201


async def test_the_form_limits_carry_the_windows(api):
    limits = (await api.get("/api/v1/reference")).json()["limits"]
    assert limits["appeal_window_days"] == 7
    assert limits["default_response_window_days"] == 10
    assert limits["thread_turn_window_days"] == 10
    assert limits["thread_max_rounds_per_side"] == 3


# ---------- THR-4: the settlement block ----------


async def test_the_settlement_block_says_who_can_answer(api, thread, session):
    buyer, seller, claim_id = thread
    await open_claim(session, claim_id)
    await post(api, seller, claim_id, "response")
    assert (await propose(api, seller, claim_id)).status_code == 201

    theirs = (await view(api, buyer, claim_id))["open_resolution"]
    assert (theirs["proposed_role"], theirs["can_answer"], theirs["can_withdraw"]) == (
        "respondent",
        True,
        False,
    )
    own = (await view(api, seller, claim_id))["open_resolution"]
    assert (own["can_answer"], own["can_withdraw"]) == (False, True)
    # Proposing never passes the turn and never blocks the entries.
    assert (await view(api, buyer, claim_id))["turn"]["can_write"] is True

    # The proposal can't be answered once the claim is no longer open.
    await session.execute(
        update(Claim).where(Claim.id == uuid.UUID(claim_id)).values(status="closed_by_moderation")
    )
    await session.commit()
    for headers in (buyer, seller):
        block = (await view(api, headers, claim_id))["open_resolution"]
        assert (block["can_answer"], block["can_withdraw"]) == (False, False)
