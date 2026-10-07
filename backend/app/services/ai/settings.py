"""AI tunables (merged into app.services.settings.DEFAULTS; admins override)."""

import json
from pathlib import Path
from typing import Any

DEFAULTS: dict[str, Any] = {}


def _first_names() -> list[str]:
    """The starter list of Tunisian first names (data/tn_first_names.json)."""
    path = Path(__file__).resolve().parent / "data" / "tn_first_names.json"
    return list(dict.fromkeys(json.loads(path.read_text(encoding="utf-8"))["names"]))


# ---------- a1: external providers, assistant, helpers ----------
DEFAULTS.update(
    {
        # Runtime switch for external providers (internal models + rules keep working).
        "ai_external_enabled": True,
        # Tried in this order; a provider without a key is skipped. Known: gemini, groq,
        # openrouter (adapters in app/services/ai/provider.py).
        "ai_provider_order": ["gemini", "groq", "openrouter"],
        # Our own budget per provider, kept under the free quotas (Redis counters).
        "ai_provider_limits": {
            "gemini": {"per_minute": 8, "per_day": 200},
            "groq": {"per_minute": 25, "per_day": 900},
            "openrouter": {"per_minute": 15, "per_day": 45},
        },
        "ai_provider_timeout_seconds": 20,
        "ai_total_timeout_seconds": 30,  # all providers of one request together
        # A provider that failed (429, 5xx, timeout) is skipped this long.
        "ai_provider_cooldown_seconds": 60,
        # Gemini counts its "thinking" in the output budget: room on top of max_tokens.
        "ai_gemini_extra_output_tokens": 1024,
        # Pin a prompt version, e.g. {"assistant": "v1"}; default = latest version.
        "ai_prompt_versions": {},
        # Assistant
        "ai_assistant_per_hour": 40,  # signed-in user
        "ai_assistant_anon_per_hour": 15,  # per IP, signed out
        "ai_assistant_history_turns": 6,  # earlier messages given to the model
        "ai_assistant_intent_threshold": 0.6,  # internal help_intent confidence
        "ai_assistant_rules_min_score": 1.0,  # keyword score for a rules answer
        # Helpers (translate, claim helper, reply draft, caption, claim summary)
        "ai_translate_per_hour": 60,
        "ai_helpers_per_hour": 30,
        "ai_evidence_text_chars": 700,  # OCR text per evidence given to the model
    }
)

# ---------- a2: internal models / dashboard ----------
DEFAULTS.update(
    {
        # No active model yet: train it from the seed files on first use (a few seconds).
        "ai_models_autotrain": True,
        # Nightly retrain (03:30) when new real labels arrived (moderators, examples).
        "ai_nightly_retrain": True,
        "ai_holdout_fraction": 0.2,  # share of examples kept aside to measure a version
        "ai_min_samples_per_class": 6,  # rarer classes are left out of training
        # A new version is activated unless its holdout macro-F1 drops more than this
        # below the active version's (else it stays inactive, visible on the dashboard).
        "ai_activation_tolerance": 0.02,
        # Real labels (moderator decisions, staff examples) count more than seed examples.
        "ai_real_label_weight": 2.0,
        "ai_explanation_terms": 5,  # words / phrases returned as the "why"
        # Similarity search (TF-IDF, claims + posts)
        "ai_similar_max_items": 5000,  # most recent items indexed per kind
        "ai_similar_min_score": 0.12,  # cosine below this isn't "similar"
        "ai_prediction_preview_chars": 160,  # input preview kept in the predictions log
        # Teacher / student: the external AI's answers train the local models as silver
        # labels, weighing this share of a gold (human) label; gold wins on the same item.
        "ai_silver_label_weight": 0.5,
        # Quota saving: skip the external AI when the local model agreed with it on at
        # least this share of the last N days' items (and enough items), and is at least
        # this confident on the current one.
        "ai_teacher_trust_agreement": 0.9,
        "ai_teacher_trust_confidence": 0.9,
        "ai_teacher_trust_min_items": 20,
        "ai_teacher_window_days": 14,
    }
)

