import hashlib
import re
import uuid
from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import distinct_on
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.my_store_schemas import FaqItem, StoreDetailsIn
from app.core.errors import NotFoundError
from app.models.catalogue import Product, ProductComment
from app.models.messaging import Conversation, ConversationMessage
from app.models.stores import StoreDetailChange, StoreDetails
from app.models.users import User
from app.services import text_masking as tm
from app.services.ai.derja import base_normalize
from app.services.catalogue.hashtags import hashtag_key
from app.services.catalogue.search import _terms as market_terms
from app.services.my_store import require_my_verified_store
from app.services.settings import get_setting
from app.services.store_details import StoreDetailsService

DISMISSED_FIELD = "faq_proposal_dismissed"
QUESTION_MAX = 160
QUESTION_MIN = 3
_SPACES = re.compile(r"\s+")


@dataclass
class Ask:
    product_id: uuid.UUID
    user_id: uuid.UUID
    text: str
    at: datetime
    words: frozenset[str] = frozenset()


@dataclass
class Group:
    seed: frozenset[str]
    asks: list[Ask] = field(default_factory=list)
    in_faq: bool = False
    dismissed: bool = False

    @property
    def key(self) -> str:
        return key_of(self.seed)

    @property
    def people(self) -> int:
        return len({a.user_id for a in self.asks})

    @property
    def last_at(self) -> datetime:
        return max(a.at for a in self.asks)


@dataclass
class Proposal:
    key: str
    question: str
    asks: int
    product_id: uuid.UUID | None
    product_name: str | None


def key_of(words: frozenset[str]) -> str:
    return hashlib.sha256(" ".join(sorted(words)).encode()).hexdigest()[:12]


def similar(a: frozenset[str], b: frozenset[str], threshold: float) -> bool:
    if not a or not b:
        return False
    return len(a & b) / len(a | b) >= threshold


def stop_words(extra: Sequence[str]) -> set[str]:
    words: set[str] = set()
    for raw in [*market_terms().get("stop", []), *extra]:
        words.update(base_normalize(str(raw)).split())
    return words


def words_of(text: str, stop: set[str]) -> frozenset[str]:
    out = set()
    for token in base_normalize(text).split():
        if token in stop or (len(token) < 2 and not token.isdigit()):
            continue
        out.add(hashtag_key(token) or token)
    return frozenset(w for w in out if w not in stop)


def group_asks(asks: list[Ask], threshold: float) -> list[Group]:
    groups: list[Group] = []
    for ask in sorted(asks, key=lambda a: a.at):
        if not ask.words:
            continue
        for group in groups:
            if similar(ask.words, group.seed, threshold):
                group.asks.append(ask)
                break
        else:
            groups.append(Group(ask.words, [ask]))
    return groups


def clean(text: str) -> str:
    return _SPACES.sub(" ", text or "").strip()


def cut(text: str, limit: int = QUESTION_MAX) -> str:
    if len(text) <= limit:
        return text
    return text[: limit + 1].rsplit(" ", 1)[0].rstrip(" ,;:-") or text[:limit]


