# Build notes of the run of 2026-10-05 (sections 2 → 8b-2)

The lead's working notes, copied from the session's temporary folder when the user stopped the run, so nothing is
lost. They are raw (written fast, during the work); the clean record is in `docs/decisions.md` ("Build section …"),
`docs/build-plan.md` section 9 (progress, **where we stopped and what to do next**), `docs/build-map.md` (ticks) and
`docs/open-questions.md`.

| File | What it holds |
|---|---|
| `RUN_RULES.md` | How the run worked (the user's orders, helpers, test lanes, checks, pitfalls hit), state line by line |
| `dispute_build_notes.md` | Section 2: public disputes and thread turns |
| `home_build_notes.md` | Section 3: home |
| `verify_build_notes.md` | Section 4: Vérifier |
| `claims_build_notes.md` | Section 5: claims, Mes litiges, the post page |
| `catalogue_build_notes.md` | Section 6: catalogue and Marché |
| `orders_build_notes.md` | Section 7a: orders on the Marché |
| `messages_build_notes.md` | Section 7b: messages and tickets |
| `store_profile_notes.md` | Section 8a: store page and buyer profile |
| `settings_notes.md` | Section 8b: settings page |
| `saved_notes.md` | Section 8c: saved page |
| `settings2_notes.md` | Section 8b-2 (**in progress when stopped**): hidden accounts, data export, deletion, a store's settings |

Pitfalls worth remembering (details in `RUN_RULES.md`):
- Never run e2e while the full backend run is going: its `-n 6` workers use Redis 11 down to 6, which includes the
  e2e backend's Redis 7 (flushed: SMS inbox and uploads gone).
- Test lanes: lead `TEST_DB_NAME=trustlink_test_l1 TEST_REDIS_DB=11 TEST_BUCKET=trustlink-test-l1` (`-n 6`), helpers
  l2 (Redis 9) and l3 (Redis 13) with `-n 2`.
- Messages: part files under `src/features/<f>/messages/`, then `node scripts/merge-messages.mjs` (it never removes
  keys: delete stale ones from `messages/{fr,ar,en}.json` by hand).
- After a backend change: `backend/scripts/export_openapi.py` then `pnpm gen:api` (see the script's docstring).
