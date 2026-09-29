"""Finding the same (or visually the same) image anywhere in the index.

Match kinds:
- identical: same file (sha256)
- same_photo: perceptual hash within a few bits (resized, recompressed, screenshotted)
- similar: CLIP cosine similarity above a threshold (cropped, filtered, watermarked)
Thresholds are settings (calibrate on real photos).
"""

import uuid
from dataclasses import dataclass

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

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
    session: AsyncSession, image: Image, *, public: bool = False, limit: int = 20
) -> list[Match]:
    max_bits = int(await get_setting(session, "image_phash_max_distance"))
    min_sim = float(
        await get_setting(
            session, "image_similarity_public" if public else "image_similarity_staff"
        )
    )
    found: dict[uuid.UUID, Match] = {}

    if image.phash is not None:
        rows = await session.execute(
            text(
                "SELECT id, bit_count((phash # :p)::bit(64)) AS d FROM images "
                "WHERE phash IS NOT NULL AND id <> :id "
                "AND bit_count((phash # :p)::bit(64)) <= :max ORDER BY d LIMIT :lim"
            ),
            {"p": image.phash, "id": image.id, "max": max_bits, "lim": limit},
        )
        for row in rows:
            found[row.id] = Match(None, "same_photo", row.d, None)  # type: ignore[arg-type]

    if image.embedding is not None:
        dist = Image.embedding.cosine_distance(image.embedding)
        rows = await session.execute(
            select(Image.id, (1 - dist).label("sim"))
            .where(Image.id != image.id, Image.embedding.is_not(None), dist <= 1 - min_sim)
            .order_by(dist)
            .limit(limit)
        )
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


async def cluster_profile_ids(session: AsyncSession, cluster_id: uuid.UUID) -> list[uuid.UUID]:
    return list(
        await session.scalars(
            select(Profile.id)
            .join(IdentifierLink, IdentifierLink.identifier_id == Profile.identifier_id)
            .where(IdentifierLink.cluster_id == cluster_id, IdentifierLink.removed_at.is_(None))
        )
    )


@dataclass
class PhotoFacts:
    photos_indexed: int = 0
    also_on_other_stores: int = 0
    originals_registered: int = 0


async def photo_facts(session: AsyncSession, cluster_id: uuid.UUID | None) -> PhotoFacts:
    """Public fact for a store: how many of its photos also appear on *other* stores
    (or were registered as originals by someone else). Strong matches only."""
    facts = PhotoFacts()
    if cluster_id is None:
        return facts
    own_profiles = set(await cluster_profile_ids(session, cluster_id))
    if not own_profiles:
        return facts
    photos = list(
        await session.scalars(
            select(Image).where(
                Image.profile_id.in_(own_profiles),
                Image.source == "store_photo",
                Image.status == "indexed",
            )
        )
    )
    facts.photos_indexed = len(photos)
    facts.originals_registered = len(
        list(
            await session.scalars(
                select(Image.id).where(
                    Image.profile_id.in_(own_profiles), Image.source == "original"
                )
            )
        )
    )
    for photo in photos:
        matches = await find_matches(session, photo, public=True)
        # The store's own registered original: the photo is theirs, whoever copied it.
        if any(
            m.image.source == "original" and m.image.profile_id in own_profiles for m in matches
        ):
            continue
        for m in matches:
            other = m.image
            if other.profile_id in own_profiles:
                continue
            # Counts only if someone else had it first: their registered original, or
            # the same photo seen on another store before this one. The victim of a
            # copy is never flagged.
            theirs = other.source == "original" or (
                other.source == "store_photo" and other.created_at < photo.created_at
            )
            if theirs:
                facts.also_on_other_stores += 1
                break
    return facts
