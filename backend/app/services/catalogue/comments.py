"""Comments and questions under a product (CAT-8).

One thread per product holds comments, questions and buyers' words; the reader filters
Tous / Questions / Acheteurs (the comments of people who ordered it and received it). Anyone with
an account writes; the product's own store answers as the store (in its colour). A reply sits
under a top-level comment (one level: a reply to a reply goes under the same comment). A reply is
always a comment; only a reader (not the store) asks a question.

Rules, the same as everywhere people write in public:
- text guard: no phone numbers, no label words ("describe what happened, or file a claim");
- a store's message that asks to be paid before delivery is flagged (`flags.pay_first`,
  `warning`), never blocked: the buyer reads it with a warning (pay_first.py);
- pictures on a comment (a buyer's own photo): up to `community_media_per_comment`, checked for
  phone numbers like any picture; no file;
- an author edits or deletes (soft: the row stays, replies stay under a placeholder); nobody else;
- "Utile" (upvote) sorts the thread: it never touches a store's level, facts or ratings; own
  comments, brand-new accounts and repeat devices are kept but do not count (as in communities);
- reports go through `POST /content-reports` (`pcomment`), and enough of them hide the comment
  until a moderator decides (moderation.py);
- `ordered` ("a commandé · reçue le 21/09"): set on the comment of a member who has a finished
  order of this product (the day of her latest one); null on everyone else's and the store's.

Notifications: a comment or question on a product tells its owner (`product.comment`), a reply
tells the author of the comment it answers (`product.reply`); payloads carry ids only.
"""

import uuid
from collections import defaultdict
from collections.abc import Sequence
from datetime import UTC, date, datetime
from typing import Literal

from redis.asyncio import Redis
from sqlalchemy import and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.market_schemas import (
    MarketCommentAuthorOut,
    MarketCommentCountsOut,
    MarketCommentFlagsOut,
    MarketCommentOut,
    MarketCommentTabsOut,
    MarketCommentViewerOut,
    MarketOrderedOut,
)
from app.core.errors import NotFoundError, ValidationFailedError
from app.models.catalogue import ProductComment
from app.models.community import Media, Reaction
from app.models.identity import Profile
from app.models.stores import StoreDetails
from app.models.users import User
from app.services.account_data.hides import not_hidden
from app.services.auth import ForbiddenError
from app.services.catalogue.card_facts import bought_by_author_sql, received_on
from app.services.catalogue.pay_first import detect_pay_first
from app.services.catalogue.visibility import get_public_product, owns_store
from app.services.claims import ConflictError
from app.services.community import filters, limits
from app.services.community.media import MediaService
from app.services.community.moderation import reported_by
from app.services.community.present import Presenter, active_staff, member_name, paginate
from app.services.community.reactions import ReactionService, device_hash_for_session
from app.services.inbox import notify_user
from app.services.settings import get_setting
from app.services.store_settings.common import takes_public_questions

KIND_COMMENT = "product.comment"  # a comment or a question on your product
KIND_REPLY = "product.reply"  # a reply to your comment

Filter = Literal["all", "questions", "buyers"]
Sort = Literal["best", "new"]
AUTHOR_DELETED = "deleted_by_author"
# Who removed a comment (`flags.removed_by`): its author (a delete, or the account's deletion) or a
# moderator. An author's delete also sets `flags.author_deleted`, kept when a moderator's removal
# takes it over: what the author deleted is never restored.
RemovedBy = Literal["author", "moderator"]
REMOVED_BY: tuple[RemovedBy, ...] = ("author", "moderator")


def shown(viewer: User | None):
    """Visible comments, the viewer's own (unless deleted), and hidden or removed ones that still
    have replies (they stay as placeholders), leaving out what an account she hides wrote (ACC-7:
    the replies under it go with it). Staff see everything."""
    if active_staff(viewer):
        return ProductComment.id.is_not(None)
    conds = [ProductComment.status == "visible", ProductComment.reply_count > 0]
    if viewer is not None:
        conds.append(
            and_(ProductComment.author_user_id == viewer.id, ProductComment.status != "removed")
        )
    return and_(or_(*conds), not_hidden(ProductComment.author_user_id, viewer))


