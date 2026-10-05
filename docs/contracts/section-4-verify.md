# Contract — section 4: Vérifier (build map 2.2, gaps VER-1…4)

Drawing: `docs/design/verify-desktop.dc.html` (+ `verify-desktop-store`). The page `/check` is built by the
lead (`src/features/verify`); the backend gaps by one helper (lane l2 / Redis 12 / bucket trustlink-test-l2).
Migration **0028** is the helper's (down_revision 0027), with a working downgrade. VER-5 (report an error →
ticket) waits for TKT-1.

Hard rules that bite: a phone number's report stays private (signed in, watermarked, logged; never in a
list, never shared, never in "recent checks"); public sees counts and public disputes only; a dismissed claim
never shows; a claim under review is greyed ("sous examen", type and month only, no link); facts, never
labels; nothing ranked. Store links are public, so a store's report may be shared.

## VER-1 — the report rows (store and delivery company)
`POST /lookup/store` and `POST /lookup/carrier` answers gain `reports: [Report]`, newest first, at most a
setting (`lookup_report_rows`, 20): `{type|null, state: under_review | unverified | final_review | verified,
status, outcome|null, month (YYYY-MM), case_number|null}`. `case_number` only for a public dispute (its link);
under review = no case number, no outcome. Dismissed / removed / pulled back never appear. Phone lookups
(`POST /lookup/phone`) gain nothing (counts only, as today).

## VER-2 — the timeline
The same store / carrier answers gain `timeline: [{kind, at, values}]`, oldest first: `first_seen`,
`owner_verified` (the current ownership period), `name_change` (`values.from`, `values.to`: handles),
`first_report` (the first reviewed claim's month), `first_public_dispute`, `resolved` (a dispute settled by
both sides), `decided` (a moderator outcome). Facts only; no person, no claim text.

## VER-3 — my checks (private)
- Every signed-in store check (not phone) keeps the reader's last result: a snapshot per user and store
  (tier, counts: reviewed claims, under review, public disputes, answered, settled, confirmed orders,
  photos also elsewhere) and `checked_at`. New table in 0028 (history kept: one row per check, or the last
  one plus `previous`, your choice; say which).
- `POST /lookup/store` (signed in) gains `since_last_check: {checked_at, changes: [{kind, n}]}|null`
  (kinds: `new_reports`, `new_under_review`, `answered`, `settled`, `new_orders`, `tier_changed`).
- `GET /me/checks` (signed in) → `{followed: [Check], recent: [Check]}`: `followed` = stores the reader
  follows (the existing store follows), `recent` = their other store checks, newest first, at most a
  setting. `Check = {store: {profile_id|null, name, url, platform, handle, verified}, tier, summary codes,
  checked_at, changes: [{kind, n}]}` (changes since that check). Never a number, never a buyer.
- `DELETE /me/checks/{id}` forgets one recent check (soft: `removed_at`).

## VER-4 — share a store's report
- `POST /lookup/store/share {q}` (signed in or not, rate limited) → `{code, url}`: a short code (table in
  0028, one per store, reused), `url` = `/check/s/<code>` on the web app (setting `public_base_url`).
- `GET /public/checks/{code}` (public) → the neutral preview: `{store: {name, platform, handle, url,
  verified}, tier, counts: {public_disputes, resolved, unanswered, confirmed_orders}, as_of}`; nothing
  else (no evidence, no person). Unknown code → 404. A number can never be shared (`400 not_a_store`).

## Rules
- Thin routes, logic in services (`services/lookup.py` or a new `services/checks.py`), tests for every part
  (`tests/db/test_checks.py` + the lookup tests you touch), `ruff check` + `ruff format`; run only your tests
  and the ones you touched with your lane, never the full suite; settings in `services/settings.py` with
  minimums in `services/admin.py`.
- Never touch: other migrations, `frontend/`, `docs/design/openapi.json`, the dev database, `.env`.
- Report: endpoints and shapes, error codes, settings, the exact test command and result, choices the
  contract was silent on.