class FaqProposals:
    def __init__(self, session: AsyncSession):
        self.s = session

    async def proposals(self, user: User) -> list[Proposal]:
        ref = await require_my_verified_store(self.s, user)
        groups = await self._groups(ref.profile.id, user.id)
        shown = [g for g in groups if not g.in_faq and not g.dismissed]
        most = int(await get_setting(self.s, "faq_proposal_max"))
        return await self._proposals(shown[:most])

    async def _proposals(self, groups: list[Group]) -> list[Proposal]:
        rules = await tm.load_rules(self.s)
        wanted = {a.product_id for g in groups for a in g.asks}
        names = (
            dict(
                (
                    await self.s.execute(
                        select(Product.id, Product.name).where(Product.id.in_(wanted))
                    )
                ).all()
            )
            if wanted
            else {}
        )
        out = []
        for g in groups:
            question = self._wording(g, rules)
            if question is None:
                continue
            products = {a.product_id for a in g.asks}
            product_id = next(iter(products)) if len(products) == 1 else None
            out.append(
                Proposal(
                    key=g.key,
                    question=question,
                    asks=g.people,
                    product_id=product_id,
                    product_name=names.get(product_id) if product_id else None,
                )
            )
        return out

    @staticmethod
    def _wording(group: Group, rules: tm.MaskRules) -> str | None:
        seen: dict[str, tuple[int, datetime, str]] = {}
        for ask in group.asks:
            text = clean(ask.text)
            count, at, shown = seen.get(text.casefold(), (0, ask.at, text))
            seen[text.casefold()] = (count + 1, max(at, ask.at), shown)
        for _, _, text in sorted(seen.values(), key=lambda v: (-v[0], -v[1].timestamp())):
            masked = tm.mask(text, rules)
            line = cut(masked.text or "")
            if masked.text and not masked.withheld and len(line) >= QUESTION_MIN:
                return line
        return None

    async def _groups(self, profile_id: uuid.UUID, owner_id: uuid.UUID) -> list[Group]:
        threshold = float(await get_setting(self.s, "faq_proposal_similarity"))
        minimum = int(await get_setting(self.s, "faq_proposal_min_asks"))
        stop = stop_words([str(w) for w in await get_setting(self.s, "faq_proposal_stop_words")])
        asks = await self._asks(profile_id, owner_id)
        for ask in asks:
            ask.words = words_of(ask.text, stop)
        groups = [g for g in group_asks(asks, threshold) if g.people >= minimum]
        details = await self.s.get(StoreDetails, profile_id)
        faq = [words_of(str(i.get("question", "")), stop) for i in (details.faq if details else [])]
        dismissed = await self._dismissed(profile_id)
        keys = {key for key, _ in dismissed}
        for g in groups:
            g.in_faq = any(similar(g.seed, line, threshold) for line in faq)
            g.dismissed = g.key in keys or any(similar(g.seed, w, threshold) for _, w in dismissed)
        groups.sort(key=lambda g: (-g.people, -g.last_at.timestamp(), g.key))
        return groups

    async def _asks(self, profile_id: uuid.UUID, owner_id: uuid.UUID) -> list[Ask]:
        days = int(await get_setting(self.s, "faq_proposal_days"))
        scan = int(await get_setting(self.s, "faq_proposal_scan_max"))
        since = datetime.now(UTC) - timedelta(days=days)
        comments = await self.s.execute(
            select(
                ProductComment.product_id,
                ProductComment.author_user_id,
                ProductComment.body,
                ProductComment.created_at,
            )
            .join(Product, Product.id == ProductComment.product_id)
            .where(
                Product.profile_id == profile_id,
                ProductComment.kind == "question",
                ProductComment.parent_id.is_(None),
                ProductComment.status == "visible",
                ProductComment.removed_at.is_(None),
                ProductComment.created_at >= since,
                ProductComment.author_user_id != owner_id,
            )
            .order_by(ProductComment.created_at.desc())
            .limit(scan)
        )
        asks = [Ask(p, u, body, at) for p, u, body, at in comments]
        talks = await self.s.execute(
            select(
                Conversation.product_id,
                ConversationMessage.author_user_id,
                ConversationMessage.body,
                ConversationMessage.created_at,
            )
            .join(Conversation, Conversation.id == ConversationMessage.conversation_id)
            .where(
                Conversation.store_profile_id == profile_id,
                Conversation.kind_code == "question",
                Conversation.product_id.is_not(None),
                Conversation.created_at >= since,
                ConversationMessage.side == "buyer",
                ConversationMessage.removed_at.is_(None),
                ConversationMessage.body.is_not(None),
                ConversationMessage.author_user_id != owner_id,
            )
            .ext(distinct_on(ConversationMessage.conversation_id))
            .order_by(ConversationMessage.conversation_id, ConversationMessage.created_at)
            .limit(scan)
        )
        asks += [Ask(p, u, body, at) for p, u, body, at in talks if at >= since]
        return asks

    async def _dismissed(self, profile_id: uuid.UUID) -> list[tuple[str, frozenset[str]]]:
        days = int(await get_setting(self.s, "faq_proposal_dismiss_days"))
        rows = await self.s.scalars(
            select(StoreDetailChange.new_value).where(
                StoreDetailChange.profile_id == profile_id,
                StoreDetailChange.field == DISMISSED_FIELD,
                StoreDetailChange.created_at >= datetime.now(UTC) - timedelta(days=days),
            )
        )
        out: list[tuple[str, frozenset[str]]] = []
        for value in rows:
            if isinstance(value, dict) and isinstance(value.get("key"), str):
                words = value.get("words")
                seed = frozenset(str(w) for w in words) if isinstance(words, list) else frozenset()
                out.append((value["key"], seed))
        return out

    async def _find(self, user: User, key: str) -> tuple[Group, uuid.UUID, Proposal]:
        ref = await require_my_verified_store(self.s, user)
        for group in await self._groups(ref.profile.id, user.id):
            if group.key == key:
                shown = await self._proposals([group])
                if shown:
                    return group, ref.profile.id, shown[0]
        raise NotFoundError("no such proposal", code="proposal_not_found")

    async def accept(
        self, user: User, key: str, answer: str, details: StoreDetailsService
    ) -> list[FaqItem]:
        group, profile_id, proposal = await self._find(user, key)
        if group.in_faq:
            raise NotFoundError("the FAQ already has this question", code="proposal_not_found")
        row = await self.s.get(StoreDetails, profile_id)
        lines = [FaqItem(**item) for item in (row.faq if row else [])]
        lines.append(FaqItem(question=proposal.question, answer=answer))
        out = await details.update(user, StoreDetailsIn(faq=lines))
        return out.faq

    async def dismiss(self, user: User, key: str) -> datetime:
        group, profile_id, _ = await self._find(user, key)
        days = int(await get_setting(self.s, "faq_proposal_dismiss_days"))
        if not group.dismissed:
            self.s.add(
                StoreDetailChange(
                    profile_id=profile_id,
                    changed_by=user.id,
                    field=DISMISSED_FIELD,
                    old_value=None,
                    new_value={"key": group.key, "words": sorted(group.seed)},
                )
            )
            await self.s.flush()
        return datetime.now(UTC) + timedelta(days=days)
