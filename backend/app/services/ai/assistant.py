"""The website assistant: answers "how does it work" questions and "where do I stand"
questions, with actions (links to the right page) and sources (help topics).

Order (the first that works answers, `engine` says which):
1. internal: the help_intent model (a2) is confident -> the help topic's fixed answer
   (in ar/fr/en), or the user's own situation for "where do I stand" questions.
2. external: a provider (provider.py) with the help knowledge base, the user's own
   situation and the page they're on as context.
3. rules: keyword matching on the knowledge base (Derja/Arabizi/French/Arabic aware).

The assistant only knows what the user may see: their own claims (titles of claims about
them only once public), deadlines, notifications, stores and orders. Signed-out users get
help answers only. Every question and answer is stored (assistant_messages); feedback
(helpful / not) goes to ai_feedback and teaches the help_intent model (a2's training).
The knowledge base is data: app/services/ai/data/help_kb.json.
"""

import hashlib
import logging
import re
import uuid
from dataclasses import asdict, dataclass, field
from datetime import UTC, date, datetime, timedelta
from functools import lru_cache
from typing import Any

from redis.asyncio import Redis
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crypto import get_crypto
from app.core.errors import NotFoundError
from app.core.tz import TUNIS, tunis_today
from app.models.ai import AiFeedback, AssistantMessage
from app.models.claims import ACTIVE_CLAIM_STATUSES, Claim
from app.models.commerce import Order
from app.models.images import Notification
from app.models.users import User
from app.services.ai import prompts, router
from app.services.ai.helpers import (
    LANGUAGE_NAMES,
    answer_language,
    check_rate,
    detect_language,
    label_words_in,
    load_data,
    mask_phones,
    normalize,
)
from app.services.ai.internal import HELP_INTENT, record_teacher
from app.services.ai.provider import log_prediction, new_id
from app.services.ai.router import TeacherResult
from app.services.claims import ClaimsService, content_hidden_for
from app.services.community.present import active_staff
from app.services.ownership import OwnershipService
from app.services.settings import get_setting

logger = logging.getLogger(__name__)

KB_FILE = "help_kb.json"
# the page route (AssistantPageIn): a path only, it is placed in the system prompt
_ROUTE = re.compile(r"/[\w\-/]*")
MY_STATUS = "my_status"
MAX_ACTIONS = 3


# ======================================================================= knowledge base


@dataclass(frozen=True)
class Action:
    id: str
    label: str
    route: str


@dataclass
class Topic:
    id: str
    title: dict[str, str]
    answer: dict[str, str]
    keywords: list[str]
    aliases: list[str]
    audience: str  # all | signed_in
    routes: list[str]
    actions: list[str]
    help_center: bool = True  # listed in the help center (greetings aren't)

    def title_in(self, lang: str) -> str:
        return self.title.get(lang) or self.title["en"]

    def answer_in(self, lang: str) -> str:
        return self.answer.get(lang) or self.answer["en"]


@dataclass
class KnowledgeBase:
    version: int
    topics: dict[str, Topic]
    actions: dict[str, dict[str, Any]]
    # normalized keyword -> weight (1 / number of topics using it), per topic
    matchers: dict[str, list[tuple[str, float]]] = field(default_factory=dict)

    def resolve(self, label: str | None) -> Topic | None:
        """Topic for an intent label (its id or one of its aliases)."""
        if not label:
            return None
        if label in self.topics:
            return self.topics[label]
        return next((t for t in self.topics.values() if label in t.aliases), None)

    def action(self, action_id: str, lang: str) -> Action | None:
        a = self.actions.get(action_id)
        if a is None:
            return None
        return Action(action_id, a["label"].get(lang) or a["label"]["en"], a["route"])


