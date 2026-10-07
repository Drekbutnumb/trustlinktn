"""A store's Analyse and Audience: tunables (merged into app.services.settings.DEFAULTS; admins
override). Build map DSH-4 and DSH-5, section 9b."""

from typing import Any

DEFAULTS: dict[str, Any] = {
    # DSH-5: a cell (a place, a governorate, a product) that counts fewer people than this is shown
    # as "moins de 5": no number, `under_five: true`. Never below 2 in practice.
    "audience_min_people": 5,
    # Product views (`POST /market/views`): the same viewer, product and place count once per this
    # many minutes; a store's own views are not counted.
    "views_dedupe_minutes": 30,
    # ...at most this many products in one call, and this many calls a minute per viewer.
    "views_batch_max": 60,
    "views_per_minute": 120,
    # ...where a product can be seen (codes; the web app says which one it is calling from).
    "product_view_places": [
        "market_feed",
        "market_search",
        "store_page",
        "community_post",
        "product_window",
        "saved",
        "home",
    ],
    # DSH-4 / DSH-5: the periods offered (days), the product rows of "Qu'est-ce qui se vend ?", the
    # community posts listed under the audience.
    "analysis_periods": [7, 30, 90],
    "analysis_rows_max": 30,
    "audience_posts_max": 10,
    # DSH-4: why a parcel came back (codes; the store says it in the note of the move, "reason:
    # unreachable"). A parcel refused at the door with no other word is "refused_at_door"; a note
    # that is not one of these codes is "other"; a returned parcel with no note has no reason.
    "analysis_return_reasons": [
        "unreachable",
        "refused_at_door",
        "wrong_address",
        "changed_mind",
        "damaged",
        "other",
    ],
    # B2: product views older than this many days are folded into one row per product, day, place
    # and governorate (`product_view_days`), then deleted, this many rows at a time. Analyse and
    # Audience read at most 90 days and the 90 before, so 180 keeps them exact.
    "product_views_keep_days": 180,
    "product_views_fold_batch": 5000,
}
