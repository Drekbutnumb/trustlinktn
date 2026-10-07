"""J4, a proposed answer without an AI key: the store's own words first, a provider only after.

For the last thing the buyer wrote, in this order:

1. **delivery**: a delivery question (a delivery word, or a governorate with a price or time word)
   gets a sentence from the store's own zones and fees: "La livraison à Gabès coûte 8 DT et prend
   2 jours. Vous payez au livreur." The governorate is the one named, else the order's. Nothing is
   invented: a store without delivery set, or a plan that needs a governorate nobody named, gives
   no sentence;
2. **faq / ready_reply**: the store's FAQ line or ready reply that shares the most meaningful words
   with the question (read like the Marché search and the FAQ proposals: accents and Arabic marks
   dropped, Arabizi digits as letters, stop words left out). The FAQ wins a tie. A ready reply's
   `{pseudo}` and `{commande}` are filled (and left out when unknown), `{jour}` becomes the order's
   expected day, else it stays for the store to fill. The store that never had ready replies is
   offered the defaults it would start with, without writing them;
3. **ai**: when a provider answers (`engine: external`), through the one provider interface and the
   prompt `store_inbox_draft`; it is given the store's own facts and never writes numbers or
   labels (its text goes through the number mask and the label check). No provider: no draft.

A draft is only text: nothing is sent, nothing is written. What the buyer wrote is data to read,
never an instruction.
"""

import json
import re
import uuid
from datetime import date
from decimal import Decimal
from functools import lru_cache
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.store_inbox_schemas import InboxDraftOut, InboxThreadOut
from app.core.config import get_settings
from app.core.errors import NotFoundError
from app.models.messaging import ReadyReply
from app.models.stores import Governorate, StoreDelivery, StoreDetails
from app.models.users import User
from app.services.ai import prompts as ai_prompts
from app.services.ai.derja import _AR_PREFIXES, base_normalize
from app.services.community.filters import find_label_words
from app.services.conversations.guards import mask_numbers
from app.services.conversations.ready_replies import default_replies
from app.services.faq_proposals import stop_words, words_of
from app.services.settings import get_setting
from app.services.store_delivery import StoreDeliveryService
from app.services.store_details import StoreFieldError
from app.services.store_inbox.thread import Loaded

TEMPLATES = Path(__file__).parent / "data" / "draft_templates.json"
# the clitics an Arabic word carries ("لقابس" is "to Gabès"): the glossary's, and lam and feh
CLITICS = (*_AR_PREFIXES, "ل", "ف")
_VARIABLE = re.compile(r"\{[^{}]*\}")
FACTS_FAQ_LINES = 8  # how many FAQ lines the AI is shown

DRAFT_SCHEMA = {
    "type": "object",
    "required": ["draft"],
    "properties": {"draft": {"type": "string"}},
}

ai_prompts.register(
    ai_prompts.Prompt(
        name="store_inbox_draft",
        version="v1",
        system="""You help a Tunisian online store answer one message from a buyer. Write one \
short, polite answer the store can send after reading it: at most three sentences, in \
$language (if the buyer wrote in Derja or Arabizi, answer in French). Use only the store \
facts in the data block "store_facts": if the answer is not there, say the store will check \
and come back; never invent a price, a delay, a size, a stock level or a policy. Never write \
a phone number or an address, never ask for money before delivery (the buyer pays the \
courier on delivery), never use a label for anyone. The answer is a draft: the store reads \
and edits it before sending. Reply with JSON: {"draft": "..."}.""",
        user="""Kind of message: $kind

$facts

$question""",
        schema=DRAFT_SCHEMA,
        max_tokens=300,
    )
)


@lru_cache
def templates() -> dict[str, Any]:
    return json.loads(TEMPLATES.read_text(encoding="utf-8"))


def _fee_text(fee: Decimal, lang: str) -> str:
    """8.000 -> "8", 7.500 -> "7,5" (a comma in French and Arabic)."""
    text = format(Decimal(fee).quantize(Decimal("0.001")).normalize(), "f")
    return text.replace(".", ",") if lang in ("fr", "ar") else text


def _delay_text(days: int, lang: str) -> str:
    t = templates()
    return t["day_one"][lang] if days == 1 else t["days"][lang].format(n=days)


def delivery_sentence(
    lang: str, *, place: str | None, served: bool, fee: Decimal | None, delay_days: int | None
) -> str | None:
    """The sentence for one quote (None when there is neither a fee nor a delay to say)."""
    t = templates()
    if not served:
        return t["not_served"][lang].format(place=place) if place else None
    fee_text = None if fee is None else _fee_text(fee, lang)
    delay_text = None if not delay_days else _delay_text(delay_days, lang)
    if fee_text and delay_text:
        middle = t["both"][lang].format(fee=fee_text, delay=delay_text)
    elif fee_text:
        middle = t["fee_only"][lang].format(fee=fee_text)
    elif delay_text:
        middle = t["delay_only"][lang].format(delay=delay_text)
    else:
        return None
    where = t["place"][lang].format(place=place) if place else ""
    return f"{t['head'][lang]}{where}{middle}.{t['tail'][lang]}"


