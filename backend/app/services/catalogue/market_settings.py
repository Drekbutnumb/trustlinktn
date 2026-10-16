"""Marché tunables (merged into app.services.settings.DEFAULTS; admins override)."""

from typing import Any

DEFAULTS: dict[str, Any] = {
    # CAT-6: one page of the Marché ("Voir plus", never endless) and the strip "Arrivés récemment".
    "market_page_size": 24,
    "market_recent_count": 12,
    # A card shows a price drop (old -> new) for this many days after the price was lowered.
    "market_price_drop_days": 30,
    # CAT-8: other products of the same store under a product, and one page of its thread.
    "market_other_products": 6,
    "market_comments_page_size": 20,
    # A product that takes exchanges: the days a buyer has to ask for one (shown in its terms).
    "product_exchange_days": 7,
    # A card's excerpt: the first characters of the description, cut at a word.
    "market_card_excerpt_chars": 120,
    # "Reçu comme sur la photo" on a card and in a product's window: the numbers show from this many
    # shown answers ("pas encore assez de commandes" before).
    "market_as_pictured_min_answers": 3,
    # "Les acheteurs" in a product's window: checked photos of buyers' reviews shown, newest first.
    "market_buyer_photos_max": 12,
    # The filter "livraison en 48 h": delivered to the reader's governorate within this many days.
    "market_fast_delivery_days": 2,
    # The filter rows of a category (GET /market/facets): the sheet lines offered as filters (codes
    # of `product_fields`, when the field belongs to the category), and the values shown per line.
    "market_filter_fields": ["brand", "material"],
    "market_filter_values_max": 10,
    # The Marché's right column: product questions shown, products opened shown.
    "market_side_questions": 5,
    "market_side_recent": 8,
    # CAT-7: stores listed in a search (those carrying the searched shop hashtag), the stores read
    # to find them, and the products a search by photo returns.
    "market_search_stores_max": 5,
    "market_search_stores_scan": 500,
    "market_photo_search_max": 12,
    # COM-4: product posts of one store in one community, per day (0 = a store shares no product).
    "store_product_posts_per_day": 1,
    # CAT-8: a comment or a question on a product (characters), and the alerts "me prévenir quand
    # il revient" one account keeps at a time.
    "product_comment_max": 1000,
    "product_alerts_max": 50,
    # A store's message that asks to be paid before delivery gets a warning for the buyer (never
    # blocked). Matched on whole words, without accents or case, Arabizi digits read as letters.
    "pay_first_phrases": [
        "paiement d'avance",
        "payer d'avance",
        "payez d'avance",
        "payez à l'avance",
        "payez avant la livraison",
        "payez avant livraison",
        "payé d'avance",
        "paiement à l'avance",
        "payer à l'avance",
        "paiement anticipé",
        "paiement avant livraison",
        "payer avant la livraison",
        "payer avant livraison",
        "avance obligatoire",
        "verser une avance",
        "versement d'une avance",
        "virement avant",
        "envoyez l'argent d'abord",
        "pay in advance",
        "payment in advance",
        "advance payment",
        "pay first",
        "pay before delivery",
        "send the money first",
        "prepayment",
        "دفع مسبق",
        "الدفع المسبق",
        "ادفع مسبقا",
        "دفع قبل الاستلام",
        "الدفع قبل الاستلام",
        "khalles 9bal",
        "khalles el avance",
        "khallas avance",
        "avance 9bal",
    ],
}
