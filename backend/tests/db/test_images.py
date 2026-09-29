import uuid

import pytest
from sqlalchemy import func, select, update

from app.core.crypto import get_crypto
from app.models.identity import IdentifierEdge, Profile
from app.models.images import Image
from app.models.system import OutboxJob
from app.models.users import User
from app.services.browser import PageFetch
from app.services.evidence_processing import process_evidence
from app.services.identity.service import IdentityService
from app.services.image_index import ImageIndexService
from app.services.image_match import photo_facts
from app.services.store_check import StoreCheckService
from app.storage import create_s3_client
from tests.db.test_claims import DIFFERENT_PRODUCT, claim_body, evidence_ids, upload
from tests.images import checker, circles, text_banner

OWNER, COPIER, BUYER, MOD = "98765432", "55123456", "22111111", "22000002"
COPY_STORE = "https://www.instagram.com/copy.store.tn/"


@pytest.fixture
def s3():
    return create_s3_client()


async def uploaded(api, session, s3, bucket, headers, data, kind="item_photo"):
    r = await upload(api, headers, kind=kind, data=data)
    assert r.status_code == 200, r.text
    ev_id = uuid.UUID(r.json()["id"])
    assert await process_evidence(session, s3, bucket, ev_id) == "done"
    await session.commit()
    return ev_id


async def staff(signup, session):
    _, user_id = await signup(MOD)
    await session.execute(update(User).where(User.id == user_id).values(role_code="moderator"))
    await session.commit()
    headers, _ = await signup(MOD)
    return headers


def store_fetcher(photo_urls: list[str]):
    async def fetch(url: str) -> PageFetch:
        return PageFetch(
            result="ok",
            url=url,
            final_url=url,
            status=200,
            title="Store",
            description="bio",
            text="x" * 300,
            html=b"<html></html>",
            screenshot=b"\x89PNG",
            image_urls=photo_urls,
        )

    return fetch


def downloader(files: dict[str, bytes]):
    async def download(url: str) -> bytes:
        return files[url]

    return download


async def snapshot_and_index(session, s3, bucket, store_url, files: dict[str, bytes]):
    """Snapshot a store page (fake browser) and index its photos (fake downloads)."""
    ident, _ = await IdentityService(session, get_crypto()).add("profile", store_url)
    profile = await session.scalar(select(Profile).where(Profile.identifier_id == ident.id))
    checker_svc = StoreCheckService(session, s3, bucket, get_crypto(), store_fetcher(list(files)))
    await checker_svc.snapshot_profile(profile)
    indexer = ImageIndexService(session, s3, bucket, get_crypto(), downloader(files))
    pending = list(
        await session.scalars(
            select(Image).where(Image.profile_id == profile.id, Image.status == "pending")
        )
    )
    results = [await indexer.index(i.id) for i in pending]
    await session.commit()
    return profile, results


# ---------- index ----------


async def test_evidence_is_indexed_with_both_fingerprints(api, signup, session, s3, test_bucket):
    buyer, _ = await signup(BUYER)
    ev_id = await uploaded(api, session, s3, test_bucket, buyer, circles())
    image = await session.scalar(select(Image).where(Image.evidence_id == ev_id))
    assert image.source == "evidence" and image.status == "indexed"
    assert image.phash is not None and len(image.embedding) == 512


async def test_moderator_finds_cropped_copy_not_unrelated(api, signup, session, s3, test_bucket):
    a, _ = await signup(BUYER)
    b, _ = await signup(COPIER)
    original = await uploaded(api, session, s3, test_bucket, a, circles())
    cropped = await uploaded(api, session, s3, test_bucket, b, circles(crop=True))
    await uploaded(api, session, s3, test_bucket, b, checker())
    same_file = await uploaded(api, session, s3, test_bucket, b, circles())
    mod = await staff(signup, session)

    body = (await api.get(f"/api/v1/moderation/evidence/{original}/similar", headers=mod)).json()
    found = {m["evidence_id"]: m for m in body["matches"]}
    assert found[str(same_file)]["kind"] == "identical"
    assert found[str(cropped)]["kind"] == "similar" and found[str(cropped)]["similarity"] > 0.95
    assert len(found) == 2  # the checkerboard is not a match
    assert body["web_search"] is None  # evidence is private: no web search links


