# Contract — section 9a: "Ma boutique" › Aujourd'hui, Livraison, Réputation, Réglages (build map slice 9, first part)

Gaps: DSH-1 (the queue of the day), DSH-2 (the search bar), DSH-9 (reputation month by month), DLV-4 (the carrier's
money, parcels that came back), the rest of ACC-8 (a store's automatic rules, the Monday summary). Left for 9b: DSH-4 /
DSH-5 (Analyse, Audience), DSH-6 / DSH-7 (Marché, Veille), DSH-8 (stock reception, forecast). Drawing:
`dashboard-desktop` (nine tabs in four colour groups: Aujourd'hui red; Commandes, Produits, Messages amber; Analyse,
Marché blue; Livraison, Réputation, Réglages mint; each tab a job line and sub-tabs). Pages by the lead.

**Schema by the lead, done** (migration **0039**): `orders.remitted_at`, `orders.remitted_amount` (the carrier paid the
cash of this parcel back to the store), `orders.return_received_at` (a returned parcel reached the shop again);
`store_details.rules` (JSONB, `{"auto_confirm_in_stock": bool, "message_on_ship": bool, "call_before": [governorate
codes], "photo_before_ship": bool}`, a missing key = off), `store_details.weekly_summary` (bool, true). Helpers never add
a migration or change a model: write what you need in the report.

Every route here is behind `require_my_verified_store` (as the other `/me/store/*` routes). Hard rules that bite: a
buyer's phone and address are never in these answers (only inside one order, as today); the trust score number never
leaves the server (reputation shows facts and the public tier only); facts only, never labels; reviews and disputes
are shown as they are, never hidden or curated by the store; a store sees only its own data.

Tunables: each part adds a `settings.py` with `DEFAULTS` merged into `app.services.settings.DEFAULTS` (like
`app/services/store_settings/settings.py`).

## Part A — Aujourd'hui, the search bar, the rules, the Monday summary (helper A, lane `TEST_DB_NAME=trustlink_test_l2 TEST_REDIS_DB=9 TEST_BUCKET=trustlink-test-l2`, `-n 2`)
Code in `app/services/store_today/` (a package), routes `app/api/v1/store_today.py` (+ schemas), tests
`tests/db/test_store_today*.py`.
- **DSH-1** `GET /me/store/today` → `{now, groups [{key "tonight" | "tomorrow" | "anytime", tasks [Task]}], tiles
  {to_confirm, to_ship, to_answer, questions}}`, groups without a task left out, tasks sorted by deadline (none last).
  `tonight` = a deadline before the end of today (Africa/Tunis), `tomorrow` = before the end of tomorrow, `anytime` =
  later or none. `Task {key (stable, e.g. "order_to_confirm:<id>"), kind, deadline | null, order? {id, reference,
  total, governorate {code, name}, first_product {id, name}, lines}, claim? {id, case_number, title (the masked public
  title)}, question? {comment_id, product {id, name}, author_nickname, text}, review? {rating_id, order_reference,
  stars | criteria as stored, text}, product? {id, name, stock_left, days_left}}` with kinds:
  `order_to_confirm` (pending confirmation; deadline = when it cancels itself), `order_to_ship` (confirmed, not shipped;
  deadline = the promised day if any), `dispute_to_answer` (a claim against the store waiting for its answer; deadline =
  its turn's deadline), `question` (a top-level product question without a store answer), `review_to_answer` (a rating
  without a store reply), `order_finished` ("tout s'est bien passé ?" not answered yet; deadline = when it goes
  automatic), `low_stock` (a live variant under `store_low_stock_days` 3 days of stock, from the last 14 days' sales;
  none sold = only when the stock is ≤ `product_low_stock`), `call_before` (a rule: a confirmed order to a governorate in
  `rules.call_before`). Numbers and ids only for what the page writes; never a buyer's phone or address.
- **DSH-2** `GET /me/store/search?q=` (2+ characters) → `{orders [{id, reference, status, first_product_name,
  created_at}], products [{id, name, status, price}]}`, 5 each: an order by its reference (or part of it), a product by
  name or hashtag. A phone-looking query searches nothing (`{orders: [], products: []}`): numbers are checked in
  Vérifier.
- **Rules** `GET /me/store/rules` → `{auto_confirm_in_stock, message_on_ship, call_before [{code, name}],
  photo_before_ship, weekly_summary}`; `PUT /me/store/rules {…same, call_before: [codes]}` (unknown governorate →
  `422 invalid_governorate`), logged in `store_detail_changes`. **They apply:** `auto_confirm_in_stock` — a Marché order
  whose every line is in stock is confirmed at once as if the store clicked (an order event with `auto: true`; the
  buyer is told as for a confirmation); `message_on_ship` — when the store marks it shipped, a message from the store in
  the order's conversation ("Votre colis est parti", with the tracking number when there is one; the conversation is
  opened if none); `call_before` — the `call_before` task above; `photo_before_ship` — the packing list
  (`GET /me/store/orders/packing`) gives each parcel `photo_asked: true`.
