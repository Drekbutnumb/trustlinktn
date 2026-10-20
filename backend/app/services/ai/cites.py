from collections.abc import Callable
from typing import Any

from app.models.claims import Evidence
from app.services.ocr import phone_spans

CITE_KINDS = ("phone", "wallet", "store", "amount", "date")
MAX_CITED_WORDS = 12
QUOTE_CHARS = 40
STAFF_ONLY_CHECKS = ("screenshot_signs", "no_instruction_text")


def ocr_words(ev: Evidence) -> list[dict[str, Any]]:
    ocr = (ev.extracted_fields or {}).get("ocr")
    words = ocr.get("words") if isinstance(ocr, dict) else None
    return [
        w
        for w in (words if isinstance(words, list) else [])
        if isinstance(w, dict) and w.get("id") and isinstance(w.get("text"), str)
    ]


def masked_quote(text: str) -> str:
    for start, end, _ in sorted(phone_spans(text), reverse=True):
        text = text[:start] + "[phone]" + text[end:]
    text = " ".join(text.split())
    return text if len(text) <= QUOTE_CHARS else text[: QUOTE_CHARS - 1].rstrip() + "…"


def found_in_lines(ev: Evidence, find: Callable[[str], str | None], kind: str) -> dict | None:
    ids: list[str] = []
    quote = None
    for w in ocr_words(ev):
        q = find(w["text"])
        if q is not None:
            ids.append(str(w["id"]))
            quote = quote or q
    if not ids:
        return None
    shown = masked_quote(quote) if quote else None
    return {"words": ids[:MAX_CITED_WORDS], "quote": shown, "kind": kind}


def cited_of(data: dict | None) -> dict[str, dict]:
    raw = (data or {}).get("cited")
    if not isinstance(raw, dict):
        return {}
    out: dict[str, dict] = {}
    for ev_id, c in raw.items():
        words = c.get("words") if isinstance(c, dict) else None
        if isinstance(words, list) and words and c.get("kind") in CITE_KINDS:
            out[str(ev_id)] = {
                "words": [str(w) for w in words][:MAX_CITED_WORDS],
                "quote": str(c["quote"]) if c.get("quote") else None,
                "kind": c["kind"],
            }
    return out


def cites_for_evidence(ai_checks: dict | None, evidence_id: Any) -> list[dict]:
    out = []
    for c in (ai_checks or {}).get("checks") or []:
        if not isinstance(c, dict) or c.get("passed") is not True:
            continue
        hit = cited_of(c.get("data")).get(str(evidence_id))
        if hit:
            out.append({"check": str(c.get("code")), **hit})
    return out


def word_boxes(ev: Evidence) -> list[dict[str, Any]]:
    out = []
    for w in ocr_words(ev):
        box = w.get("box")
        if not (isinstance(box, list) and len(box) == 4):
            continue
        out.append(
            {
                "id": str(w["id"]),
                "text": str(w["text"]),
                "x": int(box[0]),
                "y": int(box[1]),
                "w": int(box[2]),
                "h": int(box[3]),
                "page": int(w["page"]) if isinstance(w.get("page"), int) else None,
            }
        )
    return out
