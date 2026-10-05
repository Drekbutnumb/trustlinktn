# READ THIS FIRST AFTER A COMPACTION (run of 2026-10-05)

## The user's standing orders for this run
- Keep building section after section without stopping; questions go to `docs/open-questions.md` (with the
  choice taken), never stop to ask.
- **Weekly usage cap: 82% (all models). Stop at >= 81%.** Check `mcp__ccd_session_mgmt__get_usage` at every
  checkpoint (end of each helper, each section join, before launching helpers).
- **When everything is finished OR the cap is reached:** 1) wait until no helper agent is running (never
  leave one mid-work), 2) final report in chat (done / not done / nothing committed unless asked / where the
  questions are), 3) `preview_stop` every server, then run `D:\trustlinktn\services-stop.cmd` (stops Postgres,
  Redis, SeaweedFS and Ubuntu cleanly), 4) PowerShell: `shutdown /s /t 120 /c "TrustLinkTN: work stopped"`.
  Shutdown permission was tested OK (schedule + `shutdown /a`).
- Do NOT commit or push unless the user asks. Never type passwords. Never touch the dev DB without the user
  (it needs their admin number to re-seed).

## How the work runs (user's rules)
- The lead (me) builds the important pages myself (dispute page, home, Vérifier, claim window, Mes litiges,
  post page...). Helpers only for backend parts (or small side parts), via a written contract in
  `docs/contracts/section-N-*.md`, model **sonnet**, 1–2 helpers at a time (ask before > 6), never reviewer
  swarms, never Fable (95% used). Bug hunts / reviews / fixes: I do them myself.
- Schema first by the lead (one migration per section) when two helpers run in parallel; a single helper may
  own its migration. Lanes: l1 (me, Redis 11), l2 (Redis 12), l3 (Redis 13); bucket trustlink-test-lN.
- No full test run mid-section; ONE full backend run at the join:
  `cd backend && TEST_DB_NAME=trustlink_test_l1 TEST_REDIS_DB=11 TEST_BUCKET=trustlink-test-l1 uv run pytest -q -n 6 -p no:cacheprovider -m "integration or not integration"`
  (run in background; check `exit=` at the end of the log). Frontend gate: `cd frontend && pnpm check` (exit 0).
- After each section: regenerate the client (`backend: TRUSTLINK_AUTOSTART=0 PYTHONPATH=. uv run python <scratchpad>/export_openapi.py`, then `frontend: pnpm gen:api`),
  e2e on the isolated copy (backend-e2e :8001 + web-e2e :3100 built with `API_ORIGIN=http://127.0.0.1:8001 pnpm build`, restart web-e2e after a build;
  run `E2E_BASE_URL=http://127.0.0.1:3100 API_ORIGIN=http://127.0.0.1:8001 npx playwright test e2e/<spec>`),
  visual compare (`APP_ORIGIN=http://127.0.0.1:3100 API_ORIGIN=http://127.0.0.1:8001 pnpm visual-compare --drawing <name> --app "http://127.0.0.1:3100/<path>" --props ...` — use a FULL URL in Git Bash),
  then docs: build-map ticks (node line-by-line script, check the title line!), `docs/decisions.md` "Build section N",
  `docs/frontend-architecture.md` feature row, `docs/build-plan.md` progress note, `docs/demo-script.md` step,
  CLAUDE.md "Current step", `docs/open-questions.md`. Check usage, then next section.
- Dev viewing: launch config `web-dev-e2e` (:3200, next dev against backend :8001); `design` (:8765, drawings at
  `http://127.0.0.1:8765/<name>.html`). Sign in in the browser: fetch POST /api/v1/dev/login-as {key} + localStorage tl_session_hint=1.

## Pitfalls already hit
- **Never put backticks inside a bash double-quoted string** (node -e "..." with `...` runs commands and eats
  text). Use the Write / Edit tools for any text with backticks.
- Messages: part files `src/features/<f>/messages/*.json`, then `node scripts/merge-messages.mjs` (it never
  removes keys: delete stale keys from messages/{fr,ar,en}.json by hand). Tests: unused keys, ICU formatting
  (nested `{store}` inside a select fails the format test: split keys instead). Shared namespaces: `tiers`,
  `errors.codes`, `outcomes`, `claimTypes`, `evidenceKinds`.
- next-intl typed keys: template keys need literal unions; ESLint: tokens only (rounded-pill/md/tile/strip/lg/xl),
  no setState directly in an effect body (defer or derive), features never import each other (use src/lib, src/components).
