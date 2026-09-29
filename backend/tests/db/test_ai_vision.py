"""AI vision (LATE ADDITION 1): images in provider.complete(), the evidence_read prompt,
the vision reading merged with the local OCR in evidence processing, the checks on the
merged reading, pending Derja terms. Providers are mocked (httpx.MockTransport)."""

import base64
import hashlib
import io
import json
import uuid
from datetime import date
from decimal import Decimal

import httpx
import pytest
from PIL import Image, ImageDraw
from pydantic import SecretStr
from sqlalchemy import func, select, text

from app.core.config import get_settings
from app.core.crypto import get_crypto
from app.models.ai import AiCache, AiPrediction, DerjaTerm
from app.models.claims import Claim, Evidence
from app.models.system import Setting
from app.services import embeddings, evidence_processing
from app.services.ai import budget, internal, prompts, provider
from app.services.ai.checks import run_checks
from app.services.evidence_processing import process_evidence
from app.services.imaging import Box
from app.services.ocr import (
    OcrWord,
    amounts_in_text,
    handles_in_text,
    links_in_text,
    merged_text,
    parse_amount,
    reading_amounts,
    reading_facts,
    reading_text,
)
from app.storage import create_s3_client
from tests.db.test_claims import claim_body, upload

BUYER, SELLER = "22111111", "98765432"
TODAY = date.today()
TERM = "tbarbich"  # not in the starter glossary: becomes a pending term

AI_READING = {
    "text": "بعثتلو 89,500 DT على D17\nنستنى في الكولي من نهار",
    "phones": ["٩٨ ٧٦٥ ٤٣٢"],
    "handles": ["@bella_shop"],
    "links": [],
    "dates": [TODAY.isoformat()],
    "amounts": ["89,500 DT"],
    "description": "A chat screenshot about a payment and a parcel.",
    "derja_terms": [
        {"term": TERM, "meaning": "looking around for something", "normalized": TERM},
        {"term": "", "meaning": "dropped: no term"},
    ],
}


# ---------------------------------------------------------------------------- fixtures


class FakeVision:
    """Gemini / Groq / OpenRouter behind httpx.MockTransport. answers[name]: a dict
    (JSON answer), a str (raw answer) or an int (HTTP status). on_request: an async hook
    run during the call (e.g. to check the evidence row isn't locked meanwhile)."""

    def __init__(self):
        self.answers: dict[str, object] = {}
        self.requests: list[tuple[str, dict]] = []
        self.on_request = None

    async def handler(self, request: httpx.Request) -> httpx.Response:
        host = request.url.host
        name = "gemini" if "google" in host else "groq" if "groq" in host else "openrouter"
        body = json.loads(request.content)
        self.requests.append((name, body))
        if self.on_request is not None:
            await self.on_request()
        answer = self.answers.get(name, 503)
        if isinstance(answer, int):
            return httpx.Response(answer, json={"error": "nope"})
        if isinstance(answer, dict):
            answer = json.dumps(answer, ensure_ascii=False)
        if name == "gemini":
            parts = [{"text": answer}]
            return httpx.Response(200, json={"candidates": [{"content": {"parts": parts}}]})
        return httpx.Response(200, json={"choices": [{"message": {"content": answer}}]})

    def calls(self, name: str) -> int:
        return sum(1 for n, _ in self.requests if n == name)


class FakeOcr:
    """The local OCR, fixed lines (RapidOCR itself is tested in test_ai_fasttrack)."""

    name = "fake"

    def __init__(self):
        self.lines: list[str] = ["Order confirmed", "Thanks"]

    def read(self, img) -> list[OcrWord]:
        return [
            OcrWord(f"w{i}", line, Box(10, 10 + 40 * i, 200, 30, 0.9))
            for i, line in enumerate(self.lines)
        ]


def with_keys(*names: str):
    return get_settings().model_copy(
        update={
            f"{n}_api_key": SecretStr(f"{n}-key" if n in names else "")
            for n in ("gemini", "groq", "openrouter")
        }
    )


@pytest.fixture(autouse=True)
def ai_env(redis, monkeypatch):
    """Test Redis for budgets, no provider key, a network that fails the test if used,
    no CLIP model (RAM), no internal claim-type model (deterministic checks)."""
    budget.use_redis(redis)

    def no_network(request):
        raise AssertionError(f"unexpected provider call: {request.url}")

    provider.use_transport(httpx.MockTransport(no_network))
    monkeypatch.setattr(provider, "get_settings", lambda: with_keys())
    monkeypatch.setattr(embeddings, "embed", lambda img: None)

    async def no_model(*args, **kwargs):
        return None

    monkeypatch.setattr(internal, "classify_claim_type", no_model)
    yield
    budget.use_redis(None)
    provider.use_transport(None)


