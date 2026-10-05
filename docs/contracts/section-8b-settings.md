# Contract — section 8b: the settings page (build map slice 8, second part)

Gaps: ACC-3 (account changes), ACC-4 (notification choices), ACC-5 (saved addresses), ACC-6 (sessions), and the page of
TKT-2 ("Mes tickets": its API exists, section 7b). Left for later (8b-2): ACC-7 (hidden accounts, data export, account
deletion) and ACC-8 (a store's settings: pause / close, delays, automatic rules, WhatsApp, weekly summary). Drawing:
`settings-desktop` (one section at a time, a numbered list on the left, search "/", the account as an identity card
"compte protégé 3 sur 4", each kind of setting with its own shape). Decisions: `docs/decisions.md` "Account menu,
tickets to the moderators, settings page", "Settings page, second pass". Pages by the lead.

**Schema by the lead, done** (migration **0036**): `user_addresses` (`label`, `governorate_code`, `city`,
`details_encrypted` = JSON {address, recipient, phone2} through the crypto service like an order's delivery, `note`,
`is_default` (one per account), `removed_at`); `users.nickname_changed_at`. Notification choices, quiet hours, the
"alert on a new sign-in" switch and the default delivery word live in `users.preferences` (JSONB, no schema).
Helpers never add a migration or change a model: write what you need in the report.

Hard rules that bite: a normal user's phone is never shown to anyone but herself and staff (her own settings may show
it to her); phone numbers: E.164 (Tunisian default), HMAC + encrypted, never a plain hash; an SMS code never creates an
account; passwords argon2id; a dispute is always shown in the app (that notification cannot be switched off); secrets
never in a response (no token, no hash, no full IP: devices are named by browser / system and the time); facts only.

## Part A — the account and its security (helper A, lane `TEST_DB_NAME=trustlink_test_l2 TEST_REDIS_DB=9 TEST_BUCKET=trustlink-test-l2`, `-n 2`)
Code in `app/services/account/` (a package), routes `app/api/v1/account.py` (+ schemas), tests `tests/db/test_account*.py`.
- `GET /me/settings` → `{nickname, nickname_change_after (null = now), full_name (decrypted, hers), email | null,
  email_verified, phone (her own number, E.164), password_set, password_changed_at, language, created_at,
  protection {phone: true, email: bool, password: bool, alert: bool, score: n of 4}}` ("compte protégé 3 sur 4" counts
  facts of her own account; it is not the trust score).
- **ACC-3** `PATCH /me/settings {full_name?, language?, nickname?}`: a nickname follows the sign-up's rules (unique,
  label words refused), once every `nickname_change_days` (30) → `409 nickname_too_soon {next_at}`, `409
  nickname_taken`. E-mail: `POST /me/email/change {email}` sends a confirmation (reuse `email_tokens`, purpose
  `change_email`; the address changes only when confirmed) → `{sent: true}`; `POST /me/email/confirm {token}`. Phone:
  `POST /me/phone/change/start {phone}` (normalized; refused if it belongs to another account; an SMS code to the NEW
  number through the existing OTP service) → `{challenge_id, expires_at}`; `POST /me/phone/change/verify
  {challenge_id, code}` moves the account to the new number (identifier, HMAC + encrypted), sends a notice SMS to the
  OLD number, writes an audit row. Password: `POST /me/password {current, new}` (argon2id, the sign-up's strength
  rule; `400 wrong_password`), revokes the other sessions, keeps this one.
- **ACC-6** `GET /me/sessions` → `{items [{id, device {platform, browser, system}, first_seen, last_used_at, current}]}`
  (browser / system parsed from the user agent; no IP); `DELETE /me/sessions/{id}` (revokes that session's family; `409
  current_session` for this one — use sign-out), `POST /me/sessions/revoke-others`. "Alert on a new sign-in"
  (`preferences.security.alert_new_sign_in`, on by default): a sign-in from a device never seen tells her
  (`account.new_sign_in {device}`, the bell, and WhatsApp per her choices). `PUT /me/security {alert_new_sign_in}`.
- **Seed**: Amira with two devices (this one and a phone), one of them older; cheat lines "Step 26: …".

## Part B — notifications and addresses (helper B, lane `TEST_DB_NAME=trustlink_test_l3 TEST_REDIS_DB=13 TEST_BUCKET=trustlink-test-l3`, `-n 2`)
Code in `app/services/preferences/` and `app/services/addresses/`, routes `app/api/v1/preferences.py` (+ schemas),
tests `tests/db/test_preferences*.py`, `tests/db/test_addresses*.py`.
- **ACC-4** groups of events as data (`data/notification_groups.json`: group code → the notification kinds it covers,
  for a buyer and for a store, with the drawn defaults per channel): buyer `orders, msgs, disputes, follow, stock,
  replies`; store `orders, msgs, questions, reviews, disputes, stock, returns, cash`. Channels `app` (the bell),
  `whatsapp`, `email`. `GET /me/notification-settings` → `{audience "buyer" | "store", channels [{code, available
  (email: a confirmed address; whatsapp: always for the account's number)}], groups [{code, app, whatsapp, email,
  locked [channel codes]}], quiet_hours {start, end} | null}`; `PUT /me/notification-settings {groups?: {code:
  {channel: bool}}, quiet_hours?: {start, end} | null}` (hours 0–23; `disputes.app` is locked on: `422
  locked_channel`). **They apply**: `notify_user` (and the WhatsApp / e-mail senders) read them — a group's `app` off:
  no bell row (disputes always); `whatsapp` / `email` off: not sent; inside quiet hours WhatsApp and e-mail wait until
  the end (an outbox job with a later run time), the bell does not wait. Kinds outside every group keep today's
  behaviour.
- **ACC-5** `GET /me/addresses` → `{items [{id, label, governorate {code, name}, city, address, recipient, phone2,
  note, is_default}], default_note}` (decrypted for her); `POST /me/addresses {label?, governorate_code, city?,
  address, recipient, phone2?, note?, is_default?}` (address and recipient required; phone2 normalized, never the
  account's own number; at most `addresses_max` 5 → `409 addresses_full`); `PATCH /me/addresses/{id}`, `DELETE
  /me/addresses/{id}` (soft), `POST /me/addresses/{id}/default`; `PUT /me/delivery-note {note}` (the default word for
  the delivery person). The first address becomes the default. The ordering page (7a) may prefill from the default:
  add `default_address` (same shape) to `GET /me/basket` groups' context, or leave it to the page (say which).
- **Seed**: Amira with two addresses (Sfax default, Tunis work) and quiet hours 22–7; one group switched off; cheat
  lines "Step 27: …".

## Both helpers
- Settings through the existing defaults mechanism; notification kinds documented in `app/services/inbox.py`.
- Thin routes, logic in services, every service tested; `uv run ruff check` and `ruff format`; only your own tests on
  your lane (never the full suite). Never touch `frontend/`, the dev database, `.env`, or the other helper's files.
  Shared files (`app/main.py`, `app/demo/seed.py`, `app/services/inbox.py`, `app/services/settings.py`): small additive
  edits only. Avoid OpenAPI name clashes: give new schema classes and endpoint functions names no other module uses.
- Report: every endpoint with its exact request / response shape and error codes, settings, notification kinds, seed
  cheat lines, test count, anything left out and why.
