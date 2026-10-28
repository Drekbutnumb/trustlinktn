# Staff console contract (2026-10-28)

The user's decision of 2026-10-27 (`docs/decisions.md` "Staff accounts and the staff console"): admins and
moderators never sign up. The system's owner creates each staff account and gives it an e-mail and a password.
Staff work in a dedicated console, not in the user app.

## 1. Accounts (backend)

- A staff account is a `users` row with `role_code` in (`moderator`, `admin`), an e-mail (`email_hmac` +
  `email_encrypted`), a nickname (format `^[a-z0-9._]{3,20}$`, unique), a display name (2-64), an argon2id
  password, and **no phone** (`phone_identifier_id` NULL). Migration 0066: `phone_identifier_id` becomes nullable
  with CHECK `phone_identifier_id IS NOT NULL OR role_code IN ('moderator', 'admin')`; new column
  `users.email_code_on_at` (timestamptz, NULL = the e-mail code is off); settings rows
  `staff_email_code_ttl_seconds` (600) and `staff_email_code_max_attempts` (5). A working downgrade.
- Older staff rows that still have a phone keep it (never shown, never used for the sign-in).
- A user account (from the sign-up form) never becomes staff and a staff account never becomes a user:
  `POST /admin/users/{id}/role` answers `422 staff_accounts_separate` for any change to or from a staff role.
- Who creates them: the owner with the CLI (the first admin), then admins in the console.
  - `uv run python -m app.cli create-staff --email a@b.tn --nickname sana.team --name "Sana" --role moderator`
    (password asked twice, hidden). Replaces `create-admin --phone`.
  - `uv run python -m app.cli staff-password --email a@b.tn` (asked, hidden).
- Every change is in the audit log (`staff.create`, `staff.update`, `staff.password_reset`,
  `staff.email_code_on`, `staff.email_code_off`, `auth.staff_sign_in` with `second_factor` `none` or `email`).

## 2. Sign-in and the e-mail code

- `POST /api/v1/auth/staff/sign-in` `{email, password, device_key?}` (same token answer and web refresh cookie as
  `/auth/login`). Wrong e-mail, wrong password, or an account that is not staff: `401 invalid_credentials` (the
  same answer, nothing leaks). Same failure counter and lock as `/auth/login` (`429 rate_limited`). Suspended:
  `403 account_inactive`. When the account's e-mail code is on: a 6-digit code goes to its e-mail and the answer
  is `401 staff_code_required` with `staff_token`, `expires_in`, `sent_to` (masked e-mail).
- `POST /api/v1/auth/staff/verify` `{staff_token, code}` -> tokens. `401 staff_token_invalid` (expired, unknown,
  too many tries: sign in again), `401 code_invalid` with `attempts_left`.
- The e-mail code is **opt-in after the first sign-in** (the user's choice): the console asks the staff member
  to turn it on, it is never forced.
- The user app's doors stay closed to staff: `/auth/login` and `/auth/otp/verify` answer `403 staff_use_console`
  for a staff account (only after the right password / code, so nothing leaks); forgot-password keeps
  `403 staff_reset_blocked` (an admin resets a staff password).
- In dev the e-mails land in the demo inbox (`GET /dev/inbox`, channel `email`), like every other code.

## 3. "Mon accès" (any staff account, about itself)

- `GET /api/v1/staff/me/access` -> `{email, nickname, display_name, role, email_code_on, email_code_on_at,
  password_changed_at, first_sign_in}`. `first_sign_in` = no earlier `auth.staff_sign_in` in the audit log
  than the current session's.
- `POST /api/v1/staff/me/email-code/start` -> sends a code to the account's e-mail, `{expires_in, sent_to}`.
- `POST /api/v1/staff/me/email-code/confirm` `{code}` -> on (sets `email_code_on_at`, and `email_verified_at`).
- `POST /api/v1/staff/me/email-code/off` `{password}` -> off.
- `POST /api/v1/staff/me/password` `{current_password, new_password}` -> changed, other sessions signed out.

## 4. Staff accounts (admins only)

- `GET /api/v1/admin/staff-accounts` -> list: `id, email, nickname, display_name, role, status,
  email_code_on, created_at, last_active_at`.
- `POST /api/v1/admin/staff-accounts` `{email, nickname, display_name, role, password}` -> the account
  (`409 email_taken`, `409 nickname_taken`, `422 weak_password`...).
- `PATCH /api/v1/admin/staff-accounts/{id}` `{role?, status?, email_code_on?: false}` -> role moderator<->admin,
  status active<->suspended (sessions revoked), turn off a member's code (lost access). `400 last_admin` (never
  fewer than one active admin), `400 not_yourself` (an admin cannot suspend or demote themself).
- `POST /api/v1/admin/staff-accounts/{id}/password` `{password}` -> set (sessions revoked).

## 5. The console (frontend)

- Route group `frontend/src/app/[locale]/(console)/` with its own layout: no user `AppFrame`, no assistant
  bubble, no guide. The 20 pages move from `(app)/moderation/**` to `(console)/moderation/**`; the URLs stay
  `/moderation/...` (`ROUTES.moderation`). New pages: `/moderation/sign-in` (outside the guard),
  `/moderation/access` ("Mon accès"), `/moderation/staff` ("Comptes staff", admins only).
- Code: `src/features/staff-console` (the frame: sidebar, top strip, rank plate, account menu; the sign-in and
  "Mon accès" screens) and `src/features/mod-staff` (staff accounts). `src/features/console` is the Vérifier scan
  console: a different thing, do not touch it. Every page keeps calling `ModerationFrame` with the same props;
  its body now renders inside the console frame (the sections move from the horizontal tabs to the sidebar).
- Design: synchronised with the platform (the same `tokens.css`, colours, fonts, radii, motion, dark by default
  + light, the flag red as the only accent, the four section tints) but plainly a control point: its own
  full-height frame, the console's name, the rank (Administrateur / Modérateur) always visible, the access state
  (e-mail code on or off), live counts, the system health, and the note that every action is recorded. Admin-only
  sections (Comptes staff, Système, IA settings) are not shown to moderators.
- The dashboard is the console's home `/moderation` (the existing overview, fitted to the frame), with a "Secure
  your access" card while the e-mail code is off.
- A staff account opening a user-app page: the public pages it may need for a case (`/stores/[slug]`,
  `/disputes/[id]`, `/posts/[id]`, `/profile/[nickname]`, `/products/...`) show with a bar back to the console
  instead of the user rail; every other user-app page redirects to `/moderation`. The user sign-in page shows
  `staff_use_console` with a link to `/moderation/sign-in`. Signing out of the console goes to
  `/moderation/sign-in`.
- The phone app: staff never sign in there; its sign-in shows `staff_use_console`.

## 6. Demo

- Staff personas have no phone: `sana.team@demo.trustlink.test` (moderator), `hedi.team@demo.trustlink.test`
  (moderator, appeals), `nour.team@demo.trustlink.test` (admin), password `TrustDemo#2026`, e-mail code off;
  `/dev/login-as` still signs them in. The seed's `--admin-phone` / `--moderator-phone` become `--admin-email` /
  `--moderator-email` (staff accounts with the demo password).
