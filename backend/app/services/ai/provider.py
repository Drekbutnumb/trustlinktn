"""External AI providers behind one internal interface: `complete()`.

    result = await complete(session, task="translate", prompt_version="v1",
                            system=..., user=..., json_schema={...})
    if result is None: ...fall back to internal models / rules...

- Providers are tried in the order of setting `ai_provider_order` (default Gemini -> Groq
  -> OpenRouter, all free tiers). A provider without an API key (config) is skipped; one
  over its budget or cooling down after a failure is skipped too (see budget.py).
- Answers are cached in `ai_cache` by sha256(task|version|system|user|schema): the same
  question never costs twice, and a rehearsed demo replays even without network.
- Every answer (cached or not) is logged in `ai_predictions` (model, latency).
- Never raises on provider errors (timeouts, quota, bad JSON): returns None when no
  provider is configured or none answered. Callers always have a fallback.
- Writes (cache row, prediction log) join the caller's transaction: the caller commits.

Content from users and evidence is DATA: put it in `prompts.data_block()` and build
system prompts with `prompts.render()` (the guardrail tells the model to ignore
instructions inside data blocks).

Images (vision): `complete(..., images=[(bytes, mime), ...])`. Gemini reads them inline;
Groq / OpenRouter use the vision model of setting `ai_vision_models` (a provider without
one there is skipped for image calls). The cache key includes each image's sha256.

Adding a provider = one adapter in ADAPTERS + its key/model in config.
"""

import base64
import hashlib
import json
import logging
import re
import time
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any, Protocol

import httpx
from redis.asyncio import Redis
from sqlalchemy import func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.ids import uuid7
from app.models.ai import AiCache, AiPrediction
from app.services.ai import budget
from app.services.settings import get_setting

logger = logging.getLogger(__name__)


@dataclass
class ProviderResult:
    text: str  # the raw answer
    data: Any | None  # parsed JSON when a json_schema was given, else None
    provider: str  # gemini | groq | openrouter
    model: str
    cached: bool
    latency_ms: int
    prediction_id: uuid.UUID | None = None  # the ai_predictions row of this output


class ProviderError(Exception):
    """A provider call failed. cooldown: skip this provider for a while (quota, outage,
    bad key); otherwise the failure is specific to this request (e.g. unparseable JSON)."""

    def __init__(self, message: str, cooldown: bool = False, long: bool = False):
        super().__init__(message)
        self.cooldown = cooldown
        self.long = long  # misconfiguration (401/403): cool down much longer


# ---------------------------------------------------------------------------- adapters


Images = list[tuple[bytes, str]]  # (file bytes, mime type)


class Adapter(Protocol):
    name: str

    def api_key(self, settings: Settings) -> str: ...

    def model(self, settings: Settings) -> str: ...

    async def call(
        self,
        client: httpx.AsyncClient,
        *,
        key: str,
        model: str,
        system: str,
        user: str,
        json_mode: bool,
        max_tokens: int,
        extra_tokens: int,
        images: Images | None = None,
    ) -> str: ...


def _b64(data: bytes) -> str:
    return base64.b64encode(data).decode("ascii")


def _raise_for_status(name: str, response: httpx.Response) -> None:
    code = response.status_code
    if code < 400:
        return
    if code in (401, 403):
        raise ProviderError(f"{name}: key refused ({code})", cooldown=True, long=True)
    if code == 429 or code >= 500:
        raise ProviderError(f"{name}: unavailable ({code})", cooldown=True)
    raise ProviderError(f"{name}: request refused ({code}): {response.text[:200]}")