@lru_cache
def knowledge_base() -> KnowledgeBase:
    """Loaded once per process (edit the JSON and restart)."""
    raw = load_data(KB_FILE)
    topics = {
        t["id"]: Topic(
            id=t["id"],
            title=t["title"],
            answer=t["answer"],
            keywords=t.get("keywords", []),
            aliases=t.get("aliases", []),
            audience=t.get("audience", "all"),
            routes=[r for r in t.get("routes", []) if r],
            help_center=bool(t.get("help_center", True)),
            actions=t.get("actions", []),
        )
        for t in raw["topics"]
    }
    kb = KnowledgeBase(int(raw.get("version", 1)), topics, raw["actions"])
    normalized = {
        tid: {normalize(k) for k in [*t.keywords, t.title["en"]] if k.strip()}
        for tid, t in topics.items()
    }
    df: dict[str, int] = {}
    for words in normalized.values():
        for w in words:
            df[w] = df.get(w, 0) + 1
    kb.matchers = {tid: [(w, 1.0 / df[w]) for w in words if w] for tid, words in normalized.items()}
    return kb


def _keyword_score(kw: str, text: str, tokens: set[str]) -> float:
    """How well one normalized keyword matches: a phrase counts its words; a word
    matches a token, a token starting with it, or (Arabic: prefixes like al-, long
    words: Derja affixes) a token containing it."""
    if " " in kw:
        return float(len(kw.split())) if f" {kw} " in text else 0.0
    if kw in tokens or (len(kw) >= 4 and any(t.startswith(kw) for t in tokens)):
        return 1.0
    if not kw.isascii() and len(kw) >= 3 and any(kw in t for t in tokens):
        return 1.0
    if len(kw) >= 5 and any(kw in t for t in tokens):
        return 0.5
    return 0.0


def rules_scores(message: str, route: str | None = None) -> list[tuple[float, str]]:
    """Help topics by keyword score (best first). Longer phrases count more; a keyword
    shared by several topics counts less; the current page adds a little."""
    kb = knowledge_base()
    text = f" {normalize(message)} "
    tokens = set(text.split())
    scores = []
    for tid, matchers in kb.matchers.items():
        score = sum(weight * _keyword_score(kw, text, tokens) for kw, weight in matchers)
        if score and route and any(route.startswith(r) for r in kb.topics[tid].routes):
            score += 0.3
        if score:
            scores.append((round(score, 3), tid))
    return sorted(scores, key=lambda s: -s[0])


# ============================================================================ user state

_STATUS_WORDS = {
    "submitted": {"en": "in review", "fr": "en examen", "ar": "قيد المراجعة"},
    "awaiting_response": {
        "en": "waiting for the other side's reply",
        "fr": "en attente de la réponse de l'autre partie",
        "ar": "في انتظار رد الطرف الآخر",
    },
    "disputed": {"en": "answered", "fr": "a reçu une réponse", "ar": "تمّ الرد عليها"},
}

