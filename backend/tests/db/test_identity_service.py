import pytest
from sqlalchemy import func, select

from app.core.crypto import get_crypto
from app.core.errors import AppError
from app.models.identity import Cluster, ClusterAction, Identifier, Profile
from app.services.identity.normalize import NormalizationError
from app.services.identity.service import IdentityService


@pytest.fixture
def svc(session):
    return IdentityService(session, get_crypto())


async def ids_in_cluster(svc, ident):
    view = await svc.cluster_view(await svc.cluster_id_of(ident.id))
    return {m.id for m in view.members}


async def test_same_phone_any_format_is_one_identifier(svc):
    a, created_a = await svc.add("phone", "22 123 456")
    b, created_b = await svc.add("phone", "+216 22123456")
    assert a.id == b.id
    assert (created_a, created_b) == (True, False)


async def test_value_is_encrypted_not_stored_clear(svc, session):
    ident, _ = await svc.add("phone", "22123456")
    await session.commit()
    raw = await session.scalar(select(Identifier.value_encrypted).where(Identifier.id == ident.id))
    assert b"22123456" not in raw
    assert svc.reveal(ident) == "+21622123456"
    assert ident.display_hint == "+216 •••••456"


async def test_new_identifier_gets_its_own_cluster(svc):
    a, _ = await svc.add("phone", "22123456")
    b, _ = await svc.add("phone", "98765432")
    assert await svc.cluster_id_of(a.id) != await svc.cluster_id_of(b.id)


async def test_active_edge_merges_and_logs(svc, session):
    phone, _ = await svc.add("phone", "22123456")
    page, _ = await svc.add("profile", "https://www.facebook.com/myshop.tn")
    await svc.add_edge(phone.id, page.id, "same_claim")
    assert await svc.cluster_id_of(phone.id) == await svc.cluster_id_of(page.id)
    assert await session.scalar(select(func.count()).where(ClusterAction.action == "merge")) == 1


async def test_suggested_edge_does_not_merge(svc):
    a, _ = await svc.add("name", "Ahmed Ben Ali")
    b, _ = await svc.add("name", "Ahmed Benali")
    edge = await svc.add_edge(a.id, b.id, "name_similarity")
    assert edge.status == "suggested"
    assert await svc.cluster_id_of(a.id) != await svc.cluster_id_of(b.id)


async def test_shared_photo_does_not_merge(svc):
    a, _ = await svc.add("profile", "instagram.com/shop_one")
    b, _ = await svc.add("profile", "instagram.com/shop_two")
    edge = await svc.add_edge(a.id, b.id, "phash_match")
    assert edge.status == "suggested"
    assert await svc.cluster_id_of(a.id) != await svc.cluster_id_of(b.id)


async def test_transitive_merge_of_two_clusters(svc, session):
    a, _ = await svc.add("phone", "22111111")
    b, _ = await svc.add("phone", "22222222")
    c, _ = await svc.add("phone", "22333333")
    d, _ = await svc.add("phone", "22444444")
    await svc.add_edge(a.id, b.id, "same_claim")
    await svc.add_edge(c.id, d.id, "same_claim")
    await svc.add_edge(b.id, c.id, "parcel_label")
    assert await ids_in_cluster(svc, a) == {a.id, b.id, c.id, d.id}
    active = await session.scalar(select(func.count()).where(Cluster.status == "active"))
    assert active == 1
    # Old cluster ids still resolve to the surviving cluster.
    merged = await session.scalars(select(Cluster.id).where(Cluster.status == "merged"))
    for cid in merged:
        assert (await svc.cluster_view(cid)).id == await svc.cluster_id_of(a.id)


async def test_removing_bridge_edge_splits(svc, session):
    a, _ = await svc.add("phone", "22111111")
    b, _ = await svc.add("phone", "22222222")
    c, _ = await svc.add("phone", "22333333")
    await svc.add_edge(a.id, b.id, "same_claim")
    bridge = await svc.add_edge(b.id, c.id, "same_claim")
    clusters = await svc.remove_edge(bridge.id, reason="different owners")
    assert len(clusters) == 2
    assert await ids_in_cluster(svc, a) == {a.id, b.id}
    assert await ids_in_cluster(svc, c) == {c.id}
    assert await session.scalar(select(func.count()).where(ClusterAction.action == "split")) == 1


async def test_removing_edge_in_cycle_keeps_cluster(svc):
    a, _ = await svc.add("phone", "22111111")
    b, _ = await svc.add("phone", "22222222")
    c, _ = await svc.add("phone", "22333333")
    await svc.add_edge(a.id, b.id, "same_claim")
    await svc.add_edge(b.id, c.id, "same_claim")
    ac = await svc.add_edge(a.id, c.id, "same_claim")
    assert len(await svc.remove_edge(ac.id, reason="duplicate")) == 1
    assert await ids_in_cluster(svc, a) == {a.id, b.id, c.id}


async def test_edge_is_idempotent(svc):
    a, _ = await svc.add("phone", "22111111")
    b, _ = await svc.add("phone", "22222222")
    e1 = await svc.add_edge(a.id, b.id, "same_claim")
    e2 = await svc.add_edge(b.id, a.id, "same_claim")
    assert e1.id == e2.id


