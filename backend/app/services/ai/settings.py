import json
from pathlib import Path
from typing import Any

DEFAULTS: dict[str, Any] = {}


def _first_names() -> list[str]:
    path = Path(__file__).resolve().parent / "data" / "tn_first_names.json"
    return list(dict.fromkeys(json.loads(path.read_text(encoding="utf-8"))["names"]))


DEFAULTS.update(
    {
        "ai_external_enabled": True,
        "ai_provider_order": ["gemini", "groq", "openrouter"],
        "ai_provider_limits": {
            "gemini": {"per_minute": 8, "per_day": 200},
            "groq": {"per_minute": 25, "per_day": 900},
            "openrouter": {"per_minute": 15, "per_day": 45},
        },
        "ai_provider_timeout_seconds": 20,
        "ai_total_timeout_seconds": 30,
        "ai_provider_cooldown_seconds": 60,
        "ai_gemini_extra_output_tokens": 1024,
        "ai_prompt_versions": {},
        "ai_assistant_per_hour": 40,
        "ai_assistant_anon_per_hour": 15,
        "ai_assistant_history_turns": 6,
        "ai_assistant_intent_threshold": 0.6,
        "ai_assistant_rules_min_score": 1.0,
        "ai_translate_per_hour": 60,
        "ai_helpers_per_hour": 30,
        "ai_evidence_text_chars": 700,
    }
)

DEFAULTS.update(
    {
        "ai_models_autotrain": True,
        "ai_nightly_retrain": True,
        "ai_holdout_fraction": 0.2,
        "ai_min_samples_per_class": 6,
        "ai_activation_tolerance": 0.02,
        "ai_real_label_weight": 2.0,
        "ai_explanation_terms": 5,
        "ai_similar_max_items": 5000,
        "ai_similar_min_score": 0.12,
        "ai_prediction_preview_chars": 160,
        "ai_silver_label_weight": 0.5,
        "ai_teacher_trust_agreement": 0.9,
        "ai_teacher_trust_confidence": 0.9,
        "ai_teacher_trust_min_items": 20,
        "ai_teacher_window_days": 14,
    }
)

DEFAULTS.update(
    {
        "ai_fast_track_enabled": True,
        "ai_fast_track_threshold": 0.9,
        "ai_fast_track_required_checks": [
            "target_in_evidence",
            "required_evidence",
            "evidence_not_reused",
            "reporter_in_good_standing",
            "facts_only_wording",
        ],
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
        "ai_type_confidence_min": 0.7,
        "ai_dates_window_days": 30,
        "ai_min_reporter_credibility": 0.5,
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
        "ai_evidence_wait_minutes": 10,
        "ai_accusation_flag_threshold": 0.8,
        "ai_price_min_comparables": 3,
        "ai_price_similar_limit": 20,
        "ai_price_min_similarity": 0.35,
        "ai_price_band_factor": 5,
        "ai_price_fact_min_pct": 30,
        "ai_watch_spike_min_claims": 3,
        "ai_watch_spike_factor": 3.0,
        "ai_watch_baseline_days": 14,
        "ai_watch_ring_days": 14,
        "ai_watch_ring_min_accounts": 3,
        "ai_watch_ring_min_votes": 3,
        "ai_watch_ring_concentration": 0.8,
        "ai_watch_sybil_account_days": 7,
        "ai_watch_sybil_window_hours": 48,
        "ai_watch_sybil_min_accounts": 3,
        "ai_watch_stuck_minutes": 15,
        "ai_watch_backlog_hours": 48,
        "ai_watch_final_review_hours": 24,
        "ai_watch_content_reports_hours": 24,
        "ai_watch_cooldown_hours": 24,
    }
)

DEFAULTS.update(
    {
        "ai_vision_models": {
            "gemini": "",
            "groq": "qwen/qwen3.8-27b",
            "openrouter": "openrouter/free",
        },
        "ai_evidence_read_enabled": True,
        "ai_evidence_read_max_side": 1600,
        "ai_evidence_read_jpeg_quality": 85,
        "ai_evidence_read_max_terms": 10,
        "ai_amount_tolerance_pct": 5,
        "ai_reuse_min_number_overlap": 0.6,
        "ai_reuse_min_numbers": 2,
        "ai_fast_track_blocking_checks": ["amount_in_evidence", "no_edit_signs"],
    }
)
DEFAULTS["ai_check_weights"] = {**DEFAULTS["ai_check_weights"], "amount_in_evidence": 1.0}

DEFAULTS.update(
    {
        "ai_task_risk": {
            "community_suggest": "low",
            "similar_question": "low",
            "help_answer": "low",
            "claim_type_prefill": "low",
            "label_hint": "low",
            "derja_normalize": "low",
            "queue_priority": "low",
            "feed_personalize": "low",
            "accusation_flag": "medium",
            "claim_type_record": "medium",
            "evidence_summary": "medium",
            "claim_brief": "medium",
            "fast_track": "high",
            "outcome": "high",
            "sanction": "high",
        },
        "ai_teacher_sample_rate": 0.2,
    }
)

DEFAULTS.update(
    {
        "redaction_ocr_labels": ["phone", "email", "handle", "address", "name"],
        "redaction_ocr_margin_px": 4,
        "redaction_ocr_phone_max_lines": 3,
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
        "redaction_name_line_max_words": 4,
        "redaction_name_header_share": 0.2,
    }
)

DEFAULTS.update(
    {
        "ai_claim_brief_external": True,
        "ai_claim_brief_evidence_chars": 600,
        "ai_claim_brief_max_items": 8,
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