class ProductCommentService:
    def __init__(self, session: AsyncSession, redis: Redis | None, media: MediaService):
        self.s = session
        self.redis = redis
        self.media = media

    # ---------- read ----------

    async def counts(self, product_id: uuid.UUID) -> MarketCommentTabsOut:
        """The tabs: all visible comments, the questions among them, and the buyers' words (the
        top-level comments of members who ordered it and received it)."""
        visible = and_(ProductComment.product_id == product_id, ProductComment.status == "visible")
        total = await self.s.scalar(select(func.count()).select_from(ProductComment).where(visible))
        questions = await self.s.scalar(
            select(func.count())
            .select_from(ProductComment)
            .where(visible, ProductComment.kind == "question", ProductComment.parent_id.is_(None))
        )
        buyers = await self.s.scalar(
            select(func.count())
            .select_from(ProductComment)
            .where(
                visible,
                ProductComment.parent_id.is_(None),
                ProductComment.store_profile_id.is_(None),
                bought_by_author_sql(),
            )
        )
        return MarketCommentTabsOut(all=total or 0, questions=questions or 0, buyers=buyers or 0)

    async def thread(
        self,
        product_id: uuid.UUID,
        viewer: User | None,
        *,
        filter: Filter = "all",
        sort: Sort = "best",
        cursor: str | None = None,
        limit: int | None = None,
    ) -> tuple[list[ProductComment], list[ProductComment], str | None]:
        """(top-level comments of this page, their replies, next cursor). `buyers`: the words of
        people who ordered it and received it (a finished order)."""
        await get_public_product(self.s, product_id)
        stmt = select(ProductComment).where(
            ProductComment.product_id == product_id,
            ProductComment.parent_id.is_(None),
            shown(viewer),
        )
        if filter == "questions":
            stmt = stmt.where(ProductComment.kind == "question")
        elif filter == "buyers":
            stmt = stmt.where(ProductComment.store_profile_id.is_(None), bought_by_author_sql())
        if sort == "new":
            order = [(ProductComment.created_at, True), (ProductComment.id, True)]
            key = lambda c: [c.created_at, c.id]  # noqa: E731
        else:
            order = [
                (ProductComment.upvote_count, True),
                (ProductComment.created_at, False),
                (ProductComment.id, False),
            ]
            key = lambda c: [c.upvote_count, c.created_at, c.id]  # noqa: E731
        size = limit or int(await get_setting(self.s, "market_comments_page_size"))
        roots, next_cursor = await paginate(
            self.s, stmt, order, cursor=cursor, limit=max(1, min(size, 50)), key=key
        )
        replies: list[ProductComment] = []
        if roots:
            replies = list(
                await self.s.scalars(
                    select(ProductComment)
                    .where(ProductComment.parent_id.in_([c.id for c in roots]), shown(viewer))
                    .order_by(ProductComment.created_at, ProductComment.id)
                )
            )
        return roots, replies, next_cursor

    async def get(self, comment_id: uuid.UUID, viewer: User | None = None) -> ProductComment:
        """A comment of a product the Marché shows (a placeholder comes back as it is)."""
        comment = await self.s.get(ProductComment, comment_id)
        if comment is None:
            raise NotFoundError("comment not found", code="comment_not_found")
        try:
            await get_public_product(self.s, comment.product_id)
        except NotFoundError as exc:
            raise NotFoundError("comment not found", code="comment_not_found") from exc
        return comment

    # ---------- write ----------

    async def _check_body(self, body: str) -> str:
        body = (body or "").strip()
        limit = int(await get_setting(self.s, "product_comment_max"))
        if not 1 <= len(body) <= limit:
            raise ValidationFailedError(
                f"a comment needs 1 to {limit} characters", code="invalid_body"
            )
        await filters.ensure_allowed(self.s, body=body)  # numbers and labels: 422, with the spans
        return body

    async def _pay_first(self, body: str, *, from_store: bool) -> bool:
        """Only a store's own message is flagged: it must not ask for money first."""
        if not from_store:
            return False
        phrases = [str(p) for p in await get_setting(self.s, "pay_first_phrases")]
        return detect_pay_first(body, phrases)

    async def create(
        self,
        user: User,
        product_id: uuid.UUID,
        body: str,
        *,
        kind: str = "comment",
        parent_id: uuid.UUID | None = None,
        media_ids: Sequence[uuid.UUID] = (),
    ) -> ProductComment:
        product = await get_public_product(self.s, product_id)
        parent: ProductComment | None = None
        answered: ProductComment | None = None  # the comment the writer answers (maybe a reply)
        if parent_id is not None:
            parent = answered = await self.s.get(ProductComment, parent_id, with_for_update=True)
            if parent is None or parent.product_id != product.id or parent.status != "visible":
                raise NotFoundError("comment not found", code="comment_not_found")
            if parent.parent_id is not None:  # a reply to a reply goes under the same comment
                parent = await self.s.get(ProductComment, parent.parent_id, with_for_update=True)
                if parent is None or parent.status != "visible":
                    raise NotFoundError("comment not found", code="comment_not_found")
            kind = "comment"  # an answer, whoever writes it
        from_store = await owns_store(self.s, user, product.profile_id)
        if from_store and kind == "question":
            raise ValidationFailedError(
                "a store answers or comments on its own product, it does not ask",
                code="invalid_kind",
            )
        if kind == "question" and not await takes_public_questions(self.s, product.profile_id):
            raise ForbiddenError(
                "this store turned public questions off: write to it privately",
                code="public_questions_off",
            )
        body = await self._check_body(body)
        max_media = int(await get_setting(self.s, "community_media_per_comment"))
        pictures = await self.media.attachable(user, list(media_ids), max_media)
        if self.redis is not None:
            await limits.check_posting(self.s, self.redis, user, "comment")
        pay_first = await self._pay_first(body, from_store=from_store)
        comment = ProductComment(
            product_id=product.id,
            parent_id=parent.id if parent else None,
            author_user_id=user.id,
            store_profile_id=product.profile_id if from_store else None,
            kind=kind,
            body=body,
            flags={"pay_first": True} if pay_first else {},
        )
        self.s.add(comment)
        await self.s.flush()
        await self.s.refresh(comment)
        self.media.attach(pictures, product_comment_id=comment.id)
        payload = {"product_id": str(product.id), "comment_id": str(comment.id)}
        if parent is not None and answered is not None:
            parent.reply_count += 1
            told: set[uuid.UUID] = {user.id}  # each person once, never the writer
            for target in (answered, parent):
                if target.author_user_id not in told:
                    told.add(target.author_user_id)
                    await notify_user(
                        self.s, target.author_user_id, KIND_REPLY, payload, actor_id=user.id
                    )
        elif product.owner_user_id != user.id and not from_store:
            await notify_user(
                self.s,
                product.owner_user_id,
                KIND_COMMENT,
                {**payload, "kind": kind},
                actor_id=user.id,
            )
        await self.s.flush()
        return comment

    async def edit(self, user: User, comment_id: uuid.UUID, body: str) -> ProductComment:
        comment = await self.s.get(
            ProductComment, comment_id, with_for_update=True, populate_existing=True
        )
        if comment is None or comment.author_user_id != user.id or comment.status == "removed":
            raise NotFoundError("comment not found", code="comment_not_found")
        if comment.status != "visible":
            raise ConflictError("a hidden comment can't be edited", code="comment_not_editable")
        await get_public_product(self.s, comment.product_id)
        body = await self._check_body(body)
        if body != comment.body:
            comment.body = body
            comment.edited_at = datetime.now(UTC)
            pay_first = await self._pay_first(body, from_store=comment.store_profile_id is not None)
            comment.flags = {"pay_first": True} if pay_first else {}
            await self.s.flush()
        return comment

    async def delete(self, user: User, comment_id: uuid.UUID) -> ProductComment:
        """The author deletes: the row stays (replies stay under a placeholder)."""
        comment = await self.s.get(
            ProductComment, comment_id, with_for_update=True, populate_existing=True
        )
        if comment is None or comment.author_user_id != user.id:
            raise NotFoundError("comment not found", code="comment_not_found")
        if comment.status != "removed":
            await set_comment_status(self.s, comment, "removed", by="author")
        return comment

    # ---------- "Utile" ----------

    async def upvote(
        self,
        user: User,
        comment_id: uuid.UUID,
        on: bool,
        *,
        session_id: uuid.UUID | None = None,
    ) -> tuple[ProductComment, bool]:
        """Adds or takes back the reader's "Utile" (idempotent); (the comment, the vote counts)."""
        comment = await self.s.get(
            ProductComment, comment_id, with_for_update=True, populate_existing=True
        )
        if comment is None or comment.status != "visible":
            raise NotFoundError("comment not found", code="comment_not_found")
        await self.get(comment_id)  # the product is still on the Marché
        existing = await self.s.scalar(
            select(Reaction).where(
                Reaction.user_id == user.id,
                Reaction.target_type == "pcomment",
                Reaction.target_id == comment.id,
                Reaction.kind == "upvote",
            )
        )
        if on:
            if existing is not None:
                return comment, existing.counted
            if self.redis is not None:
                await limits.check_posting(self.s, self.redis, user, "reaction")
            device = await device_hash_for_session(self.s, session_id)
            counted = await ReactionService(self.s, self.redis).counts_toward(
                user,
                "pcomment",
                comment,
                "upvote",
                device,  # type: ignore[arg-type]
            )
            self.s.add(
                Reaction(
                    user_id=user.id,
                    target_type="pcomment",
                    target_id=comment.id,
                    kind="upvote",
                    counted=counted,
                    device_key_hash=device,
                )
            )
            if counted:
                comment.upvote_count += 1
            await self.s.flush()
            return comment, counted
        if existing is None:
            return comment, False
        await self.s.delete(existing)
        if existing.counted:
            comment.upvote_count = max(0, comment.upvote_count - 1)
        await self.s.flush()
        return comment, existing.counted


