"""Community AI: background checks on new (or edited) posts, comments and store photos.

Handlers of the outbox jobs community.post_created / post_edited / comment_created /
comment_edited / media_ready (worker functions in jobs.py):
- Accusation / insult detection (task accusation_flag, medium risk: the internal model
  when it is trusted, else the external AI teacher; see router.py): an accusation or an
  insult -> an AI report in the moderators' content queue (reason "accusation", or
  "offensive" for insults). Never hidden or removed by the AI.
- Price fact on store posts: price vs the median price of similar store posts of OTHER
  stores (TF-IDF similarity, a2, cosine >= ai_price_min_similarity; prices within
  ai_price_band_factor x of the post's), only with >= ai_price_min_comparables of them and when
  it is at least ai_price_fact_min_pct below -> posts.ai_facts.price (public fact, shown
  on the post: "60 % below similar posts").
- Stolen-photo flag: a store-post photo registered as another store's original, or seen
  earlier on another store (media.facts, computed by the community module) -> AI report
  (reason "scam_ad") with the fact.
ai_facts["flags"] is for moderators only (the public presenter shows only ai_facts.price).
Every output is logged in ai_predictions. Facts about content, never about people.
An AI report's note is a code + its values (AiNote) written as one English line (the stored
note, content_reports.note); ai_note_parts() reads the line back for the moderator page, which
words it in fr / ar / en.
"""

import re
import statistics
import uuid
from dataclasses import dataclass, field
from decimal import Decimal
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models.ai import AiPrediction
from app.models.community import Comment, Media, Post
from app.services.settings import get_setting

PRICE_MODEL = "price_fact@v1"
PHOTO_MODEL = "photo_flag@v1"
# seen_earlier_on_staff: a match on a store that isn't public (staff flag only, never on the post)
PHOTO_FACT_KEYS = ("registered_original_of", "seen_earlier_on", "seen_earlier_on_staff")
REASON_BY_LABEL = {"accusation": "accusation", "insult": "offensive"}
# What the teacher is told the text is (prompt classify_text).
TEXT_CONTEXT = {
    "post": "a post in a community of online shoppers in Tunisia",
    "comment": "a comment under a post in a community of online shoppers in Tunisia",
}


def _log(
    session: AsyncSession,
    task: str,
    model: str,
    target_type: str,
    target_id: uuid.UUID,
    output: dict[str, Any],
    confidence: float | None = None,
) -> None:
    session.add(
        AiPrediction(
            task=task,
            source="rules",
            model=model,
            target_type=target_type,
            target_id=target_id,
            output=output,
            confidence=confidence,
        )
    )


def _without(flags: list[dict], codes: set[str]) -> list[dict]:
    return [f for f in flags if f.get("code") not in codes]


# ---------- the notes of AI reports ----------

NOTE_WORDS_SHOWN = 5
# The photo facts and how the note line says them.
_PHOTO_NOTES = {
    "photo_registered_elsewhere": "registered as another store's original",
    "photo_seen_earlier": "seen earlier on another store",
}
# Codes of AI_NOTE: reads_as (label: accusation | insult; confidence: the internal model's,
# null = the external AI's answer; words: what drove it, at most NOTE_WORDS_SHOWN) |
# photo_registered_elsewhere / photo_seen_earlier (count: photos; where: the store page as
# "<platform> <handle>", null when unknown).
AI_NOTE_CODES = ("reads_as", *_PHOTO_NOTES)
_READS_AS = re.compile(
    r"AI: reads as (?P<label>\w+) \((?:(?P<confidence>\d+(?:\.\d+)?)|external AI)\)"
    r"(?:; words: (?P<words>.+))?",
    re.DOTALL,
)
_PHOTOS = re.compile(
    r"AI: (?P<count>\d+) photo\(s\) (?P<what>"
    + "|".join(re.escape(w) for w in _PHOTO_NOTES.values())
    + r")(?: \((?P<where>.+)\))?",
    re.DOTALL,
)


@dataclass(frozen=True)
class AiNote:
    """What an AI report says, as a code + its values (AI_NOTE_CODES)."""

    code: str
    params: dict = field(default_factory=dict)

    @property
    def text(self) -> str:
        """The note as stored: one English line (read back by ai_note_parts)."""
        p = self.params
        if self.code == "reads_as":
            conf = p.get("confidence")
            shown = "external AI" if conf is None else f"{float(conf):.2f}"
            words = ", ".join(p.get("words") or [])
            return f"AI: reads as {p['label']} ({shown})" + (f"; words: {words}" if words else "")
        where = p.get("where")
        return f"AI: {p['count']} photo(s) {_PHOTO_NOTES[self.code]}" + (
            f" ({where})" if where else ""
        )