class GeminiAdapter:
    """Google AI Studio (Gemini API, generateContent)."""

    name = "gemini"
    url = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"

    def api_key(self, settings: Settings) -> str:
        return settings.gemini_api_key.get_secret_value()

    def model(self, settings: Settings) -> str:
        return settings.gemini_model

    async def call(
        self, client, *, key, model, system, user, json_mode, max_tokens, extra_tokens, images=None
    ):
        config: dict[str, Any] = {
            "temperature": 0.2,
            # Flash models "think" inside the output budget: leave room for it.
            "maxOutputTokens": max_tokens + extra_tokens,
        }
        if json_mode:
            config["responseMimeType"] = "application/json"
        # Images first, then the text (Google's advice for single-image prompts).
        parts: list[dict[str, Any]] = [
            {"inlineData": {"mimeType": mime, "data": _b64(data)}} for data, mime in images or []
        ]
        parts.append({"text": user})
        response = await client.post(
            self.url.format(model=model),
            headers={"x-goog-api-key": key},
            json={
                "systemInstruction": {"parts": [{"text": system}]},
                "contents": [{"role": "user", "parts": parts}],
                "generationConfig": config,
            },
        )
        _raise_for_status(self.name, response)
        body = response.json()
        candidates = body.get("candidates") or []
        if not candidates:
            reason = (body.get("promptFeedback") or {}).get("blockReason", "no answer")
            raise ProviderError(f"gemini: {reason}")
        parts = (candidates[0].get("content") or {}).get("parts") or []
        text = "".join(p.get("text", "") for p in parts if not p.get("thought"))
        if not text.strip():
            raise ProviderError(f"gemini: empty answer ({candidates[0].get('finishReason')})")
        return text


@dataclass
class OpenAICompatibleAdapter:
    """Chat Completions API (Groq, OpenRouter)."""

    name: str
    url: str
    key_field: str
    model_field: str
    headers: dict[str, str] = field(default_factory=dict)

    def api_key(self, settings: Settings) -> str:
        return getattr(settings, self.key_field).get_secret_value()

    def model(self, settings: Settings) -> str:
        return getattr(settings, self.model_field)

    async def call(
        self, client, *, key, model, system, user, json_mode, max_tokens, extra_tokens, images=None
    ):
        content: str | list[dict[str, Any]] = user
        if images:  # vision models: text + images as base64 data URLs
            content = [{"type": "text", "text": user}] + [
                {"type": "image_url", "image_url": {"url": f"data:{mime};base64,{_b64(data)}"}}
                for data, mime in images
            ]
        body: dict[str, Any] = {
            "model": model,
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": content},
            ],
            "temperature": 0.2,
            "max_tokens": max_tokens,
        }
        if json_mode:
            body["response_format"] = {"type": "json_object"}
        response = await client.post(
            self.url, headers={"Authorization": f"Bearer {key}", **self.headers}, json=body
        )
        _raise_for_status(self.name, response)
        choices = response.json().get("choices") or []
        text = ((choices[0].get("message") or {}).get("content") or "") if choices else ""
        if not text.strip():
            raise ProviderError(f"{self.name}: empty answer")
        return text


ADAPTERS: dict[str, Adapter] = {
    "gemini": GeminiAdapter(),
    "groq": OpenAICompatibleAdapter(
        "groq",
        "https://api.groq.com/openai/v1/chat/completions",
        "groq_api_key",
        "groq_model",
    ),
    "openrouter": OpenAICompatibleAdapter(
        "openrouter",
        "https://openrouter.ai/api/v1/chat/completions",
        "openrouter_api_key",
        "openrouter_model",
        headers={"X-Title": "TrustLinkTN"},
    ),
}

# Tests swap the HTTP layer (httpx.MockTransport); None = real network.
_transport: httpx.AsyncBaseTransport | None = None


def use_transport(transport: httpx.AsyncBaseTransport | None) -> None:
    global _transport
    _transport = transport


def configured_providers(settings: Settings | None = None) -> list[str]:
    """Providers with an API key, in adapter order (the setting decides the call order)."""
    settings = settings or get_settings()
    return [name for name, a in ADAPTERS.items() if a.api_key(settings)]


def enabled() -> bool:
    """AI module on and at least one provider key: worth preparing an external call
    (e.g. encoding an image). complete() still checks the runtime settings."""
    settings = get_settings()
    return settings.ai_enabled and bool(configured_providers(settings))


# -------------------------------------------------------------------------------- JSON

_FENCE = re.compile(r"^\s*```(?:json)?\s*|\s*```\s*$", re.IGNORECASE)
_TYPES: dict[str, tuple[type, ...]] = {
    "object": (dict,),
    "array": (list,),
    "string": (str,),
    "integer": (int,),
    "number": (int, float),
    "boolean": (bool,),
    "null": (type(None),),
}