async def set_comment_status(
    session: AsyncSession,
    comment: ProductComment,
    status: str,
    *,
    by: RemovedBy | None = None,
) -> bool:
    """visible | hidden | removed, keeping the parent's reply count right (it counts visible
    replies). False when nothing changed. Moderation uses it too. A removal records who did it
    (`by`, see REMOVED_BY); back to visible, that fact goes."""
    if status not in ("visible", "hidden", "removed"):
        raise ValueError(f"unknown status: {status}")
    before = comment.status
    if before == status:
        return False
    comment.status = status
    comment.removed_at = None if status == "visible" else datetime.now(UTC)
    flags = {k: v for k, v in (comment.flags or {}).items() if k != "removed_by"}
    if status == "visible":
        flags.pop("author_deleted", None)
    elif status == "removed" and by is not None:
        flags["removed_by"] = by
        if by == "author":
            flags["author_deleted"] = True
    comment.flags = flags  # a new dict: the column is replaced as a whole
    if comment.parent_id is not None and (before == "visible") != (status == "visible"):
        parent = await session.get(
            ProductComment, comment.parent_id, with_for_update=True, populate_existing=True
        )
        if parent is not None:
            parent.reply_count = max(0, parent.reply_count + (1 if status == "visible" else -1))
    await session.flush()
    return True


