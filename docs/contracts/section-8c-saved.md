# Contract — section 8c: the saved page (build map slice 8, last part)

Gaps: SAV-1…4. Drawing: `saved-desktop` (what changed since saved, alerts, lists, notes; a store also gets "Prix à
suivre"). Decisions: `docs/decisions.md` "The saved page". Page by the lead (`/saved`).

**Schema by the lead, done** (migration **0037**, `app/models/saved.py`). What is saved stays where it lives: a saved
product or post = a `reactions` row (kind "save"); a followed dispute = `dispute_follows`; a followed store =
`store_follows`; "Me prévenir" = `product_alerts`. New: `saved_lists` (a member's lists), `saved_details` (one per
member + target_type + target_id: `list_id`, `note` (200), `price_at_save`, `alert_price`, `seen_at`),
`saved_searches` (`query` JSON of the Marché search, `name`, `alert_new`, `last_seen_at`, `last_count`, `note`). Helpers
never add a migration or change a model.

Hard rules that bite: private to the member (nobody sees another's saves, lists or notes); people are never listed or
saved (no "save a buyer"); a public dispute is followed through its public card only; facts only (a price "dropped",
never "a good deal"); sorting neutral.

## Part A — saved things, lists, changes (helper A, lane `TEST_DB_NAME=trustlink_test_l2 TEST_REDIS_DB=9 TEST_BUCKET=trustlink-test-l2`, `-n 2`)
Code in `app/services/saved/` (package), routes `app/api/v1/saved.py` (+ schemas; names no other module uses; keep
`tests/db/test_community_api.py::test_openapi_names_summaries_and_errors` green), tests `tests/db/test_saved*.py`.
- **SAV-1** `GET /me/saved/items?kind=all|product|post|dispute|store|search&list=<id>|none&q=&cursor=` → `{items [{key
  "<type>:<id>", type, saved_at, list_id, note, item (the product's Marché card | the post card | the public dispute card
  | the store {profile_id, name, slug, verification_kind} | the saved search {id, name, query, last_count}), changes
  [see SAV-2], unseen (changed since `seen_at`)}], next_cursor, counts {all, product, post, dispute, store, search,
  unseen}, lists [{id, name, count}]}`; newest first. Saving keeps its existing routes (product save, post save, dispute
  follow, store follow); saving a product now also writes `saved_details.price_at_save` (the price shown then). `PUT
  /me/saved/items/{type}/{id} {note?, list_id?|null, alert_price?}` (creates the detail row if missing; only for a thing
  the member saved → `404 not_saved`); `DELETE /me/saved/items/{type}/{id}` unsaves through the existing paths. Lists:
  `GET/POST /me/saved/lists`, `PATCH/DELETE /me/saved/lists/{id}` (soft; its items go back to "no list"; at most
  `saved_lists_max` 12).
- **SAV-2** `changes` per item, facts only: a product → `{price_now, price_at_save, dropped_by, back_in_stock,
  sold_out}`; a dispute → `{state_changed: from → to, new_turns}`; a store → `{new_products, new_posts}` since
  `seen_at`; a search → `{new_results}`. `POST /me/saved/seen {keys?}` (all when empty) moves `seen_at` to now ("depuis
  votre dernière visite"). The left menu's "Enregistrés" badge: add `saved_unseen` to `GET /me/counters`.
- **Seed**: Amira saves 3 products (one whose price dropped since, one back in stock), a post, follows a dispute, two
  lists ("Cadeaux", "Pour la maison") with a note. Cheat lines "Step 28: …".

## Part B — alerts, saved searches, the store's extras (helper B, lane `TEST_DB_NAME=trustlink_test_l3 TEST_REDIS_DB=13 TEST_BUCKET=trustlink-test-l3`, `-n 2`)
Code in `app/services/saved_alerts/`, routes `app/api/v1/saved_alerts.py` (+ schemas, unique names), tests
`tests/db/test_saved_alerts*.py`.
- **Saved searches** `GET/POST /me/saved/searches {name?, query {q, category, governorate, price_min, price_max,
  sort}}`, `PATCH /me/saved/searches/{id} {name?, alert_new?, note?}`, `DELETE` (soft); `last_count` = results now
  (reuse the Marché search service); at most `saved_searches_max` 10.
- **SAV-3 alerts** (a job in the outbox / the existing cron, once a day and on publish where cheap): a saved product's
  price under `price_at_save` with `alert_price` on → `saved.price_drop {product_id, price_now, price_at_save}` once
  per drop; a saved search with `alert_new` and new results since `last_seen_at` → `saved.search_new {search_id,
  new_results}` once a day at most; "back in stock" stays the existing `product.back_in_stock`. Both kinds documented
  in `inbox.py`; add them to the notification groups data file (buyer `stock` for price drops, `follow` for searches).
- **SAV-4 the store's extras** (a verified store): `GET /me/saved/watch` → `{items [{product (card), price_history
  [{at, price}], nearest_own {id, name, price} | null (its own published product of the same category and closest
  price)}]}` for the products of OTHER stores it saved ("Prix à suivre"); `GET /me/store/saves-week` → `{week_start,
  saves, by_product [{product_id, name, saves}]}` (how many times its own products were saved this week; counts only,
  never who).
- **Seed**: Amira's saved search "robe lin" with 2 new results; chic_owner saves two Mode Sfax products ("Prix à
  suivre"); some saves of Chic's products this week. Cheat lines "Step 29: …".

## Both helpers
- Settings through the existing defaults mechanism; thin routes, every service tested; `uv run ruff check` + `ruff
  format`; only your own tests on your lane (never the full suite). Never touch `frontend/`, the dev database, `.env`,
  or the other helper's files; shared files (`app/main.py`, `app/demo/seed.py`, `app/services/inbox.py`,
  `app/services/settings.py`, the notification groups JSON, `app/services/counters.py`): small additive edits only.
- Report: every endpoint with exact shapes and error codes, settings, notification kinds, seed cheat lines, test
  count, anything left out and why.