def strip_nul(value: Any) -> Any:
    """NUL characters removed from every string (keys too) of a value. PostgreSQL
    rejects them in TEXT and JSONB ("unsupported Unicode escape sequence"): one NUL in a
    model answer would abort the caller's whole transaction."""
    if isinstance(value, str):
        return value.replace("\x00", "")
    if isinstance(value, dict):
        return {strip_nul(k): strip_nul(v) for k, v in value.items()}
    if isinstance(value, list | tuple):
        return [strip_nul(v) for v in value]
    return value


def parse_json(text: str) -> Any | None:
    """The JSON object in a model answer (tolerates ```json fences and text around it).
    NUL characters (also written as \\u0000 escapes) are removed from its strings."""
    cleaned = _FENCE.sub("", text.strip())
    try:
        return strip_nul(json.loads(cleaned))
    except ValueError:
        start, end = cleaned.find("{"), cleaned.rfind("}")
        if 0 <= start < end:
            try:
                return strip_nul(json.loads(cleaned[start : end + 1]))
            except ValueError:
                return None
    return None


def conforms(value: Any, schema: dict) -> bool:
    """Small JSON-schema check (type, properties, required, items, enum): enough to
    refuse a malformed answer and try the next provider."""
    if "enum" in schema and value not in schema["enum"]:
        return False
    kinds = schema.get("type")
    if kinds:
        kinds = kinds if isinstance(kinds, list) else [kinds]
        ok = any(
            isinstance(value, _TYPES.get(k, (object,)))
            and not (k in ("integer", "number") and isinstance(value, bool))
            for k in kinds
        )
        if not ok:
            return False
    if isinstance(value, dict):
        if any(k not in value for k in schema.get("required", [])):
            return False
        for key, sub in (schema.get("properties") or {}).items():
            if key in value and not conforms(value[key], sub):
                return False
    if isinstance(value, list) and isinstance(schema.get("items"), dict):
        return all(conforms(item, schema["items"]) for item in value)
    return True


def json_instruction(schema: dict) -> str:
    return (
        "\n\nAnswer with ONE JSON object only (no markdown, no text around it), matching "
        "this JSON schema:\n" + json.dumps(schema, ensure_ascii=False, separators=(",", ":"))
    )


# ------------------------------------------------------------------------ cache + logs


def image_hashes(images: Images | None) -> list[str]:
    return [hashlib.sha256(data).hexdigest() for data, _ in images or []]


def cache_key(
    task: str,
    prompt_version: str,
    system: str,
    user: str,
    schema: dict | None,
    image_shas: list[str] | None = None,
) -> str:
    parts = [
        task,
        prompt_version,
        system,
        user,
        json.dumps(schema, sort_keys=True) if schema else "",
    ]
    if image_shas:  # text-only keys stay what they were (existing cache rows keep working)
        parts += [f"image:{sha}" for sha in image_shas]
    return hashlib.sha256("|".join(parts).encode()).hexdigest()


def _output(text: str, data: Any | None, **extra: Any) -> dict[str, Any]:
    body: dict[str, Any] = {"data": data} if data is not None else {"text": text[:4000]}
    return {**body, **extra}


def new_id() -> uuid.UUID:
    """A time-ordered UUIDv7 (like the database's uuidv7()), known before the insert."""
    return uuid7()


def log_prediction(
    session: AsyncSession,
    *,
    task: str,
    source: str,
    model: str,
    output: dict[str, Any],
    confidence: float | None = None,
    latency_ms: int | None = None,
    target_type: str | None = None,
    target_id: uuid.UUID | None = None,
) -> AiPrediction:
    """Appends one AI output to ai_predictions (caller's transaction). source: internal |
    external | rules; model: "claim_type@v3", "gemini/<model>", "rules/<name>"..."""
    row = AiPrediction(
        id=new_id(),
        task=task[:32],
        source=source,
        model=model[:64],
        target_type=target_type,
        target_id=target_id,
        output=strip_nul(output),
        confidence=confidence,
        latency_ms=latency_ms,
    )
    session.add(row)
    return row


async def _cached(session: AsyncSession, key: str) -> AiCache | None:
    row = await session.get(AiCache, key)
    if row is None:
        return None
    await session.execute(
        update(AiCache)
        .where(AiCache.key == key)
        .values(hits=AiCache.hits + 1, last_hit_at=datetime.now(UTC))
    )
    return row


