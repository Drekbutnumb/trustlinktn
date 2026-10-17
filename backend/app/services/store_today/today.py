"""`GET /me/store/today`: the queue of the day (build map DSH-1; drawing `dashboard-desktop`, tab
Aujourd'hui, "La file du jour").

Everything that waits for the store, one task each, soonest deadline first (none last), in three
groups by Tunis time: `tonight` (a deadline before the end of today, late ones included),
`tomorrow` (before the end of tomorrow), `anytime` (later, or no deadline). The kinds:

- `order_to_confirm`: a placed Marché order, not confirmed yet; deadline = when it cancels itself;
- `order_to_ship`: a confirmed order, not shipped yet; deadline = the promised day, if any;
- `call_before`: a confirmed order to a governorate of the store's rule; the promised day;
- `dispute_to_answer`: a dispute against the store where it holds the turn; the turn's deadline;
- `question`: a product question without the store's answer; no deadline;
- `review_to_answer`: a published review without the store's reply; no deadline;
- `order_finished`: "tout s'est bien passé ?" not answered yet; when it goes automatic (an order
  with a dispute never does: no deadline);
- `low_stock`: a variant that runs out within `store_low_stock_days`; no deadline.

Rules that bite: a buyer's phone and address are never here (a task points to its order, where they
are shown, logged); a dispute's title is the masked public one; the queue only reads: nothing is
hidden or curated on the server, except the tasks the owner herself put off until tomorrow
("Rappeler demain", `snooze.py`: kinds without a hard deadline only; `snoozed` counts them). Each
kind lists at most `store_today_tasks_per_kind` tasks; the tiles count them all.
"""

import uuid
from collections import defaultdict
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal

from sqlalchemy import exists, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.api.v1.store_page_schemas import CodeNameOut
from app.api.v1.store_today_schemas import (
    GroupKey,
    TodayClaimOut,
    TodayGroupOut,
    TodayOrderOut,
    TodayOut,
    TodayProductRefOut,
    TodayQuestionOut,
    TodayReviewOut,
    TodayStockOut,
    TodayTaskOut,
    TodayTilesOut,
)
from app.core.crypto import IdentifierCrypto, get_crypto
from app.core.tz import TUNIS
from app.models.catalogue import Product, ProductComment, ProductVariant
from app.models.claims import Claim
from app.models.commerce import Order, OrderLine, StoreRating
from app.models.stores import Governorate
from app.models.users import User
from app.services import turns
from app.services.home import opened_at
from app.services.my_store import require_my_verified_store
from app.services.order_flow import CLOSED
from app.services.outcomes import OPEN_STATUSES
from app.services.parties import party_roles
from app.services.public_disputes import PublicDisputes
from app.services.ratings import uses_label_words
from app.services.reviews.shape import criteria_of, shape_of, stars_of
from app.services.settings import get_setting
from app.services.store_page.common import code_name
from app.services.store_today.rules import rules_of
from app.services.store_today.snooze import live_snoozes, snoozable_kinds

THREE = Decimal("0.001")
GROUPS: tuple[GroupKey, ...] = ("tonight", "tomorrow", "anytime")
# Where equal deadlines go: what the store can do soonest first.
RANK = {
    "order_to_confirm": 0,
    "order_to_ship": 1,
    "call_before": 2,
    "dispute_to_answer": 3,
    "question": 4,
    "review_to_answer": 5,
    "order_finished": 6,
    "low_stock": 7,
}
_FAR = datetime.max.replace(tzinfo=UTC)
CARRIER, PICKUP = "carrier", "pickup"


def end_of_day(now: datetime, plus_days: int = 0) -> datetime:
    """The end of today (Tunis time) plus whole days: midnight that starts the next day."""
    day = now.astimezone(TUNIS).date() + timedelta(days=plus_days + 1)
    return datetime.combine(day, time.min, tzinfo=TUNIS)


def promised_by(day: date | None) -> datetime | None:
    """A promised day as a deadline: the last second of that Tunis day."""
    return datetime.combine(day, time(23, 59, 59), tzinfo=TUNIS) if day else None


def money(value) -> Decimal:
    return Decimal(str(value)).quantize(THREE)


def group_of(deadline: datetime | None, now: datetime) -> str:
    if deadline is not None and deadline < end_of_day(now):
        return "tonight"
    if deadline is not None and deadline < end_of_day(now, 1):
        return "tomorrow"
    return "anytime"


