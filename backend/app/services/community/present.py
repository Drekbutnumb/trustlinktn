"""Builds the community API models (app/api/v1/community_schemas.py) from ORM rows, in
batch: one query per kind of data for a whole page (authors, badges, stores, media,
viewer reactions), never one per row.

Also the shared cursor pagination helpers (keyset, stable under inserts):
    rows, next_cursor = await paginate(session, stmt, order, cursor=cursor, limit=limit,
                                       key=lambda p: [p.hot_score, p.id])
with `order = [(Post.hot_score, True), (Post.id, True)]` (column, descending). The last
column must be unique (the id).

Privacy: authors are display names + badges or stores; never phone numbers, never a
store's owner (a display name with a phone number or a label word shows as the
pseudonym). Hidden/removed content is shown in full only to its author and active
staff (a suspended moderator reads like any member).
"""

import base64
import binascii
import json
import uuid
from collections import defaultdict
from collections.abc import Callable, Iterable, Sequence
from datetime import UTC, date, datetime
from decimal import Decimal, InvalidOperation
from functools import lru_cache
from typing import Any

from sqlalchemy import Select, and_, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.sql.elements import ColumnElement

from app.api.v1.community_schemas import (
    AnimateurOut,
    AuthorOut,
    CommentCountsOut,
    CommentOut,
    CommentReactionsOut,
    CommentViewerOut,
    CommunityOut,
    CommunityRefOut,
    CommunityViewerOut,
    MediaBoxOut,
    MediaCheckOut,
    MediaFactsOut,
    MediaOut,
    MemberMentionOut,
    MentionOut,
    MyCommentOut,
    PhotoMatchOut,
    PostAiFactsOut,
    PostCardOut,
    PostCountsOut,
    PostOut,
    PostReactionsOut,
    PostRefOut,
    PostViewerOut,
    PriceFactOut,
    SharedDisputeOut,
    SharedProductOut,
    StoreRefOut,
)
from app.api.v1.public_disputes import DisputeCardOut
from app.core.config import get_settings
from app.core.crypto import get_crypto
from app.core.errors import ValidationFailedError
from app.models.commerce import CarrierRepresentative, Order, StoreRating
from app.models.community import (
    Comment,
    Community,
    CommunityAnimateur,
    CommunityFollow,
    Media,
    Post,
    Reaction,
)
from app.models.identity import Profile
from app.models.ownership import OwnershipPeriod
from app.models.users import User
from app.services.community.filters import (
    ACCUSATION_BLOCKED,
    PHONE_BLOCKED,
    TextCheck,
    find_label_words,
    find_phone_numbers,
)
from app.services.community.follows import PostFollowService
from app.services.community.media import CHECK_KEY, check_state
from app.services.community.purchases import verified_buyers
from app.services.community.shared_disputes import Sides, sides_of
from app.services.native_store import verification_kinds
from app.services.permissions import is_staff
from app.services.public_disputes import PublicDisputes
from app.services.settings import get_setting

MAX_CARD_MEDIA = 4

# ---------- cursor pagination ----------

SortOrder = Sequence[tuple[Any, bool]]  # (column, descending)


def _enc(value: Any) -> Any:
    if isinstance(value, datetime):
        return {"d": value.isoformat()}
    if isinstance(value, uuid.UUID):
        return {"u": str(value)}
    if isinstance(value, Decimal):
        return {"n": str(value)}
    if value is None or isinstance(value, bool | int | float | str):
        return value
    raise TypeError(f"can't put {type(value).__name__} in a cursor")


def _dec(value: Any) -> Any:
    if isinstance(value, dict):
        if "d" in value:
            return datetime.fromisoformat(value["d"])
        if "u" in value:
            return uuid.UUID(value["u"])
        if "n" in value:
            return Decimal(value["n"])
        raise ValueError("unknown cursor value")
    return value


def encode_cursor(values: Sequence[Any]) -> str:
    """Opaque cursor from the sort values of the last item of a page."""
    raw = json.dumps([_enc(v) for v in values], separators=(",", ":")).encode()
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def decode_cursor(cursor: str | None, size: int) -> list[Any] | None:
    """The sort values back (None without a cursor). A tampered cursor is a 422."""
    if not cursor:
        return None
    try:
        raw = base64.urlsafe_b64decode(cursor + "=" * (-len(cursor) % 4))
        values = [_dec(v) for v in json.loads(raw)]
    except (ValueError, TypeError, binascii.Error, InvalidOperation) as exc:
        raise ValidationFailedError("invalid cursor", code="invalid_cursor") from exc
    if len(values) != size:
        raise ValidationFailedError("invalid cursor", code="invalid_cursor")
    return values