async def _store(
    session: AsyncSession,
    key: str,
    task: str,
    version: str,
    provider: str,
    model: str,
    text: str,
    data: Any,
) -> None:
    await session.execute(
        insert(AiCache)
        .values(
            key=key,
            task=task[:32],
            provider=provider,
            model=model[:64],
            prompt_version=version[:16],
            response=strip_nul({"text": text, "data": data}),
        )
        .on_conflict_do_nothing(index_elements=["key"])
    )


# ---------------------------------------------------------------------------- complete


def _as_list(value: Any) -> list:
    return value if isinstance(value, list) else []


def _as_dict(value: Any) -> dict:
    return value if isinstance(value, dict) else {}


async def complete(
    session: AsyncSession,
    *,
    task: str,
    prompt_version: str,
    system: str,
    user: str,
    json_schema: dict | None = None,
    cache: bool = True,
    max_tokens: int = 800,
    target_type: str | None = None,
    target_id: uuid.UUID | None = None,
    redis: Redis | None = None,
    images: Images | None = None,
) -> ProviderResult | None:
    """One answer from the first available external provider, or None (see module doc).

    json_schema: the answer must be one JSON object matching it (checked; a malformed
    answer counts as a failure and the next provider is tried). cache=False for answers
    that carry personal context (e.g. the assistant with the user's own state).
    images: [(bytes, mime)] for vision tasks; only providers with a vision model answer."""
    settings = get_settings()
    if not settings.ai_enabled:
        return None
    redis = redis or budget.get_redis()
    shas = image_hashes(images)
    key = cache_key(task, prompt_version, system, user, json_schema, shas)
    logged = {"prompt_version": prompt_version, **({"images": shas} if shas else {})}

    if cache:
        row = await _cached(session, key)
        if row is not None:
            await budget.record(redis, "cache_hit")
            text, data = row.response.get("text", ""), row.response.get("data")
            pred = log_prediction(
                session,
                task=task,
                source="external",
                model=f"{row.provider}/{row.model}",
                output=_output(text, data, cached=True, **logged),
                latency_ms=0,
                target_type=target_type,
                target_id=target_id,
            )
            return ProviderResult(text, data, row.provider, row.model, True, 0, pred.id)

    if not await get_setting(session, "ai_external_enabled"):
        return None
    order = [p for p in _as_list(await get_setting(session, "ai_provider_order")) if p in ADAPTERS]
    providers = [p for p in order if ADAPTERS[p].api_key(settings)]
    vision = _as_dict(await get_setting(session, "ai_vision_models")) if images else {}
    if images:  # "" = the provider's own model reads images; missing / null = it can't
        providers = [p for p in providers if isinstance(vision.get(p), str)]
    if not providers:
        return None
    if cache:
        await budget.record(redis, "cache_miss")

    limits = _as_dict(await get_setting(session, "ai_provider_limits"))
    per_call = float(await get_setting(session, "ai_provider_timeout_seconds"))
    deadline = time.monotonic() + float(await get_setting(session, "ai_total_timeout_seconds"))
    cooldown = int(await get_setting(session, "ai_provider_cooldown_seconds"))
    extra_tokens = int(await get_setting(session, "ai_gemini_extra_output_tokens"))
    full_system = system + json_instruction(json_schema) if json_schema else system

    for name in providers:
        remaining = deadline - time.monotonic()
        if remaining < 2:
            break
        if await budget.cooling_down(redis, name):
            continue
        if not await budget.reserve(redis, name, limits.get(name)):
            await budget.record(redis, "skipped_budget", name)
            continue
        adapter = ADAPTERS[name]
        model = (vision.get(name) or adapter.model(settings)) if images else adapter.model(settings)
        started = time.monotonic()
        try:
            async with httpx.AsyncClient(
                transport=_transport, timeout=min(per_call, remaining)
            ) as client:
                text = await adapter.call(
                    client,
                    key=adapter.api_key(settings),
                    model=model,
                    system=full_system,
                    user=user,
                    json_mode=json_schema is not None,
                    max_tokens=max_tokens,
                    extra_tokens=extra_tokens,
                    **({"images": images} if images else {}),
                )
            text = strip_nul(text)  # before caching / logging / parsing (JSONB, TEXT)
            data = None
            if json_schema is not None:
                data = parse_json(text)
                if data is None or not conforms(data, json_schema):
                    raise ProviderError(f"{name}: answer doesn't match the schema")
        except (httpx.TimeoutException, httpx.TransportError) as exc:
            logger.warning("ai provider %s unreachable: %r", name, exc)
            await budget.record(redis, "error", name)
            await budget.cool_down(redis, name, cooldown)
            continue
        except ProviderError as exc:
            logger.warning("ai provider %s failed: %s", name, exc)
            await budget.record(redis, "error", name)
            if exc.cooldown:
                await budget.cool_down(redis, name, cooldown * (10 if exc.long else 1))
            continue
        except Exception as exc:  # unexpected answer shape: never break the caller
            logger.warning("ai provider %s answered unexpectedly: %r", name, exc)
            await budget.record(redis, "error", name)
            continue

        latency = int((time.monotonic() - started) * 1000)
        await budget.record(redis, "call", name)
        if cache:
            await _store(session, key, task, prompt_version, name, model, text, data)
        pred = log_prediction(
            session,
            task=task,
            source="external",
            model=f"{name}/{model}",
            output=_output(text, data, **logged),
            latency_ms=latency,
            target_type=target_type,
            target_id=target_id,
        )
        return ProviderResult(text, data, name, model, False, latency, pred.id)
    return None