# ---------- a3: fast-track, checks, community AI, watcher ----------
DEFAULTS.update(
    {
        # Fast-track: a submitted claim whose evidence checks pass goes live "under final
        # review" before a moderator (who still does the final review). Never blocks,
        # dismisses or sets outcomes.
        "ai_fast_track_enabled": True,
        "ai_fast_track_threshold": 0.9,  # weighted share of passed checks
        # These must pass (not just weigh): the reported side will see the evidence.
        "ai_fast_track_required_checks": [
            "target_in_evidence",
            "required_evidence",
            "evidence_not_reused",
            "reporter_in_good_standing",
            "facts_only_wording",
        ],
        # Weight of each check in the confidence (checks that can't run don't count).
        "ai_check_weights": {
            "target_in_evidence": 3.0,
            "required_evidence": 2.0,
            "evidence_not_reused": 2.0,
            "reporter_in_good_standing": 1.5,
            "facts_only_wording": 1.0,
            "dates_consistent": 1.0,
            "no_edit_signs": 1.0,
            "type_confident": 1.0,
        },
        "ai_type_confidence_min": 0.7,  # internal claim_type model
        "ai_dates_window_days": 30,  # dates in the screenshots vs the incident date
        "ai_min_reporter_credibility": 0.5,
        # Image editors in EXIF "Software" (lowercase substrings): a sign, not a proof.
        "ai_edit_software": [
            "photoshop",
            "lightroom",
            "snapseed",
            "picsart",
            "gimp",
            "canva",
            "pixlr",
            "facetune",
            "meitu",
            "fotor",
            "affinity",
            "inshot",
        ],
        "ai_evidence_wait_minutes": 10,  # wait this long for evidence processing
        # Community AI
        "ai_accusation_flag_threshold": 0.8,  # internal accusation model -> AI report
        "ai_price_min_comparables": 3,  # similar store posts with a price
        "ai_price_similar_limit": 20,  # similar posts looked at
        # Public fact: stricter than ai_similar_min_score (TF-IDF cosine).
        "ai_price_min_similarity": 0.35,
        # Comparables priced more than this many times above (or below 1/x) the post's
        # price are other products, not comparables.
        "ai_price_band_factor": 5,
        "ai_price_fact_min_pct": 30,  # shown only when at least this much below
        # Platform watcher (hourly)
        "ai_watch_spike_min_claims": 3,  # claims on one target in 24 h
        "ai_watch_spike_factor": 3.0,  # x the daily average of the baseline
        "ai_watch_baseline_days": 14,
        "ai_watch_ring_days": 14,  # reactions looked at
        "ai_watch_ring_min_accounts": 3,
        "ai_watch_ring_min_votes": 3,  # per account, on the same author / store
        "ai_watch_ring_concentration": 0.8,  # share of the account's upvotes
        "ai_watch_sybil_account_days": 7,
        "ai_watch_sybil_window_hours": 48,
        "ai_watch_sybil_min_accounts": 3,
        "ai_watch_stuck_minutes": 15,  # outbox job not dispatched for this long
        "ai_watch_backlog_hours": 48,  # claims waiting for review longer than this
        "ai_watch_final_review_hours": 24,  # fast-tracked claims waiting for final review
        "ai_watch_content_reports_hours": 24,
        "ai_watch_cooldown_hours": 24,  # a resolved finding isn't raised again sooner
    }
)

# ---------- ai-vision: evidence reading by the external AI (LATE ADDITION 1) ----------
DEFAULTS.update(
    {
        # Model used for calls with images, per provider: "" = the provider's own model
        # (config; Gemini Flash reads images); a provider missing here (or null) is skipped
        # for image calls. Free vision models checked 2026-09.
        "ai_vision_models": {
            "gemini": "",
            "groq": "qwen/qwen3.8-27b",
            "openrouter": "openrouter/free",  # routes to a free model that reads images
        },
        # Image evidence is read by the vision model (merged with the local OCR) when a
        # provider is configured. Off = local OCR only.
        "ai_evidence_read_enabled": True,
        "ai_evidence_read_max_side": 1600,  # px; the image is re-encoded (no metadata)
        "ai_evidence_read_jpeg_quality": 85,
        "ai_evidence_read_max_terms": 10,  # Derja terms suggested per file (pending)
        # amount_in_evidence: the claim's amount matches an amount read in the evidence
        # within this share (a listing price vs the paid amount with small fees).
        "ai_amount_tolerance_pct": 5,
    }
)
# The amount check weighs like the other secondary checks (admins can change it).
DEFAULTS["ai_check_weights"] = {**DEFAULTS["ai_check_weights"], "amount_in_evidence": 1.0}

# ---------- ai-router: risk levels (app/services/ai/router.py) ----------
# Who may act on a task: low = the local model acts at once (the teacher re-checks a
# sample); medium = the local model acts only when confident AND its recent agreement
# with the teacher is high (a2's ai_teacher_trust_* settings), else the teacher;
# high = the teacher + rules + a human, never the local model alone. A task missing
# from the map counts as high. The local model always runs and is logged.
DEFAULTS.update(
    {
        "ai_task_risk": {
            "community_suggest": "low",  # community + tags when posting
            "similar_question": "low",  # "a similar question was answered"
            "help_answer": "low",  # assistant quick answers
            "claim_type_prefill": "low",  # claim form type (the user can change it)
            "label_hint": "low",  # label words while typing
            "derja_normalize": "low",
            "queue_priority": "low",  # moderator queue order
            "feed_personalize": "low",
            "accusation_flag": "medium",  # flag to the content queue, never removal
            "claim_type_record": "medium",  # the type recorded on a claim
            "evidence_summary": "medium",
            # the moderator's reasoning brief (brief.py): the teacher writes it when it can,
            # else the rules (no comparable label: the local side is never trusted alone)
            "claim_brief": "medium",
            "fast_track": "high",  # changes what the public sees
            "outcome": "high",
            "sanction": "high",
        },
        # low-risk tasks: share of calls the teacher re-checks (to keep the local
        # model learning); 0 = never, 1 = always.
        "ai_teacher_sample_rate": 0.2,
    }
)