def removed_by(comment: ProductComment) -> RemovedBy | None:
    """Who removed a removed comment (author | moderator); None when it is not removed, or for a
    row removed before this fact was kept."""
    if comment.status != "removed":
        return None
    by = (comment.flags or {}).get("removed_by")
    return by if by in REMOVED_BY else None


def author_deleted(comment: ProductComment) -> bool:
    """Its author deleted it (even when a moderator's removal took it over since): never
    restored, that would publish what the author deleted."""
    return comment.status == "removed" and bool((comment.flags or {}).get("author_deleted"))


def take_over_removal(comment: ProductComment) -> None:
    """A moderator removes a comment its author had deleted: the removal is the moderator's from
    now on (the author is told); `author_deleted` stays."""
    comment.flags = {**(comment.flags or {}), "removed_by": "moderator"}
    comment.removed_at = datetime.now(UTC)


# ---------- presenting ----------


class MarketCommentPresenter:
    """Turns comments into API models for one reader, in batch (authors, pictures, the reader's
    "Utile" and reports: one query each for a whole page)."""

    def __init__(self, presenter: Presenter):
        self.p = presenter
        self.s = presenter.s
        self.viewer = presenter.viewer

    def _sees(self, c: ProductComment) -> bool:
        return (
            c.status == "visible"
            or self.p.viewer_is_staff
            or (
                self.viewer is not None
                and c.author_user_id == self.viewer.id
                and c.status != "removed"
            )
        )

    async def _authors(
        self, rows: Sequence[ProductComment]
    ) -> dict[tuple[uuid.UUID, uuid.UUID | None], MarketCommentAuthorOut]:
        user_ids = {c.author_user_id for c in rows if c.store_profile_id is None}
        store_ids = {c.store_profile_id for c in rows if c.store_profile_id is not None}
        users = (
            {u.id: u for u in await self.s.scalars(select(User).where(User.id.in_(user_ids)))}
            if user_ids
            else {}
        )
        stores = {}
        if store_ids:
            for profile, details in await self.s.execute(
                select(Profile, StoreDetails)
                .outerjoin(StoreDetails, StoreDetails.profile_id == Profile.id)
                .where(Profile.id.in_(store_ids))
            ):
                stores[profile.id] = (
                    (details.name if details and details.name else None)
                    or profile.current_handle
                    or profile.url,
                    details.slug if details else None,
                )
        words = await self.p.label_words() if users else []
        out = {}
        for c in rows:
            key = (c.author_user_id, c.store_profile_id)
            if key in out:
                continue
            if c.store_profile_id is not None and c.store_profile_id in stores:
                name, slug = stores[c.store_profile_id]
                out[key] = MarketCommentAuthorOut(
                    kind="store",
                    display_name=name,
                    store_profile_id=c.store_profile_id,
                    store_slug=slug,
                )
            else:
                user = users.get(c.author_user_id)
                shown_name = member_name(user, words)
                out[key] = MarketCommentAuthorOut(
                    kind="user",
                    display_name=shown_name,
                    user_id=c.author_user_id,
                    # her profile's address, only when the name shown is her nickname
                    nickname=user.nickname
                    if user is not None and user.nickname and shown_name == user.nickname
                    else None,
                )
        return out

    async def comments(
        self, roots: Sequence[ProductComment], replies: Sequence[ProductComment] = ()
    ) -> list[MarketCommentOut]:
        """The roots with their replies nested. A comment the reader can't see becomes a
        placeholder, kept only while it has replies to show."""
        everything = [*roots, *replies]
        if not everything:
            return []
        ids = [c.id for c in everything]
        authors = await self._authors(everything)
        pictures: dict[uuid.UUID, list[Media]] = defaultdict(list)
        for m in await self.s.scalars(
            select(Media)
            .where(Media.product_comment_id.in_(ids), Media.status == "ready")
            .order_by(Media.position, Media.created_at)
        ):
            pictures[m.product_comment_id].append(m)
        media_out = {cid: await self.p.media_public(rows) for cid, rows in pictures.items()}
        upvoted: set[uuid.UUID] = set()
        reported: set[uuid.UUID] = set()
        if self.viewer is not None:
            upvoted = set(
                await self.s.scalars(
                    select(Reaction.target_id).where(
                        Reaction.user_id == self.viewer.id,
                        Reaction.target_type == "pcomment",
                        Reaction.kind == "upvote",
                        Reaction.target_id.in_(ids),
                    )
                )
            )
            reported = await reported_by(self.s, self.viewer.id, "pcomment", ids)
        # "a commandé · reçue le …": members with a finished order of the product they comment on
        members: dict[uuid.UUID, set[uuid.UUID]] = defaultdict(set)
        for c in everything:
            if c.store_profile_id is None:
                members[c.product_id].add(c.author_user_id)
        ordered: dict[tuple[uuid.UUID, uuid.UUID], date | None] = {}
        for pid, uids in members.items():
            for uid, day in (await received_on(self.s, pid, list(uids))).items():
                ordered[(pid, uid)] = day
        children: dict[uuid.UUID, list[ProductComment]] = defaultdict(list)
        for c in replies:
            children[c.parent_id].append(c)  # type: ignore[index]

        def build(c: ProductComment) -> MarketCommentOut | None:
            kids = [out for child in children.get(c.id, []) if (out := build(child))]
            full = self._sees(c)
            if not full and not kids:
                return None
            pay_first = bool((c.flags or {}).get("pay_first")) and full
            return MarketCommentOut(
                id=c.id,
                product_id=c.product_id,
                parent_id=c.parent_id,
                kind=c.kind,  # type: ignore[arg-type]
                body=c.body if full else "",
                author=authors[(c.author_user_id, c.store_profile_id)] if full else None,
                media=media_out.get(c.id, []) if full else [],
                flags=MarketCommentFlagsOut(pay_first=pay_first),
                warning="pay_first" if pay_first else None,
                ordered=MarketOrderedOut(received_at=ordered[(c.product_id, c.author_user_id)])
                if full
                and c.store_profile_id is None
                and (c.product_id, c.author_user_id) in ordered
                else None,
                counts=MarketCommentCountsOut(upvotes=c.upvote_count, replies=c.reply_count),
                viewer=MarketCommentViewerOut(
                    upvoted=c.id in upvoted,
                    is_author=self.viewer is not None and c.author_user_id == self.viewer.id,
                    reported=c.id in reported,
                ),
                status=c.status,
                created_at=c.created_at,
                edited_at=c.edited_at,
                replies=kids,
            )

        return [out for c in roots if (out := build(c))]

    async def one(self, comment: ProductComment) -> MarketCommentOut:
        """One comment with its visible replies (a placeholder when the reader can't see it)."""
        replies = []
        if comment.parent_id is None:
            replies = list(
                await self.s.scalars(
                    select(ProductComment)
                    .where(ProductComment.parent_id == comment.id, shown(self.viewer))
                    .order_by(ProductComment.created_at, ProductComment.id)
                )
            )
        built = await self.comments([comment], replies)
        if built:
            return built[0]
        return MarketCommentOut(
            id=comment.id,
            product_id=comment.product_id,
            parent_id=comment.parent_id,
            kind=comment.kind,  # type: ignore[arg-type]
            body="",
            author=None,
            counts=MarketCommentCountsOut(
                upvotes=comment.upvote_count, replies=comment.reply_count
            ),
            viewer=MarketCommentViewerOut(),
            status=comment.status,
            created_at=comment.created_at,
            edited_at=comment.edited_at,
        )