def reads_as_note(label: str, confidence: float | None, words: list[str]) -> AiNote:
    shown = [str(w) for w in words if str(w).strip()][:NOTE_WORDS_SHOWN]
    rounded = None if confidence is None else round(float(confidence), 2)
    return AiNote("reads_as", {"label": label, "confidence": rounded, "words": shown})


def photo_note(matches: list[dict]) -> AiNote:
    first = matches[0]
    where = " ".join(str(x) for x in (first.get("platform"), first.get("handle")) if x)
    code = (
        "photo_registered_elsewhere"
        if first.get("fact") == "registered_original_of"
        else "photo_seen_earlier"
    )
    return AiNote(code, {"count": len(matches), "where": where or None})


def ai_note_parts(note: str | None) -> AiNote | None:
    """The code + values of an AI report's note (None: not a line the AI writes, e.g. typed by
    hand)."""
    text = (note or "").strip()
    if m := _READS_AS.fullmatch(text):
        conf = m.group("confidence")
        words = [w.strip() for w in (m.group("words") or "").split(",") if w.strip()]
        return AiNote(
            "reads_as",
            {
                "label": m.group("label"),
                "confidence": float(conf) if conf is not None else None,
                "words": words,
            },
        )
    if m := _PHOTOS.fullmatch(text):
        code = next(c for c, w in _PHOTO_NOTES.items() if w == m.group("what"))
        return AiNote(code, {"count": int(m.group("count")), "where": m.group("where")})
    return None


# ---------- accusation / insult ----------


async def _accusation_flag(
    session: AsyncSession, target_type: str, target_id: uuid.UUID, text: str
) -> dict | None:
    """Flag + AI report when the text accuses or insults someone.

    Task accusation_flag, medium risk (router.py): the local model answers alone only
    when it is confident and has agreed with the teacher often enough lately; otherwise
    the teacher (prompt classify_text) answers and its answer is used (the local one is
    logged for comparison; the teacher's becomes a silver training label). No teacher
    available: the local model at setting ai_accusation_flag_threshold."""
    from app.services.ai import internal, router, teacher
    from app.services.community.moderation import report_from_ai

    target = {"target_type": target_type, "target_id": target_id}
    routed = await router.run_task(
        session,
        "accusation_flag",
        local=lambda: internal.detect_accusation(session, text, **target),
        teacher=teacher.asker(
            session,
            internal.ACCUSATION,
            text,
            context=TEXT_CONTEXT.get(target_type, "a text written on the website"),
            **target,
        ),
        model=internal.ACCUSATION,
        text=text,
        **target,
    )
    answer, label = routed.answer, routed.label
    if answer is None or label not in REASON_BY_LABEL:
        return None
    if isinstance(answer, internal.Prediction):
        threshold = float(await get_setting(session, "ai_accusation_flag_threshold"))
        if answer.confidence < threshold:
            return None
        words, conf = answer.explanation[:8], answer.confidence
    else:  # the teacher's answer
        words, conf = list((answer.data or {}).get("words") or [])[:8], None
    reason = REASON_BY_LABEL[label]
    note = reads_as_note(label, conf, words)
    await report_from_ai(session, target_type, target_id, reason, note.text)
    return {
        "code": label,
        "confidence": answer.confidence,  # null: the external AI's answer
        "explanation": words,
        "model": answer.model,
        "source": routed.source,  # internal | external
        "report_reason": reason,
    }


# ---------- store-post price ----------


async def price_fact(session: AsyncSession, post: Post) -> dict | None:
    """Median price of similar store posts from other stores (same currency)."""
    from app.services.ai import internal

    if post.kind != "store_post" or post.price is None or post.price <= 0:
        return None
    # Public fact: a stricter similarity than the generic ai_similar_min_score (a phone
    # case must not be compared with the phone itself).
    min_similarity = float(await get_setting(session, "ai_price_min_similarity"))
    similar = await internal.similar(
        session,
        "posts",
        f"{post.title}\n{post.body}",
        limit=int(await get_setting(session, "ai_price_similar_limit")),
        exclude_id=post.id,
        post_kind="store_post",
        min_score=min_similarity,
    )
    ids = [s.id for s in similar if s.score >= min_similarity]
    if not ids:
        return None
    # The rows themselves (not the search metadata): visible posts, current prices.
    rows = await session.execute(
        select(Post.price).where(
            Post.id.in_(ids),
            Post.status == "visible",
            Post.kind == "store_post",
            Post.price.is_not(None),
            Post.price > 0,
            Post.currency == post.currency,
            Post.store_profile_id.is_distinct_from(post.store_profile_id),
        )
    )
    # Sanity band: a price far off the post's is another product (or a typo), not a
    # comparable.
    band = Decimal(str(await get_setting(session, "ai_price_band_factor")))
    own = Decimal(post.price)
    prices = [Decimal(p) for (p,) in rows if own / band <= Decimal(p) <= own * band]
    if len(prices) < int(await get_setting(session, "ai_price_min_comparables")):
        return None
    median = Decimal(statistics.median(prices))
    below = round((median - Decimal(post.price)) / median * 100) if median > 0 else 0
    fact = {
        "below_similar_pct": max(below, 0),
        "similar_count": len(prices),
        "median_price": str(median.quantize(Decimal("0.001"))),
        "currency": post.currency,
    }
    _log(session, "community_price", PRICE_MODEL, "post", post.id, fact)
    if below < int(await get_setting(session, "ai_price_fact_min_pct")):
        return None  # not remarkable: nothing shown
    return fact


