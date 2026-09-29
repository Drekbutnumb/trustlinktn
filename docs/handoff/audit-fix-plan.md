# TrustLinkTN — audit fix plan (shared by all fix agents)

Repo: E:\trustlinktn (backend in E:\trustlinktn\backend). Read E:\trustlinktn\CLAUDE.md first (hard rules).
PFE judged by a live demo where a NON-technical jury browses the website (frontend comes later, built on
these endpoints). Priorities: things that are visible/obvious in the website get proper care; hidden bugs get
the simplest correct fix, no extra complexity. No production security hardening. No cosmetic-only changes.

## Rules for every agent (important: 9 agents edit this tree AT THE SAME TIME)
- Only edit files you OWN (listed in your package) + test files of your area. If a fix needs a change in a file
  you don't own, don't do it: write it under "handoff" in your final report (the final phase does it).
- Edit existing files with the Edit tool (small exact replacements). NEVER rewrite a whole existing file
  (Write only for NEW files) — other agents are editing other parts concurrently.
- Your OWN test environment (set it on every pytest command):
  `cd /e/trustlinktn/backend && TEST_DB_NAME=trustlinktn_test_<pkg> TEST_REDIS_DB=<n> TEST_BUCKET=evidence-test-<pkg> uv run pytest -m integration tests/db/<your files> -q -x > /tmp/<pkg>.log 2>&1; echo exit=$?; tail -30 /tmp/<pkg>.log`
  Unit tests: `uv run pytest -q tests/<file>.py`. Lint: `uv run ruff check <your files> && uv run ruff format <your files>`.
  Run only YOUR area's test files (RAM is limited). Check the real exit code.
