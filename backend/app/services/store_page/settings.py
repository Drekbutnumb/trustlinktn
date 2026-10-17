"""The store page: tunables (merged into app.services.settings.DEFAULTS; admins override).
Keep this file import-free (no cycles)."""

from typing import Any

DEFAULTS: dict[str, Any] = {
    # SPG-6: products a store pins under "À la une" (in order); the Vitrine's other strips.
    "store_page_pins_max": 5,
    "store_page_new_count": 8,
    "store_page_most_ordered_count": 6,
    "store_page_posts_count": 3,
    # SPG-5, reviews, disputes: one page of each list ("Voir plus", never endless).
    "store_page_products_page_size": 24,
    "store_page_reviews_page_size": 10,
    "store_page_disputes_page_size": 10,
    # SPG-2: months of "orders per month" on the record, and the days the delivery median reads.
    "store_facts_months": 12,
    "store_facts_median_days": 365,
    # "Comme sur la photo": fewer shown answers than this, and the record gives the two counts
    # ("1 sur 2") instead of a score out of ten.
    "store_facts_as_pictured_min_answers": 5,
    # SPG-4: how many of my orders / disputes with a store "vous et cette boutique" lists.
    "store_page_you_and_store_max": 5,
    # C7 "Afficher le numéro": how many times one reader (account, else device) may ask for a
    # store's business number in an hour.
    "business_phone_views_per_hour": 10,
    # REV-1, a review as drawn (stars, "comme annoncé", a text, photos): the longest text, the most
    # photos, and how many days after receiving the parcel it can be written.
    "review_text_max": 1000,
    "review_photos_max": 3,
    "review_window_days": 30,
}