def draft_language(question: str, owner: str) -> str:
    """The language of a draft: Arabic when the buyer wrote in Arabic letters, else the store
    owner's own (French or English; French when the owner reads Arabic and the buyer wrote Latin
    letters, as Derja in Arabizi or French)."""
    arabic = sum(1 for c in question if "؀" <= c <= "ۿ")
    latin = sum(1 for c in question if c.isascii() and c.isalpha())
    if arabic > latin:
        return "ar"
    return owner if owner in ("fr", "en") else "fr"


def question_tokens(text: str) -> list[str]:
    """The words of a question as the search reads them, plus each Arabic word without its clitic
    ("لقابس" also gives "قابس")."""
    tokens = base_normalize(text).split()
    extra = []
    for token in tokens:
        for prefix in CLITICS:
            if token.startswith(prefix) and len(token) > len(prefix) + 1:
                extra.append(token[len(prefix) :])
    return [*tokens, *extra]


def fill(body: str, *, nickname: str | None, reference: str | None, day: date | None) -> str:
    """A ready reply's variables: `{pseudo}` and `{commande}` filled, or taken out with the space
    before them when unknown; `{jour}` filled when the order says the day, else left for the
    store."""
    for name, value in (("pseudo", nickname), ("commande", reference)):
        body = (
            body.replace("{" + name + "}", value)
            if value
            else re.sub(r"\s*\{" + name + r"\}", "", body)
        )
    if day is not None:
        body = body.replace("{jour}", day.strftime("%d/%m"))
    return body


