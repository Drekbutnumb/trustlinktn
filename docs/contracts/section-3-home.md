# Contract — section 3: the home (build map 2.3, gaps HOME-1…7, COM-1, COM-2, COM-5)

Drawing: `docs/design/home-desktop.dc.html` (views Litiges and Communautés; the Marché view is section 7+).
Schema is done by the lead (migration `0027_home_and_communities.py`, models `app/models/home.py` and
`app/models/community.py`): helpers **never** add a migration or change a model. If one is needed, stop
and report it.

Hard rules that bite here: facts, never labels; a person, a buyer, a delivery agent or a phone number is
never listed, suggested or ranked (only stores and companies appear in lists); a reader sees only their own
disputes' content; the public sees counts and public disputes only; nothing paid, nothing "recommended";
community texts never name people (the community filters); every list a setting or a lookup, not code.

## Part H — the home's Litiges side (helper H, lane l2 / Redis 12, bucket trustlink-test-l2)
Files: new `app/services/home.py` (split if it grows), new `app/api/v1/home.py` (register in `main.py`),
new `tests/db/test_home.py`; small changes allowed in `services/public_disputes.py` +
`api/v1/public_disputes.py` (HOME-6), `api/v1/me.py` (HOME-7), `services/settings.py` (new settings),
`services/lookup.py` (HOME-5 only if reused). Use `services/turns.py` for turns (never re-derive them).

- **HOME-1 `GET /me/todo`** (signed in): what the reader must do, across disputes, orders and their store.
  `{items: [Todo], info: [Info], counts: {all, dispute, orders, store}}`, items sorted by deadline (soonest
  first, none last), then newest. `Todo = {kind, category: dispute|orders|store, at, deadline|null,
  started_at|null, claim_id|null, case_number|null, order_id|null, order_reference|null, rating_id|null,
  store: {profile_id, name, slug, platform, verified}|null, title|null, quote|null, count|null}`.
  Kinds (codes, the app writes the words): `dispute_turn` (the reader holds the turn: `turn.can_write`),
  `dispute_late` (store: a late answer is still possible), `dispute_proposal` (the other side's open
  settlement to accept or refuse), `dispute_evidence` (a moderator asks the reader for more evidence),
  `order_confirm` (buyer: the store says delivered, confirm received), `orders_to_ship` (store: confirmed
  orders not shipped yet, `count`), `rating_unanswered` (store: ratings without a reply, `count`),
  `photo_elsewhere` (store: an open "photo used elsewhere" notice). `quote` = the other side's last
  visible entry the reader may see: `{side: claimant|respondent, text, at, proofs: int}`.
  `Info` = recent news that needs nothing (last 7 days, max 5): `{kind: claim_published | claim_verified |
  order_received | proposal_accepted, at, claim_id|null, case_number|null, order_reference|null,
  public_state|null}`.
- **HOME-2 `GET /me/deadlines?days=7`** (signed in, 1…14): the next days (Africa/Tunis) with what is due:
  `{from, to, days: [{date, items: [{kind, mine: bool, deadline, claim_id, case_number|null, title}]}]}`;
  `mine` = the reader must act ("à vous"), false = waiting for the other side. Disputes only (turns and
  first answers) for now; orders join later.
- **HOME-3 `GET /stats/week`** (public, no sign-in): the last 7 Tunis days on the platform:
  `{from, to, filed, answered_in_time, resolved, days: [{date, filed, resolved}]}`; counts only (every
  claim kind counted, nothing listed); cached in Redis a few minutes (key versioned).