async def test_self_link_rejected(svc):
    a, _ = await svc.add("phone", "22111111")
    with pytest.raises(AppError):
        await svc.add_edge(a.id, a.id, "same_claim")


async def test_d17_handle_links_to_phone(svc):
    wallet, _ = await svc.add("payment_handle", "22123456", provider="d17")
    phone = await svc.find("phone", "+21622123456")
    assert phone is not None
    assert await svc.cluster_id_of(wallet.id) == await svc.cluster_id_of(phone.id)


async def test_whatsapp_link_becomes_phone(svc):
    ident, _ = await svc.add("profile", "https://wa.me/21622123456")
    assert ident.type_code == "phone"
    assert (await svc.find("phone", "22123456")).id == ident.id


async def test_profile_row_created_with_internal_id(svc, session):
    ident, _ = await svc.add("profile", "https://www.facebook.com/profile.php?id=100012345678")
    same, created = await svc.add("profile", "facebook.com/people/Shop/100012345678/")
    assert same.id == ident.id and not created
    profile = await session.scalar(select(Profile).where(Profile.identifier_id == ident.id))
    assert profile.platform_internal_id == "100012345678"


async def test_dormant_type_rejected(svc):
    with pytest.raises(NormalizationError):
        await svc.add("rib", "12345678901234567890")


async def test_find_unknown_returns_none(svc):
    assert await svc.find("phone", "22999999") is None


# ---------- audit fixes ----------


async def _cluster_jobs(session):
    from app.models.system import OutboxJob

    return list(
        await session.scalars(select(OutboxJob).where(OutboxJob.job_type == "cluster.changed"))
    )


async def test_merge_enqueues_cluster_changed(svc, session):
    a, _ = await svc.add("phone", "22111111")
    b, _ = await svc.add("phone", "22222222")
    ca, cb = await svc.cluster_id_of(a.id), await svc.cluster_id_of(b.id)
    await svc.add_edge(a.id, b.id, "same_claim")
    keep = await svc.cluster_id_of(a.id)
    (job,) = await _cluster_jobs(session)
    drop = cb if keep == ca else ca
    assert job.payload == {"cluster_ids": [str(keep)], "dropped": [str(drop)]}


async def test_split_enqueues_cluster_changed_for_both_parts(svc, session):
    a, _ = await svc.add("phone", "22111111")
    b, _ = await svc.add("phone", "22222222")
    edge = await svc.add_edge(a.id, b.id, "same_claim")
    clusters = await svc.remove_edge(edge.id, reason="different people")
    jobs = await _cluster_jobs(session)
    assert len(jobs) == 2  # merge, then split
    split = next(j for j in jobs if j.payload["dropped"] == [])
    assert sorted(split.payload["cluster_ids"]) == sorted(str(c) for c in clusters)


async def test_split_tie_keeps_id_with_oldest_identifier(svc):
    a, _ = await svc.add("phone", "22111111")
    b, _ = await svc.add("phone", "22222222")
    edge = await svc.add_edge(a.id, b.id, "same_claim")
    merged = await svc.cluster_id_of(a.id)
    await svc.remove_edge(edge.id, reason="different people")
    assert await svc.cluster_id_of(min(a.id, b.id)) == merged


async def test_automatic_source_never_recreates_a_removed_link(svc, session):
    a, _ = await svc.add("phone", "22111111")
    b, _ = await svc.add("phone", "22222222")
    edge = await svc.add_edge(a.id, b.id, "same_account")
    await svc.remove_edge(edge.id, reason="moderator: different people")
    again = await svc.add_edge(a.id, b.id, "same_account")  # e.g. next snapshot
    assert again.id == edge.id and again.status == "removed"
    assert await svc.cluster_id_of(a.id) != await svc.cluster_id_of(b.id)


async def test_explicit_decision_recreates_a_removed_link(svc):
    a, _ = await svc.add("phone", "22111111")
    b, _ = await svc.add("phone", "22222222")
    edge = await svc.add_edge(a.id, b.id, "same_claim")
    await svc.remove_edge(edge.id, reason="undo")
    again = await svc.add_edge(a.id, b.id, "same_claim", respect_removed=False)
    assert again.id != edge.id and again.status == "active"
    assert await svc.cluster_id_of(a.id) == await svc.cluster_id_of(b.id)


async def test_facebook_p_links_are_different_identifiers(svc):
    a, _ = await svc.add("profile", "https://www.facebook.com/p/Shop-A-100083012345678/")
    b, _ = await svc.add("profile", "https://www.facebook.com/p/Shop-B-100099999999999/")
    assert a.id != b.id


async def test_long_display_is_truncated_not_a_db_error(svc):
    code = "A" * 200
    ident, _ = await svc.add("profile", f"https://www.facebook.com/share/{code}/")
    assert len(ident.display_hint) == 128 and ident.display_hint.endswith("…")
    assert (await svc.find("profile", f"facebook.com/share/{code}")).id == ident.id