# ---------- masking proposals from the words a screenshot shows (services/ocr_masks.py) ----------
DEFAULTS.update(
    {
        # What the words of a screenshot may propose as boxes to hide (a moderator confirms or
        # rejects each one; nothing is applied alone). Take a label out to stop proposing it.
        # "name" is proposed by the AI module once the claim is filed (services/ai/name_masks.py).
        "redaction_ocr_labels": ["phone", "email", "handle", "address", "name"],
        "redaction_ocr_margin_px": 4,  # added around the words, clamped to the image
        "redaction_ocr_phone_max_lines": 3,  # a number written over at most this many lines
        # A street address line: a "strong" word is enough (with something after it), a "weak"
        # word needs a number on the line, a "label" ("Adresse :") marks the text after it
        # (or the next line when only "fillers" follow it).
        "redaction_address_words": {
            "strong": [
                "rue",
                "avenue",
                "boulevard",
                "impasse",
                "lotissement",
                "residence",
                "resid",
                "شارع",
                "نهج",
                "زنقة",
                "عمارة",
            ],
            "weak": [
                "route",
                "rte",
                "av",
                "bd",
                "blvd",
                "cite",
                "imm",
                "immeuble",
                "appartement",
                "appt",
                "app",
                "bloc",
                "quartier",
                "place",
                "rond point",
                "zone industrielle",
                "طريق",
                "حي",
                "شقة",
            ],
            "labels": ["adresse", "adress", "address", "adr", "عنوان"],
            # words that follow a label without being the address ("Adresse de livraison :")
            "fillers": [
                "de",
                "du",
                "d",
                "la",
                "le",
                "l",
                "livraison",
                "client",
                "complete",
                "postale",
                "delivery",
                "shipping",
                "billing",
                "facturation",
                "التوصيل",
                "للتوصيل",
            ],
        },
        # A person's name in a screenshot (label "name", proposed by the AI module with the
        # claim: services/ai/name_masks.py). Besides the parties' own names: the text after a
        # "label" and a separator ("Nom : ...", or the next line), a short line with a "particle"
        # between two words ("Amira Ben Salah"), a known first name with other capitalised words
        # ("Bonjour Mohamed"), or a first name alone in the top share of the image (a chat's
        # contact name). Words compared folded (Arabizi digits as letters, no accents).
        "redaction_name_words": {
            "labels": [
                "nom",
                "prenom",
                "nom et prenom",
                "nom complet",
                "name",
                "full name",
                "client",
                "cliente",
                "destinataire",
                "expediteur",
                "expeditrice",
                "livreur",
                "beneficiaire",
                "titulaire",
                "recipient",
                "sender",
                "الاسم",
                "اسم",
                "الاسم واللقب",
                "المرسل اليه",
                "المستلم",
                "الحريف",
            ],
            "fillers": ["et", "du", "de", "la", "le", "l", "d", "complet", "client", "prenom"],
            "particles": ["ben", "bin", "bent", "ibn", "ould", "بن", "بنت", "ابن"],
            "first_names": _first_names(),
        },
        "redaction_name_line_max_words": 4,  # a name-shaped line has at most this many words
        "redaction_name_header_share": 0.2,  # a first name alone: in the top 20 % of the image
    }
)

# ---------- the reasoning brief of a claim for the moderator (services/ai/brief.py) ----------
DEFAULTS.update(
    {
        # Ask the external AI (teacher) to write the brief's narrative parts when the claim's
        # checks run (worker) and when a moderator re-runs them. Off (or no provider): the brief
        # is built from the checks, the text read from the files and the classification alone.
        "ai_claim_brief_external": True,
        "ai_claim_brief_evidence_chars": 600,  # text read from one file, given to the teacher
        "ai_claim_brief_max_items": 8,  # per list (differences, missing, questions)
        # Evidence kinds that should show text: one the OCR could not read is "missing" and the
        # brief proposes asking for a clearer one (a photo of the item has no text: normal).
        "ai_claim_brief_text_kinds": [
            "chat_screenshot",
            "call_log",
            "payment_receipt",
            "listing_screenshot",
            "tracking_screenshot",
            "delivery_slip",
            "parcel_label",
            "promo_screenshot",
            "conversation_record",
        ],
        # Words the teacher's brief must never use (a verdict about a person or a file); an
        # item that does is dropped (label words, setting label_words, too). A trailing "*"
        # matches the start of a word ("falsifi*": falsifié, falsified).
        "ai_claim_brief_blocked_words": [
            "guilty",
            "innocent",
            "verdict",
            "liar",
            "lying",
            "lied",
            "is right",
            "is wrong",
            "in the right",
            "in the wrong",
            "should be dismissed",
            "should be approved",
            "should be rejected",
            "should be confirmed",
            "should be pulled back",
            "recommend*",
            "forged",
            "falsifi*",
            "fabricated",
            "photoshopped",
            "doctored",
            "dishonest",
            "not credible",
            "coupable",
            "menteur",
            "menteuse",
            "ment",
            "a raison",
            "a tort",
            "truqu*",
            "malhonn*",
            "je recommande",
            "nous recommandons",
        ],
    }
)