- **HOME-4 `GET /me/following/stores/news?days=14`** (signed in): what changed at the stores the reader
  follows: `{items: [{store: {profile_id, name, slug, platform, verified}, kind: dispute_new |
  dispute_answered | dispute_resolved | dispute_decided, case_number, at}]}`, newest first, max 20;
  public disputes only (the projection's rules). Products join later (CAT-5).
- **HOME-5 `GET /lookup/store/brief?q=`** (public, rate limited like the lookup): the scan box's one-line
  answer for a **store link**: `{known: bool, store: {profile_id, name, slug, platform, verified,
  verification_kind}|null, tier, facts: {public_disputes, resolved, unanswered}}`; a phone number or a
  wallet answers `400 not_a_store` (a number never answers in place). Reuse the lookup service.
- **HOME-6** `POST /public/disputes/{case}/not-interested` and `DELETE …/not-interested` (signed in): the
  reader's mark (`dispute_feed_marks`, undo sets `removed_at`); `GET /public/disputes` leaves the reader's
  marked disputes out; `GET /public/disputes/{case}/why` (public): why it is in the feed, facts only:
  `{reasons: [{code, values}]}` with codes `recent_activity` (moved on {date}), `followed_store`,
  `same_platform` (the reader filtered by it) , `unanswered`, `resolved` — never a ranking, never
  "recommended".
- **HOME-7** `GET /me/tours` → `{seen: [key]}`; `PUT /me/tours/{key}`; `DELETE /me/tours/{key}`
  (replay). Keys `^[a-z0-9][a-z0-9.\-]{0,47}$`.

## Part C — communities (helper C, lane l3 / Redis 13, bucket trustlink-test-l3)
Files: new `services/community/proposals.py`, `services/community/animateurs.py`,
`services/community/week.py`; endpoints in `api/v1/community.py` / `community_feed.py` /
`community_moderation.py` (+ `community_schemas.py`); new tests `tests/db/test_community_proposals.py`,
`test_community_animateurs.py`, `test_community_week.py`; settings in `services/community/settings.py`.
Read the drawing's Communautés column (tpl lines 3410–3619 once dumped; search "Communautés view") and the
community feed parts (hidden post line, one community picked) for the exact fields.

- **COM-1** `POST /communities/proposals` `{name, description, reason}` (signed in, active; the community
  filters check every text: no phone number, no label word; a setting caps proposals per member per week);
  `GET /me/community-proposals`; admin `GET /admin/community-proposals?status=` and
  `POST /admin/community-proposals/{id}/decision {decision: accept|refuse, reason (required), slug?,
  category?}`; accept creates the community through the existing communities service and links it;
  the proposer gets a notification `community.proposal_decided`.
- **COM-2** admin `POST /admin/communities/{id}/animateurs {nickname}` / `DELETE …/{user_id}` (history
  kept); a community's answer lists its animateurs (`[{nickname}]`); an animateur of that community may:
  pin / unpin a post (`POST|DELETE /posts/{id}/pin`, max per community = setting) and a reply
  (`POST|DELETE /comments/{id}/pin`, one per post), and hide a post or a reply until a moderator decides
  (`POST /posts/{id}/animateur-hide`, `POST /comments/{id}/animateur-hide` `{reason_code, note?}`): the
  content becomes `hidden` and an open `ContentReport` with `source = 'animateur'` goes to the existing
  moderation queue (restore / remove as today). Pinned posts come first in that community's feed.
  Animateur actions never touch tiers, store facts or ratings; every action is logged (audit).
- **COM-5** per community: `GET /communities/{slug}/week` → `{posts, replies, new_members, days: [{date,
  posts, replies}], since_last_visit: {posts, replies}|null}`; `POST /communities/{slug}/visit` sets the
  member's `last_visit_at`; `GET /me/communities` gains per community `new_since_visit` and the week's
  `pulse` (posts per day); `GET /communities/subjects?community=&days=7` → the week's subjects
  `[{key, label, posts}]` from the posts' AI facts / hashtags, filtered: never a store name, a person, a
  phone number or a label word; `GET /me/communities/for-you` → what moved for the reader: `{answers_to_
  my_posts, accepted, mentions?, new_in_my_communities}` with the ids needed to open the feed there.

## Both
- Thin routes, logic in services, a test file per service, `ruff check` + `ruff format`, run only your own
  test files and the ones you touched (`-m integration -n 4`, your lane), never the full suite.
- New settings: defaults in the settings module, minimums in `services/admin.py` when numeric.
- Never touch: migrations, models, `frontend/`, `docs/design/openapi.json`, the dev database, `.env`.
- Report: endpoints (paths, shapes), error codes, settings, tests run (exact command + result), choices
  the contract was silent on.