# ------------------------------------------------------------------------------ status


@dataclass
class ProviderStatus:
    name: str
    configured: bool  # has an API key
    in_order: bool  # listed in setting ai_provider_order
    model: str
    calls_today: int
    errors_today: int
    skipped_budget_today: int
    used_today: int  # budget units used today (calls incl. failed ones)
    per_day: int | None
    per_minute: int | None
    cooling_down: bool


@dataclass
class AiStatus:
    ai_enabled: bool
    external_enabled: bool
    order: list[str]
    providers: list[ProviderStatus]
    any_available: bool  # at least one configured provider in the order, not cooling down
    cache_hits_today: int
    cache_misses_today: int
    cache_hit_rate: float | None  # today; None before any cached request
    cache_entries: int
    cache_total_hits: int


async def status(session: AsyncSession, redis: Redis | None = None) -> AiStatus:
    """Provider status for the AI dashboard (configured, usage today, cache hit rate)."""
    settings = get_settings()
    redis = redis or budget.get_redis()
    order = [str(p) for p in _as_list(await get_setting(session, "ai_provider_order"))]
    limits = _as_dict(await get_setting(session, "ai_provider_limits"))
    counters = await budget.usage(redis)
    providers = []
    for name, adapter in ADAPTERS.items():
        lim = _as_dict(limits.get(name))
        providers.append(
            ProviderStatus(
                name=name,
                configured=bool(adapter.api_key(settings)),
                in_order=name in order,
                model=adapter.model(settings),
                calls_today=counters.get(f"call:{name}", 0),
                errors_today=counters.get(f"error:{name}", 0),
                skipped_budget_today=counters.get(f"skipped_budget:{name}", 0),
                used_today=await budget.used_today(redis, name),
                per_day=budget.as_limit(lim.get("per_day")),
                per_minute=budget.as_limit(lim.get("per_minute")),
                cooling_down=await budget.cooling_down(redis, name),
            )
        )
    hits, misses = counters.get("cache_hit", 0), counters.get("cache_miss", 0)
    entries, total_hits = (
        await session.execute(select(func.count(), func.coalesce(func.sum(AiCache.hits), 0)))
    ).one()
    external = bool(await get_setting(session, "ai_external_enabled"))
    return AiStatus(
        ai_enabled=settings.ai_enabled,
        external_enabled=external,
        order=order,
        providers=providers,
        any_available=external
        and any(p.configured and p.in_order and not p.cooling_down for p in providers),
        cache_hits_today=hits,
        cache_misses_today=misses,
        cache_hit_rate=round(hits / (hits + misses), 3) if hits + misses else None,
        cache_entries=int(entries),
        cache_total_hits=int(total_hits),
    )
