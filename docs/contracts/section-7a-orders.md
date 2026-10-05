# Contract — section 7a: orders on the Marché (build map slice 7, first half)

Gaps: ORD-1…7, REV-2, CLM-6, the typed-tracking part of DLV-3 (carrier connectors stay dropped by the user).
Messages (MSG-1…6) and tickets (TKT-1) are section 7b; reviews as drawn (REV-1) wait (the existing 4-criteria
rating stays). Drawings: `order-desktop` (the ordering page), `orders-desktop` (Mes commandes + one order, buyer
and store), `dashboard-desktop` (tab orders), `home-desktop` (basket, product window bar). Decisions:
`docs/decisions.md` "Orders: Mes commandes…", "Orders v2", "The ordering steps", "The basket…", "Missing the
delivery…", "Sharing a product, 'how it went' on both sides…". Pages by the lead.

**Schema by the lead, done** (migration **0033**, `app/models/commerce.py`): `order_statuses` (lookup with `open`;
new states `declined` = the store said no, `not_picked_up`); `orders` gains `source` (`book` | `market`),
`delivery_mode_code`, `governorate_code`, `delivery_encrypted` (JSON: address, recipient, phone2 — use the
crypto service like `users.email_encrypted`), `delivery_note`, `subtotal`, `fee`, `expected_on`, `consent_at`,
`access_until`, `commitment_at`, `confirmed_at`, `shipped_at`, `cancelled_at`, `closed_at`, `as_pictured`,
`as_pictured_at`, `as_pictured_media_id`, `store_went_well`, `store_answered_at`, `went_well_auto`,
`outcome_shown_at`; `order_lines` (snapshot: name, options, unit price, quantity, `stock_returned_at`);
`basket_lines` (one live line per user + product + options); `order_contact_views` (`phone`, `address`,
`record`); evidence kind `order_record`. **Shared, done:** `app/services/order_flow.py` — `TRANSITIONS`,
`can_move`, `move(session, order, to, actor_user_id=, note=)` (dates, the event, a Marché order's stock back on
sale for cancelled / declined / returned / not_picked_up / refused), `maybe_reveal(order)`. Every state change
goes through `move()`; never write `order.status` by hand. Helpers never add a migration or change a model.

Hard rules that bite: no money passes through the site (total = lines + the delivery fee, given to the courier);
a buyer's phone is never shown except to the store of that order, inside it, while `access_until` (14 days
after delivery, setting), each display logged in `order_contact_views` and shown to the buyer; a buyer's record
(counts of finished orders and how they went) is seen by a store only inside a confirmed order, logged
(`record`); buyers are never listed or ranked; facts only, no labels; one order = one store.

## Part A — the buyer (helper A, lane Redis 9 with `-n 2`, DB/bucket `trustlink_test_l2` / `trustlink-test-l2`)
- **ORD-1** basket: `GET /me/basket?governorate=` → `{count, groups: [{store {profile_id, name, slug,
  verification_kind}, lines: [{id, product {id, name, photo {url, thumb_url} | null, category_code, sold_out},
  options, missing_options: [axis codes], quantity, unit_price, line_total, in_stock}], subtotal, delivery
  {governorate, delivered, fee, total, delay_days} | null, can_order, blocked: null | "first_order_pending" |
  "not_delivered" | "options_missing" | "out_of_stock"}]}`; `PUT /me/basket/lines {product_id, options?,
  quantity}` (adds, or merges the same product + options), `PATCH /me/basket/lines/{id} {options?, quantity?}`,
  `DELETE /me/basket/lines/{id}`. Only published products; quantity up to the stock.
