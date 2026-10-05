"""The buyer profile (build map ACC-1, ACC-2).

A profile is reached by its nickname only. There is no list, no search and no suggestion of people
anywhere in this package. Parts:
- `members`: a nickname to an active member (a store owner's nickname is its store page), what the
  owner switched on, the small facts shown (counts, useful received);
- `public`: the public profile and its three lists (posts, reviews, communities), and the one extra
  a store gets inside an order confirmed with her (the record, watermarked, logged);
- `own`: `GET` / `PATCH /me/profile` (a line about herself, a colour, two switches);
- `record`: her record (the same numbers a store reads) and "Qui a regardé".
"""