# ---------- store photos ----------


async def test_store_photos_indexed_from_snapshot(session, s3, test_bucket):
    files = {
        "https://cdn.example/p1.jpg": circles(),
        "https://cdn.example/p2.jpg": checker(),
        "https://cdn.example/p1-small.jpg": circles(),
    }  # same file, other URL
    profile, results = await snapshot_and_index(session, s3, test_bucket, COPY_STORE, files)
    assert sorted(results) == ["duplicate", "indexed", "indexed"]
    photos = list(await session.scalars(select(Image).where(Image.profile_id == profile.id)))
    assert len(photos) == 2 and all(p.storage_key.startswith("store-photos/") for p in photos)
    thumb = s3.get_object(Bucket=test_bucket, Key=photos[0].storage_key)["Body"].read()
    assert thumb[:3] == b"\xff\xd8\xff"


async def test_claim_against_store_schedules_snapshot(api, signup, session):
    buyer, _ = await signup(BUYER)
    ids = await evidence_ids(api, buyer, *DIFFERENT_PRODUCT)
    body = claim_body(ids, target={"type": "profile", "value": COPY_STORE})
    assert (await api.post("/api/v1/claims", json=body, headers=buyer)).status_code == 201
    job = await session.scalar(select(OutboxJob).where(OutboxJob.job_type == "profile.snapshot"))
    assert job is not None


# ---------- original photo registry ----------


async def register(api, headers, ev_id):
    return await api.post(
        "/api/v1/stores/originals", json={"evidence_id": str(ev_id)}, headers=headers
    )


async def test_registry_rules(api, signup, session, s3, test_bucket, verified_stores):
    owner, owner_id = await signup(OWNER)
    ev = await uploaded(api, session, s3, test_bucket, owner, circles(), kind="original_photo")
    assert (await register(api, owner, ev)).json()["error"]["code"] == "store_required"

    await verified_stores.add(owner_id)
    wrong = await uploaded(api, session, s3, test_bucket, owner, checker())
    assert (await register(api, owner, wrong)).json()["error"]["code"] == "evidence_invalid"
    r = await register(api, owner, ev)
    assert r.status_code == 201 and r.json()["seen_on_other_stores"] == 0
    assert len((await api.get("/api/v1/stores/originals", headers=owner)).json()) == 1

    # Another store can't register the same photo (even cropped) as its own.
    other, other_id = await signup(COPIER)
    await verified_stores.add(other_id)
    copy = await uploaded(
        api, session, s3, test_bucket, other, circles(crop=True), kind="original_photo"
    )
    r = await register(api, other, copy)
    assert r.status_code == 409 and r.json()["error"]["code"] == "photo_already_registered"


async def test_copy_on_another_store_alerts_owner_and_shows_publicly(
    api, signup, session, s3, test_bucket, verified_stores
):
    owner, owner_id = await signup(OWNER)
    honest = await verified_stores.add(owner_id)
    ev = await uploaded(api, session, s3, test_bucket, owner, circles(), kind="original_photo")
    assert (await register(api, owner, ev)).status_code == 201

    files = {
        "https://cdn.example/stolen.jpg": circles(crop=True),
        "https://cdn.example/own.jpg": text_banner(),
    }
    copier, _ = await snapshot_and_index(session, s3, test_bucket, COPY_STORE, files)

    [note] = (await api.get("/api/v1/me/notifications", headers=owner)).json()
    assert note["kind"] == "photo_used_elsewhere"
    assert note["payload"]["store"]["handle"] == "copy.store.tn"
    r = await api.post(f"/api/v1/me/notifications/{note['id']}/read", headers=owner)
    assert r.status_code == 204

    # Public facts: never a label, just what was seen.
    photos = (await api.post("/api/v1/lookup/store", json={"url": COPY_STORE})).json()["photos"]
    assert (
        photos["photos_indexed"],
        photos["also_on_other_stores"],
        photos["originals_registered"],
    ) == (2, 1, 0)
    body = (await api.post("/api/v1/lookup/store", json={"url": honest.url})).json()
    assert body["photos"]["originals_registered"] == 1

    # Side-by-side example: our copies of both photos, never evidence.
    cluster = await IdentityService(session, get_crypto()).cluster_id_of(copier.identifier_id)
    [example] = (await photo_facts(session, cluster)).examples
    assert example["match"] in ("same_photo", "similar")
    assert example["other_store"]["url"] == honest.url
    assert "/store-photos/" in example["photo_url"]
    assert "/originals/" in example["other_photo_url"]
    assert example["other_first_seen"]

    # The two stores are linked only as a suggestion (stock photos are shared).
    edge = await session.scalar(
        select(IdentifierEdge).where(IdentifierEdge.reason_code == "phash_match")
    )
    assert edge.status == "suggested"