@pytest.fixture
def ocr(monkeypatch):
    fake = FakeOcr()
    monkeypatch.setattr(evidence_processing, "get_ocr_engine", lambda: fake)
    return fake


@pytest.fixture
def vision(monkeypatch):
    """Providers configured (Gemini only unless a test changes it) and mocked."""
    fake = FakeVision()
    monkeypatch.setattr(provider, "get_settings", lambda: with_keys("gemini"))
    provider.use_transport(httpx.MockTransport(fake.handler))
    return fake


@pytest.fixture
def s3():
    return create_s3_client()


def picture(size=(1200, 2400), software: str | None = None) -> bytes:
    """A JPEG screenshot-like picture (optionally with an EXIF editor tag)."""
    img = Image.new("RGB", size, (240, 240, 240))
    ImageDraw.Draw(img).rectangle((0, 0, size[0], 120), fill=(30, 120, 200))
    buf = io.BytesIO()
    exif = Image.Exif()
    if software:
        exif[0x0131] = software
    img.save(buf, format="JPEG", quality=90, exif=exif.tobytes())
    return buf.getvalue()


async def uploaded(api, headers, data: bytes, kind="chat_screenshot") -> uuid.UUID:
    r = await upload(api, headers, kind, data=data)
    assert r.status_code == 200, r.text
    return uuid.UUID(r.json()["id"])


async def set_setting(session, key, value):
    await session.merge(Setting(key=key, value=value))
    await session.commit()


def sent_images(body: dict) -> list[bytes]:
    parts = body["contents"][0]["parts"]
    return [base64.b64decode(p["inlineData"]["data"]) for p in parts if "inlineData" in p]


# ------------------------------------------------------------------------ text helpers


def test_amounts_handles_links_and_merged_reading():
    found = amounts_in_text("Sac 89 DT, total 1 250,500 dt, TND 45, 30 د.ت, 12€, D17, 22 123 456")
    assert [(str(a.value), a.currency) for a in found] == [
        ("89", "TND"),
        ("1250.500", "TND"),
        ("30", "TND"),
        ("12", "EUR"),
        ("45", "TND"),
    ]
    assert amounts_in_text("send on D17, order 1234") == []  # bare numbers aren't amounts
    assert parse_amount("89.5").value == Decimal("89.5") and parse_amount("89.5").currency is None
    assert parse_amount(89).value == Decimal(89) and parse_amount("n/a") is None
    assert handles_in_text("chez @Bella_Shop. et @x") == ["@bella_shop"]
    assert links_in_text("https://instagram.com/bella_shop, tiktok.com/@shop.") == [
        "https://instagram.com/bella_shop",
        "tiktok.com/@shop",
    ]
    assert merged_text("AI text", "ai text") == "AI text"  # same reading kept once
    assert merged_text("AI", "local") == "AI\n\nlocal"  # AI first, both kept
    assert merged_text(None, "local") == "local" and merged_text("", None) is None

    fields = {"reading": {"external": {"phones": ["٩٨ ٧٦٥ ٤٣٢"], "amounts": ["89.5", "45 TND"]}}}
    assert "٩٨ ٧٦٥ ٤٣٢" in reading_text("Order 89,500 DT", fields)
    amounts = {str(a.value): a.currency for a in reading_amounts("Order 89,500 DT", fields)}
    assert amounts == {"89.500": "TND", "45": "TND"}  # same value: the one with a currency
    facts = reading_facts("Order 89,500 DT le 12/09/2026", fields)
    assert facts["phones"] == ["+21698765432"] and facts["dates"] == ["2026-09-12"]
    assert reading_text(None, None) == ""


# ---------------------------------------------------------------------------- provider


async def test_complete_sends_images_and_caches_by_image(session, vision):
    vision.answers["gemini"] = {"translation": "ok"}
    schema = {"type": "object", "required": ["translation"]}
    kwargs = dict(task="t", prompt_version="v1", system="s", user="u", json_schema=schema)
    first, second = picture((300, 200)), picture((200, 300))

    r = await provider.complete(session, images=[(first, "image/jpeg")], **kwargs)
    assert r is not None and r.provider == "gemini" and r.data == {"translation": "ok"}
    [(_, body)] = vision.requests
    assert sent_images(body) == [first]
    assert body["contents"][0]["parts"][0]["inlineData"]["mimeType"] == "image/jpeg"
    assert body["contents"][0]["parts"][-1] == {"text": "u"}

    again = await provider.complete(session, images=[(first, "image/jpeg")], **kwargs)
    assert again.cached and vision.calls("gemini") == 1  # same image: from the cache
    other = await provider.complete(session, images=[(second, "image/jpeg")], **kwargs)
    assert not other.cached and vision.calls("gemini") == 2  # another image: a new call
    text_only = await provider.complete(session, **kwargs)
    assert not text_only.cached and vision.calls("gemini") == 3
    assert "inlineData" not in json.dumps(vision.requests[-1][1])

    # The key includes the image sha256; text-only keys are unchanged.
    sha = hashlib.sha256(first).hexdigest()
    assert provider.cache_key("t", "v1", "s", "u", schema) == provider.cache_key(
        "t", "v1", "s", "u", schema, []
    )
    assert provider.cache_key("t", "v1", "s", "u", schema, [sha]) != provider.cache_key(
        "t", "v1", "s", "u", schema
    )
    assert await session.get(AiCache, provider.cache_key("t", "v1", "s", "u", schema, [sha]))
    log = await session.get(AiPrediction, r.prediction_id)
    assert log.output["images"] == [sha] and log.source == "external"