def keyset_after(order: SortOrder, values: Sequence[Any]) -> ColumnElement[bool]:
    """Rows strictly after `values` in `order` (mixed directions allowed):
    (a > x) OR (a = x AND b > y) OR ... with < for descending columns."""
    clauses = []
    for i, (col, desc) in enumerate(order):
        same = [c == v for (c, _), v in zip(order[:i], values[:i], strict=True)]
        step = col < values[i] if desc else col > values[i]
        clauses.append(and_(*same, step))
    return or_(*clauses)


def order_clauses(order: SortOrder) -> list[Any]:
    return [col.desc() if desc else col.asc() for col, desc in order]


async def paginate(
    session: AsyncSession,
    stmt: Select,
    order: SortOrder,
    *,
    cursor: str | None,
    limit: int,
    key: Callable[[Any], Sequence[Any]],
    scalars: bool = True,
) -> tuple[list[Any], str | None]:
    """One page of `stmt` sorted by `order`, after `cursor`. key(row) -> the row's sort
    values (same order as `order`). scalars=False for multi-column selects (rows)."""
    after = decode_cursor(cursor, len(order))
    if after is not None:
        stmt = stmt.where(keyset_after(order, after))
    stmt = stmt.order_by(*order_clauses(order)).limit(limit + 1)
    result = await (session.scalars(stmt) if scalars else session.execute(stmt))
    rows = list(result.all())
    if len(rows) <= limit:
        return rows, None
    rows = rows[:limit]
    return rows, encode_cursor(key(rows[-1]))


# ---------- small pure helpers ----------


def body_preview(text: str, max_chars: int) -> str:
    flat = " ".join(text.split())
    if len(flat) <= max_chars:
        return flat
    cut = flat[:max_chars].rsplit(" ", 1)[0] or flat[:max_chars]
    return cut.rstrip(" .,;:") + "…"


def active_staff(user: User | None) -> bool:
    """Staff view of community content (hidden/removed bodies, removal reasons): an
    active moderator or admin only; a suspended one reads like any member."""
    return user is not None and is_staff(user) and user.status == "active"


# A phone number has 8 digits or more: a display name may hold a few ("Amira 2024"),
# never enough to spell one, even glued to letters or split up ("amira22123456").
NAME_MAX_DIGITS = 7


def check_display_name(name: str, label_words: Sequence[str]) -> TextCheck:
    """Display names follow the community text rules, stricter: a name shows next to
    everything its owner writes, so a label word is always refused (whatever
    community_label_words_action says), and so is a name with enough digits to hold a
    phone number (posts let digits glued to letters through, for handles and codes)."""
    phones = find_phone_numbers(name)
    if phones or sum(ch.isdigit() for ch in name) > NAME_MAX_DIGITS:
        return TextCheck(
            blocked_code=PHONE_BLOCKED,
            message="A display name can't contain a phone number.",
            spans=phones,
            suggest="remove_phone",
        )
    found = find_label_words(name, list(label_words))
    if found:
        return TextCheck(
            blocked_code=ACCUSATION_BLOCKED,
            message=f'A display name can\'t contain labels like "{found[0][0]}".',
            label_words=list(dict.fromkeys(w for w, _, _ in found)),
            spans=[(s, e) for _, s, e in found],
        )
    return TextCheck()


def member_name(user: User | None, label_words: Sequence[str] = ()) -> str:
    """Nickname (the public name from the sign-up form), else the older display name, or
    a stable pseudonym. Never a phone number or a label word: a name that breaks the
    display-name rules (saved before they were checked, or a word added to label_words
    since) shows as the pseudonym."""
    if user is None:
        return "Member"
    name = (user.nickname or user.display_name or "").strip()
    if name and not check_display_name(name, label_words).blocked:
        return name
    return f"Member {user.id.hex[-5:].upper()}"


def store_name(profile: Profile) -> str:
    return f"@{profile.current_handle}" if profile.current_handle else profile.url


def post_counts(post: Post) -> PostCountsOut:
    return PostCountsOut(
        comments=post.comment_count,
        upvotes=post.upvote_count,
        helpful=post.helpful_count,
        saves=post.save_count,
        shares=post.share_count,
        views=post.view_count,
    )


def comment_counts(comment: Comment) -> CommentCountsOut:
    return CommentCountsOut(
        replies=comment.reply_count,
        upvotes=comment.upvote_count,
        helpful=comment.helpful_count,
    )


# Marker added by Presenter.viewer_reactions next to the reaction kinds: the viewer
# already reported this content (not a reaction kind; reaction codes have no "_").
REPORTED = "_reported"


def _post_viewer(kinds: set[str], is_author: bool, following: bool = False) -> PostViewerOut:
    return PostViewerOut(
        upvoted="upvote" in kinds,
        helpful="helpful" in kinds,
        saved="save" in kinds,
        shared="share" in kinds,
        is_author=is_author,
        reported=REPORTED in kinds,
        following=following,
    )


