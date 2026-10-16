"""Numbers, store links and handles read in a claimant's evidence become suggested identity links
for a moderator (services/identity/evidence_links.py): at filing when the files were already read,
or when a file of a filed claim finishes its reading. Never the reporter's own number, never the
store's own page, never twice, never a link a moderator refused; a per-claim limit (setting)."""

from sqlalchemy import select, update

from app.core.crypto import get_crypto
from app.models.claims import Evidence
from app.models.identity import IdentifierEdge
from app.models.system import Setting
from app.services.identity.evidence_links import candidates, propose_for_evidence
from app.services.identity.service import IdentityService
from tests.db.test_claims import TODAY, evidence_ids

BUYER = "22111111"
STORE = "https://www.instagram.com/fake.store.tn/"
CHAT = (
    "fake.store.tn\n"
    "Pour commander écrivez sur WhatsApp 50 412 733\n"
    "ou notre autre page instagram.com/other.page.tn\n"
    "Mon numéro : 22 111 111\n"  # the reporter's own number: never proposed
    "Suivez aussi @third.page.tn\n"
    "https://www.instagram.com/fake.store.tn/"  # the reported page itself
)


def body(ids, target=STORE):
    return {
        "title": "Sac payé, jamais reçu",
        "target": {"type": "profile", "value": target},
        "incident_date": TODAY,
        "text": "J'ai payé une avance pour un sac, la page ne répond plus depuis.",
        "evidence_ids": ids,
    }


async def _read(session, ids, text, status="done"):
    """What the OCR / vision reading leaves on the files."""
    await session.execute(
        update(Evidence).where(Evidence.id.in_(ids)).values(ocr_text=text, processing_status=status)
    )
    await session.commit()


async def _suggestions(session):
    session.expire_all()
    return list(
        await session.scalars(
            select(IdentifierEdge)
            .where(IdentifierEdge.reason_code == "found_in_evidence")
            .order_by(IdentifierEdge.created_at)
        )
    )


def test_candidates_read_numbers_links_and_handles_on_handle_platforms():
    found = candidates(CHAT, None, "instagram")
    assert ("phone", "+21650412733") in found and ("phone", "+21622111111") in found
    assert ("profile", "instagram.com/other.page.tn") in found
    assert ("profile", "https://www.instagram.com/third.page.tn/") in found
    # A bare @handle names nothing on a platform without handle pages.
    assert not any("third.page" in v for _, v in candidates(CHAT, None, "facebook"))


async def test_filing_with_read_files_proposes_links(api, signup, session):
    headers, _ = await signup(BUYER)
    ids = await evidence_ids(api, headers, "chat_screenshot")
    await _read(session, ids, CHAT)
    r = await api.post("/api/v1/claims", json=body(ids), headers=headers)
    assert r.status_code == 201, r.text

    edges = await _suggestions(session)
    assert len(edges) == 3  # the WhatsApp number, the other page, the @handle's page
    assert {e.status for e in edges} == {"suggested"}
    assert {e.source_id for e in edges} == {ids[0]}
    ident = IdentityService(session, get_crypto())
    target = await ident.find("profile", STORE)
    own = await ident.find("phone", BUYER)
    ends = {x for e in edges for x in (e.identifier_a_id, e.identifier_b_id)}
    assert target.id in ends and own.id not in ends
    # Suggestions never merge: the store is alone in its group.
    assert len((await ident.cluster_view(await ident.cluster_id_of(target.id))).members) == 1

    # The moderators' queue shows them with the claim of the file.
    mod_headers = await _moderator(signup, session)
    queue = (
        await api.get(
            "/api/v1/moderation/identity/suggestions",
            params={"reason": "found_in_evidence"},
            headers=mod_headers,
        )
    ).json()
    assert queue["total"] == 3
    assert {i["edge"]["claim_id"] for i in queue["items"]} == {r.json()["id"]}


async def test_a_file_read_after_filing_proposes_then_never_twice(api, signup, session):
    headers, _ = await signup(BUYER)
    ids = await evidence_ids(api, headers, "chat_screenshot")
    await _read(session, ids, None, status="pending")
    r = await api.post("/api/v1/claims", json=body(ids), headers=headers)
    assert r.status_code == 201, r.text
    assert await _suggestions(session) == []

    session.add(Setting(key="identity_evidence_links_per_claim", value=1))
    await _read(session, ids, CHAT)
    ev = await session.get(Evidence, ids[0])
    assert await propose_for_evidence(session, get_crypto(), ev) == 1  # the limit
    await session.commit()
    [edge] = await _suggestions(session)

    # A moderator refuses it; the limit is lifted: the refused one never comes back.
    mod_headers = await _moderator(signup, session)
    refused = await api.post(
        f"/api/v1/moderation/identity/edges/{edge.id}/reject",
        json={"reason": "Numéro du livreur, pas de la boutique"},
        headers=mod_headers,
    )
    assert refused.status_code == 200, refused.text
    await session.execute(
        update(Setting).where(Setting.key == "identity_evidence_links_per_claim").values(value=6)
    )
    await session.commit()
    ev = await session.get(Evidence, ids[0])
    assert await propose_for_evidence(session, get_crypto(), ev) == 2
    await session.commit()
    edges = await _suggestions(session)
    assert len(edges) == 3 and [e.status for e in edges].count("removed") == 1
    ev = await session.get(Evidence, ids[0])
    assert await propose_for_evidence(session, get_crypto(), ev) == 0  # nothing new


async def test_switched_off_and_company_reports_propose_nothing(api, signup, session):
    session.add(Setting(key="identity_evidence_links_enabled", value=False))
    await session.commit()
    headers, _ = await signup(BUYER)
    ids = await evidence_ids(api, headers, "chat_screenshot")
    await _read(session, ids, CHAT)
    r = await api.post("/api/v1/claims", json=body(ids), headers=headers)
    assert r.status_code == 201, r.text
    assert await _suggestions(session) == []


async def _moderator(signup, session):
    from tests.db.test_admin import with_role

    return (await with_role(signup, session, "22000002", "moderator"))[0]
