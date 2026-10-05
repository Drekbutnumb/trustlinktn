"""Community proposals (COM-1): a member proposes, an admin decides with a written reason."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select, update

from app.models.community import CommunityProposal
from app.models.images import Notification
from app.models.system import AuditLog, Setting
from app.models.users import User
from tests.signup_flow import nickname_for

API = "/api/v1"
ADMIN, ASKER, OTHER, MOD = "22900001", "22900002", "22900003", "22900004"


async def member(signup, session, phone: str, role: str | None = None):
    headers, uid = await signup(phone)
    values: dict = {"created_at": datetime.now(UTC) - timedelta(days=30)}
    if role:
        values["role_code"] = role
    await session.execute(update(User).where(User.id == uuid.UUID(uid)).values(**values))
    await session.commit()
    return headers, uuid.UUID(uid)


async def propose(api, headers, **body):
    payload = {
        "name": "Électroménager",
        "description": "Frigos, machines à laver, délais de livraison",
        "reason": "Rien n'existe pour ça",
    }
    payload.update(body)
    return await api.post(f"{API}/communities/proposals", json=payload, headers=headers)


async def decide(api, headers, proposal_id, **body):
    payload = {"decision": "accept", "reason": "Un sujet utile, pas encore couvert."}
    payload.update(body)
    return await api.post(
        f"{API}/admin/community-proposals/{proposal_id}/decision", json=payload, headers=headers
    )


async def set_setting(session, key: str, value):
    session.add(Setting(key=key, value=value))
    await session.commit()


def code(r) -> str:
    return r.json()["error"]["code"]


# ---------- proposing ----------


async def test_member_proposes_and_reads_it_back(api, session, signup):
    asker_h, _ = await member(signup, session, ASKER)
    other_h, _ = await member(signup, session, OTHER)
    r = await propose(api, asker_h)
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["status"] == "pending" and body["name"] == "Électroménager"
    assert body["community"] is None and body["decision_reason"] is None
    assert body["decided_at"] is None

    mine = await api.get(f"{API}/me/community-proposals", headers=asker_h)
    assert [p["id"] for p in mine.json()] == [body["id"]]
    assert (await api.get(f"{API}/me/community-proposals", headers=other_h)).json() == []

    signed_out = await api.post(f"{API}/communities/proposals", json={"name": "X"})
    assert signed_out.status_code == 401


@pytest.mark.parametrize(
    ("override", "status", "error", "field"),
    [
        ({"name": "ab"}, 422, "invalid_name", None),
        ({"description": "court"}, 422, "invalid_description", None),
        ({"description": ""}, 422, "invalid_description", None),
        (
            {"description": "Appelez le 22 123 456 pour en parler"},
            422,
            "phone_number_not_allowed",
            "description",
        ),
        ({"reason": "Voyez 98 765 432"}, 422, "phone_number_not_allowed", "reason"),
        ({"name": "Les arnaqueurs de Tunis"}, 422, "accusation_not_allowed", "name"),
        (
            {"description": "Parler de https://www.instagram.com/chic.store/ ici"},
            422,
            "mention_not_allowed",
            None,
        ),
        ({"name": "x" * 81}, 422, "invalid_input", None),
    ],
)
async def test_proposal_texts_follow_the_community_rules(
    api, session, signup, override, status, error, field
):
    h, _ = await member(signup, session, ASKER)
    r = await propose(api, h, **override)
    assert r.status_code == status, r.text
    assert code(r) == error
    if field:
        assert r.json()["error"]["field"] == field
    assert (await api.get(f"{API}/me/community-proposals", headers=h)).json() == []


async def test_a_name_that_exists_or_is_already_waiting_is_refused(api, session, signup):
    admin_h, _ = await member(signup, session, ADMIN, role="admin")
    asker_h, _ = await member(signup, session, ASKER)
    other_h, _ = await member(signup, session, OTHER)
    made = await api.post(
        f"{API}/communities", json={"slug": "fashion", "name": "Fashion"}, headers=admin_h
    )
    assert made.status_code == 201, made.text

    r = await propose(api, asker_h, name="  fashion ")
    assert r.status_code == 409 and code(r) == "community_exists"
    assert r.json()["error"]["slug"] == "fashion"

    assert (await propose(api, asker_h)).status_code == 201
    again = await propose(api, asker_h, name="electromenager")  # accents and case don't matter
    assert again.status_code == 409 and code(again) == "proposal_exists"
    # Someone else may propose the same name: the admin sees both.
    assert (await propose(api, other_h)).status_code == 201


async def test_proposals_per_member_per_week_are_capped(api, session, signup):
    h, uid = await member(signup, session, ASKER)
    await set_setting(session, "community_proposals_per_week", 2)
    assert (await propose(api, h, name="Maison")).status_code == 201
    assert (await propose(api, h, name="Jardin")).status_code == 201
    r = await propose(api, h, name="Bricolage")
    assert r.status_code == 429 and code(r) == "rate_limited", r.text
    err = r.json()["error"]
    assert err["limit"] == 2 and err["window"] == "week" and err["retry_after_seconds"] > 0
    assert int(r.headers["Retry-After"]) == err["retry_after_seconds"]

    # A week later the oldest ones no longer count.
    await session.execute(
        update(CommunityProposal)
        .where(CommunityProposal.proposer_user_id == uid)
        .values(created_at=datetime.now(UTC) - timedelta(days=8))
    )
    await session.commit()
    assert (await propose(api, h, name="Bricolage")).status_code == 201


async def test_proposals_can_be_closed_with_the_setting(api, session, signup):
    h, _ = await member(signup, session, ASKER)
    await set_setting(session, "community_proposals_per_week", 0)
    r = await propose(api, h)
    assert r.status_code == 429


# ---------- the admin's queue ----------


async def test_admin_queue_lists_pending_oldest_first_without_phone_numbers(api, session, signup):
    admin_h, _ = await member(signup, session, ADMIN, role="admin")
    mod_h, _ = await member(signup, session, MOD, role="moderator")
    asker_h, _ = await member(signup, session, ASKER)
    ids = []
    for name in ("Maison", "Jardin", "Bricolage"):
        r = await propose(api, asker_h, name=name)
        assert r.status_code == 201, r.text
        ids.append(r.json()["id"])

    assert (await api.get(f"{API}/admin/community-proposals", headers=asker_h)).status_code == 403
    assert (await api.get(f"{API}/admin/community-proposals", headers=mod_h)).status_code == 403

    r = await api.get(f"{API}/admin/community-proposals", headers=admin_h)
    assert r.status_code == 200, r.text
    assert [p["id"] for p in r.json()["items"]] == ids  # pending: oldest first
    first = r.json()["items"][0]
    assert first["proposer"]["display_name"] == nickname_for(ASKER)
    assert str(first["proposer"]["user_id"])
    assert "phone" not in str(r.json()).lower()

    page = await api.get(f"{API}/admin/community-proposals?limit=2", headers=admin_h)
    assert [p["id"] for p in page.json()["items"]] == ids[:2] and page.json()["next_cursor"]
    rest = await api.get(
        f"{API}/admin/community-proposals?limit=2&cursor={page.json()['next_cursor']}",
        headers=admin_h,
    )
    assert [p["id"] for p in rest.json()["items"]] == ids[2:] and rest.json()["next_cursor"] is None

    assert (await decide(api, admin_h, ids[0], decision="refuse")).status_code == 200
    pending = await api.get(f"{API}/admin/community-proposals", headers=admin_h)
    assert [p["id"] for p in pending.json()["items"]] == ids[1:]
    refused = await api.get(f"{API}/admin/community-proposals?status=refused", headers=admin_h)
    assert [p["id"] for p in refused.json()["items"]] == [ids[0]]
    everything = await api.get(f"{API}/admin/community-proposals?status=all", headers=admin_h)
    assert [p["id"] for p in everything.json()["items"]] == list(reversed(ids))  # newest first


# ---------- deciding ----------


async def test_accepting_creates_the_community_and_tells_the_proposer(api, session, signup):
    admin_h, admin = await member(signup, session, ADMIN, role="admin")
    asker_h, asker = await member(signup, session, ASKER)
    proposal = (await propose(api, asker_h)).json()

    r = await decide(api, admin_h, proposal["id"], category="home")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "accepted" and body["community"]["slug"] == "electromenager"
    assert body["decision_reason"] == "Un sujet utile, pas encore couvert."
    assert body["decided_at"]

    community = await api.get(f"{API}/communities/electromenager")
    assert community.status_code == 200, community.text
    made = community.json()
    assert made["name"] == "Électroménager" and made["category"] == "home"
    assert made["description"] == proposal["description"]

    notes = list(
        await session.scalars(
            select(Notification).where(
                Notification.user_id == asker, Notification.kind == "community.proposal_decided"
            )
        )
    )
    assert len(notes) == 1
    assert notes[0].payload == {
        "proposal_id": proposal["id"],
        "decision": "accepted",
        "community_id": made["id"],
        "slug": "electromenager",
    }
    audit = list(
        await session.scalars(
            select(AuditLog).where(AuditLog.action == "community.proposal_accepted")
        )
    )
    assert len(audit) == 1 and audit[0].actor_id == admin

    mine = (await api.get(f"{API}/me/community-proposals", headers=asker_h)).json()
    assert mine[0]["status"] == "accepted" and mine[0]["community"]["slug"] == "electromenager"
    assert mine[0]["decision_reason"] == "Un sujet utile, pas encore couvert."


async def test_refusing_keeps_the_reason_and_creates_nothing(api, session, signup):
    admin_h, _ = await member(signup, session, ADMIN, role="admin")
    asker_h, asker = await member(signup, session, ASKER)
    proposal = (await propose(api, asker_h)).json()

    r = await decide(
        api, admin_h, proposal["id"], decision="refuse", reason="Déjà couvert par #Livraison."
    )
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "refused" and r.json()["community"] is None
    assert (await api.get(f"{API}/communities/electromenager")).status_code == 404

    note = await session.scalar(
        select(Notification).where(
            Notification.user_id == asker, Notification.kind == "community.proposal_decided"
        )
    )
    assert note.payload == {"proposal_id": proposal["id"], "decision": "refused"}
    mine = (await api.get(f"{API}/me/community-proposals", headers=asker_h)).json()
    assert mine[0]["status"] == "refused"
    assert mine[0]["decision_reason"] == "Déjà couvert par #Livraison."


async def test_a_decision_needs_a_written_reason_an_admin_and_a_pending_proposal(
    api, session, signup
):
    admin_h, _ = await member(signup, session, ADMIN, role="admin")
    mod_h, _ = await member(signup, session, MOD, role="moderator")
    asker_h, _ = await member(signup, session, ASKER)
    proposal = (await propose(api, asker_h)).json()
    pid = proposal["id"]

    for reason in ("", "ok", "   "):
        r = await decide(api, admin_h, pid, reason=reason)
        assert r.status_code == 422 and code(r) == "reason_required"
    assert (await decide(api, admin_h, pid, decision="maybe")).status_code == 422
    assert (await decide(api, asker_h, pid)).status_code == 403
    assert (await decide(api, mod_h, pid)).status_code == 403
    assert (await decide(api, admin_h, str(uuid.uuid4()))).status_code == 404
    still = await api.get(f"{API}/admin/community-proposals", headers=admin_h)
    assert [p["status"] for p in still.json()["items"]] == ["pending"]

    assert (await decide(api, admin_h, pid)).status_code == 200
    again = await decide(api, admin_h, pid, decision="refuse")
    assert again.status_code == 409 and code(again) == "already_decided"


async def test_nobody_decides_on_their_own_proposal(api, session, signup):
    admin_h, _ = await member(signup, session, ADMIN, role="admin")
    other_admin_h, _ = await member(signup, session, OTHER, role="admin")
    proposal = (await propose(api, admin_h)).json()
    r = await decide(api, admin_h, proposal["id"])
    assert r.status_code == 403 and code(r) == "own_proposal"
    assert (await decide(api, other_admin_h, proposal["id"])).status_code == 200


async def test_the_slug_comes_from_the_name_or_from_the_admin(api, session, signup):
    admin_h, _ = await member(signup, session, ADMIN, role="admin")
    asker_h, _ = await member(signup, session, ASKER)
    taken = await api.post(
        f"{API}/communities", json={"slug": "maison", "name": "Maison"}, headers=admin_h
    )
    assert taken.status_code == 201, taken.text

    arabic = (await propose(api, asker_h, name="أجهزة منزلية")).json()
    r = await decide(api, admin_h, arabic["id"])  # no Latin letter to make a slug from
    assert r.status_code == 422 and code(r) == "slug_needed"
    r = await decide(api, admin_h, arabic["id"], slug="maison")
    assert r.status_code == 409 and code(r) == "slug_taken"
    r = await decide(api, admin_h, arabic["id"], slug="Not A Slug!")
    assert r.status_code == 422 and code(r) == "invalid_slug"
    # Every failed try left the proposal waiting.
    pending = await api.get(f"{API}/admin/community-proposals", headers=admin_h)
    assert [p["id"] for p in pending.json()["items"]] == [arabic["id"]]

    r = await decide(api, admin_h, arabic["id"], slug="appareils")
    assert r.status_code == 200 and r.json()["community"]["slug"] == "appareils"


async def test_reserved_words_are_not_slugs(api, session, signup):
    admin_h, _ = await member(signup, session, ADMIN, role="admin")
    for slug in ("subjects", "proposals"):
        r = await api.post(
            f"{API}/communities", json={"slug": slug, "name": "Reserved"}, headers=admin_h
        )
        assert r.status_code == 422 and code(r) == "invalid_slug"