def _comment_viewer(kinds: set[str], is_author: bool) -> CommentViewerOut:
    return CommentViewerOut(
        upvoted="upvote" in kinds,
        helpful="helpful" in kinds,
        is_author=is_author,
        reported=REPORTED in kinds,
    )


def dispute_side(
    comment: Comment, sides: Sides | None, post_author: uuid.UUID | None
) -> str | None:
    """Under a post that shares a dispute: "store" for the reported store's own reply (written as
    the store; a company: its official representatives'), "reporter" for the post's author when
    they posted as the buyer. Never anyone else: a comment never marks a person as the buyer."""
    if sides is None:
        return None
    if comment.store_profile_id is not None:
        return "store" if comment.store_profile_id == sides.store_profile_id else None
    if comment.author_user_id in sides.company_user_ids:
        return "store"
    if sides.poster_role == "reporter" and comment.author_user_id == post_author:
        return "reporter"
    return None


def _ai_facts(post: Post) -> PostAiFactsOut | None:
    """Only the public facts (price comparison). Moderation flags stay with staff."""
    price = (post.ai_facts or {}).get("price")
    if not isinstance(price, dict):
        return None
    fields = PriceFactOut.model_fields
    try:
        return PostAiFactsOut(price=PriceFactOut(**{k: v for k, v in price.items() if k in fields}))
    except ValueError:
        return None


def _photo_match(raw: Any) -> PhotoMatchOut | None:
    if not isinstance(raw, dict) or not raw.get("url") or not raw.get("platform"):
        return None
    first_seen = raw.get("first_seen")
    try:
        seen = date.fromisoformat(first_seen) if first_seen else None
    except ValueError:
        seen = None
    return PhotoMatchOut(
        platform=raw["platform"],
        handle=raw.get("handle"),
        url=raw["url"],
        first_seen=seen,
        match=raw.get("match"),
    )


def media_facts(facts: dict[str, Any] | None) -> MediaFactsOut | None:
    if not facts:
        return None
    out = MediaFactsOut(
        registered_original_of=_photo_match(facts.get("registered_original_of")),
        seen_earlier_on=_photo_match(facts.get("seen_earlier_on")),
    )
    if out.registered_original_of is None and out.seen_earlier_on is None:
        return None
    return out


@lru_cache
def _default_s3_public():
    from app.storage import create_s3_client  # boto3 client, created once

    return create_s3_client(public=True)


# ---------- presenter ----------


