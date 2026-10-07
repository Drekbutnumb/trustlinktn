"""A store's inbox: tunables (merged into app.services.settings.DEFAULTS; admins override)."""

from typing import Any

DEFAULTS: dict[str, Any] = {
    # J1: how many threads one page lists (default, and the most a caller may ask for).
    "store_inbox_page_size": 20,
    "store_inbox_page_max": 50,
    # J1: the excerpt of a thread in the list holds at most this many characters.
    "store_inbox_excerpt_chars": 140,
    # J1: a review row shows the nickname of the buyer of its order (the store already sees her
    # inside that order). Off: no name on a review. A review without an order never has one.
    "store_inbox_review_author": True,
    # J2: the newest messages of a conversation one thread returns (`truncated`: there were more).
    "store_inbox_thread_messages": 100,
    # J3: a store's reply under a review holds this many characters (as the older reply route).
    "store_inbox_review_reply_min": 3,
    "store_inbox_review_reply_max": 1000,
    # J4: a FAQ line or a ready reply is proposed when it shares at least this many meaningful words
    # with the question (a question of fewer words needs all of them).
    "store_inbox_draft_min_shared": 2,
    # J4: words that make a question a delivery question (read like the Marché search: accents and
    # Arabic marks dropped, Arabizi digits as letters, "9adech" = "qadech").
    "store_inbox_delivery_words": [
        "livraison",
        "livraisons",
        "livrer",
        "livrez",
        "livrais",
        "livre",
        "delivery",
        "expedition",
        "expedier",
        "envoi",
        "frais",
        "توصيل",
        "التوصيل",
        "تسليم",
        "التسليم",
    ],
    # J4: words that make a question about a governorate a delivery question ("combien pour Gabès").
    "store_inbox_delivery_ask_words": [
        "combien",
        "prix",
        "tarif",
        "cout",
        "coute",
        "delai",
        "jours",
        "temps",
        "qadech",
        "kadech",
        "chhal",
        "nhar",
        "قداش",
        "شحال",
        "كم",
        "كام",
    ],
}
