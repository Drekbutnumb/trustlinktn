# Contract — section 5: claims (build map 2.5 claim window, 2.6 Mes litiges, 2.7 post page)

Gaps: CLM-1…5, THR-5, COM-3, COM-6 (CLM-6 waits for orders and messages). Drawings: `claim-desktop`
(+ its states), `disputes-desktop`, `post-desktop`. Pages by the lead (`/disputes/new`, `/disputes`,
`/posts/[id]`). Schema by the lead: migration **0029** (down_revision 0028) and the models it names; helpers
never add a migration or change a model (stop and report if one is needed).

Hard rules that bite: every claim needs a photo or a screenshot (`claim_min_photos`); evidence originals are
seen only by the two parties and staff; a person, a buyer, an agent or a number is never listed; communities
never name or accuse people (filters on posts, comments, mentions); a shared dispute in a post is the public
projection only (masked), and only a party may share it, under their own nickname.

## Part A — claims (helper A, lane l2 / Redis 12 / bucket trustlink-test-l2)
- **CLM-1** a new claim on the same target for another incident is allowed when the earlier one is closed or
  is about another order / incident date; `POST /claims` answers `201` with `open_dispute: {claim_id,
  case_number|null}` when one is still open (said, never blocked); keep `409 duplicate_claim` only for the
  same incident date + same order (a real double).
- **CLM-2** drafts on the **account** (choice taken; question in `docs/open-questions.md`): `GET /me/claim-drafts`,
  `PUT /me/claim-drafts/{id}` (the window's fields as JSON, evidence ids), `DELETE …/{id}`; at most a setting
  per account; a draft never publishes anything; `POST /claims` with `draft_id` deletes the draft.
- **CLM-3** masking by the reporter: `POST /evidence/{id}/reporter-masks {boxes: [{x,y,w,h}] (0..1)}` on
  their own uploaded, unattached image; the boxes are kept with the evidence and proposed to the moderator
  as the masked copy's starting point (the moderator still confirms before anything is public); the
  automatic face / text-box suggestions already computed are returned by `GET /evidence/{id}/mask-suggestions`.
- **CLM-4** `POST /ai/claim-helper` answers per field what is missing (`missing: [{field, code}]` with codes,
  never free text) when the AI is off too (rules).
- **CLM-5** `GET /me/claims/counts` → `{to_answer, open, finished, drafts, moved_since_visit}`;
  `POST /me/claims/seen` (mark all as seen) and per claim `seen_at` (a reader's last look at a thread, kept per
  user and claim); `GET /me/claims` items gain `moved: bool`.
- **THR-5** follow a public dispute (not a party): `PUT|DELETE /public/disputes/{case}/follow`; followers get a
  notification when it moves (`dispute.moved`, at most one per day per dispute); `GET /me/followed-disputes`.

## Part B — posts (helper B, lane l3 / Redis 13 / bucket trustlink-test-l3)
- **COM-3** post kind `shared_dispute` (`post_kinds` row): `POST /posts {kind: "shared_dispute", community,
  case_number, body}`; only a party (reporter or the store) may share; once per dispute per community; the
  card in a post is the live public projection (`DisputeCardOut`); the store's reply in that thread is pinned
  first; the feed's "Litiges partagés" tab (`tab=shared`).
- **COM-6** follow a post (`PUT|DELETE /posts/{id}/follow`, notifications on new replies); attachments on
  replies (photos and one PDF, through the existing media upload + the automatic check); mentions
  `@member` / `@store` in comments (resolved like post mentions; a mention never names a reported person:
  the filters apply).

## Both
Thin routes, logic in services, tests for every service, `ruff check` + `ruff format`, run only your own
tests and the ones you touch (your lane, `-m integration -n 3`), never the full suite. Settings in the
settings modules with minimums in `services/admin.py`. Never touch migrations, models, `frontend/`,
`docs/design/openapi.json`, the dev database, `.env`. Report endpoints and shapes, error codes, settings,
test commands and results, and the choices the contract was silent on.