- **The Monday summary** — an hourly job that sends on Monday at `store_weekly_summary_hour` 9 (Tunis) to each open or
  paused store with `weekly_summary` on: `notify_user(kind "store.weekly_summary", payload {profile_id, week_start,
  orders, orders_before, returned, returned_top_governorate, best_product_id, answer_hours_avg, cash_waiting})` (numbers
  and ids only), once per store and week, through the store group `orders` (`data/notification_groups.json`).
- **Seed** "Step 32": Chic Store with `auto_confirm_in_stock` on, `call_before` Gabès, and enough waiting for every task
  kind to show at least once in its "Aujourd'hui"; cheat lines.

## Part B — Livraison and Réputation (helper B, lane `TEST_DB_NAME=trustlink_test_l3 TEST_REDIS_DB=13 TEST_BUCKET=trustlink-test-l3`, `-n 2`)
Code in `app/services/store_board/` (a package), routes `app/api/v1/store_board.py` (+ schemas), tests
`tests/db/test_store_board*.py`.
- **DLV-4** `GET /me/store/delivery/board` → `{carriers [{code, name, in_transit, delivered_unpaid, cash_waiting,
  cash_waiting_over}], transit [{order_id, reference, carrier {code, name} | null, governorate {code, name}, shipped_at,
  days}], returns [{order_id, reference, governorate, returned_at, return_received_at, came_back}], cash {waiting,
  waiting_over (older than `cash_waiting_days` 7), paid_back_30_days, currency}}`. Cash waiting = delivered,
  paid at delivery, not remitted; `days` counted in whole days. `POST /me/store/orders/{order_id}/remitted {amount?}`
  (the carrier paid it back; the amount defaults to what the buyer paid at the door; only a delivered order paid at
  delivery → else `409 not_remittable`; twice → `409 already_remitted`); `POST /me/store/orders/{order_id}/came-back`
  (a returned parcel reached the shop: `return_received_at`; its stock is given back if it was not yet; only a returned
  order → `409 not_returned`; twice is fine). Zones and fees stay `GET|PUT /me/store/delivery`.
- **DSH-9** `GET /me/store/reputation` → `{public {tier, facts (exactly what the public store page shows)}, months
  [{month "YYYY-MM", orders_finished, went_well, as_pictured_yes, as_pictured_no, disputes_opened, disputes_answered,
  disputes_resolved}] (the last 6 months, oldest first), disputes [{claim_id, case_number, title (masked public),
  public_state, status, answered, deadline | null, opened_at}], reviews [{rating_id, order_reference, criteria / stars as
  stored, text, created_at, replied, reply_text | null}], cards [the store's trust cards as `GET /stores/cards` gives
  them]}`. The tier is the public evidence-state tier, never the score.
- **Seed** "Step 33": some delivered cash waiting (one older than 7 days at ColisExpress), some paid back, one returned
  parcel not yet back; cheat lines.

## Both
- OpenAPI: unique operation ids, no schema name clashes (`test_community_api::test_openapi_names_summaries_and_errors`).
- Tests on every service (ruff + your own tests in your lane only; never the full suite; never Redis 7 or 11). Re-read a
  shared file (`app/main.py`, `app/services/settings.py`, `app/workers/main.py`, `app/demo/seed.py`,
  `data/notification_groups.json`, `tests/db/test_demo_seed.py`) right before editing it and make a small edit: the
  other helper edits it too.
- Report at the end: routes with their shapes, error codes, kinds, settings, jobs, seed lines, files touched outside
  your package, anything the lead must do, and the choices you made.