_STATE_TEXTS = {
    "filed": {
        "en": "Your open claims ({n}):",
        "fr": "Vos réclamations ouvertes ({n}) :",
        "ar": "شكاواك المفتوحة ({n}):",
    },
    "filed_item": {
        "en": "'{title}': {status}",
        "fr": "« {title} » : {status}",
        "ar": "«{title}»: {status}",
    },
    "filed_deadline": {
        "en": " (reply deadline {date})",
        "fr": " (échéance de réponse {date})",
        "ar": " (آخر أجل للرد {date})",
    },
    "more_evidence": {
        "en": "A moderator asked for more evidence on '{title}': add a correction with the file.",
        "fr": "Un modérateur demande plus de preuves pour « {title} » : "
        "ajoutez une correction avec le fichier.",
        "ar": "طلب مشرف أدلة إضافية لشكوى «{title}»: أضف تصحيحًا مع الملف.",
    },
    "reply_due": {
        "en": "A claim about you waits for your reply: '{title}' (deadline {date}).",
        "fr": "Une réclamation vous concernant attend votre réponse : « {title} » "
        "(échéance {date}).",
        "ar": "شكوى تخصك تنتظر ردك: «{title}» (آخر أجل {date}).",
    },
    "about_me_review": {
        "en": "{n} claim(s) about you are in review; "
        "you can reply once a moderator publishes them.",
        "fr": "{n} réclamation(s) vous concernant sont en examen ; "
        "vous pourrez répondre après publication par un modérateur.",
        "ar": "{n} شكوى/شكاوى تخصك قيد المراجعة؛ يمكنك الرد بعد أن ينشرها مشرف.",
    },
    "about_me_open": {
        "en": "{n} claim(s) about you are open (answered or in discussion).",
        "fr": "{n} réclamation(s) vous concernant sont ouvertes (avec réponse ou en discussion).",
        "ar": "{n} شكوى/شكاوى تخصك مفتوحة (تم الرد عليها أو قيد النقاش).",
    },
    "unread": {
        "en": "You have {n} unread notification(s).",
        "fr": "Vous avez {n} notification(s) non lue(s).",
        "ar": "لديك {n} إشعار/إشعارات غير مقروءة.",
    },
    "stores": {
        "en": "Your verified store(s): {list}.",
        "fr": "Votre/vos boutique(s) vérifiée(s) : {list}.",
        "ar": "متجرك/متاجرك الموثّقة: {list}.",
    },
    "store_orders": {
        "en": "{n} order(s) in your order book are not delivered yet.",
        "fr": "{n} commande(s) de votre carnet ne sont pas encore livrées.",
        "ar": "{n} طلب/طلبات في دفترك لم تُسلَّم بعد.",
    },
    "buyer_orders": {
        "en": "{n} of your orders wait for your answer: received or not?",
        "fr": "{n} de vos commandes attendent votre réponse : reçue ou non ?",
        "ar": "{n} من طلباتك تنتظر جوابك: هل استلمتها أم لا؟",
    },
    "staff_queue": {
        "en": "{n} claim(s) wait in the moderation queue.",
        "fr": "{n} réclamation(s) attendent dans la file de modération.",
        "ar": "{n} شكوى/شكاوى تنتظر في قائمة الإشراف.",
    },
    "nothing": {
        "en": "Nothing needs your attention right now.",
        "fr": "Rien ne demande votre attention pour le moment.",
        "ar": "لا شيء يحتاج إلى انتباهك حاليًا.",
    },
}


def _t(key: str, lang: str, **values: Any) -> str:
    texts = _STATE_TEXTS[key]
    return (texts.get(lang) or texts["en"]).format(**values)


_MONTHS = {
    "fr": "janvier février mars avril mai juin juillet août septembre octobre novembre décembre",
    "en": "January February March April May June July August September October November December",
    "ar": "يناير فبراير مارس أبريل مايو يونيو يوليو أغسطس سبتمبر أكتوبر نوفمبر ديسمبر",
}


def day_words(iso: str | None, lang: str, today: date | None = None) -> str:
    """A day as the reader says it ("2026-10-26": fr "26 octobre", en "26 October", ar
    "26 أكتوبر"), the year added when it is not this year; "-" for none. The answer's text only:
    the state's data keeps the ISO day."""
    if not iso:
        return "-"
    try:
        day = date.fromisoformat(iso)
    except ValueError:
        return iso
    months = (_MONTHS.get(lang) or _MONTHS["en"]).split()
    words = f"{day.day} {months[day.month - 1]}"
    return words if day.year == (today or tunis_today()).year else f"{words} {day.year}"


