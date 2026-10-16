"""Staff identity tools (services/identity/staff.py, /api/v1/moderation/identity/*): find a group,
read it (numbers in full for staff, links live and removed, history), confirm or refuse a
suggestion, link two identifiers, remove a link (the group splits). Every decision needs a written
reason and lands in cluster_actions and the audit log; nothing is deleted."""

import pytest
from sqlalchemy import func, select

from app.core.crypto import get_crypto
from app.models.identity import ClusterAction, IdentifierEdge
from app.models.system import AuditLog, OutboxJob
from app.services.identity.service import IdentityService
from tests.db.test_admin import with_role

BASE = "/api/v1/moderation/identity"
MOD, USER = "22000002", "22111111"
SHOP_A = "https://www.instagram.com/shop.alpha.demo/"
SHOP_B = "https://www.tiktok.com/@shop.beta.demo"
PHONE = "+216 50 412 733"


@pytest.fixture
async def mod(signup, session):
    return (await with_role(signup, session, MOD, "moderator"))[0]


async def _suggested(session) -> tuple:
    ids = IdentityService(session, get_crypto())
    a, _ = await ids.add("profile", SHOP_A, source="test")
    b, _ = await ids.add("profile", SHOP_B, source="test")
    edge = await ids.add_edge(a.id, b.id, "phash_match", source_type="image", source_id="x")
    await session.commit()
    return a, b, edge


async def test_staff_only(api, signup):
    user, _ = await signup(USER)
    assert (await api.get(f"{BASE}/suggestions", headers=user)).status_code == 403
    r = await api.post(f"{BASE}/search", json={"query": PHONE}, headers=user)
    assert r.status_code == 403


async def test_confirm_a_suggestion_merges_with_history(api, mod, session):
    a, b, edge = await _suggested(session)
    queue = (await api.get(f"{BASE}/suggestions", headers=mod)).json()
    assert queue["total"] == 1
    [item] = queue["items"]
    assert item["edge"]["id"] == str(edge.id) and item["edge"]["reason"] == "phash_match"
    assert {item["a"]["id"], item["b"]["id"]} == {str(a.id), str(b.id)}
    assert item["a"]["value"] is None  # the queue shows hints only

    short = await api.post(f"{BASE}/edges/{edge.id}/confirm", json={"reason": "ok"}, headers=mod)
    assert short.status_code == 422
    r = await api.post(
        f"{BASE}/edges/{edge.id}/confirm",
        json={"reason": "Même photo de profil et même numéro dans la bio"},
        headers=mod,
    )
    assert r.status_code == 200, r.text
    [cluster_id] = r.json()["cluster_ids"]
    assert r.json()["edge"]["status"] == "active"

    view = (await api.get(f"{BASE}/clusters/{cluster_id}", headers=mod)).json()
    assert {m["id"] for m in view["members"]} == {str(a.id), str(b.id)}
    [e] = [x for x in view["edges"] if x["id"] == str(edge.id)]
    assert e["confirmed_by"]["role"] == "moderator" and e["confirm_reason"].startswith("Même")
    actions = [x["action"] for x in view["actions"]]
    assert "confirm" in actions and "merge" in actions
    assert all(x["actor"] for x in view["actions"] if x["action"] in ("confirm", "merge"))
    assert (await api.get(f"{BASE}/suggestions", headers=mod)).json()["total"] == 0
    assert await session.scalar(select(func.count()).where(OutboxJob.job_type == "cluster.changed"))
    audited = set(await session.scalars(select(AuditLog.action)))
    assert {"identity.confirm", "identity.cluster_viewed"} <= audited

    again = await api.post(
        f"{BASE}/edges/{edge.id}/confirm", json={"reason": "encore une fois"}, headers=mod
    )
    assert again.status_code == 409 and again.json()["error"]["code"] == "edge_not_suggested"