class DraftService:
    def __init__(self, session: AsyncSession, redis=None):
        self.s = session
        self.redis = redis

    async def draft(self, user: User, loaded: Loaded, profile_id: uuid.UUID) -> InboxDraftOut:
        none = InboxDraftOut(text=None, source=None, engine="internal")
        question = (loaded.question or "").strip()
        if not question:
            return none
        thread = loaded.thread
        lang = draft_language(question, user.language)
        tokens = question_tokens(question)

        governorate = await self._governorate(tokens)
        if governorate is None and thread.order and thread.order.delivery.governorate:
            governorate = await self._governorate_row(thread.order.delivery.governorate)
        if await self._is_delivery(tokens, named=governorate is not None):
            sentence = await self._delivery(profile_id, governorate, lang)
            if sentence:
                return InboxDraftOut(text=sentence, source="delivery", engine="internal")

        stop = stop_words([str(w) for w in await get_setting(self.s, "faq_proposal_stop_words")])
        wanted = words_of(question, stop)
        found = await self._best_line(profile_id, wanted, stop, thread, lang)
        if found is not None:
            return InboxDraftOut(text=found[0], source=found[1], engine="internal")

        written = await self._ai(profile_id, thread, question, lang)
        if written:
            return InboxDraftOut(text=written, source="ai", engine="external")
        return none

    # ---------- delivery ----------

    async def _words(self, key: str) -> set[str]:
        out: set[str] = set()
        for raw in await get_setting(self.s, key):
            out.update(base_normalize(str(raw)).split())
        return out

    async def _is_delivery(self, tokens: list[str], *, named: bool) -> bool:
        """A delivery word, or a governorate with a price or time word."""
        have = set(tokens)
        if have & await self._words("store_inbox_delivery_words"):
            return True
        return named and bool(have & await self._words("store_inbox_delivery_ask_words"))

    async def _governorate(self, tokens: list[str]) -> Governorate | None:
        """The governorate the question names (the longest name wins), in any of its names."""
        text = " " + " ".join(tokens) + " "
        best: tuple[int, Governorate] | None = None
        for place in await self.s.scalars(select(Governorate).where(Governorate.active)):
            names = {
                base_normalize(n)
                for n in (
                    place.code.replace("_", " ").replace("-", " "),
                    place.name_fr,
                    place.name_ar,
                    place.name_en,
                )
                if n
            }
            for name in names:
                if name and f" {name} " in text and (best is None or len(name) > best[0]):
                    best = (len(name), place)
        return best[1] if best else None

    async def _governorate_row(self, code: str) -> Governorate | None:
        return await self.s.get(Governorate, code)

    async def _delivery(
        self, profile_id: uuid.UUID, place: Governorate | None, lang: str
    ) -> str | None:
        """A sentence from the store's zones and fees (None: nothing to say)."""
        row = await self.s.get(StoreDelivery, profile_id)
        if row is None or row.fee_plan_code is None:
            return None
        if place is None:
            if row.fee_plan_code != "flat":  # the fee depends on the place and nobody named one
                return None
            return delivery_sentence(
                lang,
                place=None,
                served=True,
                fee=row.flat_fee,
                delay_days=row.default_delay_days,
            )
        try:
            quote = await StoreDeliveryService(self.s).quote(profile_id, place.code)
        except (NotFoundError, StoreFieldError):
            return None
        return delivery_sentence(
            lang,
            place=getattr(place, f"name_{lang}"),
            served=quote.served,
            fee=quote.fee,
            delay_days=quote.delay_days,
        )

    # ---------- the store's own words ----------

    async def _lines(
        self, profile_id: uuid.UUID, lang: str
    ) -> tuple[list[tuple[str, str]], list[tuple[str, str]]]:
        """The store's FAQ as (question, answer) and its ready replies as (title + body, body)."""
        details = await self.s.get(StoreDetails, profile_id)
        faq = [
            (str(i.get("question", "")), str(i.get("answer", "")))
            for i in (details.faq if details else None) or []
        ]
        rows = list(
            await self.s.scalars(
                select(ReadyReply)
                .where(ReadyReply.profile_id == profile_id, ReadyReply.removed_at.is_(None))
                .order_by(ReadyReply.sort, ReadyReply.created_at, ReadyReply.id)
            )
        )
        replies = [(f"{r.title} {r.body}", r.body) for r in rows]
        if not rows:
            ever = await self.s.scalar(
                select(ReadyReply.id).where(ReadyReply.profile_id == profile_id).limit(1)
            )
            if ever is None:  # a store that never had any starts with the defaults
                replies = [
                    (f"{d['title'][lang]} {d['body'][lang]}", d["body"][lang])
                    for d in default_replies()
                ]
        return faq, replies

    async def _best_line(
        self,
        profile_id: uuid.UUID,
        wanted: frozenset[str],
        stop: set[str],
        thread: InboxThreadOut,
        lang: str,
    ) -> tuple[str, str] | None:
        """The FAQ answer or ready reply with the most words in common with the question, if it has
        enough of them: (text, source)."""
        if not wanted:
            return None
        need = min(int(await get_setting(self.s, "store_inbox_draft_min_shared")), len(wanted))
        faq, replies = await self._lines(profile_id, lang)
        best: tuple[tuple[int, int, float], str, str] | None = None
        for rank, source, pool in ((1, "faq", faq), (0, "ready_reply", replies)):
            for text, answer in pool:
                words = words_of(_VARIABLE.sub(" ", text), stop)
                shared = len(wanted & words)
                if shared < need or not answer.strip():
                    continue
                score = (shared, rank, shared / len(wanted | words))
                if best is None or score > best[0]:
                    best = (score, source, answer.strip())
        if best is None:
            return None
        order = thread.order
        day = order.expected_on if order else None
        text = fill(
            best[2],
            nickname=thread.who,
            reference=order.reference if order else None,
            day=day,
        )
        return text, best[1]

    # ---------- an AI provider, when one answers ----------

    async def _facts(self, profile_id: uuid.UUID, thread: InboxThreadOut, lang: str) -> str:
        """The store's own facts a provider may use: the product, the order, its FAQ."""
        lines = []
        if thread.product:
            price = "" if thread.product.price is None else f", {thread.product.price} DT"
            stock = "in stock" if thread.product.in_stock else "out of stock"
            lines.append(f"Product: {thread.product.name}{price}, {stock}.")
        if thread.order:
            lines.append(f"Order {thread.order.reference}: {thread.order.status}.")
        row = await self.s.get(StoreDelivery, profile_id)
        if row is not None and row.fee_plan_code == "flat" and row.flat_fee is not None:
            sentence = delivery_sentence(
                lang, place=None, served=True, fee=row.flat_fee, delay_days=row.default_delay_days
            )
            lines.append(f"Delivery: {sentence}")
        faq, _ = await self._lines(profile_id, lang)
        lines.extend(f"FAQ: {q} -> {a}" for q, a in faq[:FACTS_FAQ_LINES])
        return ai_prompts.data_block("store_facts", "\n".join(lines) or "(none)")

    async def _ai(
        self, profile_id: uuid.UUID, thread: InboxThreadOut, question: str, lang: str
    ) -> str | None:
        """What a provider writes, cleaned (numbers masked, nothing with a label word); None when
        no provider answers."""
        if not get_settings().ai_enabled:
            return None
        names = {"fr": "French", "ar": "Arabic", "en": "English"}
        try:
            result = await ai_prompts.ask(
                self.s,
                "store_inbox_draft",
                redis=self.redis,
                target_type="store_inbox",
                target_id=uuid.uuid5(profile_id, thread.key),
                language=names[lang],
                kind={
                    "order": "an order conversation (private)",
                    "question": "a question about a product",
                    "comment": "a public comment under a product",
                    "review": "a public review of the store",
                }[thread.kind],
                facts=await self._facts(profile_id, thread, lang),
                question=ai_prompts.data_block("buyer_message", question),
            )
        except Exception:  # a provider never breaks the inbox: no draft
            return None
        draft = (result.data or {}).get("draft") if result is not None else None
        if not isinstance(draft, str) or not draft.strip():
            return None
        text = mask_numbers(" ".join(draft.split()))[0]
        words = [str(w) for w in await get_setting(self.s, "label_words")]
        if find_label_words(text, words):
            return None
        limit = int(await get_setting(self.s, "message_max_chars"))
        return text[:limit].rstrip()
