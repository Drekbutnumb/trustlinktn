"""Finding the same (or visually the same) image anywhere in the index.

Match kinds:
- identical: same file (sha256)
- same_photo: perceptual hash within a few bits (resized, recompressed, screenshotted)
- similar: CLIP cosine similarity above a threshold (cropped, filtered, watermarked)
Thresholds are settings (calibrate on real photos).
"""

import uuid
from dataclasses import dataclass, field
from functools import lru_cache

from sqlalchemy import func, select, text, true
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.core.config import get_settings
from app.models.identity import IdentifierLink, Profile
from app.models.images import Image
from app.services.settings import get_setting


@dataclass
class Match:
    image: Image
    kind: str  # identical | same_photo | similar
    distance: int | None  # phash bits
    similarity: float | None  # CLIP cosine


async def find_matches(
    session: AsyncSession,
    image: Image,
    *,
    public: bool = False,
    limit: int = 20,
    sources: tuple[str, ...] | None = None,
) -> list[Match]:
    """sources: only match images of these sources (e.g. ("original",))."""
    max_bits = int(await get_setting(session, "image_phash_max_distance"))
    min_sim = float(
        await get_setting(
            session, "image_similarity_public" if public else "image_similarity_staff"
        )
    )
    found: dict[uuid.UUID, Match] = {}
    all_sources = sources is None
    source_list = list(sources or ())

    if image.phash is not None:
        rows = await session.execute(
            text(
                "SELECT id, bit_count((phash # :p)::bit(64)) AS d FROM images "
                "WHERE phash IS NOT NULL AND id <> :id "
                "AND (:all_sources OR source = ANY(:sources)) "
                "AND bit_count((phash # :p)::bit(64)) <= :max ORDER BY d LIMIT :lim"
            ),
            {
                "p": image.phash,
                "id": image.id,
                "max": max_bits,
                "lim": limit,
                "all_sources": all_sources,
                "sources": source_list,
            },
        )
        for row in rows:
            found[row.id] = Match(None, "same_photo", row.d, None)  # type: ignore[arg-type]

    if image.embedding is not None:
        dist = Image.embedding.cosine_distance(image.embedding)
        stmt = select(Image.id, (1 - dist).label("sim")).where(
            Image.id != image.id, Image.embedding.is_not(None), dist <= 1 - min_sim
        )
        if not all_sources:
            stmt = stmt.where(Image.source.in_(source_list))
        rows = await session.execute(stmt.order_by(dist).limit(limit))
        for row in rows:
            if row.id in found:
                found[row.id].similarity = round(float(row.sim), 4)
            else:
                found[row.id] = Match(None, "similar", None, round(float(row.sim), 4))  # type: ignore[arg-type]

    if not found:
        return []
    images = {i.id: i for i in await session.scalars(select(Image).where(Image.id.in_(found)))}
    out = []
    for image_id, m in found.items():
        m.image = images[image_id]
        if image.sha256 and m.image.sha256 == image.sha256:
            m.kind = "identical"
        out.append(m)
    order = {"identical": 0, "same_photo": 1, "similar": 2}
    out.sort(key=lambda m: (order[m.kind], m.distance or 0, -(m.similarity or 0)))
    return out[:limit]


async def find_matches_many(
    session: AsyncSession,
    images: list[Image],
    *,
    public: bool = False,
    limit: int = 20,
    sources: tuple[str, ...] | None = None,
) -> dict[uuid.UUID, list[Match]]:
    """`find_matches` for many images at once, by image id: the same matches in the same order for
    each one, with three queries (the perceptual hash, the CLIP vectors, the matched images) instead
    of three per image."""
    out: dict[uuid.UUID, list[Match]] = {image.id: [] for image in images}
    if not images:
        return out
    max_bits = int(await get_setting(session, "image_phash_max_distance"))
    min_sim = float(
        await get_setting(
            session, "image_similarity_public" if public else "image_similarity_staff"
        )
    )
    all_sources = sources is None
    source_list = list(sources or ())
    found: dict[uuid.UUID, dict[uuid.UUID, Match]] = {image.id: {} for image in images}

    hashed = [image.id for image in images if image.phash is not None]
    if hashed:
        rows = await session.execute(
            text(
                "SELECT p.id AS photo_id, m.id, m.d FROM images p CROSS JOIN LATERAL ("
                "SELECT o.id, bit_count((o.phash # p.phash)::bit(64)) AS d FROM images o "
                "WHERE o.phash IS NOT NULL AND o.id <> p.id "
                "AND (:all_sources OR o.source = ANY(:sources)) "
                "AND bit_count((o.phash # p.phash)::bit(64)) <= :max ORDER BY d LIMIT :lim"
                ") m WHERE p.id = ANY(:ids)"
            ),
            {
                "ids": hashed,
                "max": max_bits,
                "lim": limit,
                "all_sources": all_sources,
                "sources": source_list,
            },
        )
        for row in rows:
            found[row.photo_id][row.id] = Match(None, "same_photo", row.d, None)  # type: ignore[arg-type]

    embedded = [image for image in images if image.embedding is not None]
    if embedded:
        photo = aliased(Image)
        dist = Image.embedding.cosine_distance(photo.embedding)
        near = (
            select(Image.id, (1 - dist).label("sim"))
            .where(Image.id != photo.id, Image.embedding.is_not(None), dist <= 1 - min_sim)
            .order_by(dist)
            .limit(limit)
        )
        if not all_sources:
            near = near.where(Image.source.in_(source_list))
        near = near.lateral("m")
        rows = await session.execute(
            select(photo.id.label("photo_id"), near.c.id, near.c.sim)
            .select_from(photo)
            .join(near, true())
            .where(photo.id.in_([image.id for image in embedded]))
        )
        for row in rows:
            seen = found[row.photo_id]
            if row.id in seen:
                seen[row.id].similarity = round(float(row.sim), 4)
            else:
                seen[row.id] = Match(None, "similar", None, round(float(row.sim), 4))  # type: ignore[arg-type]

    wanted = {image_id for seen in found.values() for image_id in seen}
    if not wanted:
        return out
    loaded = {i.id: i for i in await session.scalars(select(Image).where(Image.id.in_(wanted)))}
    order = {"identical": 0, "same_photo": 1, "similar": 2}
    for image in images:
        matches = []
        for image_id, m in found[image.id].items():
            m.image = loaded[image_id]
            if image.sha256 and m.image.sha256 == image.sha256:
                m.kind = "identical"
            matches.append(m)
        matches.sort(key=lambda m: (order[m.kind], m.distance or 0, -(m.similarity or 0)))
        out[image.id] = matches[:limit]
    return out