- Run `npx prettier --write src/features/<f>` before `pnpm check`. Windows file locks can fail the merge: retry.
- **Never run e2e while the full backend run is going**: its `-n 6` workers use Redis 11..6, which includes
  the e2e backend's Redis 7 (flushed: SMS inbox, uploads gone → sign-up/sign-in/setup/catalogue fail).
  Order: backend full run → then e2e. (Sign-up/sign-in specs are normally run only when their area changed.)

## State
- Sections 0, 1 committed earlier. Sections 2 (public disputes + turns) and 3 (home) DONE + documented, NOT committed.
- Section 4 (Vérifier) in progress: page `/check` built (src/features/verify), helper on VER-1..4 + migration 0028
  (+ store `profile_id`, `name` in lookup facts). Notes: `verify_build_notes.md`. Join: regen, replace the
  `VerExtras` cast in StoreReport.tsx with real types, MyChecks (GET /me/checks), share code, follow, e2e
  `e2e/verify.spec.ts` (written), docs.
- Section 5 next: contract `docs/contracts/section-5-claims.md` written (CLM-1..5, THR-5, COM-3, COM-6);
  lead writes migration 0029 + models first, then 2 Sonnet helpers (A claims, B posts), pages by me:
  claim window `/disputes/new`, Mes litiges `/disputes`, post page `/posts/[id]`.