async def test_registering_photo_already_seen_elsewhere(
    api, signup, session, s3, test_bucket, verified_stores
):
    await snapshot_and_index(
        session, s3, test_bucket, COPY_STORE, {"https://cdn.example/x.jpg": circles()}
    )
    owner, owner_id = await signup(OWNER)
    await verified_stores.add(owner_id)
    ev = await uploaded(api, session, s3, test_bucket, owner, circles(), kind="original_photo")
    r = await register(api, owner, ev)
    assert r.json()["seen_on_other_stores"] == 1
    # The registrant is told where it already appears.
    [note] = (await api.get("/api/v1/me/notifications", headers=owner)).json()
    assert note["payload"]["store"]["handle"] == "copy.store.tn"
    # But registering later doesn't turn the store that showed it first into a copier.
    body = (await api.post("/api/v1/lookup/store", json={"url": COPY_STORE})).json()
    assert body["photos"]["also_on_other_stores"] == 0


# ---------- moderator web search ----------


async def test_store_photo_web_search_links(api, signup, session, s3, test_bucket):
    await snapshot_and_index(
        session, s3, test_bucket, COPY_STORE, {"https://cdn.example/p 1.jpg": circles()}
    )
    image = await session.scalar(select(Image).where(Image.source == "store_photo"))
    mod = await staff(signup, session)
    body = (await api.get(f"/api/v1/moderation/images/{image.id}/similar", headers=mod)).json()
    links = body["web_search"]
    assert links["google_lens"].startswith("https://lens.google.com/uploadbyurl?url=https%3A%2F%2F")
    assert "p%201.jpg" in links["tineye"]
    r = await api.post(f"/api/v1/moderation/images/{image.id}/web-search", headers=mod)
    assert r.json()["error"]["code"] == "not_configured"  # no SerpApi key in tests
    assert await session.scalar(select(func.count()).select_from(Image)) == 1


async def test_victim_of_copying_is_never_flagged(
    api, signup, session, s3, test_bucket, verified_stores
):
    owner, owner_id = await signup(OWNER)
    honest = await verified_stores.add(owner_id)
    ev = await uploaded(api, session, s3, test_bucket, owner, circles(), kind="original_photo")
    assert (await register(api, owner, ev)).status_code == 201
    # The honest store's own page shows its photo; a copier posts a cropped copy.
    await snapshot_and_index(
        session, s3, test_bucket, honest.url, {"https://cdn.example/mine.jpg": circles()}
    )
    await snapshot_and_index(
        session, s3, test_bucket, COPY_STORE, {"https://cdn.example/copy.jpg": circles(crop=True)}
    )

    honest_facts = (await api.post("/api/v1/lookup/store", json={"url": honest.url})).json()
    copier_facts = (await api.post("/api/v1/lookup/store", json={"url": COPY_STORE})).json()
    assert honest_facts["photos"]["also_on_other_stores"] == 0
    assert copier_facts["photos"]["also_on_other_stores"] == 1


async def test_crawl_order_flags_neither_store(session, s3, test_bucket, api):
    """Without a registered original nobody knows who had the photo first (reported
    stores are crawled first): the public fact stays at 0 for both."""
    first = "https://www.instagram.com/first.store.tn/"
    await snapshot_and_index(
        session, s3, test_bucket, first, {"https://cdn.example/a.jpg": checker()}
    )
    await snapshot_and_index(
        session, s3, test_bucket, COPY_STORE, {"https://cdn.example/b.jpg": checker()}
    )
    for url in (first, COPY_STORE):
        photos = (await api.post("/api/v1/lookup/store", json={"url": url})).json()["photos"]
        assert photos["also_on_other_stores"] == 0
