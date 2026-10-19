from typing import Any

# fmt: off
_FAQ_STOP_WORDS = [
    "est", "ce", "ces", "cet", "cette", "ceci", "cela", "ca", "il", "elle", "y", "ai", "as",
    "avez", "avoir", "vous", "vos", "votre", "tu", "je", "me", "mon", "ma", "mes", "que",
    "quel", "quelle", "quels", "quelles", "qui", "quoi", "comment", "combien", "ou", "est-ce",
    "svp", "stp", "bonjour", "bonsoir", "salut", "merci", "sont", "peut", "peux", "pouvez",
    "is", "are", "it", "this", "that", "do", "does", "you", "your", "have", "has", "what",
    "which", "how", "much", "many", "can", "could", "please", "hi", "hello", "thanks",
    "there", "any",
    "هل", "كم", "ما", "ماذا", "هذا", "هذه", "عندكم", "عندك", "لو", "سمحت", "فضلك", "شكرا",
    "مرحبا", "السلام", "عليكم", "chnowa", "chhal", "kifech", "aslema", "3aslema",
]
# fmt: on

DEFAULTS: dict[str, Any] = {
    "store_reopen_days": 30,
    "store_daily_summary_hour": 8,
    "faq_proposal_min_asks": 3,
    "faq_proposal_days": 30,
    "faq_proposal_dismiss_days": 90,
    "faq_proposal_similarity": 0.6,
    "faq_proposal_max": 10,
    "faq_proposal_scan_max": 1000,
    "faq_proposal_stop_words": _FAQ_STOP_WORDS,
}
