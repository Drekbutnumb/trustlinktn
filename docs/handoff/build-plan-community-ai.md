# TrustLinkTN — Communities + AI system build plan (shared by all build agents)

Repo E:\trustlinktn (backend: E:\trustlinktn\backend). Read E:\trustlinktn\CLAUDE.md first (hard rules), then
docs/project-context.md sections on principles. PFE judged by a live demo; a NON-technical jury browses the website
(frontend comes next and is built ONLY on these endpoints — so every response must be complete, typed and
frontend-friendly). Desktop website is the main target; phones too.

## Quality bar
Complete, accurate, not sloppy, modular. Simplest design that fully works. Services hold the logic (thin routes);
Pydantic response models for every endpoint (the frontend generates its TypeScript client from OpenAPI: give every
route a clear summary/docstring and response_model); cursor pagination for lists that grow (`?cursor=&limit=`,
response `{items: [...], next_cursor: str|null}`); consistent errors via app.core.errors (AppError subclasses with
`code`); counts included in list items so the frontend never does N+1 calls; no N+1 queries in services (batch
loads). Tests for every service/endpoint you add (tests/db/test_<module>_<area>.py, your own files only).

## Rules for every agent (6 agents edit this tree AT THE SAME TIME)
- Only edit files you OWN (listed per package) + your own new test files. Anything else → "handoff" in your report.
- Existing files: Edit tool only, small exact replacements; never rewrite a whole existing file. New files: Write.
- The DB migration 0021 is applied; tables/models already exist (app/models/community.py, app/models/ai.py,
  claims.fast_tracked_at/ai_confidence/ai_checks, users.preferences). DON'T create migrations. If you truly need a
  schema change, stop and put it in handoff (the final phase adds one migration).
- Dependencies are installed (scikit-learn, rapidocr-onnxruntime; opencv stays headless 4.x). DON'T run `uv add`.
- Module plumbing already exists — use it, don't touch the core registration points:
  - settings: add your keys to `app/services/<community|ai>/settings.py` DEFAULTS (merged into settings.DEFAULTS;
    read with `get_setting(session, key)`); design for change = thresholds/weights/limits are settings.
  - background: worker functions + crons in `app/services/<module>/jobs.py` (FUNCTIONS, CRONS lists, added to
    WorkerSettings); outbox job types in `app/services/<module>/events.py` OUTBOX dict (merged into outbox.HANDLERS).
    Write jobs in the same transaction as the data: `session.add(OutboxJob(job_type=..., payload={...}))`.
  - routers are already registered in app/main.py: community.py, community_feed.py, community_moderation.py, ai.py.
- Test env per agent (set on every pytest command):
  `cd /e/trustlinktn/backend && TEST_DB_NAME=trustlinktn_test_<pkg> TEST_REDIS_DB=<n> TEST_BUCKET=evidence-test-<pkg> uv run pytest -m integration tests/db/<your files> -q -x > <scratchpad>/logs/<pkg>.log 2>&1; echo exit=$?`
  Run only your own test files (RAM is limited). Real exit code. Lint: `uv run ruff check <files> && uv run ruff format <files>`.
- If something fails in a file you don't own because another agent is mid-edit: wait a minute, re-run. Never touch it.
- Never: run the demo seed, alembic, docker/services scripts, git commit/checkout/stash/reset.
- Product rules that apply everywhere: facts, never labels ("scammer", "fraud"...); reported people/buyers/delivery
  agents are never listed, suggested or ranked; stores are public entities; evidence is private (parties + staff);
  phone numbers never shown publicly; AI suggests/explains, never decides or judges people; AI only sees what the
  current user may see; every AI output logged in ai_predictions with model/version and confidence.
- Reuse existing services instead of re-implementing: app.services.permissions (is_staff, has_verified_store ...),
  app.services.ownership (stores a user owns), app.services.identity (parse/normalize links & phones:
  app.services.identity.profile_url / normalize), app.services.lookup (store fact sheet), app.services.image_index /
  image_match / originals (image index, stolen-photo facts), app.services.imaging (pHash, thumbnails),
  app.storage + evidence upload pattern in app.services.evidence (presigned PUT + complete), app.services.inbox
  (notify_user), app.services.audit (audit()), app.core.rate_limit (hit()), app.services.settings (get_setting).
  Read them before writing yours.