@dataclass
class UserState:
    """What the signed-in user may see about their own situation (read-only)."""

    filed: list[dict[str, Any]] = field(default_factory=list)  # open claims they filed
    filed_count: int = 0
    more_evidence: list[dict[str, Any]] = field(default_factory=list)
    replies_due: list[dict[str, Any]] = field(default_factory=list)
    about_me_in_review: int = 0
    about_me_open: int = 0
    unread_notifications: int = 0
    stores: list[str] = field(default_factory=list)
    store_orders_open: int = 0
    buyer_orders_to_answer: int = 0
    staff_queue: int | None = None

    @property
    def empty(self) -> bool:
        return not (
            self.filed
            or self.replies_due
            or self.about_me_in_review
            or self.about_me_open
            or self.unread_notifications
            or self.store_orders_open
            or self.buyer_orders_to_answer
            or self.staff_queue
        )

    def lines(self, lang: str) -> list[str]:
        out = []
        for item in self.replies_due:
            out.append(
                _t("reply_due", lang, title=item["title"], date=day_words(item["deadline"], lang))
            )
        for item in self.more_evidence:
            out.append(_t("more_evidence", lang, title=item["title"]))
        if self.filed:
            out.append(_t("filed", lang, n=self.filed_count))
            for item in self.filed:
                status = _STATUS_WORDS.get(item["status"], {}).get(lang, item["status"])
                line = "- " + _t("filed_item", lang, title=item["title"], status=status)
                if item["deadline"]:
                    line += _t("filed_deadline", lang, date=day_words(item["deadline"], lang))
                out.append(line)
        if self.about_me_in_review:
            out.append(_t("about_me_review", lang, n=self.about_me_in_review))
        if self.about_me_open:
            out.append(_t("about_me_open", lang, n=self.about_me_open))
        if self.unread_notifications:
            out.append(_t("unread", lang, n=self.unread_notifications))
        if self.stores:
            out.append(_t("stores", lang, list=", ".join(self.stores)))
        if self.store_orders_open:
            out.append(_t("store_orders", lang, n=self.store_orders_open))
        if self.buyer_orders_to_answer:
            out.append(_t("buyer_orders", lang, n=self.buyer_orders_to_answer))
        if self.staff_queue:
            out.append(_t("staff_queue", lang, n=self.staff_queue))
        return out

    def actions(self) -> list[str]:
        ids = []
        if self.replies_due or self.about_me_in_review or self.about_me_open:
            ids.append("claims_about_me")
        if self.filed or self.more_evidence:
            ids.append("my_claims")
        if self.buyer_orders_to_answer:
            ids.append("my_orders")
        if self.store_orders_open:
            ids.append("order_book")
        if self.staff_queue:
            ids.append("moderation")
        if self.unread_notifications:
            ids.append("notifications")
        return ids


def _day(value) -> str | None:
    """The Tunisian day of a moment, ISO (the state's data; the text says it in words)."""
    return value.astimezone(TUNIS).date().isoformat() if value is not None else None


# ============================================================================== service


@dataclass
class AssistantReply:
    conversation_id: uuid.UUID
    message_id: uuid.UUID  # the answer (for feedback)
    answer: str
    actions: list[Action]
    sources: list[Topic]
    suggestions: list[str]  # related questions the user can tap
    engine: str  # internal | external | rules
    language: str  # the answer's language: ar | fr | en | derja
    labels_language: str  # ar | fr | en: action labels, topic titles, suggestions