async def test_reject_keeps_the_edge_and_the_system_never_proposes_it_again(api, mod, session):
    a, b, edge = await _suggested(session)
    a_id, b_id, edge_id = a.id, b.id, edge.id
    r = await api.post(
        f"{BASE}/edges/{edge_id}/reject",
        json={"reason": "Photo de stock vendue partout"},
        headers=mod,
    )
    assert r.status_code == 200, r.text
    assert len(r.json()["cluster_ids"]) == 2  # still two groups
    session.expire_all()
    row = await session.get(IdentifierEdge, edge_id)
    assert (row.status, row.removed_from) == ("removed", "suggested")
    assert row.removed_reason == "Photo de stock vendue partout"
    # An automatic source finds the same pair again: the refused edge comes back, no new one.
    same = await IdentityService(session, get_crypto()).add_edge(
        a_id, b_id, "phash_match", source_type="image", source_id="y"
    )
    assert same.id == edge_id and same.status == "removed"
    assert await session.scalar(select(func.count()).where(ClusterAction.action == "reject")) == 1


async def test_link_then_unlink_splits_and_shows_numbers_to_staff(api, mod, session):
    r = await api.post(
        f"{BASE}/links",
        json={
            "a": {"type": "phone", "value": PHONE},
            "b": {"type": "profile", "value": SHOP_A},
            "reason": "Le numéro est écrit dans la bio de la page",
        },
        headers=mod,
    )
    assert r.status_code == 200, r.text
    [cluster_id] = r.json()["cluster_ids"]
    edge_id = r.json()["edge"]["id"]
    view = (await api.get(f"{BASE}/clusters/{cluster_id}", headers=mod)).json()
    phone = next(m for m in view["members"] if m["type"] == "phone")
    assert phone["value"] == "+21650412733" and "•" in phone["display"]
    page = next(m for m in view["members"] if m["type"] == "profile")
    assert page["page"]["platform"] == "instagram" and page["store"] is not None

    twice = await api.post(
        f"{BASE}/links",
        json={"a": {"id": phone["id"]}, "b": {"id": page["id"]}, "reason": "encore une fois"},
        headers=mod,
    )
    assert twice.status_code == 409 and twice.json()["error"]["code"] == "already_linked"

    r = await api.post(
        f"{BASE}/edges/{edge_id}/remove", json={"reason": "Numéro d'un livreur"}, headers=mod
    )
    assert r.status_code == 200, r.text
    assert len(set(r.json()["cluster_ids"])) == 2  # the group fell apart
    actions = set(await session.scalars(select(ClusterAction.action)))
    assert {"link", "merge", "unlink", "split"} <= actions
    session.expire_all()
    edge = await session.scalar(
        select(IdentifierEdge).where(IdentifierEdge.reason_code == "moderator_link")
    )
    assert (edge.status, edge.removed_from) == ("removed", "active")
    suggestion = await api.post(
        f"{BASE}/edges/{edge_id}/remove", json={"reason": "déjà retiré"}, headers=mod
    )
    assert suggestion.status_code == 404


async def test_search_by_number_link_handle_and_id(api, mod, session):
    ids = IdentityService(session, get_crypto())
    phone, _ = await ids.add("phone", PHONE, source="test")
    page, _ = await ids.add("profile", SHOP_A, source="test")
    await session.commit()

    async def search(q):
        r = await api.post(f"{BASE}/search", json={"query": q}, headers=mod)
        assert r.status_code == 200, r.text
        return [(i["identifier"]["id"], i["matched_by"]) for i in r.json()["items"]]

    assert await search("50 412 733") == [(str(phone.id), "phone")]
    assert await search("instagram.com/shop.alpha.demo") == [(str(page.id), "link")]
    assert (str(page.id), "handle") in await search("@shop.alpha.demo")
    assert await search(str(page.id)) == [(str(page.id), "id")]
    cluster = await ids.cluster_id_of(phone.id)
    assert await search(str(cluster)) == [(str(phone.id), "id")]
    assert await search("99 999 999") == []
    actions = list(
        await session.scalars(select(AuditLog.detail).where(AuditLog.action == "identity.search"))
    )
    assert actions and all(d == {"by": "phone"} for d in actions)  # never the number itself