class Presenter:
    """Turns rows into API models for one viewer (None = signed out). The caller decides
    WHICH rows the viewer may see; the presenter decides HOW MUCH of each it shows."""

    def __init__(
        self,
        session: AsyncSession,
        viewer: User | None,
        *,
        s3_public=None,
        bucket: str | None = None,
    ):
        self.s = session
        self.viewer = viewer
        self.s3_public = s3_public or _default_s3_public()
        self.bucket = bucket or get_settings().s3_bucket_evidence
        self._conf: dict[str, int] | None = None
        self._label_words: list[str] | None = None

    @property
    def viewer_id(self) -> uuid.UUID | None:
        return self.viewer.id if self.viewer else None

    @property
    def viewer_is_staff(self) -> bool:
        return active_staff(self.viewer)

    def sees_content(self, row: Post | Comment) -> bool:
        """Full content: visible, or the viewer wrote it, or the viewer is staff."""
        return (
            row.status == "visible"
            or self.viewer_is_staff
            or (self.viewer_id is not None and row.author_user_id == self.viewer_id)
        )

    async def _settings(self) -> dict[str, int]:
        if self._conf is None:
            self._conf = {
                "ttl": int(await get_setting(self.s, "community_media_url_ttl_seconds")),
                "preview": int(await get_setting(self.s, "community_body_preview_chars")),
            }
        return self._conf

    async def label_words(self) -> list[str]:
        """Setting label_words, once per presenter (member names are checked with it)."""
        if self._label_words is None:
            self._label_words = [str(w) for w in await get_setting(self.s, "label_words")]
        return self._label_words

    # ---------- media ----------

    def _url(self, key: str | None, ttl: int) -> str | None:
        if not key:
            return None
        return self.s3_public.generate_presigned_url(
            "get_object", Params={"Bucket": self.bucket, "Key": key}, ExpiresIn=ttl
        )

    async def media(self, rows: Iterable[Media]) -> list[MediaOut]:
        """Pictures and files the viewer just sent (upload, complete, mask): with the result of
        the automatic check (`check`), which no public list shows."""
        ttl = (await self._settings())["ttl"]
        blocks = [str(k) for k in await get_setting(self.s, "community_media_check_blocks")]
        return [self._media_out(m, ttl, blocks) for m in rows]

    async def media_public(self, rows: Iterable[Media]) -> list[MediaOut]:
        """Pictures in public content (a product's comment): the link and the photo facts, never the
        sender's own check."""
        ttl = (await self._settings())["ttl"]
        return [self._media_out(m, ttl) for m in rows]

    def _media_out(self, m: Media, ttl: int, check_blocks: Sequence[str] | None = None) -> MediaOut:
        ready = m.status == "ready"
        return MediaOut(
            id=m.id,
            status=m.status,
            mime=m.mime,
            url=self._url(m.storage_key, ttl) if ready else None,
            thumb_url=self._url(m.thumb_key, ttl) if ready else None,
            width=m.width,
            height=m.height,
            facts=media_facts(m.facts),
            check=self._check_out(m, check_blocks) if check_blocks is not None and ready else None,
        )

    @staticmethod
    def _check_out(m: Media, blocks: Sequence[str]) -> MediaCheckOut:
        if not m.mime.startswith("image/"):
            return MediaCheckOut(state="not_checked")  # a file: no reader for it here
        check = (m.facts or {}).get(CHECK_KEY) or {}
        masked = set(check.get("masked") or [])

        def boxes(kind: str, key: str) -> list[MediaBoxOut]:
            if kind in masked:  # covered since: nothing left to show
                return []
            return [MediaBoxOut(x=x, y=y, w=w, h=h) for x, y, w, h in check.get(key) or []]

        return MediaCheckOut(
            state=check_state(check, blocks),  # type: ignore[arg-type]
            phones=boxes("phone", "phones"),
            faces=boxes("face", "faces"),
        )

    async def _media_by(
        self, *, post_ids: Sequence[uuid.UUID] = (), comment_ids: Sequence[uuid.UUID] = ()
    ) -> dict[uuid.UUID, list[Media]]:
        out: dict[uuid.UUID, list[Media]] = defaultdict(list)
        if post_ids:
            for m in await self.s.scalars(
                select(Media)
                .where(Media.post_id.in_(post_ids), Media.status == "ready")
                .order_by(Media.position, Media.created_at)
            ):
                out[m.post_id].append(m)
        if comment_ids:
            for m in await self.s.scalars(
                select(Media)
                .where(Media.comment_id.in_(comment_ids), Media.status == "ready")
                .order_by(Media.position, Media.created_at)
            ):
                out[m.comment_id].append(m)
        return out

    # ---------- authors, stores ----------

    async def verified_profiles(self, profile_ids: Iterable[uuid.UUID]) -> dict[uuid.UUID, str]:
        """Verified stores among these: profile id -> how ("social" | "native")."""
        return await verification_kinds(self.s, profile_ids)

    async def _user_badges(self, user_ids: set[uuid.UUID]) -> dict[uuid.UUID, list[str]]:
        if not user_ids:
            return {}
        now = datetime.now(UTC)
        sellers = set(
            await self.s.scalars(
                select(OwnershipPeriod.user_id).where(
                    OwnershipPeriod.user_id.in_(user_ids),
                    OwnershipPeriod.ended_at.is_(None),
                    OwnershipPeriod.valid_until > now,
                )
            )
        )
        buyers = set(
            await self.s.scalars(
                select(Order.buyer_user_id).where(
                    Order.buyer_user_id.in_(user_ids),
                    or_(Order.buyer_received_at.is_not(None), Order.status == "delivered"),
                )
            )
        ) | set(
            await self.s.scalars(
                select(StoreRating.rater_user_id).where(
                    StoreRating.rater_user_id.in_(user_ids), StoreRating.status == "published"
                )
            )
        )
        carriers = set(
            await self.s.scalars(
                select(CarrierRepresentative.user_id).where(
                    CarrierRepresentative.user_id.in_(user_ids),
                    CarrierRepresentative.revoked_at.is_(None),
                )
            )
        )
        badges: dict[uuid.UUID, list[str]] = {}
        for uid in user_ids:
            b = []
            if uid in sellers:
                b.append("verified_seller")
            if uid in buyers:
                b.append("confirmed_buyer")
            if uid in carriers:
                b.append("official_carrier")
            badges[uid] = b
        return badges

    async def authors(
        self, rows: Sequence[Post | Comment], extra_profile_ids: Iterable[uuid.UUID] = ()
    ) -> tuple[dict[tuple, AuthorOut], dict[uuid.UUID, str], dict[uuid.UUID, Profile]]:
        """AuthorOut per (author_user_id, store_profile_id), plus the verified set and
        profiles (also for extra_profile_ids, e.g. mentions) from the same queries."""
        user_ids = {r.author_user_id for r in rows if r.store_profile_id is None}
        profile_ids = {r.store_profile_id for r in rows if r.store_profile_id is not None}
        profile_ids |= {p for p in extra_profile_ids if p is not None}
        users = (
            {u.id: u for u in await self.s.scalars(select(User).where(User.id.in_(user_ids)))}
            if user_ids
            else {}
        )
        profiles = (
            {
                p.id: p
                for p in await self.s.scalars(select(Profile).where(Profile.id.in_(profile_ids)))
            }
            if profile_ids
            else {}
        )
        verified = await self.verified_profiles(profile_ids)
        badges = await self._user_badges(user_ids)
        words = await self.label_words() if users else []
        out: dict[tuple, AuthorOut] = {}
        for r in rows:
            k = (r.author_user_id, r.store_profile_id)
            if k in out:
                continue
            if r.store_profile_id is not None and r.store_profile_id in profiles:
                p = profiles[r.store_profile_id]
                is_verified = p.id in verified
                out[k] = AuthorOut(
                    kind="store",
                    display_name=store_name(p),
                    store=StoreRefOut(
                        profile_id=p.id,
                        platform=p.platform_code,
                        handle=p.current_handle,
                        url=p.url,
                        verified=is_verified,
                        verification_kind=verified.get(p.id),
                    ),
                    badges=["verified_store"] if is_verified else [],
                )
            else:
                u = users.get(r.author_user_id)
                out[k] = AuthorOut(
                    kind="user",
                    display_name=member_name(u, words),
                    user_id=r.author_user_id,
                    badges=badges.get(r.author_user_id, []),
                )
        return out, verified, profiles

    # ---------- viewer state ----------

    async def viewer_reactions(
        self, target_type: str, ids: Iterable[uuid.UUID]
    ) -> dict[uuid.UUID, set[str]]:
        ids = list(set(ids))
        out: dict[uuid.UUID, set[str]] = defaultdict(set)
        if self.viewer is None or not ids:
            return out
        rows = await self.s.execute(
            select(Reaction.target_id, Reaction.kind).where(
                Reaction.user_id == self.viewer.id,
                Reaction.target_type == target_type,
                Reaction.target_id.in_(ids),
            )
        )
        for target_id, kind in rows:
            out[target_id].add(kind)
        from app.services.community.moderation import reported_by  # (import cycle)

        for target_id in await reported_by(self.s, self.viewer.id, target_type, ids):
            out[target_id].add(REPORTED)
        return out

    async def _following(self, community_ids: Iterable[uuid.UUID]) -> set[uuid.UUID]:
        ids = list(set(community_ids))
        if self.viewer is None or not ids:
            return set()
        return set(
            await self.s.scalars(
                select(CommunityFollow.community_id).where(
                    CommunityFollow.user_id == self.viewer.id,
                    CommunityFollow.community_id.in_(ids),
                )
            )
        )

    # ---------- communities ----------

    @staticmethod
    def community_ref(c: Community) -> CommunityRefOut:
        return CommunityRefOut(id=c.id, slug=c.slug, name=c.name, icon=c.icon)

    async def _animateurs(
        self, community_ids: Iterable[uuid.UUID]
    ) -> dict[uuid.UUID, list[tuple[uuid.UUID, str]]]:
        """Active animateurs per community: [(user id, nickname)], in the order they were named.
        One query for all the communities of a page."""
        ids = list(set(community_ids))
        out: dict[uuid.UUID, list[tuple[uuid.UUID, str]]] = defaultdict(list)
        if not ids:
            return out
        rows = await self.s.execute(
            select(CommunityAnimateur.community_id, User.id, User.nickname)
            .join(User, User.id == CommunityAnimateur.user_id)
            .where(
                CommunityAnimateur.community_id.in_(ids),
                CommunityAnimateur.removed_at.is_(None),
                User.status == "active",
                User.nickname.is_not(None),
            )
            .order_by(CommunityAnimateur.created_at, CommunityAnimateur.id)
        )
        for community_id, user_id, nickname in rows:
            out[community_id].append((user_id, nickname))
        return out

    async def communities(self, rows: Sequence[Community]) -> list[CommunityOut]:
        following = await self._following(c.id for c in rows)
        animateurs = await self._animateurs(c.id for c in rows)
        return [
            CommunityOut(
                id=c.id,
                slug=c.slug,
                name=c.name,
                description=c.description,
                category=c.category,
                icon=c.icon,
                member_count=c.member_count,
                post_count=c.post_count,
                archived=c.archived_at is not None,
                product_category_code=c.product_category_code,
                created_at=c.created_at,
                viewer=CommunityViewerOut(
                    following=c.id in following,
                    is_animateur=self.viewer_id is not None
                    and any(uid == self.viewer_id for uid, _ in animateurs.get(c.id, [])),
                ),
                animateurs=[AnimateurOut(nickname=nick) for _, nick in animateurs.get(c.id, [])],
            )
            for c in rows
        ]

    async def community(self, row: Community) -> CommunityOut:
        return (await self.communities([row]))[0]

    async def _communities_by_id(self, ids: Iterable[uuid.UUID]) -> dict[uuid.UUID, Community]:
        ids = set(ids)
        if not ids:
            return {}
        return {
            c.id: c for c in await self.s.scalars(select(Community).where(Community.id.in_(ids)))
        }

    # ---------- posts ----------

    @staticmethod
    def _mention_id(m: Any) -> uuid.UUID | None:
        try:
            return uuid.UUID(str(m.get("profile_id"))) if m.get("profile_id") else None
        except (ValueError, AttributeError):
            return None

    @classmethod
    def _mention_profile_ids(cls, rows: Sequence[Post | Comment]) -> set[uuid.UUID]:
        return {
            pid for p in rows for m in p.mentions or [] if (pid := cls._mention_id(m)) is not None
        }

    @classmethod
    def _mentions(
        cls,
        post: Post | Comment,
        profiles: dict[uuid.UUID, Profile],
        verified: dict[uuid.UUID, str],
    ) -> list[MentionOut]:
        """Stored mentions (filters.resolve_mentions) with today's store data: a store
        link names its page (profile_id set only for verified stores). Member mentions of a
        reply (kind "member") are not stores: see `_member_mentions`."""
        out = []
        seen = set()
        for m in post.mentions or []:
            if not isinstance(m, dict):
                continue
            pid = cls._mention_id(m)
            p = profiles.get(pid) if pid else None
            url = p.url if p else m.get("url")
            platform = p.platform_code if p else m.get("platform")
            if not url or not platform or url in seen:
                continue
            seen.add(url)
            out.append(
                MentionOut(
                    profile_id=pid if p else None,
                    platform=platform,
                    handle=p.current_handle if p else m.get("handle"),
                    url=url,
                    verified=p is not None and p.id in verified,
                    verification_kind=verified.get(p.id) if p is not None else None,
                )
            )
        return out

    async def _member_names(self, rows: Sequence[Comment]) -> dict[uuid.UUID, User]:
        """The active members the replies name (kind "member" mentions), by id: their nickname
        today. One query for all of them."""
        ids: set[uuid.UUID] = set()
        for c in rows:
            for m in c.mentions or []:
                if isinstance(m, dict) and m.get("kind") == "member":
                    try:
                        ids.add(uuid.UUID(str(m.get("user_id"))))
                    except ValueError:
                        continue
        if not ids:
            return {}
        return {
            u.id: u
            for u in await self.s.scalars(
                select(User).where(
                    User.id.in_(ids), User.status == "active", User.nickname.is_not(None)
                )
            )
        }

    @staticmethod
    def _member_mentions(row: Comment, members: dict[uuid.UUID, User]) -> list[MemberMentionOut]:
        out: list[MemberMentionOut] = []
        for m in row.mentions or []:
            if not isinstance(m, dict) or m.get("kind") != "member":
                continue
            try:
                user = members.get(uuid.UUID(str(m.get("user_id"))))
            except ValueError:
                continue
            if user is not None and user.nickname and all(x.user_id != user.id for x in out):
                out.append(MemberMentionOut(user_id=user.id, nickname=user.nickname))
        return out

    async def _followed_posts(self, post_ids: Iterable[uuid.UUID]) -> set[uuid.UUID]:
        if self.viewer is None:
            return set()
        return await PostFollowService(self.s, None).followed(self.viewer.id, post_ids)

    async def _shared_disputes(self, posts: Sequence[Post]) -> dict[uuid.UUID, SharedDisputeOut]:
        """By post id: the live public card of the dispute a post shares (the same projection
        as the disputes feed), and the poster's side. A dispute that is no longer public has no
        card (`available` false)."""
        shared = [p for p in posts if p.shared_claim_id is not None and self.sees_content(p)]
        if not shared:
            return {}
        cards = await PublicDisputes(self.s, get_crypto()).cards_of(
            [p.shared_claim_id for p in shared], self.viewer
        )
        sides = await sides_of(self.s, shared)
        out = {}
        for p in shared:
            card = cards.get(p.shared_claim_id)
            side = sides.get(p.id)
            out[p.id] = SharedDisputeOut(
                available=card is not None,
                poster_role=side.poster_role if side else None,  # type: ignore[arg-type]
                card=DisputeCardOut.model_validate(card) if card is not None else None,
            )
        return out

    async def _shared_products(self, posts: Sequence[Post]) -> dict[uuid.UUID, SharedProductOut]:
        """By post id: the live Marché card of the product a post shares (today's price and stock),
        in the shape the poster chose. A product the Marché no longer shows has no card."""
        shared = [p for p in posts if p.shared_product_id is not None and self.sees_content(p)]
        if not shared:
            return {}
        from app.models.catalogue import Product  # (import cycle)
        from app.services.catalogue.market import MarketService
        from app.services.catalogue.visibility import public_clause

        products = list(
            await self.s.scalars(
                select(Product).where(
                    Product.id.in_({p.shared_product_id for p in shared}), public_clause()
                )
            )
        )
        market = MarketService(self.s, self.viewer, s3_public=self.s3_public, bucket=self.bucket)
        cards = {c.id: c for c in await market.cards_for(products)}
        # "achat vérifié": the writer (not a store sharing its own product) has a finished order
        bought = await verified_buyers(
            self.s,
            [(p.author_user_id, p.shared_product_id) for p in shared if p.store_profile_id is None],
        )
        out = {}
        for p in shared:
            card = cards.get(p.shared_product_id)
            out[p.id] = SharedProductOut(
                available=card is not None,
                shape="mini" if p.product_card == "mini" else "big",
                card=card,
                verified_purchase=(p.author_user_id, p.shared_product_id) in bought,
            )
        return out

    async def _post_parts(self, posts: Sequence[Post], all_media: bool) -> list[dict[str, Any]]:
        conf = await self._settings()
        ids = [p.id for p in posts]
        communities = await self._communities_by_id(p.community_id for p in posts)
        authors, verified, profiles = await self.authors(
            posts, extra_profile_ids=self._mention_profile_ids(posts)
        )
        media = await self._media_by(post_ids=ids)
        reactions = await self.viewer_reactions("post", ids)
        following = await self._followed_posts(ids)
        shared = await self._shared_disputes(posts)
        products = await self._shared_products(posts)
        parts = []
        for p in posts:
            full = self.sees_content(p)
            rows = media.get(p.id, []) if full else []
            shown = rows if all_media else rows[:MAX_CARD_MEDIA]
            parts.append(
                {
                    "id": p.id,
                    "community": self.community_ref(communities[p.community_id]),
                    "kind": p.kind,
                    "title": p.title if full else "",
                    "body_preview": body_preview(p.body, conf["preview"]) if full else "",
                    "author": authors[(p.author_user_id, p.store_profile_id)],
                    "media": [self._media_out(m, conf["ttl"]) for m in shown],
                    "media_count": len(rows),
                    "price": p.price,
                    "currency": p.currency,
                    "language": p.language,
                    "mentions": self._mentions(p, profiles, verified) if full else [],
                    "counts": post_counts(p),
                    "viewer": _post_viewer(
                        reactions.get(p.id, set()),
                        p.author_user_id == self.viewer_id,
                        p.id in following,
                    ),
                    "ai_facts": _ai_facts(p),
                    "has_accepted_answer": p.accepted_comment_id is not None,
                    "shared_dispute": shared.get(p.id),
                    "shared_product": products.get(p.id),
                    "pinned": p.pinned_at is not None and p.status == "visible",
                    "created_at": p.created_at,
                    "edited_at": p.edited_at,
                    "last_activity_at": p.last_activity_at,
                    "status": p.status,
                }
            )
        return parts

    async def post_cards(self, posts: Sequence[Post]) -> list[PostCardOut]:
        """Cards for a list, in the given order."""
        if not posts:
            return []
        return [PostCardOut(**part) for part in await self._post_parts(posts, all_media=False)]

    async def post(self, post: Post) -> PostOut:
        """The full post, with its accepted answer (question posts)."""
        part = (await self._post_parts([post], all_media=True))[0]
        full = self.sees_content(post)
        accepted = None
        if post.accepted_comment_id is not None:
            comment = await self.s.get(Comment, post.accepted_comment_id)
            if comment is not None and comment.status == "visible":
                accepted = (await self.comments([comment]))[0]
        owner_or_staff = self.viewer_is_staff or post.author_user_id == self.viewer_id
        return PostOut(
            **part,
            body=post.body if full else "",
            accepted_comment_id=post.accepted_comment_id,
            accepted_comment=accepted,
            removal_reason=post.removal_reason
            if owner_or_staff and post.status != "visible"
            else None,
        )

    async def post_reactions(self, post: Post, counted: bool) -> PostReactionsOut:
        kinds = (await self.viewer_reactions("post", [post.id])).get(post.id, set())
        following = post.id in await self._followed_posts([post.id])
        return PostReactionsOut(
            post_id=post.id,
            counts=post_counts(post),
            viewer=_post_viewer(kinds, post.author_user_id == self.viewer_id, following),
            counted=counted,
        )

    async def post_refs(self, post_ids: Iterable[uuid.UUID]) -> dict[uuid.UUID, PostRefOut]:
        ids = set(post_ids)
        if not ids:
            return {}
        posts = list(await self.s.scalars(select(Post).where(Post.id.in_(ids))))
        communities = await self._communities_by_id(p.community_id for p in posts)
        return {
            p.id: PostRefOut(
                id=p.id,
                title=p.title if self.sees_content(p) else "",
                kind=p.kind,
                community=self.community_ref(communities[p.community_id]),
            )
            for p in posts
        }

    # ---------- comments ----------

    async def comments(
        self,
        roots: Sequence[Comment],
        descendants: Sequence[Comment] = (),
        *,
        accepted_id: uuid.UUID | None = None,
    ) -> list[CommentOut]:
        """Comments (roots) with their replies nested from `descendants` (any depth,
        already in display order). Non-visible comments the viewer can't see become
        placeholders, kept only when they still have replies to show."""
        everything = [*roots, *descendants]
        if not everything:
            return []
        if accepted_id is not None:
            accepted_ids = {accepted_id}
        else:
            accepted_ids = set(
                await self.s.scalars(
                    select(Post.accepted_comment_id).where(
                        Post.id.in_({c.post_id for c in everything}),
                        Post.accepted_comment_id.is_not(None),
                    )
                )
            )
        conf = await self._settings()
        ids = [c.id for c in everything]
        authors, verified, profiles = await self.authors(
            everything, extra_profile_ids=self._mention_profile_ids(everything)
        )
        members = await self._member_names(everything)
        shared_posts = list(
            await self.s.scalars(
                select(Post).where(
                    Post.id.in_({c.post_id for c in everything}), Post.shared_claim_id.is_not(None)
                )
            )
        )
        sides = await sides_of(self.s, shared_posts)
        post_authors = {p.id: p.author_user_id for p in shared_posts}
        media = await self._media_by(comment_ids=ids)
        reactions = await self.viewer_reactions("comment", ids)
        children: dict[uuid.UUID, list[Comment]] = defaultdict(list)
        for c in descendants:
            children[c.parent_id].append(c)

        def build(c: Comment) -> CommentOut | None:
            kids = [out for child in children.get(c.id, []) if (out := build(child))]
            full = self.sees_content(c)
            if not full and not kids:
                return None
            shown_visible = sum(1 for k in kids if k.status == "visible")
            return CommentOut(
                id=c.id,
                post_id=c.post_id,
                parent_id=c.parent_id,
                depth=c.depth,
                author=authors[(c.author_user_id, c.store_profile_id)] if full else None,
                body=c.body if full else "",
                media=[self._media_out(m, conf["ttl"]) for m in media.get(c.id, [])]
                if full
                else [],
                counts=comment_counts(c),
                viewer=_comment_viewer(
                    reactions.get(c.id, set()), c.author_user_id == self.viewer_id
                ),
                is_accepted=c.id in accepted_ids,
                mentions=self._mentions(c, profiles, verified) if full else [],
                member_mentions=self._member_mentions(c, members) if full else [],
                dispute_side=dispute_side(c, sides.get(c.post_id), post_authors.get(c.post_id))
                if full
                else None,
                pinned=c.pinned_at is not None and c.status == "visible",
                created_at=c.created_at,
                edited_at=c.edited_at,
                status=c.status,
                replies=kids,
                more_replies=max(0, c.reply_count - shown_visible),
            )

        return [out for c in roots if (out := build(c))]

    async def comment(self, comment: Comment, descendants: Sequence[Comment] = ()) -> CommentOut:
        """One comment (with its replies when given), even if it is a placeholder."""
        built = await self.comments([comment], descendants)
        if built:
            return built[0]
        # A non-visible comment without replies: still answer (placeholder).
        return CommentOut(
            id=comment.id,
            post_id=comment.post_id,
            parent_id=comment.parent_id,
            depth=comment.depth,
            author=None,
            body="",
            media=[],
            counts=comment_counts(comment),
            viewer=CommentViewerOut(),
            is_accepted=False,
            created_at=comment.created_at,
            edited_at=comment.edited_at,
            status=comment.status,
        )

    async def my_comments(self, rows: Sequence[Comment]) -> list[MyCommentOut]:
        """Flat comments (no replies) with the post each belongs to."""
        if not rows:
            return []
        refs = await self.post_refs(c.post_id for c in rows)
        built = {c.id: c for c in await self.comments(rows)}
        return [
            MyCommentOut(**dict(built[c.id]), post=refs[c.post_id])
            for c in rows
            if c.id in built and c.post_id in refs
        ]

    async def comment_reactions(self, comment: Comment, counted: bool) -> CommentReactionsOut:
        kinds = (await self.viewer_reactions("comment", [comment.id])).get(comment.id, set())
        return CommentReactionsOut(
            comment_id=comment.id,
            counts=comment_counts(comment),
            viewer=_comment_viewer(kinds, comment.author_user_id == self.viewer_id),
            counted=counted,
        )