class AssistantService:
    def __init__(self, session: AsyncSession, redis: Redis):
        self.s = session
        self.redis = redis
        self.kb = knowledge_base()

    # ---------- asking ----------

    async def ask(
        self,
        user: User | None,
        message: str,
        *,
        conversation_id: uuid.UUID | None = None,
        page: dict[str, Any] | None = None,
        client_key: str = "anonymous",
        ui_language: str | None = None,
    ) -> AssistantReply:
        if user is not None:
            await check_rate(self.s, self.redis, f"assistant:u:{user.id}", "ai_assistant_per_hour")
        else:
            await check_rate(
                self.s, self.redis, f"assistant:ip:{client_key}", "ai_assistant_anon_per_hour"
            )
        message = message.strip()
        history: list[AssistantMessage] = []
        if conversation_id is not None:
            try:
                history = await self._history(user, conversation_id)
            except NotFoundError:  # not the caller's (e.g. asked before signing in): new one
                conversation_id = None
        conversation_id = conversation_id or new_id()
        detected = detect_language(message)
        # Arabizi / unclear: the app's language, else the user's setting, else French.
        lang = answer_language(detected, user, fallback=ui_language or "fr")
        if ui_language and detected == "derja":
            lang = ui_language
        route = str((page or {}).get("route") or "")[:200] or None
        if route is not None and not _ROUTE.fullmatch(route):  # goes into the system prompt
            route = None
        states: list[UserState | None] = []

        async def state() -> UserState | None:
            """The user's own situation, loaded once and only when an answer needs it."""
            if not states:
                states.append(await self.user_state(user) if user is not None else None)
            return states[0]

        user_msg_id, answer_id = new_id(), new_id()
        asked_at = datetime.now(UTC)

        topic, intent, confidence, model = None, None, None, None
        pred = await self._intent(message, answer_id)
        confident = None  # the local answer: a confident intent with a help topic
        if pred is not None:
            intent, confidence, model = pred.label, pred.confidence, pred.model
            threshold = float(await get_setting(self.s, "ai_assistant_intent_threshold"))
            if pred.confidence >= threshold and self.kb.resolve(pred.label) is not None:
                confident = pred

        async def teacher() -> TeacherResult | None:
            return await self._external(
                user, message, detected, lang, history, await state(), page, route, answer_id
            )

        # Task help_answer, low risk (router.py): the local model answers at once; the
        # external AI only when it has no confident answer (never a sampled re-check
        # here: the user would wait for it). A low-confidence local answer is compared
        # with the teacher's below (record_teacher), so the router stores no second
        # silver label for it (model=None).
        routed = await router.run_task(
            self.s,
            "help_answer",
            local=router.given(confident),
            teacher=teacher,
            model=HELP_INTENT if pred is None else None,
            text=message,
            target_type="assistant_message",
            target_id=answer_id,
            sample=False,
        )
        if pred is not None and routed.teacher is not None and routed.teacher.label:
            await record_teacher(
                self.s,
                HELP_INTENT,
                message,
                routed.teacher.label,
                provider=routed.teacher.provider,
                target_type="assistant_message",
                target_id=answer_id,
                local=pred,
            )

        engine, answer, action_ids, sources = "internal", "", [], []
        if routed.engine == "local":
            topic = self.kb.resolve(routed.label)
        if topic is not None:
            answer, action_ids = self._canned(
                topic, lang, user, await self._state_for(topic, state)
            )
            sources = [topic]
        elif routed.engine == "teacher" and routed.teacher is not None:
            engine, (answer, action_ids, sources) = "external", routed.teacher.data
        else:
            engine = "rules"
            scores = rules_scores(message, route)
            min_score = float(await get_setting(self.s, "ai_assistant_rules_min_score"))
            if scores and scores[0][0] >= min_score:
                topic = self.kb.topics[scores[0][1]]
                answer, action_ids = self._canned(
                    topic, lang, user, await self._state_for(topic, state)
                )
                sources = [topic]
            else:
                answer, action_ids = self._fallback(lang)

        actions = self._actions(action_ids, lang, user)
        suggestions = self._suggestions(message, route, lang, {t.id for t in sources})
        self.s.add(
            AssistantMessage(
                id=user_msg_id,
                created_at=asked_at,
                user_id=user.id if user else None,
                conversation_id=conversation_id,
                role="user",
                content=message,
                meta={"page": page or None, "language": detected},
            )
        )
        main_topic = sources[0].id if sources else None
        self.s.add(
            AssistantMessage(
                id=answer_id,
                # explicit times: the answer always sorts after its question
                created_at=asked_at + timedelta(milliseconds=1),
                user_id=user.id if user else None,
                conversation_id=conversation_id,
                role="assistant",
                content=answer,
                meta={
                    "engine": engine,
                    "topic": main_topic,
                    # the help_intent label this answer stands for (a2 learns from
                    # helpful answers): the topic id, the model's label otherwise
                    "intent": main_topic or intent,
                    "intent_predicted": intent,
                    "intent_confidence": confidence,
                    "actions": [asdict(a) for a in actions],
                    "sources": [t.id for t in sources],
                    "suggestions": suggestions,
                    "language": lang if engine != "external" else detected,
                },
            )
        )
        if engine != "external":  # external answers are logged by the provider
            log_prediction(
                self.s,
                task="assistant",
                source="internal" if engine == "internal" else "rules",
                model=model
                if engine == "internal" and model
                else f"rules/help_kb@v{self.kb.version}",
                output={"topic": main_topic, "language": lang, "actions": action_ids},
                confidence=confidence if engine == "internal" else None,
                target_type="assistant_message",
                target_id=answer_id,
            )
        return AssistantReply(
            conversation_id,
            answer_id,
            answer,
            actions,
            sources,
            suggestions,
            engine,
            lang if engine != "external" else detected,
            lang,
        )

    @staticmethod
    async def _state_for(topic: Topic, state) -> UserState | None:
        return await state() if topic.id == MY_STATUS else None

    async def _intent(self, message: str, answer_id: uuid.UUID):
        try:
            from app.services.ai.internal import help_intent

            return await help_intent(
                self.s, message, target_type="assistant_message", target_id=answer_id
            )
        except Exception:
            logger.exception("help_intent model unavailable")
            return None

    def _canned(
        self, topic: Topic, lang: str, user: User | None, state: UserState | None
    ) -> tuple[str, list[str]]:
        if topic.id == MY_STATUS and state is not None:
            lines = state.lines(lang) or [_t("nothing", lang)]
            return "\n".join(lines), state.actions() or topic.actions
        if topic.audience == "signed_in" and user is None:
            return topic.answer_in(lang), ["sign_in"]
        return topic.answer_in(lang), topic.actions

    def _fallback(self, lang: str) -> tuple[str, list[str]]:
        intro = {
            "en": "I can help with how TrustLinkTN works: checking a store or a number, "
            "filing or answering a claim, evidence, tiers, store verification, orders and "
            "delivery problems. Try one of the questions below.",
            "fr": "Je peux vous aider sur le fonctionnement de TrustLinkTN : vérifier une "
            "boutique ou un numéro, déposer ou répondre à une réclamation, les preuves, les "
            "niveaux, la vérification des boutiques, les commandes et la livraison. Essayez "
            "une des questions ci-dessous.",
            "ar": "يمكنني مساعدتك في فهم TrustLinkTN: التحقق من متجر أو رقم، تقديم شكوى أو "
            "الرد عليها، الأدلة، المستويات، توثيق المتاجر، الطلبات ومشاكل التوصيل. جرّب "
            "أحد الأسئلة أدناه.",
        }
        return intro.get(lang, intro["en"]), ["check_store", "file_claim", "help"]

    def _actions(self, ids: list[str], lang: str, user: User | None) -> list[Action]:
        out: list[Action] = []
        for action_id in dict.fromkeys(ids):
            if action_id == "sign_in" and user is not None:
                continue
            if action_id == "moderation" and not active_staff(user):
                continue
            action = self.kb.action(action_id, lang)
            if action is not None:
                out.append(action)
        return out[:MAX_ACTIONS]

    def _suggestions(
        self, message: str, route: str | None, lang: str, exclude: set[str]
    ) -> list[str]:
        """Titles of related help topics (the app sends one back as the next question)."""
        ids = [
            tid
            for _, tid in rules_scores(message, route)
            if tid not in exclude and self.kb.topics[tid].help_center
        ]
        for default in ("check_store", "file_claim", "tiers", "evidence", "verify_store"):
            if default not in ids and default not in exclude:
                ids.append(default)
        return [self.kb.topics[t].title_in(lang) for t in ids[:3] if t in self.kb.topics]

    async def _external(
        self,
        user: User | None,
        message: str,
        detected: str,
        lang: str,
        history: list[AssistantMessage],
        state: UserState | None,
        page: dict[str, Any] | None,
        route: str | None,
        answer_id: uuid.UUID,
    ) -> TeacherResult | None:
        """The external AI's answer (the teacher of task help_answer): label = the first
        help topic it used (= a help_intent code), data = (answer, action ids, topics).
        None: no provider answered, or the answer was refused (label words)."""
        kb_text = "\n".join(
            f"{t.id}: {t.title['en']}: {t.answer['en']}"
            for t in self.kb.topics.values()
            if t.id != MY_STATUS
        )
        actions_text = "\n".join(
            f"{aid}: {a['label']['en']}"
            for aid, a in self.kb.actions.items()
            if aid != "moderation" or active_staff(user)
        )
        state_lines = state.lines("en") if state is not None else []
        state_text = (
            prompts.data_block("user_state", mask_phones("\n".join(state_lines)))
            if state is not None
            else "(signed out: only general help)"
        )
        page_text = route or "(unknown)"
        if user is not None and page and page.get("entity_id") and route and "/claims/" in route:
            page_text += await self._claim_context(user, page.get("entity_id"))
        turns = int(await get_setting(self.s, "ai_assistant_history_turns"))
        history_text = "\n".join(
            f"{m.role}: {mask_phones(m.content)[:600]}" for m in history[-turns * 2 :]
        )
        language = LANGUAGE_NAMES.get(detected if detected == "derja" else lang, "English")
        result = await prompts.ask(
            self.s,
            "assistant",
            # Answers built on a user's own situation are never cached.
            cache=user is None,
            redis=self.redis,
            target_type="assistant_message",
            target_id=answer_id,
            language=language,
            kb=kb_text,
            actions=actions_text,
            page=page_text,
            state=state_text,
            history=history_text or "(new conversation)",
            message=mask_phones(message),
        )
        data = result.data if result is not None and isinstance(result.data, dict) else None
        if data is None:
            return None
        answer = str(data.get("answer") or "").strip()[:1500]
        if not answer or await label_words_in(self.s, answer):
            return None
        action_ids = [str(a) for a in data.get("action_ids") or [] if str(a) in self.kb.actions]
        sources = [self.kb.topics[s] for s in data.get("sources") or [] if s in self.kb.topics]
        return TeacherResult.from_provider(
            result, sources[0].id if sources else None, data=(answer, action_ids, sources)
        )

    async def _claim_context(self, user: User, entity_id: Any) -> str:
        """The claim the user is looking at, if they may see it (party or staff)."""
        try:
            claim_id = uuid.UUID(str(entity_id))
            detail = await ClaimsService(self.s, self.redis, get_crypto()).detail(user, claim_id)
        except Exception:
            return ""
        c = detail.claim
        title = "(content not public yet)" if detail.content_hidden else mask_phones(c.title)
        can = ", ".join(detail.allowed_entry_types) or "nothing to post now"
        return (
            f"; viewing a claim where the user is the {detail.viewer_role}: "
            + prompts.data_block("claim_title", title)
            + f" status {c.status}, reply deadline {_day(c.response_deadline) or '-'}, "
            f"the user can post: {can}"
        )

    # ---------- the user's own situation ----------

    async def user_state(self, user: User) -> UserState:
        s = self.s
        state = UserState()
        filed = list(
            await s.scalars(
                select(Claim)
                .where(
                    Claim.claimant_user_id == user.id,
                    Claim.status.in_(ACTIVE_CLAIM_STATUSES),
                )
                .order_by(Claim.created_at.desc())
            )
        )
        state.filed_count = len(filed)
        state.filed = [
            {
                "id": str(c.id),
                "title": c.title,
                "status": c.status,
                "deadline": _day(c.response_deadline) if c.status == "awaiting_response" else None,
            }
            for c in filed[:5]
        ]
        state.more_evidence = [
            {"id": str(c.id), "title": c.title}
            for c in filed
            if c.status == "submitted" and c.more_evidence_requested_at is not None
        ]
        try:
            against = await ClaimsService(s, self.redis, get_crypto()).against(user)
        except Exception:
            logger.exception("claims about the user unavailable")
            against = []
        for c in against:
            if c.status not in ACTIVE_CLAIM_STATUSES:
                continue
            hidden = content_hidden_for(c, "respondent")
            if hidden:
                state.about_me_in_review += 1
            elif c.status == "awaiting_response":
                state.replies_due.append(
                    {"id": str(c.id), "title": c.title, "deadline": _day(c.response_deadline)}
                )
            else:
                state.about_me_open += 1
        state.unread_notifications = (
            await s.scalar(
                select(func.count())
                .select_from(Notification)
                .where(Notification.user_id == user.id, Notification.read_at.is_(None))
            )
            or 0
        )
        stores = await OwnershipService(s, get_crypto()).my_stores(user)
        state.stores = [f"@{v.profile.handle} ({v.profile.platform_code})" for v in stores][:5]
        if stores:
            state.store_orders_open = (
                await s.scalar(
                    select(func.count())
                    .select_from(Order)
                    .where(
                        Order.seller_user_id == user.id,
                        Order.status.in_(("pending_confirmation", "confirmed", "shipped")),
                    )
                )
                or 0
            )
        state.buyer_orders_to_answer = (
            await s.scalar(
                select(func.count())
                .select_from(Order)
                .where(
                    Order.buyer_user_id == user.id,
                    Order.status.in_(("shipped", "delivered")),
                    Order.buyer_received_at.is_(None),
                    Order.buyer_not_received_at.is_(None),
                )
            )
            or 0
        )
        if active_staff(user):
            state.staff_queue = (
                await s.scalar(
                    select(func.count()).select_from(Claim).where(Claim.status == "submitted")
                )
                or 0
            )
        return state

    # ---------- conversations & feedback ----------

    async def _history(
        self, user: User | None, conversation_id: uuid.UUID
    ) -> list[AssistantMessage]:
        rows = list(
            await self.s.scalars(
                select(AssistantMessage)
                .where(AssistantMessage.conversation_id == conversation_id)
                .order_by(AssistantMessage.created_at, AssistantMessage.id)
            )
        )
        owner = user.id if user is not None else None
        if not rows or any(m.user_id != owner for m in rows):
            raise NotFoundError("conversation not found", code="conversation_not_found")
        return rows

    async def conversation(
        self, user: User | None, conversation_id: uuid.UUID
    ) -> list[AssistantMessage]:
        """A conversation's messages, oldest first (only its owner)."""
        return await self._history(user, conversation_id)

    async def feedback(
        self, user: User | None, message_id: uuid.UUID, helpful: bool, client_key: str
    ) -> AiFeedback:
        """'Was this helpful?' on an answer. The latest vote counts; the same vote twice
        is stored once."""
        if user is None:
            await check_rate(
                self.s, self.redis, f"assistant:ip:{client_key}", "ai_assistant_anon_per_hour"
            )
        msg = await self.s.get(AssistantMessage, message_id)
        owner = user.id if user is not None else None
        if msg is None or msg.role != "assistant" or msg.user_id != owner:
            raise NotFoundError("answer not found", code="message_not_found")
        signal = "assistant_helpful" if helpful else "assistant_unhelpful"
        last = await self.s.scalar(
            select(AiFeedback)
            .where(
                AiFeedback.target_type == "assistant_message",
                AiFeedback.target_id == message_id,
            )
            .order_by(AiFeedback.created_at.desc(), AiFeedback.id.desc())
            .limit(1)
        )
        if last is not None and last.signal == signal:
            return last
        meta = msg.meta or {}
        row = AiFeedback(
            id=new_id(),
            user_id=owner,
            signal=signal,
            target_type="assistant_message",
            target_id=message_id,
            detail={
                "helpful": helpful,
                "conversation_id": str(msg.conversation_id),
                "engine": meta.get("engine"),
                "topic": meta.get("topic"),
                "intent": meta.get("intent"),
            },
        )
        self.s.add(row)
        return row


def client_key(ip: str | None) -> str:
    """Rate-limit key for signed-out visitors (the IP is never stored in clear)."""
    return hashlib.sha256((ip or "unknown").encode()).hexdigest()[:32]


def help_topics(lang: str) -> list[tuple[Topic, list[Action]]]:
    """Every help topic with its actions (the web app's help center)."""
    kb = knowledge_base()
    return [
        (t, [a for a in (kb.action(i, lang) for i in t.actions) if a is not None])
        for t in kb.topics.values()
        if t.id != MY_STATUS and t.help_center
    ]
