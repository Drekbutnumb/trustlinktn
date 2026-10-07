"""The saved page (SAV-1, SAV-2): what the member kept, the lists, notes, what changed since, and
taking things off.

Reading: `page` puts the member's saved things of every kind in one list, newest saved first, with
the counts of the tabs and the lists (always over everything saved, whatever the filters), and for
each item its card and what changed since the last look (build.py). Writing: `update` (list, note,
price alert), `remove` (through the paths each kind already has), `remove_gone` (every saved
product no longer for sale at once), `seen` ("Depuis votre dernière visite" goes back to zero).

Private: only the member's own, never another's. Never a person. Sorting is neutral (the day it
was saved), nothing is ranked or recommended.
"""

import base64
import binascii
import unicodedata
import uuid
from collections import Counter
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.saved_schemas import (
    SavedItemAnyOut,
    SavedItemCountsOut,
    SavedItemsOut,
    SavedListOut,
)
from app.core.crypto import IdentifierCrypto, get_crypto
from app.core.errors import NotFoundError, ValidationFailedError
from app.models.catalogue import Product
from app.models.community import Post, Reaction, StoreFollow
from app.models.identity import Profile
from app.models.saved import SavedDetail, SavedList
from app.models.stores import StoreDetails
from app.models.users import User
from app.services.catalogue.cards import money
from app.services.catalogue.visibility import promo_is_live, public_clause
from app.services.community.reactions import ReactionService
from app.services.dispute_follows import DisputeFollowService
from app.services.public_disputes import PublicDisputes
from app.services.saved import details, unseen
from app.services.saved.build import ItemBuilder
from app.services.saved.common import KINDS, Ref, as_uuid, parse_key
from app.services.saved.lists import SavedListService
from app.services.saved.refs import live_lists, load_refs

UNSET: Any = object()  # "not sent", as opposed to null
PAGE_DEFAULT = 20


def _norm(text: str) -> str:
    """Lowercase, no accents: "Robe" finds "rôbe"."""
    plain = unicodedata.normalize("NFKD", text or "")
    return "".join(c for c in plain if not unicodedata.combining(c)).casefold()


def encode_cursor(ref: Ref) -> str:
    raw = f"{ref.saved_at.isoformat()}|{ref.key}".encode()
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def decode_cursor(cursor: str | None) -> tuple[datetime, str] | None:
    if not cursor:
        return None
    try:
        raw = base64.urlsafe_b64decode(cursor + "=" * (-len(cursor) % 4)).decode()
        when, _, key = raw.partition("|")
        at = datetime.fromisoformat(when)
        if at.tzinfo is None or not key:
            raise ValueError("bad cursor")
        return at, key
    except (ValueError, UnicodeDecodeError, binascii.Error) as exc:
        raise ValidationFailedError("invalid cursor", code="invalid_cursor") from exc