- **ORD-2** placing an order: `POST /me/orders/market {store_profile_id, lines: [{product_id, options,
  quantity}], delivery: {mode, governorate, city, address, recipient, phone2?, note?}, consent: true, commitment:
  true, basket_line_ids?: []}` → 201 `MarketOrderOut` (the buyer's view below). One store per order; options must
  be complete; stock checked and taken (lines keep the variant; `log_stock_crossing`); prices as shown now (a
  running promotion); the fee from `StoreDeliveryService.quote(store, governorate, largest parcel size)`; the
  mode must be one the store offers (`pickup` = fee 0, no address); a governorate not served → `422
  not_delivered`; `expected_on` = today + the delay; `confirm_token` and `reference` as the order book does;
  `buyer_identifier_id` = the account's phone; `consent_at` and `commitment_at` now (`422 consent_required`);
  **first order**: an account with no finished order may have one open order (`409 first_order_pending`);
  **missed deliveries**: two returned / refused / not picked up orders without a contest since the last received
  one put the account back to one open order at a time (same error, `reason`); the native-store limit applies
  to the store (`native_store.check_order_limit`); the basket lines used are removed; the store is told
  (`order.placed`). Settings: `order_confirm_hours` 24, `order_contact_access_days` 14, `order_auto_received_days`
  3, `pickup_hold_days` 3, `order_outcome_days` 7, `missed_deliveries_limit` 2, `basket_max_lines` 30.
- **ORD-4 / ORD-7 buyer**: `GET /me/orders` keeps its route; items gain `source, store {profile_id, name, slug},
  lines_summary {first_name, count, photo}, status_name {fr, ar, en}, expected_on, total, next_action
  ("answer_received" | "answer_as_pictured" | "cancel_possible" | null), tracking_number, last_event {status,
  at}`. `GET /me/orders/{id}` gains `lines[], delivery {mode, governorate, city, address, recipient, phone2, note}
  (decrypted for the buyer), subtotal, fee, total, steps [{status, at}], contact_views [{field, at}] (what the
  store displayed, when), how_it_went {mine, theirs (null until outcome_shown_at), shown}, can_cancel,
  can_contest`. `POST /me/orders/{id}/cancel` (only while `pending_confirmation`), the existing
  `/received` and `/not-received` stay, `POST /me/orders/{id}/as-pictured {yes, media_id?}` (once received; "no"
  answers with a claim draft as `/not-received` does; calls `maybe_reveal`), `POST /me/orders/{id}/contest
  {reason}` for returned / not picked up (an event note; the next order rule ignores a contested miss).
- **CLM-6**: a claim filed with `order_id` of a Marché order the claimant bought gets an evidence `order_record`
  made by the server (a PDF like the receipts: lines, prices, fee, steps with dates, tracking number; the order
  reference), attached to the claim's first entry; the claim still needs its photo (`claim_min_photos`).

## Part B — the store and the timers (helper B, lane Redis 13 with `-n 2`, `trustlink_test_l3` / `trustlink-test-l3`)
- **ORD-7 store** (verified store gate): `GET /me/store/orders?tab=all|to_do|on_the_way|done&q=&cursor=` → `{items:
  [{id, reference, source, status, status_name, created_at, buyer {nickname} (Marché; book orders: null),
  lines_summary, total, fee, expected_on, next_action ("confirm" | "ship" | "hand_over" | "answer_how_it_went" |
  null), confirm_by (deadline) | null, tracking_number, last_event {status, at}}], next_cursor, counts {all,
  to_do, on_the_way, done}, to_collect (sum of totals on the way)}` — order book and Marché orders in one list.
  `GET /me/store/orders/{id}` → lines, delivery without the contact (mode, governorate, city, note, expected_on),
  steps, private note, tracking, how_it_went (same reveal rule), `contact_open` (bool), `buyer_record` only after
  confirmation: `{orders_received, orders_returned, not_picked_up, went_well}` counts (each read logged as
  `record`). `POST /me/store/orders/{id}/contact {field: phone|address}` → the value, logged (ORD-6; `403
  contact_closed` after `access_until` or before confirmation).
- **ORD-5** actions: `POST …/{id}/confirm`, `…/decline {reason}`, `…/ship {tracking_number?, carrier_code?}` (typed
  tracking, DLV-3's fallback), `…/delivered` (own delivery or pickup handed over), `…/returned {note?}`,
  `…/not-picked-up`, `PUT …/{id}/note {text}` (private note), `POST /me/store/orders/confirm {ids}` (bulk),
  `GET /me/store/orders/packing` → what to prepare for confirmed orders (product, options, quantity, order
  references), `POST …/{id}/went-well {yes}` (REV-2 store side, after the buyer received; "no" answers with the
  existing seller→buyer claim draft link; calls `maybe_reveal`). The buyer is told (`order.confirmed`,
  `order.declined`, `order.shipped`, `order.delivered`). `access_until` = delivered + `order_contact_access_days`.
- **ORD-3 timers** (cron in a new `app/services/order_jobs.py`, registered in `app/workers/main.py`): unconfirmed
  after `order_confirm_hours` → cancelled ("not confirmed in time"); delivered without the buyer's answer after
  `order_auto_received_days` → received by itself (`buyer_received_at`, event note); pickup orders still confirmed
  after `pickup_hold_days` → `not_picked_up`; `order_outcome_days` after received: an unanswered side becomes
  "went well" (`went_well_auto`) and both show (`maybe_reveal`).
- **Demo seed**: Marché orders for `buyer_amira` and two other demo buyers in every state (placed waiting, confirmed,
  shipped with a tracking number, delivered waiting for "reçue ?", received with both "how it went" answers,
  cancelled, returned with a contest), two basket lines in two stores for `buyer_amira`, a pickup order at Dar
  Rayhana; stock taken accordingly.

## Both
Thin routes in new files (A: `app/api/v1/market_orders.py` + the existing `/me/orders` routes in `commerce.py`;
B: `app/api/v1/store_orders.py`), logic in services (A: `app/services/market_orders/basket.py`, `checkout.py`,
`buyer.py`, `order_record.py`; B: `app/services/market_orders/store.py`, `app/services/order_jobs.py`), tests for
every service, `ruff check` + `ruff format`, only your own tests and the ones you touch (your lane), never the
full suite. Settings in `services/settings.py` (A adds the ORD settings above), minimums in `services/admin.py`.
Never touch migrations, models, `order_flow.py` (ask the lead), `frontend/`, `docs/design/openapi.json`, the dev
database, `.env`, and never the other part's files (A owns `services/orders.py` + `commerce.py` routes; B owns
`app/demo/seed.py`, `app/demo/market.py`, `workers/main.py`). Schema names: `Basket…`, `MarketOrder…` (A),
`StoreOrder…` (B). Report endpoints and shapes, error codes, settings, test commands and results, and the choices
the contract was silent on.