- If a test fails in code you don't own because another agent is mid-edit, wait a minute and re-run; don't touch it.
- Never: run the demo seed (except p7), alembic commands, docker/services scripts, git commit/checkout/stash/reset.
- The DB migration 0020 is ALREADY applied/written (don't create migrations). It added:
  - appeals.decision_at (timestamptz, nullable) + unique (target_type, target_id, appellant_id, decision_at) NULLS NOT DISTINCT
  - claims.more_evidence_note (text), claims.more_evidence_requested_at (timestamptz)
  - orders.buyer_received_at, orders.buyer_not_received_at (timestamptz)
  - payment_methods lookup table (code, label, active) + FK orders.payment_method -> payment_methods.code
    (the DB CHECK is gone; model `PaymentMethod` in app/models/commerce.py)
- Already added (use them, don't redefine):
  - `app/services/inbox.py`: `await notify_user(session, user_id, kind, payload)` — in-app notification, no commit.
    Kinds listed in that file. Payload = ids/codes only (e.g. {"claim_id": str(id)}), never labels or other people's data.
  - settings DEFAULTS (app/services/settings.py): otp_per_phone_10min, otp_per_phone_day, otp_per_ip_hour,
    card_checks_per_ip_per_hour, claim_deadline_reminder_days, label_words (list).
  - `app/demo/personas.py`: PERSONAS list (key, phone, role, kind, label) + PHONES dict.
  - tests/db/conftest.py honours TEST_DB_NAME / TEST_REDIS_DB / TEST_BUCKET.
- Wording: facts, never labels ("scammer", "fraud", "guilty", "won/lost"). Delivery agents and buyers never public.
- Keep API thin, logic in services, add/adjust tests for what you change. Update docs only if you own them.
- Findings for your package: JSON file given in your prompt (raw finding + "verifier" verdict with the agreed fix).
  Some are duplicates of each other — fix the root cause once. If a verifier says real=false, skip it.

## Product decisions already taken (implement these)
1. "Not answered" is no longer a dead end: a respondent's late reply (with evidence) on an `unanswered` claim
   reopens it as `disputed`, clears the system outcome, reverses its credibility effect, enqueues `claim.reopened`,
   notifies the claimant. A moderator can also set an outcome on an `unanswered` claim (system outcome).
2. Evidence visibility: the uploader + staff see the original; ONLY the other party of that claim sees the
   BLURRED copy, after a moderator reviewed the blur boxes. Nobody else ever. Approving a claim publishes the
   blurred copies of its evidence; it refuses (409 evidence_not_reviewed, with ids) while some image still has
   'suggested' (undecided) boxes or is still processing. Reply evidence waits in a moderator "evidence to review" list.
3. A sold store: claims filed before the new owner's ownership started stay with the previous owner (the new owner
   is not the respondent and doesn't see them); the previous owner's owner_linked edge is removed on transfer.

## Cross-package contracts (exact names; the owner implements, others call)
- p3 implements FIRST: `RedactionService.publish_reviewed_for_claim(claim_id: uuid.UUID, actor: User) -> list[uuid.UUID]`
  in app/services/redaction.py: publishes (blurred copy; non-image files: the original is copied as the reviewed
  copy) every evidence attached to the claim's visible entries that is processed and has no 'suggested' box left;
  skips already published; returns the ids that still need review (suggested boxes or not processed yet). Flush, no commit.
  p2 calls it in ModerationService.approve() and raises ConflictError(code="evidence_not_reviewed") if the list is not empty.
- p3: `PhotoFacts` (image_match.py) gets `examples: list[dict]` (max 4, default empty): each
  {"match": "identical|same_photo|similar", "photo_url": presigned GET of our copy of THIS store's photo,
   "other_photo_url": presigned GET of the earlier copy, "other_store": {"platform","handle","url"},
   "other_first_seen": iso date}. Store photos / registered originals ONLY — never evidence images.
  p5a exposes it in the lookup `PhotosOut.examples` (use getattr(facts, "examples", [])).
- p4a enqueues `OutboxJob(job_type="cluster.changed", payload={"cluster_ids": [...], "dropped": [...]})` in
  IdentityService merge/split. p5a implements `TrustScoreService.recompute_clusters(cluster_ids, dropped)`
  (recompute all sides for kept clusters, delete trust_scores rows of dropped clusters), the worker job
  `recompute_clusters_job` in app/workers/main.py and the HANDLERS entry in app/services/outbox.py (one-line Edit).
- p1 owns claim visibility for parties (ClaimsService.against / party_role). p2's "ask for more evidence":
  p2 = moderator action (sets claims.more_evidence_note/requested_at, notifies claimant, queue stage);
  p1 = claimant side (claimant can add a 'correction' entry with evidence to a `submitted` claim while
  more_evidence_requested_at is set; that clears the request and puts the claim back in the moderation queue).
- p6 owns the new `app/api/v1/dev.py` router (dev-only) and `app/api/v1/reference.py`; registers them in app/main.py.
- Only p1 and p5a edit app/workers/main.py (small Edits: p1 = deadline reminder cron, p5a = recompute_clusters_job).
- Notifications (use notify_user): p1 = claim.response, claim.proposal, claim.outcome (both parties),
  claim.reopened, claim.deadline_soon (cron, once per claim); p2 = claim.approved (claimant + respondent user if
  known), claim.evidence_requested, appeal.decided.

## Packages (files owned)
- p1 CLAIMS: services/claims.py, threads.py, outcomes.py, parties.py, maintenance.py, notifications.py,
  api/v1/claims.py, api/v1/outcomes.py, api/v1/me.py; tests test_claims/test_threads/test_outcomes/test_delivery.
- p2 MODERATION/ADMIN: services/moderation.py, appeals.py, credibility.py, admin.py, outbox.py (+p5a one-line),
  audit.py, api/v1/moderation_claims.py, appeals.py, admin.py, moderation_users.py; tests test_moderation,
  test_credibility_appeals, test_admin. Extras: label-word flags in the moderation queue (claim title/text vs
  setting label_words -> `label_words_found: list[str]`), disputed/evidence-requested stages, admin charts
  endpoint GET /admin/stats/timeseries?days=30 (per day: claims filed, approved, closed by outcome category,
  lookups; plus totals by claim type / platform / direction and average hours to first moderation).
  Also setting minimums in AdminService.set_setting (#136).
- p3 EVIDENCE/IMAGES: services/evidence.py, evidence_processing.py, redaction.py, imaging.py, ocr.py,
  image_index.py, image_match.py, originals.py, embeddings.py, storage.py, api/v1/evidence.py,
  moderation_evidence.py, images.py; tests test_evidence_pipeline, test_images, tests/test_imaging.
  Also: EvidenceOut.viewable (bool) ; staff GET /moderation/evidence/to-review (evidence on open claims not yet
  published, oldest first, with claim id, entry role, suggested box count). Blur editor needs: each evidence's
  boxes with status + a preview URL (check what exists; add only what's missing).
- p4a IDENTITY: services/identity/*, api/v1/internal_identity.py; tests test_profile_url, test_normalize,
  test_identity_service, test_identity_api.
- p4b STORES/BROWSER: services/ownership.py, store_check.py, browser.py, api/v1/stores.py; tests
  test_ownership, test_store_check, tests/test_browser_classify. Also ownership-decision audit rows and the
  ownership review queue showing the store + screenshot evidence id + whether the store is currently verified.
- p5a LOOKUP/SCORE: services/lookup.py, trust_score.py, commerce_facts.py, carrier_stats.py,
  api/v1/lookup.py, api/v1/moderation_scores.py (+ workers/main.py job, outbox HANDLERS line); tests test_lookup,
  test_trust_score_db, tests/test_trust_score. Visible features: the public STORE FACT SHEET in the store lookup
  (owner_verified + verified_since, first_seen, previous handles list (name history), confirmed orders,
  ratings summary, response record = claims answered/settled vs total reviewed, photos with examples) and a
  public GET /lookup/carriers (all active delivery companies with public stats + report counts; companies only).
- p5b COMMERCE: services/orders.py, receipts.py, ratings.py, trust_cards.py, api/v1/commerce.py, api/v1/public.py;
  tests test_commerce. Visible features: buyer "My orders" (GET /me/orders for orders where buyer_user_id = me;
  buyer answers received / not received via the order token or id -> buyer_received_at / buyer_not_received_at,
  an order event, and "not received" returns a pre-filled claim draft), rating from an order via its token,
  public list of a store's published ratings with store replies, trust card as an Instagram-story PNG
  (1080x1920, store name, verified badge, facts, QR to the card) endpoint, payment methods from the table.
- p6 AUTH/DEV/FOUNDATION: services/auth.py, sms.py, messaging.py, core/rate_limit.py, core/errors.py,
  core/config.py, api/deps.py, api/v1/auth.py, app/main.py, services/settings.py, new api/v1/dev.py,
  new api/v1/reference.py; tests test_auth (+ new tests). Includes: error envelope (#191), GET /api/v1/reference
  (#60: active claim types with required_evidence/reporter_roles/direction/response_window_days, evidence kinds,
  platforms, active carriers, claim outcomes, payment methods, label_words), CORS (config cors_origins, default
  http://127.0.0.1:3000 + http://localhost:3000), OTP limits read from settings, DEMO
  TOOLS (only when APP_ENV=dev and config demo_tools=True, default True in dev): GET /dev/personas (from
  PERSONAS), POST /dev/login-as {key} -> same token response as OTP verify (web cookie behaviour too),
  GET /dev/inbox (last 100 SMS/WhatsApp messages the app sent, kept in a Redis list by the dev sender),
  POST /dev/claims/{id}/expire-deadline (set response_deadline to the past and run the unanswered + reminder
  jobs now). Access token TTL: make it a config value (ACCESS_TOKEN_TTL_MINUTES) if not already, doc 120 for demo.
- p7 DEMO: app/demo/seed.py, app/demo/art.py, docs/demo-script.md, README.md (+ .env.example additions).
  Use PERSONAS from app/demo/personas.py (seed PHONES = personas.PHONES; accounts created from the list, so adding
  a moderator later = one line). Add `--moderator-phone` (repeatable) like --admin-phone. Fix #130/#176 (distinct
  evidence bytes per store + recompute all scores at the end), #120 (draw the stored code in the screenshot),
  #178 (link the agent claim to the right refused claim; print a cheat sheet with ids/urls/slugs), #48 docs
  (PUBLIC_BASE_URL = laptop LAN IP for phone QR scans). Near the end: after approving claims, call
  RedactionService.publish_reviewed_for_claim (p3) — confirm/reject the face-box suggestions first in the seed —
  so parties can view blurred evidence. Seed data should also show the new visible features (a buyer who marked
  "received", ratings with a store reply, an in-app notification or two). Run the seed at the END
  (`uv run python -m app.demo.seed --yes-wipe`), and if it fails because another package is mid-change, wait and retry.