class SavedService:
    def __init__(
        self,
        session: AsyncSession,
        user: User,
        *,
        s3_public=None,
        bucket: str | None = None,
        redis=None,
        crypto: IdentifierCrypto | None = None,
    ):
        self.s = session
        self.user = user
        self.s3_public = s3_public
        self.bucket = bucket
        self.redis = redis
        self.crypto = crypto or get_crypto()

    # ---------- the world of the member ----------

    async def _refs(self) -> tuple[list[Ref], list[SavedList]]:
        """The saved things and the lists; a thing in a list that no longer exists is in none."""
        lists = await live_lists(self.s, self.user.id)
        refs = await load_refs(self.s, self.user.id)
        live = {row.id for row in lists}
        for ref in refs:
            if ref.list_id not in live:
                ref.list_id = None
        return refs, lists

    def _builder(self, unseen_: unseen.Unseen) -> ItemBuilder:
        return ItemBuilder(
            self.s,
            self.user,
            unseen_,
            s3_public=self.s3_public,
            bucket=self.bucket,
            redis=self.redis,
            crypto=self.crypto,
        )

    @staticmethod
    def _lists_out(refs: list[Ref], lists: list[SavedList]) -> list[SavedListOut]:
        count = Counter(r.list_id for r in refs if r.list_id is not None)
        return [
            SavedListOut(id=row.id, name=row.name, sort=row.sort, count=count[row.id])
            for row in lists
        ]

    async def lists(self) -> list[SavedListOut]:
        refs, lists = await self._refs()
        return self._lists_out(refs, lists)

    async def _find(self, type_: str, ident: str) -> Ref:
        """One of the member's saved things, else `404 not_saved` (also for what is not theirs)."""
        wanted = ident.strip().casefold()
        for ref in (await self._refs())[0]:
            if ref.type == type_ and ref.ident.casefold() == wanted:
                return ref
        raise NotFoundError("this is not in your saved things", code="not_saved")

    # ---------- reading ----------

    async def page(
        self,
        *,
        kind: str = "all",
        list_param: str | None = None,
        q: str | None = None,
        cursor: str | None = None,
        limit: int = PAGE_DEFAULT,
    ) -> SavedItemsOut:
        refs, lists = await self._refs()
        news = await unseen.compute(self.s, self.user.id)
        count = Counter(r.type for r in refs)
        counts = SavedItemCountsOut(
            all=len(refs),
            product=count["product"],
            post=count["post"],
            dispute=count["dispute"],
            store=count["store"],
            search=count["search"],
            unseen=news.total,
        )
        picked = [r for r in refs if kind in ("all", r.type)]
        by_list = self._list_filter(list_param, lists)
        if by_list is not None:
            picked = [r for r in picked if by_list(r)]
        if q and q.strip():
            picked = await self._matching(picked, q)
        picked.sort(key=lambda r: (r.saved_at, r.key), reverse=True)
        after = decode_cursor(cursor)
        if after is not None:
            picked = [r for r in picked if (r.saved_at, r.key) < after]
        shown = picked[:limit]
        return SavedItemsOut(
            items=await self._builder(news).build(shown),
            next_cursor=encode_cursor(shown[-1]) if len(picked) > limit else None,
            counts=counts,
            lists=self._lists_out(refs, lists),
        )

    @staticmethod
    def _list_filter(raw: str | None, lists: list[SavedList]) -> Callable[[Ref], bool] | None:
        """`all` (or nothing): no filter; `none`: in no list; a list id: that list (`404
        list_not_found` when it is not one of the member's lists)."""
        if raw is None or raw in ("", "all"):
            return None
        if raw == "none":
            return lambda r: r.list_id is None
        wanted = as_uuid(raw)
        if wanted is None or wanted not in {row.id for row in lists}:
            raise NotFoundError("list not found", code="list_not_found")
        return lambda r: r.list_id == wanted

    async def _matching(self, refs: list[Ref], q: str) -> list[Ref]:
        """The things whose name (or note) has every word of `q`, accents and case ignored."""
        words = [_norm(w) for w in q.split() if w]
        labels = await self._labels(refs)
        return [
            r
            for r in refs
            if all(w in _norm(f"{labels.get(r.key, '')} {r.note or ''}") for w in words)
        ]

    async def _labels(self, refs: list[Ref]) -> dict[str, str]:
        """What a search inside the page reads: a product's name and hashtags, a post's title, a
        store's name, a dispute's case number, store and (masked, public) title, a search's words.
        Never a text the public card hides."""
        out: dict[str, str] = {}
        ids = {t: [r.target_id for r in refs if r.type == t] for t in KINDS}
        by_id = {(r.type, r.target_id): r.key for r in refs}
        for pid, name, tags in await self.s.execute(
            select(Product.id, Product.name, Product.hashtags).where(Product.id.in_(ids["product"]))
        ):
            out[by_id["product", pid]] = f"{name} {' '.join(tags or [])}"
        for post_id, title in await self.s.execute(
            select(Post.id, Post.title).where(Post.id.in_(ids["post"]))
        ):
            out[by_id["post", post_id]] = title
        for profile_id, name, handle in await self.s.execute(
            select(Profile.id, StoreDetails.name, Profile.current_handle)
            .outerjoin(StoreDetails, StoreDetails.profile_id == Profile.id)
            .where(Profile.id.in_(ids["store"]))
        ):
            out[by_id["store", profile_id]] = f"{name or ''} {handle or ''}"
        cards = await PublicDisputes(self.s, self.crypto).cards_of(ids["dispute"], self.user)
        for ref in refs:
            if ref.type == "dispute":
                card = cards.get(ref.target_id)
                out[ref.key] = (
                    f"{card.case_number} {card.respondent.name} {card.title.text or ''}"
                    if card
                    else ref.ident
                )
            elif ref.type == "search":
                query = ref.search.query or {}
                out[ref.key] = f"{ref.search.name or ''} {query.get('q', '')}"
        return out

    async def one(self, type_: str, ident: str) -> SavedItemAnyOut:
        """One saved thing as an item (`404 not_saved`)."""
        ref = await self._find(type_, ident)
        news = await unseen.compute(self.s, self.user.id)
        return (await self._builder(news).build([ref]))[0]

    # ---------- writing ----------

    async def update(
        self,
        type_: str,
        ident: str,
        *,
        note: str | None = UNSET,
        list_id: uuid.UUID | None = UNSET,
        alert_price: bool | None = None,
    ) -> SavedItemAnyOut:
        """Its list, a private note, the alert on the price: only what is passed (`UNSET` = leave
        it). `404 not_saved` (not yours), `404 list_not_found`, `422 alert_price_only_products`."""
        ref = await self._find(type_, ident)
        if alert_price is not None and ref.type != "product":
            raise ValidationFailedError(
                "only a product has a price alert", code="alert_price_only_products"
            )
        if list_id is not UNSET and list_id is not None:
            await SavedListService(self.s).get(self.user, list_id)
        row = await details.fresh(self.s, self.user.id, ref.type, ref.target_id, ref.saved_at)
        if note is not UNSET:
            row.note = (note or "").strip() or None
        if list_id is not UNSET:
            row.list_id = list_id
        if alert_price is not None:
            row.alert_price = alert_price
            if alert_price and row.price_at_save is None:  # a baseline for the alert
                product = await self.s.get(Product, ref.target_id)
                if product is not None:
                    row.price_at_save = money(
                        product.promo_price if promo_is_live(product) else product.price
                    )
        await self.s.flush()
        return await self.one(type_, ident)

    async def remove(self, type_: str, ident: str) -> str:
        """Takes it off, through what each kind already does: a product or post save is removed (a
        post's counters follow), a dispute is unfollowed (also when it is no longer public), a
        store is unfollowed. The note and the list go with it. `404 not_saved`. Returns its key."""
        ref = await self._find(type_, ident)
        if type_ == "product":
            await self._unsave(ref.target_id, "product")
        elif type_ == "post":
            post = await self.s.get(Post, ref.target_id)
            if post is not None and post.status == "visible":
                await ReactionService(self.s, None).unreact(self.user, "post", post.id, "save")
            else:
                await self._unsave(ref.target_id, "post")  # hidden: nothing is counted any more
        elif type_ == "dispute":
            await DisputeFollowService(self.s, self.crypto).unfollow(self.user, ref.ident)
        elif type_ == "store":
            # as the unfollow route, without its hourly cap: taking something off is never refused
            await self.s.execute(
                delete(StoreFollow).where(
                    StoreFollow.user_id == self.user.id, StoreFollow.profile_id == ref.target_id
                )
            )
        await self.s.execute(
            delete(SavedDetail).where(
                SavedDetail.user_id == self.user.id,
                SavedDetail.target_type == type_,
                SavedDetail.target_id == ref.target_id,
            )
        )
        await self.s.flush()
        return ref.key

    async def remove_gone(self) -> int:
        """Takes off every saved product the Marché no longer shows (the rule of `off_sale`: not
        public). The save is removed like `remove` does it, its list and note with it; a sold-out
        product stays (it can come back). Returns how many."""
        products = [r for r in (await self._refs())[0] if r.type == "product"]
        if not products:
            return 0
        ids = [r.target_id for r in products]
        shown = set(
            await self.s.scalars(select(Product.id).where(Product.id.in_(ids), public_clause()))
        )
        gone = [i for i in ids if i not in shown]
        if gone:
            await self.s.execute(
                delete(Reaction).where(
                    Reaction.user_id == self.user.id,
                    Reaction.target_type == "product",
                    Reaction.target_id.in_(gone),
                    Reaction.kind == "save",
                )
            )
            await self.s.execute(
                delete(SavedDetail).where(
                    SavedDetail.user_id == self.user.id,
                    SavedDetail.target_type == "product",
                    SavedDetail.target_id.in_(gone),
                )
            )
            await self.s.flush()
        return len(gone)

    async def _unsave(self, target_id: uuid.UUID, target_type: str) -> None:
        await self.s.execute(
            delete(Reaction).where(
                Reaction.user_id == self.user.id,
                Reaction.target_type == target_type,
                Reaction.target_id == target_id,
                Reaction.kind == "save",
            )
        )

    async def seen(self, keys: list[str] | None) -> tuple[datetime, int, int]:
        """The member looked: `seen_at` moves to now for these things (all when `keys` is empty),
        so "since your last visit" starts again. A saved search also takes its results as counted
        now. Keys that are not saved things are ignored; a key that is not "<type>:<id>" is `422
        invalid_key`. Returns (when, how many were marked, how many are still unseen)."""
        refs, _ = await self._refs()
        if keys:
            wanted = {(t, i.casefold()) for t, i in (parse_key(k) for k in keys)}
            refs = [r for r in refs if (r.type, r.ident.casefold()) in wanted]
        now = datetime.now(UTC)
        vocab = None
        for ref in refs:
            if ref.type == "search":
                if vocab is None:
                    vocab = await unseen.load_vocab(self.s)
                ref.search.last_seen_at = now
                ref.search.last_count = await unseen.count_results(self.s, vocab, ref.search.query)
            else:
                row = await details.fresh(
                    self.s, self.user.id, ref.type, ref.target_id, ref.saved_at
                )
                row.seen_at = now
        await self.s.flush()
        return now, len(refs), await unseen.count(self.s, self.user.id)