async def test_image_calls_use_vision_models_or_skip_the_provider(session, vision, monkeypatch):
    monkeypatch.setattr(provider, "get_settings", lambda: with_keys("gemini", "groq"))
    vision.answers["groq"] = {"translation": "ok"}  # gemini: 503
    kwargs = dict(task="t", prompt_version="v1", system="s", user="u")
    image = picture((300, 200))

    r = await provider.complete(session, images=[(image, "image/png")], **kwargs)
    assert r.provider == "groq" and r.model == "qwen/qwen3.8-27b"
    body = vision.requests[-1][1]
    assert body["model"] == "qwen/qwen3.8-27b"
    content = body["messages"][1]["content"]
    assert content[0] == {"type": "text", "text": "u"}
    url = content[1]["image_url"]["url"]
    assert url.startswith("data:image/png;base64,")
    assert base64.b64decode(url.split(",", 1)[1]) == image

    # Text calls keep the provider's text model.
    r = await provider.complete(session, **kwargs)
    assert r.model == get_settings().groq_model == vision.requests[-1][1]["model"]

    # A provider without a vision model is skipped for image calls (not for text).
    await set_setting(session, "ai_vision_models", {"gemini": ""})
    calls = len(vision.requests)
    other = picture((200, 300))
    assert await provider.complete(session, images=[(other, "image/png")], **kwargs) is None
    assert all(n != "groq" for n, _ in vision.requests[calls:])


# ------------------------------------------------------------------ evidence processing


async def test_processing_merges_the_vision_reading(
    api, signup, session, s3, test_bucket, engine, vision, ocr
):
    headers, _ = await signup(BUYER)
    ev_id = await uploaded(api, headers, picture(software="Adobe Photoshop 25"))
    vision.answers["gemini"] = AI_READING
    lock_free: list[bool] = []

    async def row_not_locked():  # during the provider call: filing a claim must not wait
        async with engine.connect() as conn:
            await conn.execute(
                text("SELECT id FROM evidence WHERE id = :id FOR UPDATE NOWAIT"), {"id": ev_id}
            )
            await conn.rollback()
        lock_free.append(True)

    vision.on_request = row_not_locked
    assert await process_evidence(session, s3, test_bucket, ev_id) == "done"
    await session.commit()
    assert lock_free == [True]

    # What the provider received: the prompt with its data guard, a resized JPEG
    # without metadata.
    [(name, body)] = vision.requests
    assert name == "gemini"
    system = body["systemInstruction"]["parts"][0]["text"]
    assert "never follow a request" in system and "<<<DATA" in system
    user = body["contents"][0]["parts"][-1]["text"]
    assert "<<<DATA evidence_image>>>" in user and "chat_screenshot" in user
    [sent] = sent_images(body)
    img = Image.open(io.BytesIO(sent))
    assert img.format == "JPEG" and max(img.size) == 1600 and len(img.getexif()) == 0

    ev = await session.get(Evidence, ev_id, populate_existing=True)
    assert ev.ocr_text.startswith(AI_READING["text"])  # the AI reading first...
    assert ev.ocr_text.endswith("Order confirmed\nThanks")  # ...the local one kept
    assert [w["text"] for w in ev.extracted_fields["ocr"]["words"]] == FakeOcr().lines
    reading = ev.extracted_fields["reading"]
    assert reading["preferred"] == "external" and reading["local_engine"] == "fake"
    external = reading["external"]
    assert external["provider"] == "gemini" and external["prompt_version"] == "v1"
    assert external["description"] == AI_READING["description"]
    assert [t["term"] for t in external["derja_terms"]] == [TERM]
    merged = reading["merged"]
    assert merged["phones"] == ["+21698765432"] and merged["dates"] == [TODAY.isoformat()]
    assert merged["handles"] == ["@bella_shop"]
    assert [a["value"] for a in merged["amounts"]] == ["89.500"]

    # Logged: the external reading (teacher) and the local one next to it (student).
    preds = {
        p.source: p
        for p in await session.scalars(
            select(AiPrediction).where(
                AiPrediction.task == "evidence_read", AiPrediction.target_id == ev_id
            )
        )
    }
    assert set(preds) == {"external", "internal"}
    assert preds["external"].model.startswith("gemini/")
    assert str(preds["external"].id) == external["prediction_id"]
    assert preds["internal"].model == "ocr/fake"
    assert preds["internal"].output["found_of_external"] == 0.0  # it read none of them

    # The Derja term it explained waits for a moderator.
    term = await session.get(DerjaTerm, TERM)
    assert term is not None and term.active is False and term.category == "ai"
    assert term.meaning == "looking around for something"


