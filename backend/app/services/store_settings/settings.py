"""A store's settings: tunables (merged into app.services.settings.DEFAULTS; admins override)."""

from typing import Any

# Words that carry no meaning in a question (the Marché search's own stop words come on top).
# Compared after the search's normalizer, so spellings and Arabizi digits do not matter.
# fmt: off
_FAQ_STOP_WORDS = [
    # French
    "est", "ce", "ces", "cet", "cette", "ceci", "cela", "ca", "il", "elle", "y", "ai", "as",
    "avez", "avoir", "vous", "vos", "votre", "tu", "je", "me", "mon", "ma", "mes", "que",
    "quel", "quelle", "quels", "quelles", "qui", "quoi", "comment", "combien", "ou", "est-ce",
    "svp", "stp", "bonjour", "bonsoir", "salut", "merci", "sont", "peut", "peux", "pouvez",
    # English
    "is", "are", "it", "this", "that", "do", "does", "you", "your", "have", "has", "what",
    "which", "how", "much", "many", "can", "could", "please", "hi", "hello", "thanks",
    "there", "any",
    # Arabic and Derja
    "هل", "كم", "ما", "ماذا", "هذا", "هذه", "عندكم", "عندك", "لو", "سمحت", "فضلك", "شكرا",
    "مرحبا", "السلام", "عليكم", "chnowa", "chhal", "kifech", "aslema", "3aslema",
]
# fmt: on

DEFAULTS: dict[str, Any] = {
    # ACC-8: a closed store can be reopened by its owner for this many days after it closed.
    "store_reopen_days": 30,
    # ACC-8: the morning summary goes out at this hour (Tunis time) to the stores that kept it on.
    "store_daily_summary_hour": 8,
    # Section 9c, D7: a question asked about a store's products by at least `faq_proposal_min_asks`
    # different people in `faq_proposal_days` days (similar words: the Marché search's normalizer,
    # word sets that overlap at least `faq_proposal_similarity`) becomes a proposal for the store's
    # FAQ. A proposal the store dismisses stays hidden `faq_proposal_dismiss_days` days. At most
    # `faq_proposal_max` are listed; `faq_proposal_scan_max` questions are read.
    "faq_proposal_min_asks": 3,
    "faq_proposal_days": 30,
    "faq_proposal_dismiss_days": 90,
    "faq_proposal_similarity": 0.6,
    "faq_proposal_max": 10,
    "faq_proposal_scan_max": 1000,
    "faq_proposal_stop_words": _FAQ_STOP_WORDS,
}