# ---------- stolen photos ----------


def _photo_matches(media: list[Media]) -> list[dict]:
    out = []
    for m in media:
        for key in PHOTO_FACT_KEYS:
            match = (m.facts or {}).get(key)
            if isinstance(match, dict):
                out.append({"media_id": str(m.id), "fact": key, **match})
    return out


async def _photo_flag(session: AsyncSession, post: Post, media: list[Media]) -> dict | None:
    from app.services.community.moderation import report_from_ai

    matches = _photo_matches(media)
    if not matches:
        return None
    await report_from_ai(session, "post", post.id, "scam_ad", photo_note(matches).text)
    flag = {"code": "photo_seen_elsewhere", "matches": matches, "model": PHOTO_MODEL}
    _log(session, "community_photo", PHOTO_MODEL, "post", post.id, flag, 1.0)
    return flag


# ---------- handlers ----------


async def analyze_post(session: AsyncSession, post_id: uuid.UUID) -> str:
    """-> disabled | ignored | done. The caller commits."""
    if not get_settings().ai_enabled:
        return "disabled"
    post = await session.get(Post, post_id, with_for_update=True)
    if post is None or post.status == "removed":
        return "ignored"
    facts = dict(post.ai_facts or {})
    flags = _without(list(facts.get("flags") or []), {*REASON_BY_LABEL, "photo_seen_elsewhere"})
    if flag := await _accusation_flag(session, "post", post.id, f"{post.title}\n{post.body}"):
        flags.append(flag)
    media = list(await session.scalars(select(Media).where(Media.post_id == post.id)))
    if flag := await _photo_flag(session, post, media):
        flags.append(flag)
    price = await price_fact(session, post)
    if price:
        facts["price"] = price
    else:
        facts.pop("price", None)
    if flags:
        facts["flags"] = flags
    else:
        facts.pop("flags", None)
    post.ai_facts = facts or None
    await session.flush()
    return "done"


async def analyze_comment(session: AsyncSession, comment_id: uuid.UUID) -> str:
    if not get_settings().ai_enabled:
        return "disabled"
    comment = await session.get(Comment, comment_id, with_for_update=True)
    if comment is None or comment.status == "removed":
        return "ignored"
    facts = dict(comment.ai_facts or {})
    flags = _without(list(facts.get("flags") or []), set(REASON_BY_LABEL))
    if flag := await _accusation_flag(session, "comment", comment.id, comment.body):
        flags.append(flag)
    if flags:
        facts["flags"] = flags
    else:
        facts.pop("flags", None)
    comment.ai_facts = facts or None
    await session.flush()
    return "done"


async def analyze_media(session: AsyncSession, media_id: uuid.UUID) -> str:
    """A store-post photo is indexed: flag the post when the photo belongs elsewhere."""
    if not get_settings().ai_enabled:
        return "disabled"
    media = await session.get(Media, media_id)
    if media is None or media.post_id is None or not _photo_matches([media]):
        return "ignored"
    post = await session.get(Post, media.post_id, with_for_update=True)
    if post is None or post.status == "removed":
        return "ignored"
    all_media = list(await session.scalars(select(Media).where(Media.post_id == post.id)))
    facts = dict(post.ai_facts or {})
    known = next(
        (f for f in facts.get("flags") or [] if f.get("code") == "photo_seen_elsewhere"), None
    )
    if known and {m["media_id"] for m in _photo_matches(all_media)} <= {
        m.get("media_id") for m in known.get("matches", [])
    }:
        return "done"  # already flagged (post_created ran first)
    flag = await _photo_flag(session, post, all_media)
    flags = _without(list(facts.get("flags") or []), {"photo_seen_elsewhere"})
    if flag:
        flags.append(flag)
    facts["flags"] = flags
    post.ai_facts = facts
    await session.flush()
    return "done"
