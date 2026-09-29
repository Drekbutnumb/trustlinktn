"""EvidenceOut.viewable follows the view rule (services/redaction.py EvidenceViewer): the
uploader; the claim's other party once a moderator approved it (files of visible
entries); staff who aren't a party. Nobody else. Checked against the view link itself."""

from tests.db.test_moderation import file, processed, staff
from tests.db.test_threads import reply

BUYER, SELLER, MOD, STRANGER = "22111111", "98765432", "22000002", "55123456"


async def thread_files(api, headers, claim_id) -> dict[str, bool]:
    """{evidence id: viewable} of every file the viewer's thread shows."""
    r = await api.get(f"/api/v1/claims/{claim_id}", headers=headers)
    assert r.status_code == 200, r.text
    return {ev["id"]: ev["viewable"] for e in r.json()["entries"] for ev in e["evidence"]}


async def case_files(api, mod, claim_id) -> dict[str, bool]:
    r = await api.get(f"/api/v1/moderation/claims/{claim_id}", headers=mod)
    assert r.status_code == 200, r.text
    return {ev["id"]: ev["viewable"] for e in r.json()["entries"] for ev in e["evidence"]}


async def view_status(api, headers, ev_id) -> int:
    return (await api.get(f"/api/v1/evidence/{ev_id}/view", headers=headers)).status_code


async def assert_matches_view_link(api, headers, flags: dict[str, bool]):
    assert flags
    for ev_id, viewable in flags.items():
        assert (await view_status(api, headers, ev_id) == 200) is viewable, ev_id


async def test_viewable_follows_the_view_rule(api, signup, session):
    buyer, _ = await signup(BUYER)
    seller, _ = await signup(SELLER)
    stranger, _ = await signup(STRANGER)
    mod, _ = await staff(signup, session, MOD)
    claim_id = await file(api, buyer)

    # In moderation: the reporter and staff see the files; the reported side sees no
    # content yet; nobody else sees anything.
    own = await thread_files(api, buyer, claim_id)
    assert len(own) == 3 and all(own.values())
    await assert_matches_view_link(api, buyer, own)
    assert await thread_files(api, seller, claim_id) == {}
    assert await case_files(api, mod, claim_id) == own
    await assert_matches_view_link(api, mod, own)
    for ev_id in own:
        assert await view_status(api, seller, ev_id) == 404
        assert await view_status(api, stranger, ev_id) == 404
    assert (await api.get(f"/api/v1/claims/{claim_id}", headers=stranger)).status_code == 404

    # Approved, no blurred copy made: the reported side sees the originals.
    await processed(session)
    r = await api.post(
        f"/api/v1/moderation/claims/{claim_id}/approve",
        json={"target_confirmed": True},
        headers=mod,
    )
    assert r.status_code == 200, r.text
    thread = (await api.get(f"/api/v1/claims/{claim_id}", headers=seller)).json()
    shown = [ev for e in thread["entries"] for ev in e["evidence"]]
    assert len(shown) == 3
    assert all(ev["viewable"] and not ev["shared_with_other_party"] for ev in shown)
    await assert_matches_view_link(api, seller, {ev["id"]: ev["viewable"] for ev in shown})
    to_review = (await api.get("/api/v1/moderation/evidence/to-review", headers=mod)).json()
    assert to_review and all(i["evidence"]["viewable"] for i in to_review)

    # The reply's files: both parties and staff.
    r = await reply(api, seller, claim_id, "response")
    assert r.status_code in (200, 201), r.text
    entry = next(e for e in r.json()["entries"] if e["role"] == "respondent")
    [reply_ev] = [ev["id"] for ev in entry["evidence"]]
    assert entry["evidence"][0]["viewable"] is True  # the uploader
    buyer_view = await thread_files(api, buyer, claim_id)
    assert buyer_view[reply_ev] is True and len(buyer_view) == 4
    await assert_matches_view_link(api, buyer, buyer_view)

    # A hidden reply: only its uploader and staff keep access to its files.
    r = await api.post(
        f"/api/v1/moderation/entries/{entry['id']}/hide",
        json={"reason": "Insults the buyer."},
        headers=mod,
    )
    assert r.status_code == 204, r.text
    assert reply_ev not in await thread_files(api, buyer, claim_id)
    assert await view_status(api, buyer, reply_ev) == 404
    assert await view_status(api, seller, reply_ev) == 200
    staff_view = await case_files(api, mod, claim_id)
    assert len(staff_view) == 4 and all(staff_view.values())
    await assert_matches_view_link(api, mod, staff_view)
    for ev_id in staff_view:
        assert await view_status(api, stranger, ev_id) == 404


async def test_moderator_who_is_a_party_sees_as_a_party(api, signup, session):
    buyer, _ = await signup(BUYER)
    claim_id = await file(api, buyer)
    party_mod, _ = await staff(signup, session, SELLER)  # owns the reported number
    # As a party: the claim's content stays hidden until a moderator approves it.
    assert await thread_files(api, party_mod, claim_id) == {}
    own = await thread_files(api, buyer, claim_id)
    for ev_id in own:
        assert await view_status(api, party_mod, ev_id) == 404