async def cluster_profile_ids(session: AsyncSession, cluster_id: uuid.UUID) -> list[uuid.UUID]:
    return list(
        await session.scalars(
            select(Profile.id)
            .join(IdentifierLink, IdentifierLink.identifier_id == Profile.identifier_id)
            .where(IdentifierLink.cluster_id == cluster_id, IdentifierLink.removed_at.is_(None))
        )
    )


MAX_EXAMPLES = 4
EXAMPLE_URL_TTL = 3600  # seconds; the public page links our stored copies


@dataclass
class PhotoFacts:
    photos_indexed: int = 0
    # Of those, how many another store had registered as its original before we saw
    # them here.
    also_on_other_stores: int = 0
    originals_registered: int = 0
    # Up to MAX_EXAMPLES side by side: {"match", "photo_url", "other_photo_url",
    # "other_store": {"platform", "handle", "url"}, "other_first_seen"}. Store photos
    # and registered originals only, never evidence.
    examples: list[dict] = field(default_factory=list)


@lru_cache
def _public_s3():
    from app.storage import create_s3_client  # boto3 client, created once

    return create_s3_client(public=True)


async def photo_facts(
    session: AsyncSession, cluster_id: uuid.UUID | None, *, s3_public=None, bucket=None
) -> PhotoFacts:
    """Public fact for a store: how many of its photos another store had registered as
    its original before we saw them here. Registration is the only proof of who had a
    photo first: crawl order isn't (reported stores get crawled first), so two
    unregistered stores sharing a photo count for neither (moderators still see the
    match). The victim of a copy is never flagged. Strong matches only."""
    if cluster_id is None:
        return PhotoFacts()
    return await profiles_photo_facts(
        session,
        await cluster_profile_ids(session, cluster_id),
        s3_public=s3_public,
        bucket=bucket,
    )


async def profiles_photo_facts(
    session: AsyncSession, profile_ids: list[uuid.UUID], *, s3_public=None, bucket=None
) -> PhotoFacts:
    facts = PhotoFacts()
    own_profiles = set(profile_ids)
    if not own_profiles:
        return facts
    photos = list(
        await session.scalars(
            select(Image)
            .where(
                Image.profile_id.in_(own_profiles),
                Image.source == "store_photo",
                Image.status == "indexed",
            )
            .order_by(Image.created_at)
        )
    )
    facts.photos_indexed = len(photos)
    facts.originals_registered = (
        await session.scalar(
            select(func.count()).where(
                Image.profile_id.in_(own_profiles), Image.source == "original"
            )
        )
        or 0
    )
    s3 = s3_public or _public_s3()
    bucket = bucket or get_settings().s3_bucket_evidence

    def url(key: str | None) -> str | None:
        if not key:
            return None
        return s3.generate_presigned_url(
            "get_object", Params={"Bucket": bucket, "Key": key}, ExpiresIn=EXAMPLE_URL_TTL
        )

    all_matches = await find_matches_many(session, photos, public=True, sources=("original",))
    for photo in photos:
        matches = all_matches[photo.id]
        # The store's own registered original: the photo is theirs, whoever copied it.
        if any(m.image.profile_id in own_profiles for m in matches):
            continue
        earlier = [
            m
            for m in matches
            if m.image.profile_id is not None and m.image.created_at <= photo.created_at
        ]
        if not earlier:
            continue
        facts.also_on_other_stores += 1
        if len(facts.examples) < MAX_EXAMPLES:
            other = earlier[0].image  # best match first
            store = await session.get(Profile, other.profile_id)
            facts.examples.append(
                {
                    "match": earlier[0].kind,
                    "photo_url": url(photo.storage_key),
                    "other_photo_url": url(other.storage_key),
                    "other_store": {
                        "platform": store.platform_code,
                        "handle": store.current_handle,
                        "url": store.url,
                    }
                    if store
                    else None,
                    "other_first_seen": other.created_at.date().isoformat(),
                }
            )
    return facts
