"""Tunable numbers of the staff identity tools (merged into app.services.settings.DEFAULTS; a
`settings` row overrides one)."""

from typing import Any

DEFAULTS: dict[str, Any] = {
    # Numbers, handles and store links read in a claimant's evidence (the OCR / vision reading)
    # become suggested links between the claim's target and them, for a moderator to decide
    # (services/identity/evidence_links.py). Never the reporter's own number.
    "identity_evidence_links_enabled": True,
    "identity_evidence_links_per_claim": 6,  # new suggestions one claim may add, at most
    # A bare @handle read in a file is taken as a page of the reported store's own platform only
    # when that platform names its pages by handle (a link always says its platform).
    "identity_evidence_handle_platforms": ["instagram", "tiktok"],
    # The moderators' pages ("Identités"): rows of the suggestions queue per page, search
    # matches, and the newest rows of a cluster's history shown with it.
    "identity_suggestions_page_max": 100,
    "identity_search_max": 10,
    "identity_history_shown": 60,
}