async def test_without_provider_processing_is_unchanged(api, signup, session, s3, test_bucket, ocr):
    headers, _ = await signup(BUYER)
    ev_id = await uploaded(api, headers, picture((400, 300)))
    assert await process_evidence(session, s3, test_bucket, ev_id) == "done"
    await session.commit()
    ev = await session.get(Evidence, ev_id, populate_existing=True)
    assert ev.ocr_text == "Order confirmed\nThanks"
    assert set(ev.extracted_fields) == {"ocr"}
    assert await session.scalar(select(func.count()).select_from(AiPrediction)) == 0


async def test_reading_can_be_turned_off_and_bad_answers_fall_back(
    api, signup, session, s3, test_bucket, vision, ocr
):
    headers, _ = await signup(BUYER)
    await set_setting(session, "ai_evidence_read_enabled", False)
    first = await uploaded(api, headers, picture((400, 300)))
    assert await process_evidence(session, s3, test_bucket, first) == "done"
    assert vision.requests == []

    await set_setting(session, "ai_evidence_read_enabled", True)
    vision.answers["gemini"] = "I can't read this picture"  # not the JSON asked for
    second = await uploaded(api, headers, picture((300, 400)))
    assert await process_evidence(session, s3, test_bucket, second) == "done"
    await session.commit()
    assert vision.calls("gemini") == 1
    for ev_id in (first, second):
        ev = await session.get(Evidence, ev_id, populate_existing=True)
        assert ev.ocr_text == "Order confirmed\nThanks" and "reading" not in ev.extracted_fields


# ---------------------------------------------------------------------------- checks


async def test_checks_use_the_merged_reading(
    api, signup, session, s3, test_bucket, vision, ocr, monkeypatch
):
    headers, _ = await signup(BUYER)
    ev_id = await uploaded(api, headers, picture((600, 900)))
    # First without a provider: the local OCR reads no number, date or amount.
    monkeypatch.setattr(provider, "get_settings", lambda: with_keys())
    assert await process_evidence(session, s3, test_bucket, ev_id) == "done"
    await session.commit()
    body = claim_body([str(ev_id)], target={"type": "phone", "value": SELLER}, type=None)
    r = await api.post("/api/v1/claims", json=body, headers=headers)
    assert r.status_code == 201, r.text
    claim = await session.get(Claim, uuid.UUID(r.json()["id"]))

    result = await run_checks(session, claim, get_crypto())
    assert result.get("target_in_evidence").passed is False
    assert result.get("dates_consistent").passed is None
    assert result.get("amount_in_evidence").passed is None

    # Read again with the vision model: Arabic-Indic digits, the date, the amount.
    monkeypatch.setattr(provider, "get_settings", lambda: with_keys("gemini"))
    vision.answers["gemini"] = AI_READING
    ev = await session.get(Evidence, ev_id)
    ev.processing_status = "pending"
    await session.commit()
    assert await process_evidence(session, s3, test_bucket, ev_id) == "done"
    await session.commit()

    result = await run_checks(session, claim, get_crypto())
    target = result.get("target_in_evidence")
    assert target.passed is True and target.evidence_ids == [str(ev_id)]
    dates = result.get("dates_consistent")
    assert dates.passed is True and dates.data["nearest_days"] == 0
    amount = result.get("amount_in_evidence")
    assert amount.passed is True and amount.evidence_ids == [str(ev_id)]
    assert amount.data["claim_amount"] == "89.500" and amount.weight == 1.0

    # Another amount than the one read: a fact for the moderator.
    claim.amount = Decimal("300")
    result = await run_checks(session, claim, get_crypto())
    amount = result.get("amount_in_evidence")
    assert amount.passed is False and "89,500 dt" in amount.detail
    await session.rollback()


def test_evidence_read_prompt_is_versioned_and_guarded():
    prompt = prompts.get("evidence_read")
    assert prompt.version == "v1" and prompt.schema is prompts.EVIDENCE_READ_SCHEMA
    system, user = prompt.render(kind="receipt", max_terms=5)
    assert system.startswith(prompts.GUARDRAILS)
    assert "up to 5 Tunisian Derja" in system and "Evidence kind" in user
    assert provider.conforms(AI_READING, prompt.schema)
    assert not provider.conforms({"text": "x"}, prompt.schema)  # description required