def task_total(today: TodayOut) -> int:
    """How many tasks the queue of the day lists, every group (the ones put off until tomorrow
    left out): the one count of the left menu's badge, the tab's number and its hero line."""
    return sum(len(g.tasks) for g in today.groups)


def order_key(task: TodayTaskOut):
    return (
        task.deadline is None,
        task.deadline or _FAR,
        RANK[task.kind],
        task.since,
        task.key,
    )


class TodayService:
    def __init__(self, session: AsyncSession, crypto: IdentifierCrypto | None = None):
        self.s = session
        self.crypto = crypto or get_crypto()

    async def _int(self, key: str) -> int:
        return int(await get_setting(self.s, key))

    async def get(self, user: User, now: datetime | None = None) -> TodayOut:
        """`404 no_store`, `403 store_not_verified`."""
        ref = await require_my_verified_store(self.s, user)
        pid = ref.profile.id
        now = now or datetime.now(UTC)
        cap = await self._int("store_today_tasks_per_kind")
        rules = await rules_of(self.s, pid)

        confirm_orders, n_confirm = await self._to_confirm(pid, cap)
        ship_orders, n_ship = await self._to_ship(pid, cap)
        call_orders = await self._call_before(pid, rules.call_before, cap)
        finished_orders, disputed = await self._finished(pid, cap)
        # one set of queries for the cards of every order of the queue, not one per kind
        cards = await self._cards([*confirm_orders, *ship_orders, *call_orders, *finished_orders])
        confirm = await self._confirm_tasks(confirm_orders, cards)
        ship = self._ship_tasks(ship_orders, cards)
        call = self._call_tasks(call_orders, cards)
        finished = await self._finished_tasks(finished_orders, disputed, cards)
        disputes = await self._disputes(user, ref.profile, now)
        questions, n_questions = await self._questions(pid, cap)
        reviews, n_reviews = await self._reviews(pid, cap)
        stock = await self._low_stock(pid, now, cap)

        tasks = [
            *confirm,
            *ship,
            *call,
            *disputes[:cap],
            *questions,
            *reviews,
            *finished,
            *stock,
        ]
        tasks.sort(key=order_key)
        # "Rappeler demain": the tasks the owner put off leave the groups until they come back
        live = await live_snoozes(self.s, pid, now)
        can_wait = await snoozable_kinds(self.s)
        put_off = [t for t in tasks if t.key in live]
        by_group: dict[str, list[TodayTaskOut]] = defaultdict(list)
        for task in tasks:
            if task.key in live:
                continue
            task.snoozable = task.kind in can_wait
            by_group[group_of(task.deadline, now)].append(task)
        return TodayOut(
            now=now,
            groups=[TodayGroupOut(key=g, tasks=by_group[g]) for g in GROUPS if by_group[g]],
            tiles=TodayTilesOut(
                to_confirm=n_confirm,
                to_ship=n_ship,
                to_answer=len(disputes) + n_reviews,
                questions=n_questions,
            ),
            snoozed=len(put_off),
            snoozed_until=min((live[t.key] for t in put_off), default=None),
        )

    async def task_count(self, user: User, now: datetime | None = None) -> int:
        """`task_total` of the queue of the day: the badge of "Ma boutique" in the left menu
        (`/me/counters` `store_to_do`)."""
        return task_total(await self.get(user, now))

    # ---------- orders ----------

    async def _cards(self, orders: list[Order]) -> dict[uuid.UUID, TodayOrderOut]:
        """The order lines of the queue: reference, total, where to, the first product and how many,
        in a fixed number of queries. Never the buyer's phone or address."""
        if not orders:
            return {}
        market = [o.id for o in orders if o.source == "market"]
        lines: dict[uuid.UUID, list[OrderLine]] = defaultdict(list)
        if market:
            for line in await self.s.scalars(
                select(OrderLine).where(OrderLine.order_id.in_(market)).order_by(OrderLine.id)
            ):
                lines[line.order_id].append(line)
        places = {
            g.code: g
            for g in await self.s.scalars(
                select(Governorate).where(
                    Governorate.code.in_({o.governorate_code for o in orders if o.governorate_code})
                )
            )
        }
        nicknames = dict(
            (
                await self.s.execute(
                    select(User.id, User.nickname).where(
                        User.id.in_({o.buyer_user_id for o in orders if o.buyer_user_id})
                    )
                )
            ).all()
        )
        out: dict[uuid.UUID, TodayOrderOut] = {}
        for o in orders:
            if o.source == "market":
                rows = lines[o.id]
                first = (
                    TodayProductRefOut(id=rows[0].product_id, name=rows[0].name) if rows else None
                )
                count = len(rows)
            else:  # an order-book order keeps its lines as typed
                items = o.items or []
                first = (
                    TodayProductRefOut(id=None, name=str(items[0].get("name", "")))
                    if items
                    else None
                )
                count = len(items)
            place = places.get(o.governorate_code or "")
            out[o.id] = TodayOrderOut(
                id=o.id,
                reference=o.reference,
                total=money(o.total),
                currency=o.currency,
                governorate=CodeNameOut.model_validate(code_name(place)) if place else None,
                first_product=first,
                lines=count,
                city=o.city,
                delivery_mode=o.delivery_mode_code,
                buyer_nickname=nicknames.get(o.buyer_user_id) if o.source == "market" else None,
            )
        return out

    async def _to_confirm(self, pid, cap: int) -> tuple[list[Order], int]:
        where = (
            Order.store_profile_id == pid,
            Order.source == "market",
            Order.status == "pending_confirmation",
        )
        total = await self.s.scalar(select(func.count()).select_from(Order).where(*where))
        orders = list(
            await self.s.scalars(
                select(Order).where(*where).order_by(Order.created_at, Order.id).limit(cap)
            )
        )
        return orders, total or 0

    async def _confirm_tasks(
        self, orders: list[Order], cards: dict[uuid.UUID, TodayOrderOut]
    ) -> list[TodayTaskOut]:
        hours = await self._int("order_confirm_hours")
        return [
            TodayTaskOut(
                key=f"order_to_confirm:{o.id}",
                kind="order_to_confirm",
                deadline=o.created_at + timedelta(hours=hours),
                since=o.created_at,
                order=cards[o.id],
            )
            for o in orders
        ]

    async def _to_ship(self, pid, cap: int) -> tuple[list[Order], int]:
        where = (Order.store_profile_id == pid, Order.status == "confirmed")
        total = await self.s.scalar(select(func.count()).select_from(Order).where(*where))
        orders = list(
            await self.s.scalars(
                select(Order)
                .where(*where)
                .order_by(Order.expected_on.asc().nulls_last(), Order.created_at, Order.id)
                .limit(cap)
            )
        )
        return orders, total or 0

    @staticmethod
    def _ship_tasks(
        orders: list[Order], cards: dict[uuid.UUID, TodayOrderOut]
    ) -> list[TodayTaskOut]:
        return [
            TodayTaskOut(
                key=f"order_to_ship:{o.id}",
                kind="order_to_ship",
                deadline=promised_by(o.expected_on),
                since=o.confirmed_at or o.created_at,
                order=cards[o.id],
            )
            for o in orders
        ]

    async def _call_before(self, pid, codes: tuple[str, ...], cap: int) -> list[Order]:
        """The store's rule `call_before`: a confirmed order sent (not picked up) to one of these
        governorates shows a task to call the buyer first (her number is in the order)."""
        if not codes:
            return []
        orders = list(
            await self.s.scalars(
                select(Order)
                .where(
                    Order.store_profile_id == pid,
                    Order.source == "market",
                    Order.status == "confirmed",
                    Order.governorate_code.in_(codes),
                    func.coalesce(Order.delivery_mode_code, CARRIER) != PICKUP,
                )
                .order_by(Order.expected_on.asc().nulls_last(), Order.created_at, Order.id)
                .limit(cap)
            )
        )
        return orders

    @staticmethod
    def _call_tasks(
        orders: list[Order], cards: dict[uuid.UUID, TodayOrderOut]
    ) -> list[TodayTaskOut]:
        return [
            TodayTaskOut(
                key=f"call_before:{o.id}",
                kind="call_before",
                deadline=promised_by(o.expected_on),
                since=o.confirmed_at or o.created_at,
                order=cards[o.id],
            )
            for o in orders
        ]

    async def _finished(self, pid, cap: int) -> tuple[list[Order], set[uuid.UUID]]:
        """Delivered and received, and the store has not said how it went: it goes automatic
        `order_outcome_days` after the buyer received it (an order with a dispute is left alone)."""
        orders = list(
            await self.s.scalars(
                select(Order)
                .where(
                    Order.store_profile_id == pid,
                    Order.source == "market",
                    Order.status == "delivered",
                    Order.buyer_received_at.is_not(None),
                    Order.store_went_well.is_(None),
                )
                .order_by(Order.buyer_received_at, Order.id)
                .limit(cap)
            )
        )
        if not orders:
            return [], set()
        disputed = set(
            await self.s.scalars(
                select(Claim.order_id).where(Claim.order_id.in_([o.id for o in orders]))
            )
        )
        return orders, disputed

    async def _finished_tasks(
        self,
        orders: list[Order],
        disputed: set[uuid.UUID],
        cards: dict[uuid.UUID, TodayOrderOut],
    ) -> list[TodayTaskOut]:
        days = timedelta(days=await self._int("order_outcome_days"))
        out = []
        for o in orders:
            received = o.buyer_received_at  # never None: the query asks for it
            assert received is not None
            out.append(
                TodayTaskOut(
                    key=f"order_finished:{o.id}",
                    kind="order_finished",
                    deadline=None if o.id in disputed else received + days,
                    since=received,
                    order=cards[o.id],
                )
            )
        return out

    # ---------- disputes ----------

    async def _disputes(self, user: User, profile, now: datetime) -> list[TodayTaskOut]:
        """Disputes against the store where it holds the turn (its first answer, or a later reply):
        the turns and their deadlines are `services/turns.py`'s, nothing is re-derived here."""
        disputes = PublicDisputes(self.s, self.crypto)
        targets = await disputes.store_identifiers(profile)
        claims = list(
            await self.s.scalars(
                select(Claim)
                .where(
                    Claim.direction == "buyer_to_seller",
                    Claim.target_identifier_id.in_(targets),
                    Claim.status.in_(OPEN_STATUSES),
                )
                .order_by(Claim.created_at, Claim.id)
            )
        )
        if not claims:
            return []
        entries = await turns.entries_of(self.s, [c.id for c in claims])
        max_rounds = await self._int("thread_max_rounds_per_side")
        turn_days = await self._int("thread_turn_window_days")
        mine = []
        roles = await party_roles(self.s, user, claims)
        for claim in claims:
            if roles[claim.id] != "respondent":
                continue
            thread = turns.compute_turns(claim, entries.get(claim.id, []), max_rounds)
            info = turns.turn_info(claim, "respondent", thread, turn_days=turn_days, now=now)
            if info.state == "open" and info.can_write:
                first = thread.holder == "respondent" and not thread.answered
                since = opened_at(claim) if first else (thread.started_at or claim.created_at)
                mine.append((claim, info.deadline, since))
        cards = await disputes.cards_of([c.id for c, _, _ in mine], viewer=user)
        out = []
        for claim, deadline, since in mine:
            card = cards.get(claim.id)  # only a public dispute has one: before that, no content
            out.append(
                TodayTaskOut(
                    key=f"dispute_to_answer:{claim.id}",
                    kind="dispute_to_answer",
                    deadline=deadline,
                    since=since,
                    claim=TodayClaimOut(
                        id=claim.id,
                        case_number=claim.case_number if card else None,
                        title=card.title.text if card else None,
                    ),
                )
            )
        return out

    # ---------- questions and reviews ----------

    async def _questions(self, pid, cap: int) -> tuple[list[TodayTaskOut], int]:
        """Top-level questions under the store's products without an answer from the store."""
        answer = aliased(ProductComment)
        where = (
            Product.profile_id == pid,
            Product.removed_at.is_(None),
            ProductComment.kind == "question",
            ProductComment.parent_id.is_(None),
            ProductComment.status == "visible",
            ~exists().where(
                answer.parent_id == ProductComment.id,
                answer.store_profile_id == Product.profile_id,
                answer.status != "removed",
            ),
        )
        total = await self.s.scalar(
            select(func.count())
            .select_from(ProductComment)
            .join(Product, Product.id == ProductComment.product_id)
            .where(*where)
        )
        rows = (
            await self.s.execute(
                select(ProductComment, Product.id, Product.name, User.nickname)
                .join(Product, Product.id == ProductComment.product_id)
                .join(User, User.id == ProductComment.author_user_id)
                .where(*where)
                .order_by(ProductComment.created_at, ProductComment.id)
                .limit(cap)
            )
        ).all()
        return [
            TodayTaskOut(
                key=f"question:{c.id}",
                kind="question",
                deadline=None,
                since=c.created_at,
                question=TodayQuestionOut(
                    comment_id=c.id,
                    product=TodayProductRefOut(id=product_id, name=product_name),
                    author_nickname=nickname,
                    text=c.body,
                ),
            )
            for c, product_id, product_name, nickname in rows
        ], total or 0

    async def _reviews(self, pid, cap: int) -> tuple[list[TodayTaskOut], int]:
        """Published reviews the store has not replied to (it can never hide or delete one)."""
        where = (
            StoreRating.profile_id == pid,
            StoreRating.status == "published",
            StoreRating.store_reply.is_(None),
        )
        total = await self.s.scalar(select(func.count()).select_from(StoreRating).where(*where))
        rows = (
            await self.s.execute(
                select(StoreRating, Order.reference)
                .outerjoin(Order, Order.id == StoreRating.order_id)
                .where(*where)
                .order_by(StoreRating.created_at, StoreRating.id)
                .limit(cap)
            )
        ).all()
        words = [str(w) for w in await get_setting(self.s, "label_words")]
        return [
            TodayTaskOut(
                key=f"review_to_answer:{r.id}",
                kind="review_to_answer",
                deadline=None,
                since=r.created_at,
                review=TodayReviewOut(
                    rating_id=r.id,
                    order_reference=reference,
                    stars=stars_of(r),
                    criteria=criteria_of(r),
                    shape=shape_of(r),
                    as_described=r.as_described,
                    text=None if uses_label_words(r.comment, words) else r.comment,
                ),
            )
            for r, reference in rows
        ], total or 0

    # ---------- stock ----------

    async def _low_stock(self, pid, now: datetime, cap: int) -> list[TodayTaskOut]:
        """A live variant that runs out within `store_low_stock_days` days at the pace of the last
        `store_low_stock_sales_days` days of sales (an order that came back, was declined or
        cancelled is not a sale). A variant that sold nothing in that time is low only when its
        stock is `product_low_stock` or less (and not 0: a product that is out is not "low").
        One task per product: the variant that runs out first."""
        window = await self._int("store_low_stock_sales_days")
        limit_days = await self._int("store_low_stock_days")
        few = await self._int("product_low_stock")
        sold = {
            variant_id: (qty, last)
            for variant_id, qty, last in (
                await self.s.execute(
                    select(
                        OrderLine.variant_id,
                        func.sum(OrderLine.quantity),
                        func.max(Order.created_at),
                    )
                    .join(Order, Order.id == OrderLine.order_id)
                    .where(
                        Order.store_profile_id == pid,
                        Order.source == "market",
                        ~Order.status.in_(sorted(CLOSED)),
                        Order.created_at >= now - timedelta(days=window),
                        OrderLine.variant_id.is_not(None),
                    )
                    .group_by(OrderLine.variant_id)
                )
            ).all()
        }
        variants = (
            await self.s.execute(
                select(ProductVariant, Product)
                .join(Product, Product.id == ProductVariant.product_id)
                .where(
                    Product.profile_id == pid,
                    Product.status == "published",
                    Product.removed_at.is_(None),
                    ProductVariant.removed_at.is_(None),
                )
            )
        ).all()
        best: dict[uuid.UUID, tuple] = {}  # product id -> (sort key, variant, product, days, since)
        for variant, product in variants:
            qty, last = sold.get(variant.id, (0, None))
            if qty:
                days_left = variant.stock * window / int(qty)
                low = days_left < limit_days
            else:
                days_left = None
                low = 0 < variant.stock <= few
            if not low:
                continue
            key = (days_left if days_left is not None else float("inf"), variant.stock)
            if product.id not in best or key < best[product.id][0]:
                best[product.id] = (key, variant, product, days_left, last or product.updated_at)
        ranked = sorted(best.values(), key=lambda b: (b[0], b[2].name.lower(), str(b[2].id)))
        return [
            TodayTaskOut(
                key=f"low_stock:{product.id}",
                kind="low_stock",
                deadline=None,
                since=since,
                product=TodayStockOut(
                    id=product.id,
                    name=product.name,
                    stock_left=variant.stock,
                    days_left=None if days_left is None else round(days_left, 1),
                    options=dict(variant.options or {}),
                ),
            )
            for _, variant, product, days_left, since in ranked[:cap]
        ]
