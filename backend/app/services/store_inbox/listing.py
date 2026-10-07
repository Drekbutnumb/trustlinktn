"""J1, the list: the three sources of the inbox as one SQL union of small rows, so that the filters,
the counts, the order and the paging are one query each, whatever the source.

A row is `(key, kind, at, w)`: the thread's key, its kind, its last activity and whether it waits
for the store (`w` is 1 or 0, so it sorts). The sources:

- **conversations** of the store's account that hold a message: an order's, or a private question
  about a product. Waiting: the last message (a removed one counts for nothing) is the buyer's and
  the conversation is still open;
- **comments**: the top-level questions and comments under the store's products that are visible,
  not the store's own, not from an account the store hides. Waiting: the store has not replied, or
  the person who wrote it wrote again after the store's last reply, and the Marché still shows the
  product (a reply needs it). Other readers' replies never reopen a thread;
- **reviews**: the published reviews of the stores the account owns. Waiting: no answer yet (a
  review is answered once).

Order: waiting first, then the newest activity first, then the key (a total order, so a page never
repeats or skips a row). The cursor holds the last row's `(w, at, key)`.
"""

import base64
import binascii
import json
import uuid
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import (
    Integer,
    String,
    and_,
    case,
    cast,
    exists,
    func,
    literal,
    or_,
    select,
    union_all,
)
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.api.v1.store_inbox_schemas import InboxCountsOut
from app.core.errors import ValidationFailedError
from app.models.catalogue import Product, ProductComment
from app.models.commerce import StoreRating
from app.models.messaging import Conversation
from app.models.users import User
from app.services.account_data.hides import not_hidden
from app.services.catalogue.visibility import public_clause
from app.services.conversations import queries
from app.services.store_inbox import keys

QUESTION_KINDS = ("question", "comment")  # the "Questions" filter holds both


@dataclass
class Row:
    key: str
    kind: str
    at: datetime
    waiting: bool
    source: keys.Source
    ref_id: uuid.UUID


def _key(source: keys.Source, id_column):
    return func.concat(f"{source}:", cast(id_column, String))


def conversation_rows(user_id: uuid.UUID, only: uuid.UUID | None = None):
    """The store account's conversations that hold a message."""
    open_ = and_(
        Conversation.closed_at.is_(None),
        or_(Conversation.closes_at.is_(None), Conversation.closes_at > func.now()),
    )
    stmt = select(
        _key("conversation", Conversation.id).label("key"),
        cast(Conversation.kind_code, String).label("kind"),
        Conversation.last_message_at.label("at"),
        case((and_(queries.to_answer(user_id), open_), 1), else_=0).label("w"),
    ).where(Conversation.store_user_id == user_id, Conversation.last_message_at.is_not(None))
    return stmt.where(Conversation.id == only) if only else stmt


def comment_rows(user: User, profile_ids: list[uuid.UUID], only: uuid.UUID | None = None):
    """The questions and comments under the store's products."""
    reply = aliased(ProductComment)
    again = aliased(ProductComment)
    last_any = (
        select(func.max(reply.created_at))
        .where(reply.parent_id == ProductComment.id, reply.status == "visible")
        .scalar_subquery()
    )
    last_store = (
        select(func.max(reply.created_at))
        .where(
            reply.parent_id == ProductComment.id,
            reply.status == "visible",
            reply.store_profile_id.is_not(None),
        )
        .scalar_subquery()
    )
    asker_wrote_again = exists().where(
        again.parent_id == ProductComment.id,
        again.status == "visible",
        again.author_user_id == ProductComment.author_user_id,
        again.created_at > last_store,
    )
    open_ = and_(public_clause(), or_(last_store.is_(None), asker_wrote_again))
    stmt = (
        select(
            _key("comment", ProductComment.id).label("key"),
            cast(ProductComment.kind, String).label("kind"),
            func.greatest(
                ProductComment.created_at, func.coalesce(last_any, ProductComment.created_at)
            ).label("at"),
            case((open_, 1), else_=0).label("w"),
        )
        .select_from(ProductComment)
        .join(Product, Product.id == ProductComment.product_id)
        .where(
            Product.profile_id.in_(profile_ids),
            Product.removed_at.is_(None),
            ProductComment.parent_id.is_(None),
            ProductComment.status == "visible",
            ProductComment.store_profile_id.is_(None),
            ProductComment.author_user_id != user.id,
            not_hidden(ProductComment.author_user_id, user),
        )
    )
    return stmt.where(ProductComment.id == only) if only else stmt