- Other notes: `home_build_notes.md`, `dispute_build_notes.md` (scratchpad).
- JOIN section 4 (in progress): helper done (VER-1..4 + profile_id/name, migration 0028, 217 tests). Lead: follow rule changed (verified store, no page needed; test_community_feed updated), e2e DB upgraded to 0028, client regenerated, fixtures (console/landing/lib helpers) completed with reports/timeline/since_last_check/profile_id/name, StoreReport uses real fields + follow + share code, MyChecks built (SUMMARY_CODES data), messages added. Full backend run started in background (backend_full.log). NEXT: pnpm check, rebuild web-e2e, run e2e verify/home/dispute, visual compare verify, docs (build-map VER-1..4, decisions 'Build section 4' incl. follow rule, architecture row verify, build-plan note, demo-script step 21, CLAUDE.md), usage check, then section 5 (migration 0029 + models by me, then 2 helpers).
- SECTION 4 DONE + documented (1178 backend, 1525 unit, e2e 38 passed). NEXT: section 5 schema (models + migration 0029) then 2 helpers.
- SECTION 5 STARTED (~08:40): models (ClaimDraft, ClaimView, DisputeFollow, Evidence.reporter_masks, Post.shared_claim_id + uq_posts_shared_once, PostFollow, Comment.mentions) + migration 0029 (kind row shared_dispute) by lead, tested both ways, alembic check clean, e2e DB at 0029. Two Sonnet helpers launched in background: A claims (CLM-1..5, THR-5, lane l2), B posts (COM-3, COM-6, lane l3 -n 1). Weekly usage 66% at launch. NEXT while they run: lead builds the pages: Mes litiges /disputes (drawing disputes-desktop), claim window /disputes/new (claim-desktop + states), post page /posts/[id] (post-desktop). Notes file for section 5: claims_build_notes.md (create).
- SECTION 5 DONE + documented (11:30): backend 1243 exit 0, pnpm check 1536 exit 0, e2e 46 passed 4 skipped on :3100, visual compares done, docs (build-map ticks + screen rows, decisions 'Build section 5', architecture rows my-disputes/claim/post, build-plan note, demo-script 22-24, open-questions 14-17, CLAUDE.md). NEXT: usage check, then section 6 per docs/build-map.md slices.
- SECTION 6 DONE + documented (~14:40): backend 1437 exit 0, pnpm check 1552 exit 0, e2e 64 passed 4 skipped on :3100; docs (build-map ticks CAT-1..10 COM-4 + screen rows, decisions 'Build section 6', architecture rows market/catalogue, build-plan note, demo-script 25-27, open-questions 18-21, CLAUDE.md). e2e DB at 0032, re-seeded (admin +21620000999). NEXT: usage check, then section 7 (orders, messages).
- SECTION 7a STARTED (~15:00): see orders_build_notes.md
- SECTION 7a DONE + documented: backend 1566 exit 0, pnpm check 1559 exit 0, e2e 103 passed 28 skipped 1 flaky (phone signup) on :3100, after list/order fixes orders+market+frame 19 passed; docs (build-map ticks ORD-1..7 REV-2 CLM-6 DLV-3 + screen rows, decisions 'Build section 7a', architecture rows checkout/orders, build-plan note, demo-script 28-30, open-questions 22-28, CLAUDE.md). NEXT: usage check, then section 7b (MSG-1..6 + TKT-1).
- SECTION 7b STARTED (~14:30): schema 0034 by lead, 2 helpers bg (A conversations, B tickets), weekly 72%. Notes: messages_build_notes.md
- 7b JOIN started (both helpers done).
- 7b JOIN: client regen (renamed ConversationStoreFactsOut), typecheck/lint clean, live checks (Messages buyer/store/question/pay-first, light mode, phone; ticket window from Signaler) OK, fixes (@nickname, frame height, phone title chips hidden, typed-during-send kept), e2e messages 7 passed no retries on :3200, pnpm check 1570 exit 0, web-e2e rebuilt, docs written (build-map, decisions 7b, OQ 29-35, demo 31-33, architecture, build-plan, CLAUDE.md). Full backend run in bg. NEXT: when it ends -> all e2e on :3100, visual compare messages, final build-plan check line, usage check.
- SECTION 7b DONE + documented: backend 1707 exit 0, pnpm check 1570 exit 0, e2e 110 passed 31 skipped 1 flaky; frame.spec updated for the account menu. NEXT: usage check, then slice 8.
- SECTION 8a STARTED (~15:25): migration 0035 by lead, 2 helpers bg (A store page, B profile). Notes store_profile_notes.md
- 8a JOIN started (both helpers done).
- 8a JOIN: re-seeded e2e, regen client, typecheck clean, live checks (store page public/amira/follow/you&store; profile me) + fixes (labels, session wait, relativeTime now, wide pin cards, profile bar on phones via lib/use-narrow, you_and_store {count,items}, disputesLine split); e2e store-profile.spec 11 passed; pnpm check 1581 exit 0; web-e2e rebuilt; docs written (build-map, decisions 8a, OQ 36-42, demo 34-35, architecture, build-plan, CLAUDE.md). Full backend run in bg. NEXT: when done -> all e2e :3100, visual compare store/profile, build-plan check numbers, usage check.
- SECTION 8a DONE + documented: backend 1846 + guard fix (143 rerun), pnpm check 1581, e2e 121 passed + frame fixed. NEXT: usage check; 8b settings + Mes tickets.
- SECTION 8b STARTED: migration 0036 by lead, 2 helpers bg (A account/security, B notifications/addresses). Notes settings_notes.md. Weekly 75%.
- 8b JOIN started (both helpers done).
- 8b JOIN: e2e re-seeded (0036), regen, typecheck clean, fixes (types, email code + token auto-confirm, alert from sessions, name mask, known groups data), live check settings account OK, e2e settings.spec 6 passed; docs written (build-map, decisions 8b, OQ 43-46, demo 36, architecture, build-plan, CLAUDE.md). Full backend run in bg. NEXT: pnpm check rerun after backend (signup timer test flaky under load), rebuild web-e2e, all e2e, check numbers into build-plan, usage check.
- PLAN after 8b join (weekly 77% at 8b join start): if usage < 79% -> section 8c (saved page, SAV-1..4: contract + schema by lead, 2 sonnet helpers, page by lead); if >= 79% -> no new section: final report + stop servers + services-stop.cmd + shutdown. Hard stop at >= 81% (wait for helpers first).
- SECTION 8b DONE + documented: backend 2046 exit 0, pnpm check 1587 exit 0, e2e 128 passed 34 skipped exit 0. NEXT: usage check -> 8c or stop.
- SECTION 8c STARTING (weekly 77%): notes saved_notes.md
- 8c helpers launched (A saved items, B alerts/searches). Lead: page /saved next.
- 8c JOIN started (both helpers done).
- 8c JOIN: typecheck clean after regen (badge saved_unseen). NEXT: start backend-e2e, live check /saved, e2e saved.spec, full backend run, pnpm check, rebuild web-e2e, all e2e, docs.
- 8c JOIN: backend 2193 exit 0; extras: dispute follow/save wired (one row), Marché 'Enregistrer la recherche'; saved.spec 8 passed. NEXT: web-e2e rebuild, all e2e :3100, pnpm check, docs.
- SECTION 8c DONE + documented: backend 2193 exit 0, pnpm check 1587 exit 0, e2e 137 passed 35 skipped exit 0; docs (build-map SAV-1..4 + rows, decisions 8c, OQ 47-51, demo 37, architecture saved, build-plan, CLAUDE.md). web-dev-e2e stopped. NEXT: usage check -> 8b-2 or stop.
- SECTION 8b-2 STARTED (~17:45): migration 0038 by lead, 2 helpers bg (A account_data, B store_settings). Notes settings2_notes.md. Weekly 78%.
