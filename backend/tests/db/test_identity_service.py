import pytest
from sqlalchemy import func, select, update

from app.core.crypto import get_crypto
from app.core.errors import AppError
from app.models.identity import Cluster, ClusterAction, Identifier, IdentifierType, Profile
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


async def test_d17_handle_links_to_phone_when_active(svc, session):
    # payment_handle is dormant by default; the linking logic must still work if reactivated.
    await session.execute(
        update(IdentifierType).where(IdentifierType.code == "payment_handle").values(active=True)
    )
    wallet, _ = await svc.add("payment_handle", "22123456", provider="d17")
    phone = await svc.find("phone", "+21622123456")
    assert phone is not None
    assert await svc.cluster_id_of(wallet.id) == await svc.cluster_id_of(phone.id)
    await session.rollback()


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


async def test_dormant_types_rejected(svc):
    with pytest.raises(NormalizationError):
        await svc.add("rib", "12345678901234567890")
    with pytest.raises(NormalizationError):
        await svc.add("payment_handle", "22123456", provider="d17")


async def test_find_unknown_returns_none(svc):
    assert await svc.find("phone", "22999999") is None
