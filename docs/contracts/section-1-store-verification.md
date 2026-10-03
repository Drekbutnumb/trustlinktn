# Section 1 — store verification after sign-up: the contract (2026-10-03, built)

Build map slice 1: UPL-1, STO-1…5, STO-7, STO-9, DLV-1, DLV-2, the set-up part of STO-6.
Decisions: `docs/decisions.md` "Two kinds of store at sign-up…", "New store, second pass",
"Upload wording…", "Build section 0" (option A for a store not verified yet).
Drawings: `signup-desktop` (store part), `start-desktop` (the new-store page, URL `/setup`).

## Fixed by the lead (do not change; ask the lead)
- Migration `0023` + `app/models/stores.py` (lookups with fr / ar / en labels, `store_details`,
  `store_detail_changes`, `store_delivery`, `store_delivery_zones`) and
  `ownership_periods.verification_kind` (`social` | `native`), `NATIVE_VALID_UNTIL` in
  `app/models/ownership.py`, the platform row `trustlinktn`.
- API shapes: `app/api/v1/my_store_schemas.py`; the sign-up / e-mail additions in `auth.py`
  (`SignupIn.store_kind`, `store_name`; `SignupOut.native_store`) and `auth_email.py`
  (`EmailVerifyOut.native_store_verified`). Saved in `docs/design/openapi.json`.
- `app/services/my_store.py`: which store is "my store" + `no_store` / `store_not_verified` errors.
- Settings defaults (`app/services/settings.py`): `store_*`, `native_store_*`.

## Rules every part follows
- A store born here: profile on platform `trustlinktn`, URL `https://trustlink.tn/stores/<slug>`,
  slug from the name (lowercase ascii, `-`, unique: add `-2`, `-3`). Verified when the account's
  e-mail is confirmed: an `OwnershipPeriod` with `verification_kind = "native"` and
  `valid_until = NATIVE_VALID_UNTIL` (never expires, never re-checked). Its challenge uses
  `method = "email"`.
- A store with a page elsewhere: unchanged (code in the bio, 48 h, screenshot -> moderator, 90 days).
- Before verification a store account is a buyer: every store action answers
  `403 store_not_verified` (existing actions keep their existing error code if they have one).
- Every text a store writes (name, tagline, description, hashtags, FAQ, return text) follows the
  community filters: `422 phone_number_not_allowed`, `422 accusation_not_allowed`
  (`app/services/community/filters.py`, setting `label_words`).
- Every change to details / delivery writes `store_detail_changes` rows (field, old, new, by).
- Lists come from the lookup tables (active rows); unknown code -> `422 unknown_code` with `field`.
- Errors: the `{error: {code, message, field?}}` envelope of `app/core/errors.py`.

## Parts and owners
| Part | Owner | Files (only these) |
|---|---|---|
| A · store born here, e-mail verification, guards, verification kind everywhere, a native store adds a page (STO-1, 2, 3, 9) | backend agent A | `services/signup.py`, `services/email_verification.py`, `services/ownership.py`, new `services/native_store.py`, the signup handler in `api/v1/auth.py`, `api/v1/auth_email.py`, `api/v1/stores.py` (+ other store outputs that need `verification_kind`), `services/orders.py` (new-store order limit), identity normalisation if the internal URL needs it, tests `tests/db/test_native_store.py` (+ the existing tests it must update) |
| B · `GET /me/store`, skip the first product, open; the gate (STO-4, STO-6 set-up part) | backend agent B | new `services/store_setup.py`, `api/v1/my_store.py`, tests `tests/db/test_store_setup.py` |
| C · details, delivery, quote, reference (STO-5, DLV-1, DLV-2) | backend agent C | new `services/store_details.py`, new `services/store_delivery.py`, `api/v1/store_details.py`, tests `tests/db/test_store_details.py`, `tests/db/test_store_delivery.py` |
| D · the sign-up's store part (STO-7 upload + the two kinds) | frontend agent D | `frontend/src/features/signup/**` (+ its `messages/*.json` part file), `frontend/e2e/signup.spec.ts` |
| `/setup` page, demo seed, join, review | lead | `frontend/src/features/setup/**`, `frontend/src/app/[locale]/(app)/setup/`, `backend/app/demo/**` |

Test lanes on this PC (never share one): A `TEST_DB_NAME=trustlink_test_l1 TEST_REDIS_DB=11
TEST_BUCKET=trustlink-test-l1`, B `…_l2`, `12`, `…-l2`, C `…_l3`, `13`, `…-l3`. Run only your tests:
`uv run pytest tests/db/<yours>.py -m integration -q -p no:cacheprovider`.
