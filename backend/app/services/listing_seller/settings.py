"""Defaults of the listing -> seller reading (services/listing_seller). A `settings` row wins."""

from typing import Any

DEFAULTS: dict[str, Any] = {
    # Platforms whose marketplace listings and share links Vérifier tries to open (their public
    # view, no login, robots.txt respected). Another platform's short link stays unresolved.
    "listing_seller_platforms": ["facebook", "tayara"],
    # The whole read (robots.txt + the page and its redirects) never takes longer: the lookup
    # answers without the seller after that.
    "listing_seller_timeout_ms": 4000,
    # A listing read is kept this long: its seller found, not shown, not a shop, or gone.
    "listing_seller_cache_hours": 24,
    # The page could not be read (timeout, error, a block): tried again after this.
    "listing_seller_retry_minutes": 30,
    # Pages read per platform per hour at most (minimal requests); beyond, answered unread.
    "listing_seller_reads_per_hour": 60,
    # A platform's robots.txt is read once per this many hours.
    "listing_seller_robots_hours": 24,
}
