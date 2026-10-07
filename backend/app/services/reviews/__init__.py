"""Reviews as drawn (build map REV-1, section 9c): stars, "comme annoncé", a text and photos, kept
next to the older four-criteria ratings (`app/services/ratings.py`, unchanged).

- `shape.py`    which shape a row has, its one mark (stars, or the mean of the four criteria), and
                the same mark in SQL (import-light: read by the ratings code and every list);
- `present.py`  what every list of ratings adds to a row (shape, photos, "utile") and the
                reviewer's own view of a review;
- `write.py`    writing a review after a finished Marché order (`POST /me/orders/{id}/review`);
- `useful.py`   "Utile" on a review: one vote per reader, never touches tiers, facts or ratings;
- `photos.py`   the moderator's check of a review's photos (show or hide, hide needs a reason).

Hard rules: facts only, never a label; a text goes through the content guard of comments (no phone
numbers, no label words); a buyer's photo is public only once a moderator checked its masking; a
store answers once and can never edit or hide a review; "utile" never counts in a store's level,
facts or ratings.
"""