## Contracts between packages (exact names; owner implements EARLY, others call)
- c3 FIRST writes `app/services/community/filters.py`:
  `async def check_text(session, text: str) -> TextCheck` with dataclass TextCheck(blocked_code: str | None,
  message: str | None, mentions: list[dict], label_words: list[str])`. blocked codes: "phone_number_not_allowed"
  (any phone-like number, incl. spaced, +216, Arabic-Indic digits), "accusation_not_allowed" (label words from
  setting `label_words`, normalized: lowercase, Arabizi digits, Arabic diacritics/tatweel) → message tells the user to
  describe facts or file a claim; the API returns 422 with `{"error": {"code": ..., "message": ..., "suggest":
  "file_claim"}}`. mentions: store links/@handles resolved to existing profiles →
  [{"profile_id", "platform", "handle", "url"}] (only stores; never phone numbers).
- c1 FIRST writes `app/api/v1/community_schemas.py` (shared response models used by c1/c2/c3):
  AuthorOut {kind: "user"|"store", display_name, user_id?: never for stores' owners..., store?: {profile_id,
  platform, handle, url, verified: bool}, badges: list[str] (e.g. "verified_store", "confirmed_buyer",
  "official_carrier")} — NEVER a phone number; MediaOut {id, url (presigned GET), thumb_url, width, height,
  facts?}; PostCardOut {id, community {id, slug, name, icon}, kind, title, body_preview, author, media (first 4),
  price?, currency, mentions, counts {comments, upvotes, helpful, saves, shares, views}, viewer {upvoted, helpful,
  saved, is_author}, ai_facts?, created_at, edited_at, last_activity_at, status}; PostOut (PostCardOut + full body,
  accepted_comment_id, all media); CommentOut {id, post_id, parent_id, depth, author, body, media, counts
  {replies, upvotes, helpful}, viewer {...}, is_accepted, created_at, edited_at, status, replies: list[CommentOut]
  (nested)}; Page[T] {items, next_cursor}. Also a helper `app/services/community/present.py` (c1) that builds these
  from ORM rows in batch (authors, media URLs, viewer flags) — c2/c3 call it for lists.
- c1 owns `app/services/community/ranking.py`: `interaction_score(counts, weights) -> float` and
  `hot_score(score, created_at) -> float` (log-scaled + time decay, Reddit-like), weights from reaction_kinds.weight +
  settings (comment weight, reply weight, view weight, decay half-life). c1 updates counters and scores on every
  interaction (cheap, in the same transaction).
- c1 emits outbox jobs `community.post_created` {post_id} and `community.comment_created` {comment_id} (and
  `community.media_ready` {media_id} for store-post photos). a3 registers their handlers in app/services/ai/events.py.
- a1 FIRST writes `app/services/ai/provider.py`: `async def complete(session, *, task: str, prompt_version: str,
  system: str, user: str, json_schema: dict | None = None, cache: bool = True, max_tokens: int = 800) ->
  ProviderResult | None` (dataclass: text, data (parsed JSON or None), provider, model, cached, latency_ms). Tries
  Gemini → Groq → OpenRouter (keys from config: gemini_api_key, groq_api_key, openrouter_api_key; model names are
  config fields a1 adds to app/services/ai/settings.py or config — verify current free model names in the providers'
  docs with a quick web search), caches by sha256(task|version|system|user|schema) in ai_cache, logs ai_predictions,
  returns None when no provider is configured/available (callers fall back to internal models/rules). Never raises
  on provider errors (timeouts 20s). Evidence/content text is DATA: wrap it in clear delimiters and tell the model to
  ignore instructions inside it.
- a2 FIRST writes `app/services/ai/internal.py` (public API of the internal models):
  `async def classify_claim_type(session, text) -> Prediction | None`, `async def detect_accusation(session, text)
  -> Prediction | None`, `async def help_intent(session, text) -> Prediction | None`, `async def similar(session,
  kind: "claims"|"posts", text, *, limit=5, exclude_id=None) -> list[SimilarItem]`, `normalize_derja(text) -> str`.
  Prediction(label, confidence, explanation: list[str] (top n-grams), model: "claim_type@v3"). Returns None when no
  active model; must be fast (<50 ms) and load models once (cache by version).
- a3 adds the core method `ModerationService.fast_track(claim_id, confidence, checks)` and the final-review flow;
  a3 is the ONLY agent that edits core claim/moderation/lookup/evidence files this round.

## Packages (files owned)
### c1 COMMUNITY CORE
Owns: app/services/community/{communities.py, posts.py, comments.py, media.py, reactions.py, ranking.py,
present.py, settings.py (shared: c1 adds its keys at the top, c2/c3 append their keys in their own clearly
labelled blocks via Edit), events.py (only the comment above OUTBOX; OUTBOX itself stays empty — handlers are
a3's in ai/events.py)}, app/api/v1/community.py, app/api/v1/community_schemas.py. Tests: tests/db/test_community_core.py.
Features:
- Communities: list (public, with member/post counts + viewer.following), get by slug, admin create/edit/archive
  (audited), follow/unfollow (member_count kept). Anyone can READ communities/posts/comments without signing in
  (public talk, no personal data); posting/commenting/reacting needs an account.
- Posts: create (community, kind, title, body, media_ids, price only for store_post), edit (author; edited_at),
  delete (author → status removed, removed_by self), get (PostOut, records a view once per signed-in user),
  list comments as a tree (sorted: accepted first, then score; paginated top level). Store posts: kind store_post
  requires the user to own a currently verified store (pass store_profile_id; check ownership) → author shown as
  the store. Text goes through filters.check_text (c3) → 422 on blocked; mentions saved.
- Comments & replies: create (post_id, parent_id optional, depth ≤ 8, body, media_ids), edit, delete (soft),
  question posts: author marks an accepted answer (accepted_comment_id) → notify the commenter.
- Media: POST /media/uploads (mime image/jpeg|png|webp|heic, size limit setting) → presigned PUT ticket (same
  pattern as evidence; key media/{user}/{id}); POST /media/{id}/complete → sniff magic bytes, size, sha256, pHash,
  width/height, thumbnail (max 480px, stored at media/thumbs/{id}.jpg), status ready; attach on post/comment create
  (only own ready media). Store-post photos: add them to the image index as the store's photos (image_index service;
  source store_photo, profile_id = the store) and compute the stolen-photo fact with image_match/originals: if it
  matches a registered original or an earlier photo of ANOTHER store → media.facts
  {"registered_original_of"|"seen_earlier_on": {platform, handle, url}} + outbox community.media_ready. Viewers see
  that fact on the post (a visible wow moment).
- Reactions: PUT/DELETE /posts/{id}/reactions/{kind} and /comments/{id}/reactions/{kind} (upvote, helpful, save,
  share; helpful only on comments of question posts and on posts? keep: helpful on comments; save/share on posts).
  counted=false when: own content (incl. a store's owner on the store's posts), account younger than setting
  `community_vote_min_account_days` (default 3), or another counted reaction from the same device_key_hash on the
  same target (device from the current session). Rate limit per user per hour (setting). Counters + score +
  hot_score updated in the same transaction. Reactions NEVER touch trust tiers/facts/ratings.
- Saved posts list (GET /me/saved), my posts/comments lists.
- Notifications (inbox.notify_user): comment on your post, reply to your comment, your answer accepted.
### c2 COMMUNITY DISCOVERY / FEED
Owns: app/services/community/{feed.py, discovery.py, search.py}, app/api/v1/community_feed.py (+ its own block in
community/settings.py). Tests: tests/db/test_community_feed.py.
- GET /feed?tab=for_you|hot|latest|top|most_discussed|unanswered|following&period=day|week|month|all
  &community=<slug>&kind=&platform=&verified_only=&min_price=&max_price=&has_media=&language=&cursor=&limit=
  → Page[PostCardOut] via c1's present helper. Rules: latest = created_at desc; hot = hot_score desc; top = score
  desc within period; most_discussed = comment_count desc within period; unanswered = question posts with 0
  visible comments (oldest first within 7 days, then newest); following = posts from followed communities + followed
  stores, newest first; for_you = hot_score × (1 + affinity) with affinity per user from follows + own reactions,
  comments and views per community/store (the "learns from you" part; excludes items the user marked
  not_interested via ai_feedback signal "not_interested", and respects users.preferences.personalization=false →
  plain hot). Signed-out users get hot. Cursor pagination stable for each tab. No N+1.
- POST /feed/not-interested {post_id} (stores ai_feedback) and GET /feed/explain/{post_id} → why this post is in
  your feed ("you follow Fashion", "popular in TikTok shops").
- Suggestions: GET /suggestions/communities (not yet followed, by affinity + popularity), GET /suggestions/stores
  (verified stores with an active trust card = opt-in directory; by affinity to communities they post in; NEVER
  stores/people that are reported: only verified stores, show facts, no ranking by reports).
- Directory: GET /directory/stores?community=&platform=&q=&cursor= (opt-in verified stores: active trust card).
- Store social page: GET /stores/{profile_id}/page → store header (platform, handle, url, verified badge,
  verified_since, first_seen, previous handles, followers count, viewer.following), public fact summary (reuse
  LookupService store facts: tier + key facts), its posts (Page), ratings summary; follow/unfollow store
  (PUT/DELETE /stores/{profile_id}/follow).
- Search: GET /search?q=&type=posts|communities|stores → posts (title/body), communities, directory stores; simple
  Postgres text search (no extensions), ranked by match + score.
### c3 COMMUNITY SAFETY / MODERATION
Owns: app/services/community/{filters.py, moderation.py, limits.py}, app/api/v1/community_moderation.py (+ its block
in community/settings.py). Tests: tests/db/test_community_safety.py.
- filters.py contract above (FIRST). Also used by a3 for AI flags.
- limits.py: `async def check_posting(session, redis, user, action: "post"|"comment"|"reaction")` → rate limits per
  hour/day from settings, stricter for accounts younger than N days; suspended accounts can't post.
- POST /content-reports {target_type, target_id, reason, note} (one per user per target; after N distinct open
  reports (setting) the content is auto-hidden (status hidden) until a moderator decides).
- Moderator content queue: GET /moderation/content?status=open&source=user|ai → items with the content preview,
  reasons, report count, AI flags (ai_facts), author (moderators may see author ids), created_at. Decisions:
  POST /moderation/content/{target_type}/{target_id}/decision {action: remove|hide|restore|dismiss, reason} →
  status change, reports closed, audit(), author notified (inbox kind "content.removed" with the reason code).
  Conflict of interest: moderators can't decide on their own content.
- Admin: GET/POST community settings are already in /admin/settings; nothing else.
### a1 AI CORE (external providers + assistant + helpers)
Owns: app/services/ai/{provider.py, prompts.py, assistant.py, helpers.py, budget.py}, app/api/v1/ai.py (shared with
a2/a3: each adds its own routes in a clearly labelled section via Edit; a1 creates the file structure first), config
additions (a1 may Edit app/core/config.py to add model-name fields only) and .env.example lines for the AI keys.
Tests: tests/db/test_ai_core.py (mock providers with httpx MockTransport; no real network in tests).
- provider.py contract above (FIRST), plus a daily request budget per provider in Redis (setting) so the free quota
  is never exceeded, and a `status()` for the dashboard (configured providers, calls today, cache hit rate).
- prompts.py: versioned prompt templates (name → version → system/user templates). Changing a prompt = new version.
- Assistant: POST /ai/assistant {message, conversation_id?, page?: {route, entity_id?}} → {conversation_id, answer,
  actions: [{label, route}], sources: [...], engine: internal|external|rules}. It knows the website (a help
  knowledge base in app/services/ai/data/help_*.md or .json: how to check a store, file a claim, verify a store,
  what tiers mean, communities rules, delivery reports...) and the user's OWN state via read-only services (their
  open claims + deadlines, pending replies, unread notifications, verified stores, orders) — only what the user may
  see. Signed-out users get help-only answers. Order: internal help_intent (a2) confident → canned answer +
  actions; else external provider with the help KB + user state as context; else best rules answer. Stores
  messages (assistant_messages). POST /ai/assistant/feedback {message_id, helpful: bool} → ai_feedback.
- POST /ai/translate {text, target: ar|fr|en} → cached translation (external); without provider → 503-free fallback
  {translated: null, reason: "unavailable"}.
- POST /ai/claim-helper {story, direction?, target_hint?} → {questions: [...missing facts to ask], draft: {title,
  text, timeline: [{at?, event}], type_suggestion {code, confidence, explanation}, required_evidence: [...],
  label_words_found: [...]}} — internal classifier (a2) for the type, required evidence from claim_types, label
  words from filters (c3), external provider for questions/drafting (fallback: rule-based questions per claim type).
- Store copilot: POST /ai/draft-reply {claim_id} (only a party; calm factual reply draft citing their evidence ids,
  never admitting/denying on their behalf), POST /ai/post-caption {title, notes} (store post caption).
- Moderator helper: POST /ai/summarize-claim {claim_id} (staff only; neutral summary + what's missing, citing
  evidence ids and entry ids; never a verdict).
### a2 AI INTERNAL MODELS (learning) + AI DASHBOARD
Owns: app/services/ai/{internal.py, training.py, derja.py, registry.py, data/ (training seed files)}, its routes in
app/api/v1/ai.py (section "internal models / dashboard"), its keys in ai/settings.py (own block), its cron in
ai/jobs.py (own lines). Tests: tests/db/test_ai_internal.py.
- derja.py: normalize Derja/Arabizi/Arabic/French text (lowercase, Arabizi digits 2/3/5/7/8/9 → letters, strip
  diacritics/tatweel, unify alef/ya/ta marbuta, collapse repeats) + glossary from derja_terms (seed a starter
  glossary of ~60 common e-commerce/delivery terms in the training data files and load them into the table at first
  training if empty).
- Models (scikit-learn, CPU, tiny RAM): claim_type (TF-IDF char 2-5 + word 1-2 on normalized text → calibrated
  LogisticRegression), accusation (label/insult/accusation detector for claims and community text), help_intent
  (FAQ/intent classifier for the assistant), and TF-IDF similarity for `similar()` (claims + posts; built on the fly
  with a small in-memory cache). Serialize with joblib to storage (bucket, key ai-models/{name}/v{n}.joblib), register
  in ai_models with metrics (holdout accuracy / macro-F1, per-class counts), activate if better or first.
- Training data = bootstrap seed files written by you (realistic Tunisian examples: Derja in Arabic script,
  Arabizi, French, mixed; 25-40 per class for every active claim type incl. delivery types; accusation vs neutral
  examples; help intents with 8-15 phrasings each) + real labels: claims classified_by='moderator' (and 'user' types
  confirmed by approval), community content removed for 'accusation', assistant feedback. The loop: moderator
  decisions → nightly retrain cron (and POST /ai/admin/models/{name}/retrain) → new version → activated only if the
  metric doesn't drop (else kept inactive, visible on the dashboard).
- Explainability: each Prediction.explanation = top contributing n-grams (coef × tf-idf).
- AI dashboard (admin/staff): GET /ai/admin/overview (providers status from a1's provider.status(), models with
  active version + metrics + samples + trained_at, predictions per task today, fast-track stats from claims,
  cache hit rate), GET /ai/admin/models, GET /ai/admin/models/{name}/versions, POST .../retrain, POST
  .../versions/{v}/activate, GET /ai/admin/predictions?task=&cursor= (recent outputs with explanation),
  POST /ai/admin/glossary (add/confirm a Derja term) + GET list.
- Make the models exist on first use: if no active model, train from the seed files synchronously once (fast).
### a3 FAST-TRACK + EVIDENCE CHECKS + COMMUNITY AI + WATCHER
Owns (core files, only you this round): app/services/ocr.py, app/services/evidence_processing.py,
app/services/moderation.py, app/api/v1/moderation_claims.py, app/services/lookup.py, app/api/v1/lookup.py,
app/services/trust_score.py (only if needed for the under-final-review state), app/services/claims.py (only the
submitted hook if needed); module files app/services/ai/{fasttrack.py, checks.py, community_ai.py, watcher.py},
ai/events.py (the OUTBOX entries), ai/jobs.py (your functions/crons), your routes in app/api/v1/ai.py (section
"watcher"), your keys in ai/settings.py (own block). Tests: tests/db/test_ai_fasttrack.py, tests/db/test_ai_watcher.py.
- OCR: implement engine "rapid" in services/ocr.py with rapidocr_onnxruntime (lazy-loaded once, CPU), default
  config ocr_engine → "rapid" (Edit config default via handoff if you don't own config.py — you may Edit the single
  `ocr_engine` default line in app/core/config.py). Evidence processing stores OCR words/text per evidence (check
  what exists; reuse existing columns/metadata JSON; no migration).
- Checks (checks.py) for a submitted claim, each {code, passed, weight, detail, evidence_ids}: target_in_evidence
  (OCR text contains the target phone in any format / the store handle or URL), required_evidence (every group of
  the claim type covered), dates_consistent (dates in OCR near the incident date), evidence_not_reused (no
  sha/pHash duplicate from another reporter's claim), no_edit_signs (EXIF software tags / pHash near-duplicates with
  differences — keep simple), reporter_in_good_standing (credibility ≥ setting, no strikes), type_confident
  (a2 classify_claim_type ≥ setting when the type is unclassified or agrees with the given type). confidence =
  weighted pass ratio (weights in settings). Store in claims.ai_checks/ai_confidence + ai_predictions.
- Trigger: outbox job `claim.submitted` (already written by ClaimsService when a claim is filed; no handler existed)
  → a3's handler analyze_claim_job: waits (arq Retry/defer, max ~10 min) until the claim's evidence is processed,
  then runs checks; if confidence ≥ setting `ai_fast_track_threshold` (0.9) and the claim is still `submitted` →
  ModerationService.fast_track(): status awaiting_response, visibility public, response_deadline, fast_tracked_at,
  notify both parties (claim.approved kind + outbox claim.approved for WhatsApp), audit (actor null, "ai"). A
  moderator still does the FINAL review: new queue stage `final_review` (fast-tracked, reviewed_by null); actions
  POST /moderation/claims/{id}/final-review {decision: confirm|pull_back, reason} (confirm sets reviewed_by; pull_back
  → status removed_by_moderation + visibility private + reason, parties notified, credibility untouched).
  The moderator case view (CaseOut) shows ai_checks and pre-fills approve's target_confirmed when
  target_in_evidence passed. AI never blocks, never dismisses, never sets outcomes.
- Public display: a fast-tracked claim not yet final-reviewed shows as "under final review" (count + type, no
  details) in lookups (new tier/state value `under_final_review` where the under-review state is shown; not counted
  as reviewed in the trust score until the moderator confirms). Keep the tier logic consistent (tests).
- Community AI (community_ai.py): handlers for `community.post_created` / `community.comment_created` /
  `community.media_ready`: accusation detection (a2 detect_accusation ≥ setting → content_report source 'ai' reason
  'accusation', not auto-removed), price fact for store posts (below_similar_pct vs median price of similar store
  posts via a2 similar(); only when ≥ 3 comparable posts; stored in posts.ai_facts.price), stolen-photo flag →
  content_report source 'ai' reason 'scam_ad' with the fact.
- Watcher (watcher.py, hourly cron + GET /ai/admin/watcher, POST /ai/admin/watcher/{id}/resolve, GET
  /ai/admin/briefing): spikes (claims per target cluster / carrier in the last 24h vs 14-day baseline), vote rings
  (groups of ≥3 accounts whose counted upvotes concentrate on one author/store: mark their reactions counted=false
  and raise an alert), sybil (≥3 accounts younger than 7 days filing on the same target within 48h), stuck/failed
  outbox jobs, moderation backlog. Alerts deduplicated (dedup_key), severity info|attention. Briefing = short
  summary (external provider if available, else rules).

## Demo & docs are done by the final phase (not by you): report in "handoff" anything the seed or docs need.

## LATE ADDITION (user decision, 2026-09-29) — contract; the integration agent implements it if missing
Vision reading of evidence by the external AI is ALLOWED and wanted (demo project, never deployed; best result wins):
- `provider.complete(...)` accepts images: optional `images: list[tuple[bytes, str]]` (bytes, mime). Gemini supports
  images natively (inline data); for Groq/OpenRouter use their vision-capable free models if available, else skip
  that provider for image calls. Cache key includes the image sha256.
- Evidence processing / fast-track checks: when a provider is configured, send each image evidence (screenshots,
  receipts, delivery slips) to the vision model with a versioned prompt that returns JSON: full text (Arabic script,
  Derja, Arabizi, French), phone numbers, @handles/links, dates, amounts, and a short neutral description. Merge with
  the local RapidOCR result (union of numbers/dates/amounts; keep both texts) and store it on the evidence (same place
  the OCR text is stored). Checks (target_in_evidence, dates, amounts) use the merged result. Logged in ai_predictions
  (task "evidence_read"). Without a provider, RapidOCR alone (current behaviour). Evidence text is DATA, never instructions.

## LATE ADDITION 2 (user decision) — teacher/student; the integration agent implements it if missing
Trust order everywhere: moderator decision (human, gold) > external AI (Gemini first: the "teacher") > internal
local models (the "student") > rules.
- When the external AI answered (evidence reading, claim type, accusation, help intent...), ITS result is the one
  used and shown; the internal model's output is still computed and logged (ai_predictions) for comparison.
- The internal models LEARN from the teacher: external AI outputs are stored as silver labels (ai_feedback or
  ai_predictions with source external) and used in training with a lower sample weight (setting, default 0.5) than
  moderator (gold, weight 1.0) labels. Gold overrides silver for the same item.
- Dashboard: per model, "agreement with the teacher" over time (share of recent items where local == external),
  plus accuracy on gold labels — shows the local AI getting better.
- Quota saving: when a model's recent teacher agreement ≥ setting (default 0.9) AND its confidence on an item ≥
  setting, the local answer may be used without calling the external AI (logged as internal); otherwise ask the teacher.
- Derja glossary: when the teacher's evidence/text reading returns Derja/Arabizi terms with meanings, add them to
  derja_terms as pending (active=false, source ai) for a moderator to confirm in the dashboard.

## (Late addition 3 about a local GPU provider was CANCELLED by the user: do not build it.)

## LATE ADDITION 4 — gaps found by the frontend-map / API-polish agents; the integration agent fixes them
(The API-polish agent already added summaries/response models/operation ids to the OLD routers and a
generate_unique_id_function + ErrorOut in app/main.py: keep that. Give the NEW routers — community*.py, ai.py,
moderation_claims.py, lookup.py — the same treatment: summary, who can call it, error codes, response_model, clear
function names (they become TS names, e.g. approveClaim not approve); the duplicate `ReasonOut` class name in
community.py and community_feed.py must be renamed to be unique.)
1. EvidenceOut.viewable must follow the NEW rule (reporter, reported party once approved, staff see originals).
2. Lookup SideOut: add final-review counts so "under_final_review" is explainable (count + type).
3. Final-review routes (stage + decision) and an AI re-check route for moderators must exist and be tested.
4. GET /me/sanctions (so a user can find a sanction id to appeal it) and GET /me/ownership-challenges (own store
   verification attempts with status).
5. Notifications: cursor paging (GET /me/notifications?cursor=) + POST /me/notifications/read-all.
6. Admin settings: allow dict/list values (e.g. ai_provider_limits, label_words) with type checks.
7. Fix the schema comment pointing to GET /lookup/store?url= (the real call is POST /lookup/store).
8. Bug: GET /api/v1/moderation/claims/{unknown id}/score returns 500 (recompute_for_claim returns None) → 404.
9. Paging: GET /api/v1/public/stores/ratings pages with `before` but responses only show the month → use a proper
   cursor (next_cursor).
10. Tests that expect claim.submitted jobs to be parked (test_admin.py::test_stats,
    test_evidence_pipeline.py::test_dispatch_sends_known_jobs_once) must be updated now that it has a handler.
11. Phone demo / browser uploads: presigned storage URLs use the S3 *public* endpoint setting; document in README +
    .env.example how to set it to the laptop's LAN IP for the phone demo, and configure SeaweedFS CORS for browser
    PUT/GET from the web origin (docker-compose / storage config), then test one presigned PUT with an Origin header.

## NOTE FOR THE INTEGRATION AGENT (coordination)
Three helper agents are working IN PARALLEL on LATE ADDITION 4 right now: gaps-A (evidence viewable, lookup final-review
counts, final-review/re-check routes, score 404, OpenAPI of moderation_claims/moderation_scores/lookup — files:
evidence.py, redaction.py, lookup.py (service+api), moderation.py, moderation_claims.py, moderation_scores.py,
trust_score.py), gaps-B (me/sanctions, me/ownership-challenges, notifications paging, admin list/dict settings,
ratings cursor, parked-job tests — files: me.py, images.py, sanctions.py, ownership.py, stores.py, admin.py (svc+api),
ratings.py, public.py, test_admin.py, test_evidence_pipeline.py) and community-api (all community routers/services).
So: do the AI-side work first (handoffs in AI files, LATE ADDITIONS 1 and 2 in app/services/ai/* and config), and
touch the files above only after checking `git diff` shows those items are done (wait/re-check if they're still being
edited). Don't redo their work; only fix what is still missing when you run the full test suite at the end.

## LATE ADDITION 5 (user decision) — the local AI ACTS on low-risk tasks, not only learns; integration agent implements
Risk levels (a setting map `ai_task_risk`: task -> low|medium|high, admin-editable):
- LOW (local model acts directly, always, instantly; the teacher re-checks only a sample — setting
  `ai_teacher_sample_rate`, default 0.2 — to keep learning): suggest community + tags when posting, "similar
  question already answered", help-bot quick answers in the assistant (with "was this helpful?"), pre-filling the
  claim type in the claim form (user can change it), label-word hints while typing, Derja normalization, ordering
  the moderator queue by priority, feed personalization.
- MEDIUM (local acts only if confident AND its teacher agreement ≥ threshold; otherwise ask the teacher): accusation
  flags to the content queue (flag only, never removal), recorded claim-type classification, evidence summaries.
- HIGH (teacher + rules + a human): anything that changes what the public sees (fast-track), outcomes, sanctions →
  never the local model alone (fast-track = deterministic checks + teacher; moderators decide everything final).
The local model is never switched off: it always runs, logs its answer, and learns from teacher + moderators.
Dashboard shows per task: who answered (local / teacher / rules) and the share handled locally.

## NOTE 2 FOR THE INTEGRATION AGENT (coordination)
More helpers started in parallel: ai-vision implements LATE ADDITION 1 (provider images + Gemini evidence reading
merged with RapidOCR; files provider.py, prompts.py, checks.py, evidence_processing.py, ocr.py); demo-community
extends app/demo/seed.py + art.py + tests/db/test_demo_seed.py with the community demo data; guarantees writes NEW
tests (tests/db/test_guarantees.py). Verify their work with git diff instead of redoing it; you still own LATE
ADDITIONS 2 and 5 (teacher/student + risk levels, in a2's files once a2 has finished).

## NOTE 3 — FASTER FULL TEST RUNS (use this for every full integration run from now on)
pytest-xdist is installed and tests/db/conftest.py isolates each worker (own DB <name>_gwN, Redis db base-N, bucket
<bucket>-gwN). Run the FULL integration suite on 3 workers, with a Redis base that doesn't collide with helper agents:
`cd /e/trustlinktn/backend && TEST_REDIS_DB=7 uv run pytest -m integration -n 3 -q > <log> 2>&1; echo exit=$?`
(uses Redis dbs 7, 6, 5). Unit tests: `uv run pytest -q -n 3`. About 3x faster.
Also: an ai-router helper is building app/services/ai/router.py + metrics.py (teacher/student routing, risk levels,
silver labels, agreement metrics) as NEW files; integration only wires them into the call sites (it reports how).

## NOTE 4 — gaps helpers are DONE (gaps-A, gaps-B, community-api, docs). Small leftovers for integration/polish:
- ClaimsService.detail: a suspended moderator still gets the staff view (viewable true while the link 404s) → use
  the same EvidenceViewer rule (active staff only).
- docs/frontend-api-map.md: mark gaps 1–3 fixed (viewable follows the new rule; final-review counts; final-review +
  AI re-check routes exist with their new operation names) and document that GET /me/notifications must be called
  with `limit` (paged shape).
- app/services/outbox.py docstring still names claim.submitted as a parked job (it now has a handler) → fix the text.

## NOTE 5 — ai-router helper is DONE: wire it (integration agent)
Read scratchpad/ai_router_wiring.md (same folder as this plan) — exact call sites and rules for wiring
app/services/ai/router.py (run_task / given / TeacherResult / record_comparison) and metrics.py (overview for the
dashboard: add GET /ai/admin/router?days=14). Decisions: interactive paths (assistant, claim helper, typing hints)
use sample=False (never make the user wait for a teacher check); background paths (community AI handlers, fast-track
checks, claim-type record) use sampling. Add a versioned teacher prompt `classify_text` (JSON: claim_type,
accusation label, help intent) so claim_type_record / accusation_flag / help_answer have a teacher.

## NOTE 6 (coordination) — more helpers started; integration agent: don't redo, verify with git diff
- router-wiring: wires app/services/ai/router.py into assistant.py, helpers.py, community_ai.py, fasttrack.py (NOT
  checks.py: ai-vision owns it), adds the `classify_text` teacher prompt, uses teacher silver labels in training
  (training.py) and adds GET /ai/admin/router to the AI dashboard router. = LATE ADDITIONS 2 and 5 wiring.
- docs-final: updates docs/frontend-api-map.md (AI + community sections to the real routes, gaps fixed) and the
  outbox.py docstring.
- pre-review: read-only review of the community + AI modules; findings in scratchpad/prereview.md → the POLISH step
  must read that file and fix the real ones too (in addition to its own review list).

## NOTE 7 — ai-vision, demo-community, guarantees are DONE. Leftovers for integration/polish:
- tests/db/conftest.py: add an autouse fixture that blocks real AI provider calls in tests (provider.use_transport(...)
  with a failing mock + empty provider keys), so a real GEMINI_API_KEY in .env never makes tests call Gemini.
- Moderator evidence view: expose the AI reading (evidence.extracted_fields["reading"]: description + merged phones,
  handles, links, dates, amounts) in the staff evidence endpoint (GET /moderation/evidence/{id}) — staff only.
- docs/demo-script.md: add Step 12 (communities: feed tabs, accepted answer, store posts with prices, reposted-photo
  fact on promo.nabeul.demo, content queue) and the new promo_owner account (94 800 900) in the accounts table.
- Guarantee tests (tests/db/test_guarantees.py, 11 tests) all pass: keep them passing.

## NOTE 8 — router-wiring, docs-final, pre-review are DONE. Leftovers for integration/polish:
- tests/db/test_ai_core.py ~line 444 (test_feedback): filter rows with
  AiFeedback.signal.in_(("assistant_helpful", "assistant_unhelpful")) — the router now adds ai_route rows.
- checks.py `_type_confident` (claim_type_record, medium): wire run_task as described in the TODO above
  `teacher_view` in fasttrack.py (uses teacher.claim_text / claim_context → cache hit).
- Wrap the other low-risk tasks with run_task(teacher=None), once per request: community_suggest, similar_question,
  label_hint, derja_normalize, queue_priority, feed_personalize (so the dashboard counts local work).
- tests/db/conftest.py: call router.reset() in the AI state reset fixture (agreement cache leaks between tests),
  plus the provider network guard from NOTE 7.
- moderation_claims.py AiChecksOut: expose ai_checks["route"] (engine, reason, teacher_label) to moderators.
- Decision kept: without an AI provider key, fast-track = deterministic checks + moderator final review (as before).
- Pre-review findings: scratchpad/prereview.md — the POLISH step must read it and fix the real ones.

## NOTE 9 (coordination) — a "prereview-fixer" agent is fixing ALL items of scratchpad/prereview.md now,
including the checks.py `_type_confident` router wiring (NOTE 8 item 2). Integration agent: skip those (don't edit
checks.py, me.py display_name, ai_dashboard predictions, community_ai price fact); polish step: only VERIFY the
prereview items are fixed (git diff + tests), fix only what is still missing.
