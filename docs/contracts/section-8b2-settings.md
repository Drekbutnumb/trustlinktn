# Contract — section 8b-2: hidden accounts, data, deletion, a store's settings (build map slice 8, end)

Gaps: ACC-7 (hidden accounts, data export, account deletion) and ACC-8 (a store's settings as the settings drawing shows
them: pause / close / reopen, the number without a click, public questions, pick-up and own delivery, the morning
summary). Preparation delay, automatic rules and ready replies are set in "Ma boutique › Réglages" (slice 9), not here.
Drawing: `settings-desktop` (store view: sections Compte, Boutique, Confidentialité, Notifications, Vente et livraison,
Sécurité; buyer view: Confidentialité with "Comptes que vous ne voulez plus voir", "Mes données", "Supprimer mon
compte"). Pages by the lead.

**Schema by the lead, done** (migration **0038**): `user_hides` (user_id, hidden_user_id, removed_at; one live row per
pair), `data_exports` (user_id, status queued / ready / failed / expired, ready_at, expires_at, object_key, size_bytes,
error), `users.deletion_requested_at`, `users.deletion_due_at`, `users.deleted_at`, `store_details.show_phone_without_click`
(false), `store_details.public_questions` (true), `store_details.daily_summary` (true). Pick-up and own delivery are
the existing delivery modes `pickup` / `own` in `store_delivery.mode_codes`. Helpers never add a migration or change a
model: write what you need in the report.

Tunables: each part adds a `settings.py` with `DEFAULTS` merged into `app.services.settings.DEFAULTS` (like
`app/services/saved_alerts/settings.py`).

Hard rules that bite: hiding changes only what she reads, never a report, a sanction, a tier, a fact or a dispute;
a normal user's phone is never shown; the export never holds another person's phone, a reporter's identity of a claim
against her, or another person's original evidence; claim entries are immutable and claims are never deleted (a deleted
account's disputes stay, without her name); a store's facts record, reviews and disputes never disappear (a closed
store keeps them public); secrets never in a response; facts only, never labels.

## Part A — hidden accounts, data, deletion (helper A, lane `TEST_DB_NAME=trustlink_test_l2 TEST_REDIS_DB=9 TEST_BUCKET=trustlink-test-l2`, `-n 2`)
Code in `app/services/account_data/` (a package), routes `app/api/v1/account_data.py` (+ schemas), tests
`tests/db/test_account_data*.py`.
- **Hidden accounts.** `GET /me/hidden-accounts` → `{items [{nickname, name (a store's name, else null), since}],
  limit}`; `POST /me/hidden-accounts {nickname}` (a member by nickname, with or without "@"; `404 not_found`, `422
  cannot_hide_self`, `409 too_many_hidden` over `hidden_accounts_max` 200; hiding twice is fine);
  `DELETE /me/hidden-accounts/{nickname}` (keeps the row with `removed_at`). **They apply:** the community feed, a
  community's posts, a post's comments and answers, product comments (questions) no longer show her what a hidden
  account wrote; a community notification whose actor she hid is not created. Nothing else changes (orders, messages
  around an order, disputes, reports, Vérifier, the store page's facts).
- **Mes données.** `POST /me/data-export` → `202 {id, status "queued", created_at}` (one every
  `data_export_every_hours` 24 → `409 export_too_soon {next_at}`); an outbox job builds ONE zip of JSON files in the
  evidence bucket (`exports/{user_id}/{id}.zip`): her account (her own name, e-mail, phone, nickname, language, dates),
  addresses, her notification choices, her sessions (device names and dates), the disputes she filed (her texts and
  entries, the list of her own evidence files with kind and date, outcomes), the answers she wrote as a respondent,
  her orders (store names, products, prices, steps, how it went), her messages in her conversations, her posts and
  comments, her saved things and lists, her tickets, the "who looked" log of her record; for a store owner also the
  store's products and orders. Never: another person's phone or address, a reporter's identity, another person's
  evidence. `GET /me/data-export` → the latest `{id, status, created_at, ready_at, expires_at, size_bytes,
  download_url (presigned, `data_export_link_minutes` 15) | null}` or `null`; ready → `account.data_export_ready`
  notification; expired after `data_export_ttl_hours` 72 (a cleanup job deletes the file, status "expired").
- **Supprimer mon compte.** `POST /me/deletion {nickname, password}` → `{due_at}`: the typed nickname must be hers
  (`422 nickname_mismatch`), the password checked (`400 wrong_password`); refused while she owns a store that is not
  closed (`409 store_must_close_first`) or has an order in progress as a buyer (`409 orders_in_progress`). Then
  `deletion_requested_at` = now, `deletion_due_at` = now + `account_deletion_days` 14, every session revoked, an e-mail
  notice if her address is confirmed. **Signing in again before the due date cancels it** (password sign-in and SMS
  sign-in both; the sign-in answer gains `deletion_cancelled: true` once). A daily job (03:30) finishes the due ones:
  status "deleted", `deleted_at`; name, e-mail, bio, colour cleared; nickname freed (set to null); addresses, saved
  things, lists, hides, sessions and devices removed; her posts and comments soft-removed; her disputes, entries and
  evidence stay, linked to the row without a name; she can no longer sign in (`401`). The phone link stays (the
  identity core keeps the number): signing up again with that number answers `409 phone_account_deleted` (a moderator
  can free it — a later step).
- `GET /me/settings` gains nothing (she is signed out during the 14 days).
- **Seed**: Amira hides one community member (pick a demo member who posts, not a store she orders from); one ready
  export is NOT seeded (the job runs in the demo); cheat lines "Step 30: …".

## Part B — a store's settings (helper B, lane `TEST_DB_NAME=trustlink_test_l3 TEST_REDIS_DB=13 TEST_BUCKET=trustlink-test-l3`, `-n 2`)
Code in `app/services/store_settings/` (a package), routes `app/api/v1/store_settings.py` (+ schemas), tests
`tests/db/test_store_settings*.py`. Every store route here is behind `has_verified_store` (as today).
- `GET /me/store/settings` → `{status (in_preparation | open | paused | closed), paused_at, closed_at, reopen_until,
  name, verification_kind, sells [{code, name}] (the categories of its published products), show_phone_without_click,
  public_questions, daily_summary, pickup, own_delivery, business_phone (its own confirmed number, E.164) | null}`;
  `PATCH /me/store/settings {show_phone_without_click?, public_questions?, daily_summary?, pickup?, own_delivery?}`
  (pickup / own toggle the modes in `store_delivery.mode_codes`; no delivery row yet → `409 delivery_not_set`); every
  change logged in `store_detail_changes`.
- **Pause.** `POST /me/store/pause` (open → paused, `paused_at`) / `POST /me/store/resume` (paused → open); other states
  → `409 store_not_open` / `409 store_not_paused`. Paused: its products STAY on the Marché and the store page
  (visibility = open + paused), but `PUT /me/basket/lines` and `POST /me/orders/market` answer `409 store_paused`;
  the product card and window gain `orderable: bool` (false while paused or closed); orders already placed go on.
- **Close.** `POST /me/store/close/start` → an SMS code to the owner's account number (the existing OTP service,
  purpose `store_close`) `{challenge_id, expires_at}`; `POST /me/store/close {challenge_id, code, name}` (the typed
  store name, case and spaces ignored → `422 name_mismatch`) → closed, `closed_at`: its products leave the Marché and
  its basket lines; no new order (`409 store_closed`); orders in progress go on to the end; the store page stays public
  with its facts, reviews and disputes and a "Fermée" state (add "closed" to the page's public states; the shop part
  empty). `POST /me/store/reopen` within `store_reopen_days` 30 of `closed_at` → open (`409 reopen_window_over` after).
- **The number without a click.** On: the public store page answer carries `business_phone` (its confirmed business
  number); off: null and the existing click route stays.
- **Public questions.** Off: a question under its product by anyone else → `403 public_questions_off`; the product
  answer gains `public_questions: bool` (the window then offers a private question, which already exists).
- **Morning summary.** A daily cron at `store_daily_summary_hour` 8 (Africa/Tunis) for open or paused stores with
  `daily_summary` on: `{orders_to_confirm, questions_unanswered, low_stock}` → `notify_user(kind
  "store.daily_summary")` only when one is above 0; the kind joins the store group `orders` in
  `data/notification_groups.json`.
- **Seed**: no store paused or closed (e2e orders from the demo stores); cheat lines "Step 31: …".

## Both
- OpenAPI: unique operation ids, no schema name clashes (`test_community_api::test_openapi_names_summaries_and_errors`).
- Tests on every service (ruff + your own tests in your lane only; never the full suite; never Redis 7 or 11).
- Report at the end: routes with their shapes, error codes, kinds, settings, seed lines, anything the lead must do.