def review_rows(profile_ids: list[uuid.UUID], only: uuid.UUID | None = None):
    """The published reviews of the store."""
    stmt = select(
        _key("review", StoreRating.id).label("key"),
        literal("review", String).label("kind"),
        func.greatest(
            StoreRating.created_at, func.coalesce(StoreRating.replied_at, StoreRating.created_at)
        ).label("at"),
        case((StoreRating.store_reply.is_(None), 1), else_=0).label("w"),
    ).where(StoreRating.profile_id.in_(profile_ids), StoreRating.status == "published")
    return stmt.where(StoreRating.id == only) if only else stmt


def union(user: User, profile_ids: list[uuid.UUID]):
    """The whole inbox as one subquery with the columns `key`, `kind`, `at`, `w`."""
    return union_all(
        conversation_rows(user.id), comment_rows(user, profile_ids), review_rows(profile_ids)
    ).subquery("inbox")


def condition(rows, name: str):
    """SQL for one filter (None: all)."""
    if name == "todo":
        return rows.c.w == 1
    if name == "order":
        return rows.c.kind == "order"
    if name == "question":
        return rows.c.kind.in_(QUESTION_KINDS)
    if name == "review":
        return rows.c.kind == "review"
    return None


def encode(row: Row) -> str:
    raw = json.dumps([int(row.waiting), row.at.isoformat(), row.key]).encode()
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def decode(cursor: str | None) -> tuple[int, datetime, str] | None:
    if not cursor:
        return None
    try:
        raw = base64.urlsafe_b64decode(cursor + "=" * (-len(cursor) % 4)).decode()
        w, at, key = json.loads(raw)
        when = datetime.fromisoformat(at)
        if when.tzinfo is None or w not in (0, 1) or not isinstance(key, str):
            raise ValueError("bad cursor")
        return int(w), when, key
    except (ValueError, TypeError, UnicodeDecodeError, binascii.Error):
        raise ValidationFailedError("invalid cursor", code="invalid_cursor") from None


def _as_row(r) -> Row:
    source, ref_id = keys.parse(r.key)
    return Row(r.key, r.kind, r.at, r.w == 1, source, ref_id)


class InboxListing:
    def __init__(self, session: AsyncSession):
        self.s = session

    async def counts(self, rows) -> InboxCountsOut:
        row = (
            await self.s.execute(
                select(
                    func.count(),
                    func.count().filter(rows.c.w == 1),
                    func.count().filter(rows.c.kind == "order"),
                    func.count().filter(rows.c.kind.in_(QUESTION_KINDS)),
                    func.count().filter(rows.c.kind == "review"),
                ).select_from(rows)
            )
        ).one()
        return InboxCountsOut(all=row[0], todo=row[1], order=row[2], question=row[3], review=row[4])

    async def page(
        self, rows, *, filter_name: str, cursor: str | None, limit: int
    ) -> tuple[list[Row], str | None]:
        """One page of the rows, and the cursor of the next (null on the last page)."""
        stmt = select(rows.c.key, rows.c.kind, rows.c.at, rows.c.w)
        wanted = condition(rows, filter_name)
        if wanted is not None:
            stmt = stmt.where(wanted)
        after = decode(cursor)
        if after is not None:
            w, at, key = after
            w_col = cast(rows.c.w, Integer)
            stmt = stmt.where(
                or_(
                    w_col < w,
                    and_(w_col == w, rows.c.at < at),
                    and_(w_col == w, rows.c.at == at, rows.c.key < key),
                )
            )
        found = [
            _as_row(r)
            for r in await self.s.execute(
                stmt.order_by(rows.c.w.desc(), rows.c.at.desc(), rows.c.key.desc()).limit(limit + 1)
            )
        ]
        page = found[:limit]
        return page, encode(page[-1]) if len(found) > limit and page else None

    async def one(self, stmt) -> Row | None:
        """The row of one source's select (made with `only`), or None."""
        found = (await self.s.execute(stmt)).first()
        return _as_row(found) if found else None
