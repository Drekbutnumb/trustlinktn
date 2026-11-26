# Decisions log

Every product and technical decision taken so far, grouped, with its date where known. Written for Claude
Code on another PC (no access to the first PC's chats or memory). Sources: `CLAUDE.md`,
`docs/project-context.md` (sections 2-15, the detailed source of truth), `docs/proposal.md` (validated,
wording can't change), the git history and the first PC's Claude memory.

- "Brainstorming" = agreed before the code started (on or before 2026-09-28).
- The code was built on 2026-09-28 and 2026-09-29 (dates = git commits / notes of that day).
- When this file and `project-context.md` disagree, the **newer dated decision wins**; tell the user.

---

## Working with the user
Follow these exactly:
- **Short, direct, plain-English answers.** The user is not a native English speaker. No fluff.
- **Think ahead:** propose gaps, risks and better ideas yourself, **but discuss product changes before
  building them.** Before coding, align on the understanding in a few short points.
- **Tell the time estimate before long jobs.** Prefer doing small/medium things directly; big multi-area
  jobs -> parallel agents.
- **The PFE is a live local demo judged by a non-technical jury browsing the website** (not deployed):
  functionality, visible polish and demonstrability first; **no production security hardening**
  (no SSRF hardening, advanced rate limiting, pentest-level fixes); **core logic never mocked**. The
  privacy and fairness rules that are part of the product stay.
- **Design:** modern social-media feel (Instagram / Threads / X / Reddit, not a clone), advanced but
  easy to use, professional. The **desktop website is the main target, but phones must work.** Each user
  type (visitor, buyer, store, delivery-company representative, moderator, admin) has **its own space**.
  A **guided tour** pops up after sign-up. **NEVER Tunisian folklore / touristic themes** (e.g. Sidi Bou
  Said blue, tile patterns): the user rejected this strongly.
- **Never type passwords** (sudo, GitHub...): give the user the command to run.
- **Check the real test exit code before committing** (not just the last output line). Commit only when
  asked.
- **Parallel agents, usage rules (2026-09-30, after a night run hit the 5-hour limit):** the review→fix
  loop cost ~75 % of that run (69 fixers + 24 reviewers), builders only ~23 %. So: one fixer per feature
  (never per file), one review round unless high-severity findings, a short shared context (no pasted
  reports), each agent runs only its own tests, screenshots only in the final check, check the usage
  limit first and tell the user the real cost before a long run. Model: Fable, unless the user switches.
- **Models and waste (2026-10-03, user):** the lead runs on Opus; agents switch between Opus and Sonnet
  (build plan section 1) **with zero risk**: Sonnet only for jobs whose result is fully checked by the
  contract, the tests and the visual comparison, and the lead confirms every result before it is joined.
  **Spending tokens is fine; wasting them is not, in any form**: no agent for a small job, no re-reading
  of what an agent already knows, no pasted reports, no repeated full test runs, no second attempt on a
  model that already failed, no screenshots outside the final check.
- Dev environment: project on Windows, only the services in WSL Ubuntu (see `docs/dev-setup.md`). The
  user got upset when the project was moved into Ubuntu once: never do it.

---

## Foundation (brainstorming)
- **What it is:** evidence-backed scam and abuse reporting for Tunisian online commerce (Facebook
  Marketplace / Pages, Instagram, TikTok, Tayara, WhatsApp selling). **Not a marketplace:** never handles
  payment or delivery.
- **Two-sided:** buyers report stores; verified stores report buyers (refused COD parcels, fake orders,
  return abuse). Delivery companies were added later (below).
- **Claims are controlled dispute threads, not accusations.**
- **Proposal is validated and can't change**; every item must be delivered (mapping: project-context
  section 13). Timing is ignored: build everything properly, in build order.
- **Legal/compliance** (INPDP, Law 2004-63, Decree-Law 54) parked for later; protective design stays.
- **Design for change:** types, platforms, reasons, thresholds are lookup tables / `settings` rows
  (admins change them live), never enums or hardcoded lists; every schema change is an Alembic
  migration with a downgrade; history over overwrite; versioned algorithms and API (`/api/v1`); business
  logic in `services/`, thin routes, tests on every service; keys support rotation.
- **API-first and mobile-ready** (token auth, presigned uploads, error codes); a React Native app is
  "later"; the web app must work fully on its own.

## Identity and privacy
- **No labels, ever** (brainstorming): no "scammer", "fraud", "guilty", "risky", "safe", "trusted" in UI,
  AI output or tier names. Facts only. User text with label words is flagged (setting `label_words`).
- **Phone numbers** (2026-09-28): E.164, Tunisian default (Arabic-Indic digits too); stored as HMAC +
  AES-256-GCM encrypted value, key id per row, HMAC key version per row. Plain hashing forbidden (8-digit
  numbers are brute-forceable).
- **Identifier priority** (2026-09-28): phone > store profile > parcel sender > payment handle (D17 /
  Flouci: the **other party's** wallet, taken from evidence; users never enter their own card, wallet or
  bank details) > image pHash > fuzzy name (suggestion only). **RIB dormant** (type exists, inactive).
  Making payment handles dormant was tried and **reverted the same day**: they stay active.
- **Identity graph** (2026-09-28): active edges merge clusters; "suggested" edges (shared photos, agent
  findings, similar names) never merge; only moderators split, with an audit log.
- **Stores bound to the platform account id**, not the handle (2026-09-28): same id under a new handle =
  rename (linked, name-change history); a recycled handle is never linked.
- **Lookup-only, never browsable** (brainstorming, built 2026-09-28): no endpoint lists or browses
  reported people. Store lookup: public, no sign-in, minimal. Phone lookup: OTP account, rate-limited.
  Unknown target = all zeros (a lookup never confirms existence).
- **Filtering by claim direction:** claims against buyers are shown only to verified stores (buyer
  report), the buyer themselves and staff.
- **Buyer report** (2026-09-28): verified store (7+ days of verified ownership) enters the full number;
  reviewed claims only: count, number of different stores, month (not day), type, status, outcome,
  buyer replied. Never reporter identity, evidence or dismissed claims. Watermarked and logged.
- **Accounts** (2026-09-28): phone OTP only; the first verified login creates the account; the user's
  phone is an identity node, so they see claims about themselves (self-check).
- **Tokens:** 15 min JWT access (120 min on demo day) + rotating refresh token; reuse revokes the family
  (short grace window for two tabs). Web: httpOnly cookie; mobile: token in the body.
- Suspended accounts can still sign in, read, reply as respondent and appeal.
- Admin "reveal full phone" is audited. Community posts never show phone numbers; people are never
  searchable or listed.

## Claims and outcomes
- **Free-form claims** (2026-09-28): title + text + at least one evidence file; type optional,
  classified later by AI or a moderator (`classified_by`). Who / whom / direction are frozen; the type
  may change.
- **Every claim and every thread entry needs evidence** (DB-enforced). Entries immutable; corrections are
  new entries. **Claimants cannot delete claims** (kills extortion); the only exit is "resolved by
  agreement" confirmed by both parties.
- **Only verified stores can report buyers** (2026-09-28).
- One active claim per reporter and target; daily limit; no claims against yourself (cluster-aware).
  Counter-claims about the same order go in the same thread; third parties file their own claim.
- **Publishing:** claims from established reporters (account age, OTP, no removed claims, credibility
  >= 0.4) go live as "under review" (count + type, no details, no verdict) until a moderator reviews;
  new reporters' claims stay private until then. **AI never gates publishing.**
- **Outcomes are facts, never won/lost** (2026-09-28): "resolved: refunded", "not answered", "answered
  with contradicting evidence"... Resolved outcomes need both parties (propose / accept). Moderator
  outcomes need a written reason, are recorded once and change only through appeals.
- **Dismissal split in three** (2026-09-28): insufficient evidence (claimant credibility -0.1), out of
  scope (no penalty), manipulated evidence (-0.5 + strike).
- **"Not answered" is not a dead end** (2026-09-29): a late reply with evidence reopens the claim as
  disputed and reverses the credibility effect.
- **Right of reply** (2026-09-28): parties only, after moderation; the respondent's first response makes
  the claim "disputed"; max 3 entries per side (setting); each entry has its own evidence.
- **Respondent = owner of the exact target** (2026-09-29): the phone's user, a wallet's phone owner, the
  store owner of the ownership period the claim was filed in (a sold store's old claims stay with the
  previous owner), a delivery company's representatives. The respondent sees that a claim exists at once,
  its content only after a moderator made it public.
- Claims can link an order (`order_id`) and a related claim (`related_claim_id`).

## Evidence and who sees it
- **Upload** (2026-09-28): presigned PUT straight to storage, then `complete`: size, real file type
  (magic bytes), sha256, reuse by another user flagged; uploaded files are frozen.
- **Processing** (2026-09-28): metadata for moderators only, pHash, face boxes as suggested redactions,
  OCR text. Video / PDF: manual review for now.
- **Evidence strength levels:** 1 self-submitted, 2 consistent (fields match), 3 externally verifiable.
- **Viewing evidence (user decision, 2026-09-29):** the **reporter, the reported party (only after a
  moderator approved the claim, only files of visible entries) and staff see the ORIGINALS** (unblurred),
  through short-lived links. **Nobody else, ever.** Staff access is audited; staff who are a party are
  treated as a party. Blurring is an optional moderator tool (`variant=redacted`). **Approving needs
  `target_confirmed`**: the moderator checked that the reported number/store appears in the evidence, so a
  mistyped number never shows evidence to a stranger. The AI fast-track pre-fills this check. (This
  replaces the older "auto-redacted public evidence, originals moderator-only" plan in project-context
  principle 8.)
- **Redaction** when used: solid boxes (blur can be reversed on text), re-encoded without metadata; the
  original is never modified. Text redaction plan: OCR word boxes + AI labels them, moderator confirms.
- **OCR:** RapidOCR now (Latin letters, digits; no Arabic script); PaddleOCR later. **OpenCV 4 pinned**
  (`opencv-python-headless` < 5) with the Haar face detector; YuNet later.
- **Image index / reverse image (step 6, 2026-09-29, free only):** pHash + CLIP ViT-B/32 (ONNX, pgvector)
  for evidence, store photos and registered originals. One-click Google Lens / TinEye / Bing / Yandex
  links for **public** photos only, never private evidence; SerpApi optional.
- **Photo facts** (2026-09-29): counted only when another store had the photo first; a store's own
  registered originals never count against it. Original photo registry: first verified store to register
  a photo owns it; copies elsewhere notify the owner and add a suggested (never merged) link.

## Moderation, appeals, credibility, stores
- **Roles** (2026-09-28): user / moderator / admin; always at least one admin; a role change signs the
  user out. Every staff action is in the append-only audit log.
- **Sanctions:** filing suspended, lookups suspended (moderators), account suspended (admin); never
  deleted; **replying to a claim is never blocked** (right of reply). Nobody sanctions themselves;
  moderators can't sanction staff.
- **Claim queue** (2026-09-28/29): oldest first, triage flags, opening a case assigns it for 30 min;
  stages submitted / evidence requested / disputed / final review. A moderator can **ask for more
  evidence**. Moderators never handle claims they're party to. Staff notes never shown to parties.
  Abusive replies are hidden (kept); the opening claim can't be hidden (dismiss instead).
- **Reporter credibility** (2026-09-28): 0..1, starts 0.5; held up +0.05, settled +0.02, outcome penalties
  otherwise; "manipulated evidence" = strike; **3 strikes -> filing suspended 90 days** automatically.
- **Appeals** (2026-09-28): one per person per decision, within 30 days; decided by a different moderator
  (never the original decider or a party); overturn reopens the claim / grants ownership / lifts the
  sanction and reverses credibility effects.
- **Store ownership** (2026-09-28): code `TL-XXXXXX` in the bio (48 h), checked automatically by the
  browser (TikTok included, from the page source) or a screenshot a moderator reviews. Ownership lasts 90
  days (re-verification extends). Badge says **"owner verified", never "trusted"**. A store verified by
  someone else can't be taken over automatically.
- **Browser automation:** public pages only, no login, **never bypass blocks or CAPTCHAs**.
- **Notifications** (2026-09-29): official WhatsApp Cloud API (Meta test mode, template
  `claim_published`, neutral wording), SMS fallback. **Unofficial WhatsApp tools (whatsapp-web.js,
  Baileys) are never used.** SMS provider for real use still open (dev: `console`).

## Trust score and tiers
- **Internal only** (2026-09-28): computed per cluster and side; **no API ever returns the number**;
  staff see it with a breakdown; the public sees **evidence-state tiers**: no reports, under review,
  disputed, single report, multiple reports, corroborated reports, resolved. Plus the separate "owner
  verified" badge.
- **Score v1** (2026-09-28): type weight x evidence strength x (0.5 + reporter credibility) x outcome
  weight x age decay (half-life 365 days, faster once settled). Reporters sharing a phone cluster, a
  device or an evidence file count once. Saturating 0-100.
- Only moderator-reviewed claims count (fast-tracked claims don't until a moderator confirms them).
- **Corroborated** = 2+ independent groups and score >= 40 (stays until < 30, hysteresis) and only after
  a moderator confirms.
- "Disputed" also when a moderator recorded "answered with contradicting evidence" (2026-09-29).
- **Positive history and ratings never mix into the score.** Community reactions never touch trust.

## Delivery reporting (2026-09-29)
- Buyers and verified stores report **delivery companies** or their **agents**, with proof and a dated
  storyline; 10 types (COD not paid back, lost parcel, lost return, damaged, opened, fake delivery
  attempt, extra fees, behaviour, no communication, delay), some store-only or buyer-only.
- **Companies are public** (lookup with claims facts, tier, order-book stats counted only from
  buyer-confirmed orders of at least 2 different stores, from 5 orders). **Individual agents are never
  public**: verified stores get a private report; the agent and staff see facts.
- Company representatives (added by an admin) answer claims.
- **Carrier / parcel tracking integration dropped** (carrier APIs need merchant accounts).
- **Demo data uses a fictional company, ColisExpress. Never real companies or real people in demo data**
  (demo store handles end in `.demo`).

## Commerce (step 10, 2026-09-29)
- No payments, escrow or delivery booking (licensing, contracts); no private platform APIs.
- **Order book** for verified stores: recording an order runs the buyer check (logged, watermarked);
  WhatsApp confirmation by a free `wa.me` link; the buyer confirms by signing in with that number;
  status history is append-only; refused / returned -> pre-filled claim draft.
  The order book replaced "transaction links"; nothing depends on buyers using it.
- **Receipts:** PDF + QR to a public verification page (Arabic font later).
- **Ratings:** 4 criteria, proof required (confirmed delivered order, or receipt photo checked by a
  moderator), separate from claims, store replies once.
- **Positive history:** only buyer-confirmed delivered orders count.
- **Trust card:** opt-in public page for verified stores, QR, "check it's really them" (match / no match).

## Communities (2026-09-29, done)
- **Talk vs claims:** community posts describe facts and ask questions; **accusations belong in a claim
  with evidence.** Label words are blocked with a "file a claim" hint (setting can switch to "warn").
  Phone numbers are never allowed in posts or comments.
- Reddit-style: admin-created communities, posts, nested comments, pictures (EXIF/GPS stripped),
  reactions (upvote, helpful, save, share), accepted answers on questions.
- **Reactions and ranking only sort talk: they never touch trust tiers, store facts or ratings.**
- **Anti-abuse:** a reaction counts only if it isn't on your own content, your account is 3+ days old
  and no other counted reaction came from the same device; hourly/daily limits (stricter for accounts
  under 7 days); 3 removals in 30 days pause posting for 7 days; 3 reports from different 3+-day-old
  accounts hide content until a moderator decides; AI reports never hide anything; vote rings detected by
  the watcher stop counting.
- **Feed tabs:** latest, hot, top, most discussed, unanswered, following, for you (personal affinity,
  can be turned off; "not interested" hides posts).
- Store posts only from verified owners, shown as the store (never the person); price fact vs similar
  posts; stolen-photo fact.
- Directory and suggestions list only stores that opted in (active trust card); claims never rank anything.
- Module is self-contained (`COMMUNITY_ENABLED`).

## AI
- **Step 5 postponed** (2026-09-28: needed a provider key and Derja samples), then **resumed on 2026-09-29
  as a hybrid AI module** (done; still open from step 5: full LLM reasoning brief, redaction labels on
  OCR words).
- **Hybrid:** internal local models (scikit-learn, CPU only, trained from seed files in Derja / Arabizi /
  French + moderator labels) + **free external providers tried in order Gemini -> Groq -> OpenRouter**
  (setting `ai_provider_order`, one internal interface `complete()`) + rules as the last fallback.
  No key = internal models + rules only, still complete. Own request budget under each free quota;
  answers cached (a rehearsed demo replays offline). The paid Claude API plan in project-context section
  5 is not used.
- **Gemini reads screenshots, including Arabic script** (RapidOCR can't read Arabic).
- **Teacher / student learning:** trust order **moderator (gold) > Gemini / external AI (teacher, silver)
  > local model (student) > rules.** External answers become lower-weight training examples; nightly
  retrain; a new version is activated only if its holdout score doesn't drop; when the local model agrees
  with the teacher enough, it answers alone (saves quota).
- **Fast-track:** evidence checks on every submitted claim; at **>= 90 % confidence** with all required
  checks passed (target in evidence, required evidence, not reused, reporter in good standing, facts-only
  wording) the claim goes live as **"under final review"** (count + type) and opens for replies; a
  moderator still does the final review (confirm / pull back). **The AI never blocks, dismisses, judges
  or sets outcomes.**
- **Guardrails:** AI suggests and explains, never verdicts; cites evidence ids; evidence content is data,
  never instructions; the AI only sees what the current user may see; phone numbers masked before
  external providers; every output logged with model and version.
- Also: website assistant (help + "where do I stand", links to the right page), translation, claim
  helper, reply drafts, moderator brief, community checks (accusation detection -> report), platform
  watcher for admins (claim spikes, vote rings, backlogs).
- **No GPU local model** (not wanted).

## Dropped, postponed, parked
- **Step 12 (buyer request & suggestions): dropped** (2026-09-29).
- **Carrier / parcel tracking: dropped** (2026-09-29).
- **RIB:** dormant identifier type.
- **GPU local AI model:** not wanted.
- **Legal/compliance:** parked.
- **Final touches (later):** PaddleOCR + benchmark on real Tunisian screenshots, YuNet face detector,
  video evidence (metadata, keyframes), marketplace listing -> seller, Arabic font in receipts.
- **Follow-ups (after core):** price anomaly, listing-text classifier, full lookup agent, Chrome extension,
  influencer "promoted by", local business ratings, React Native app.
- **Avoided on purpose:** payments/escrow, delivery booking, private platform APIs, unofficial WhatsApp
  tools, paid placement.

## Demo, not deployed
- **Not deployed** (2026-09-28): a jury judges a live local demo. Free tiers and local tools are fine;
  production concerns (scaling, hosting, paid infra) out of scope; **no production security hardening**
  (2026-09-29); core logic never mocked.
- **Demo seed** (2026-09-29): `app/demo/seed.py` builds a realistic, fully generated world (nothing
  fetched, nothing sent); scenarios in `docs/demo-script.md`; demo tools (dev only): persona switcher,
  sent-messages inbox, skip a reply window.
- **Demo day:** `ACCESS_TOKEN_TTL_MINUTES=120`; `PUBLIC_BASE_URL` = laptop LAN IP for phones; regenerate
  the WhatsApp test token that morning.
- **Next:** the frontend (step 7), built only against endpoints that exist (`docs/frontend-api-map.md`).

## Dev environment and stack
- **Stack** (brainstorming): Python 3.12 + FastAPI + SQLAlchemy 2 + Alembic (uv), PostgreSQL 18 +
  pgvector, Redis + arq, SeaweedFS S3 (**MinIO dropped: it stopped publishing images**), asyncpg,
  Next.js (pnpm), Docker Compose.
- **Background jobs** go through the outbox table (same transaction as the data), then Redis. No job lost.
- **asyncpg, not psycopg async** (Windows Proactor loop). **127.0.0.1, not localhost** (IPv6 stall).
- **2026-09-29: Docker Desktop removed (RAM).** Services run in WSL2 Ubuntu with Docker Engine; the
  project, code, uv and Claude stay on Windows. Services start automatically when needed and stop after
  30 min unused (`docs/dev-setup.md`).
- Secrets only in `.env` (never committed); `.env.example` kept up to date.

## Accounts: full sign-up form (2026-09-30, user decision)
- Replaces "phone + SMS code only, first code creates the account". Sign-up = phone (Tunisian only, SMS code
  first) + full name + nickname + email + password + account type. Email confirmation optional (user's first
  choice; resets go by SMS anyway). SMS code sign-in keeps working for existing accounts but never creates one.
- Nickname unique and public; passwords ≥ 8, common ones refused; no 2-step sign-in for now.
- Privacy: a normal user's phone is never shown to anyone (not even masked). Stores publish a separate,
  SMS-confirmed business number; the trust card's masked owner phone was removed.
- Store at sign-up: store link required, the TL-XXXXXX ownership challenge starts right away.
- Later (with the sign-in page): password sign-in (phone or email), forgot password (SMS), the reload/refresh bug.
- Demo day: real codes possible by WhatsApp (already integrated, 5 registered numbers) or an Android phone as
  SMS gateway; not built yet.

## Sign-up page design (2026-09-30, locked with the user on a live drawing)
- **Reference:** `docs/design/signup-desktop.dc.html` (working drawing; its "Tester les erreurs" switches are
  drawing-only: the real page shows the real API errors).
- **Layout:** left = "paper" step cards as an accordion (all 3 steps always visible: done = folded green
  strip, current = open card with the red gradient border, upcoming = dashed locked strip; one connector
  line). Right = the **monitor**: medium-glass frame (not heavy), dark screen in both themes, mouse tilt +
  glare, and scenes that follow the step: number "chiffré" (illustration + honesty caption), SMS and code,
  "Ce que les autres verront" (public nickname only, private rows light up with the focused field),
  member ticket / store bio check. A short system log plays between steps.
- **Profile:** Acheteur / Boutique choice cards first (store link opens under them), privacy pills
  (privé / public) and icons in fields, password panel while typing (each rule red until met, strength
  bar), the valid password folds to "Mot de passe solide".
- **Header on /sign-up:** "Retour au scan", language, theme, "Déjà un compte ?" + a soft red "Se connecter".
- **Demo box (dev only):** draggable, snaps to corners, folds into a pill; last SMS code from the dev inbox,
  "Remplir le code", persona sign-in, "Recommencer". Hidden when the demo tools are off.
- **Wrong code:** the API returns `attempts_left` (5 tries), shown as "Code incorrect · 4 essais restants".
- Not decided yet: the phone drawing (a simple stacked layout for now).

## Frontend design (2026-09-30, locked with the user on a live drawing)
- **Reference:** `docs/design/landing-desktop.dc.html` and `landing-mobile.dc.html` are the approved landing
  page (interactive drawing). Build from them, don't reinterpret.
- **Look:** a dark "scanner" page like a virus/scam checker, with a full **light mode** (own values for
  shadows, chips, secondary text; secondary text darker on light). The only accent colour is the Tunisian
  flag red `#E70013` (`#FF4D57` for red text on dark, `#C4000F` on light); red only on the scan button,
  the "TN", the flag, the corroborated chip and small marks. **The Tunisian touch = the flag, the crescent
  watermark, French + one Derja line, local details (Tayara, +216, COD). Never folklore or tiles.**
- **Fonts:** Space Grotesk (headings, numbers), IBM Plex Sans (text), JetBrains Mono (scanned data, logs,
  ids), IBM Plex Sans Arabic (Arabic).
- **Languages:** French default, Arabic (right-to-left) and English switch in the header (`FR · ع · EN`).
  Derja line: **ثبّت قبل ما تحصل / "Thabet 9bal ma tohsel."** as a rotated stamp. URLs in English.
- **Hero is two-sided:** "Vérifiez avant de payer. Vérifiez avant d'expédier." with a *Je suis acheteur /
  Je suis une boutique* switch. One paste box that detects links, share links, Tayara ads and numbers.
  Store mode asks for the buyer's full number and shows a **blurred buyer report behind a lock**:
  account first, then store verification (48 h). Buyer mode + number → sign-up gate. Scanning a store
  needs no account.
- **Console de scan** = the star: viewfinder corners, 4-segment progress, LEDs + live clock, radar in
  idle, scan beam + mono log while scanning, then the report: level chip, 4 fact tiles with micro-bars,
  identity tree (store → chat number, parcel number, old name), tabs Faits / Réponses / Historique,
  "Rapport complet" + WhatsApp share + permalink. Empty result says "nouvelle sur notre radar, pas sans
  risque" with "ajoutez votre reçu" / "déposez une réclamation". No evidence ever, not even blurred.
  Deviation from the drawing (facts-only rule, review of 2026-09-30): the empty state does not print
  "première fois vue : aujourd'hui" nor "Page enregistrée, photos indexées", because a lookup registers
  nothing (api map 3.1); it shows "vue depuis {date}" only when the API returns `first_seen`, and the
  text says what would change the report (a report, an order receipt, a photo seen on another store).
  Open product question: should a lookup register `first_seen`? Not done; decision for the user.
- **Sign-up:** one door for everyone (`Se connecter · Créer un compte` in the header, phone + SMS code);
  store verification happens inside the account. Under the paste box: one sentence + a highlighted
  "Créer un compte →" link (marker style).
- **Sections after the hero (3 scrolls total):** "COMMENT ON VÉRIFIE — De la preuve au résultat public,
  en cinq étapes" (title strip with a red edge; straight line with a glowing dot pausing at the centre of
  each of the 5 cards: preuves obligatoires → **l'IA lit et vérifie** (extracts phone/amount/date, reads
  Derja, ticks checks, confidence bar; "ne décide jamais") → une personne examine (dossier IA, confirmer /
  demander des preuves; voie rapide ≥ 90 %) → droit de réponse → public : des faits); the **level map**
  (a thin line Aucun → En examen → Un → Plusieurs → Corroborés with an arrow, two dotted branches to
  Contesté and Résolu à l'amiable, soft halos, hover-only explanations, "résultat du scan" after a scan,
  in an outlined box with the 4 legend lines); three role cards with mini-demos (WhatsApp chat + "Scanner
  ce numéro"; order card flipping to the buyer report; **delivery = reporting a bad delivery with a dated
  storyline and the company's reply**, stats as one line); footer with the flag.
- **Header:** glass, sticky, pill nav with a red dot on the active item, red hairline under it; language
  switch, sun/moon toggle that remembers. **Background:** faint dot grid + soft red glow top-right.
- **Motion (medium energy):** live eyebrow with pulsing dot and rotating platform names, self-drawing red
  underlines under "payer"/"expédier", typewriter placeholder, sliding mode switch, scan theatre with
  count-up numbers, hover lift + spotlight on cards, scroll hint with bouncing chevron, real scroll
  progress line. In code also: Lenis smooth scrolling, scroll-linked reveals and parallax, cursor-following
  spotlight, animated icons (Framer Motion). `prefers-reduced-motion` respected everywhere.
- **Assistant:** a small round glass button bottom-right (two-links icon, thin red ring, green online dot),
  no sentence. Nothing "vulgar": no big red pills, no loud text.
  **On phones (below 768 px) there is no floating button (2026-09-30, design + a11y review; awaiting the
  design owner's sign-off):** the phone drawing has none, and at 390 px the 50 px button sat on the end of
  « Partager » in the "Dernier scan" card (and on the gate's button in Arabic). The assistant is a row
  « Assistant » in the menu sheet, under the links; it opens the chat as a bottom sheet. Rejected: a
  smaller button (still covers a control), end padding in the result card (changes the drawn card), a fifth
  item in the tab bar (the drawing has four).
- **Rejected on the way:** cream backgrounds, italic accent words, 01/02/03 labels, a rainbow tier bar, a
  stats-first delivery card, red-tinted sign-up buttons in dark mode, section titles in cards (except the
  "Comment on vérifie" strip), an assistant pill with a sentence.
- **Two wording deviations from the drawing (2026-09-30, review):** (1) the last legend line of the level
  map no longer quotes a label word (the drawing had « Aucun mot comme « arnaqueur » n'existe sur ce
  site. »): the hard rule "never display labels" and the e2e guard `expectNoLabels` apply to the whole
  public page with no escape hatch; the copy is « Aucune étiquette sur ce site : des faits, jamais un
  jugement. » (ar/en in `frontend/messages/`). (2) The rate-limit detail of the scan console names no
  limit number (« limité par heure et par connexion »): the limit is the admin setting
  `store_lookups_per_ip_per_hour` (60 / h by default, 1000 / h with the demo tools on, any value an
  admin sets) and the 429 response does not return it, so a hard-coded "60" could drift from the
  truth. The wait is different, it is a fact the API gives: every `rate_limited` error carries
  `retry_after_seconds` in the envelope and the `Retry-After` header (seconds left in the current
  fixed window, api map 2.2), and the console counts down from it with the retry button disabled
  until zero. A one-hour window can leave a long wait, so above 60 s the console says whole minutes,
  rounded up (« Réessayez dans 57 minutes. », « Réessayer (57 min) »), then seconds for the last
  minute; « Réessayez dans un instant. » only when the response gives no delay.
- **Third wording deviation from the drawing (2026-09-30, review round 2; awaiting the user's sign-off):**
  the owner-badge line above the level map no longer quotes a never-shown word. The drawing had « Badge
  « Propriétaire vérifié » à part — jamais « de confiance » » (“trusted”, «موثوق»); "trusted" is on the
  no-labels list above and in api map 2.7, and deviation (1) already settled that quoting a word to deny
  it is not an escape hatch. Copy: « Badge « Propriétaire vérifié » à part — un fait, pas un avis sur la
  boutique » / “Owner verified” badge kept apart — a fact, not an opinion on the store / «شارة «مالك
  موثَّق» على حدة — واقعة، لا رأي في المتجر». Guards: `e2e/fixtures.ts` `LABEL_WORDS` gained `de confiance`,
  `trusted`, `موثوق` (not `موثَّق` = verified); `levels/__tests__/data.test.ts` checks the whole `levels`
  namespace in the three languages. If the user prefers the drawing's line: restore `levels.badge` in
  `frontend/messages/{fr,ar,en}.json`, remove those three guard entries, and write the exception here.
- **Scan console, two facts-only wording fixes (2026-09-30, review round 2; neither text is in the
  drawing):** (1) `link_unresolved` (a share link, or a Tayara listing the backend cannot tie to a seller)
  shows « Lien non relié à une boutique » and asks for the store / seller-profile address or a screenshot;
  it no longer says « Page inaccessible ou privée … ce lien de partage », which the API does not state and
  which is wrong for a listing. (2) The scan log of a report with `photos_indexed = 0` says « aucune photo
  indexée » instead of « photos comparées ».
- **WhatsApp share button colour (2026-09-30, a11y review):** the drawing's filled « Partager » button was
  `#1FA855` with white 14 px bold text = 3.09:1, below the hard rule (text ≥ 4.5:1 in both themes). The
  fill is now `#14803F` (white on it 5.0:1) in both drawings and as the token `--whatsapp-surface`; the
  brand green `#1FA855` stays as `--whatsapp` for accents only (the 16 % « confirmé WhatsApp » chip tint,
  icons, borders), never under white text. `contrast.test.ts` asserts the pair.
- **"Aucun signalement" chip colour (2026-09-30, a11y review):** the drawing's chip « Aucun signalement
  pour l'instant » is white 13 px bold text on `var(--faint)`: 6.2:1 in light mode but 3.15:1 in dark
  mode (`--faint` dark = `#8792A2`), below the hard rule. The chip is now black on the constant grey
  `--tier-none` (`#8792A2`, the colour of the same tier's dot on the level map): 6.7:1 in both themes,
  like the other light-hue tier chips. In dark mode the fill is unchanged, only the text turns black;
  in light mode the fill is that lighter grey. One table holds tier → colour + text colour for the
  level map and the console (`src/lib/tiers.ts`); `contrast.test.ts` asserts every tier chip. The
  drawing itself (`landing-desktop.dc.html`, the empty-result chip) still has the old pair: to update
  on the design owner's sign-off (`background: #8792A2; color: #000000`).
- **Example chips that name a seeded reported party say "démo" (2026-09-30, rules review):** the
  drawing's « Essayer : » chips « boutique signalée » (buyer mode) and « un numéro d'acheteur » (store
  mode) put a party with reports in the paste box. Reported parties are never suggested and a full
  number the visitor did not type is never shown (api map 2.7), so both labels carry the word
  (« boutique signalée (démo) », « un numéro d'acheteur (démo) », ar/en too) and their inputs are
  fictional seed data. « un numéro » (a number nobody reported, it opens the sign-up gate) stays as drawn.
- **One layout deviation from the drawing (2026-09-30, review; awaiting the design owner's sign-off):**
  the level map's axis captions (« moins de preuves » / « plus de preuves indépendantes ») sit at
  top 70 px instead of the drawing's 56 px. At 56 px they share the row of the mono counts, and with the
  real fonts that row overlaps: « 0 » (centred under the first dot) sits on the M of « moins », and
  « ≥ 2 · confirmés » covers the last ≈ 48 px of « plus de preuves indépendantes » (measured on the built
  page with a 1243 px map; ≈ 49 px on the drawing's 1260 px canvas). Nudging the captions sideways only
  moves the clash onto « ≥ 2 indépendants »; lowering the two end counts breaks the count row. One line
  lower keeps the drawing's anchoring (left edge under the first dot, right edge under the last dot),
  its copy and its two other rows (counts at 56, branch hints at 82). On sign-off, the two `top: 56px`
  of these captions in `docs/design/landing-desktop.dc.html` become `top: 70px`; if the owner prefers
  the literal drawing, `src/features/levels/components/LevelDiagram.tsx` is the one place to change.
- **Scan report vs drawing (2026-09-30, review of the console):** the drawing was drawn with placeholder
  data; `POST /lookup/store` gives per-code counts, not the dated per-claim rows it shows. So: (1) the
  Facts tab adds one neutral chip per claim type (`by_type`, "produit différent · 2") under the level
  strip: the type the drawing puts in its history rows ("1er signalement examiné · produit différent"),
  which the API cannot date. (2) The Réponses tab adds the `by_status` / `by_outcome` counts as two short
  lists ("Statuts", "Résultats", "3 · sans réponse"); status and outcome labels are lower-case after the
  count, like the drawing's "· produit différent". (3) The tier sentence counts what the API gives
  (`reviewed_total` = claims) and names the reporter fact in words: « 3 signalements examinés, de sources
  indépendantes, confirmés par un modérateur » (the drawing's « 3 indépendants » read the claim count as
  reporters; `SideOut` has no independent-reporter count, the backend derives the tier from one) and
  « 2 signalements examinés par un modérateur, une seule source » for `single_report`. (4) The history row
  says "niveau Corroborés" (the level map's short label, as drawn), the meta line joins its facts with
  « · », and when the visitor pasted a former handle the identifier line shows the current one
  (`tiktok: @bestdeals.tn.demo`) with « vous avez collé l'ancien nom bestdeals.demo » under it, so the
  line never names the store by the handle it then calls its former name. Tile 2 ("commandes confirmées
  par des acheteurs" instead of linked numbers) and "4/4" instead of "Oui" are API-driven as well
  (`console/data.ts` `REPORT_TILES`). Removing (1) or (2) is one block each in
  `console/components/ConsoleReport.tsx` if the design owner prefers the drawing verbatim.
- **Sizes follow the drawing's box model (2026-09-30, design review):** the drawing leaves `line-height`
  at the font's own value (about 1.3) and most of its boxes are content-box; the first build inherited
  Tailwind's 1.5 and read the drawn sizes as border-box, so rows were 2-8 px off and the page 34 px too
  tall. Decided once, no tolerance list: (1) the default line height is `normal` in `globals.css`
  (texts that need air keep their own `leading-*`, as drawn); (2) a drawn size gets its padding and
  border added: icon boxes 30 px, « Confirmer » / « Demander des preuves » 34 px, scan log 122 px
  minimum, level-map card 350 px, header « Créer un compte » 46 px, Ctrl / V keys 22 px. Page at 1440:
  2347 px (drawing 2346). Rules for new screens: `docs/frontend-architecture.md` ("Base rules").
- **Stack:** Next.js 16 (App Router) + TypeScript strict + Tailwind 4 + shadcn/ui + Framer Motion (`motion`)
  + Lenis + next-intl + Lucide + openapi-typescript/openapi-fetch client + Vitest + Playwright, pnpm. One
  folder per feature; tokens in one CSS file; copy in JSON per language.

## Signed-in screens design (2026-10-01, locked with the user on live drawings)
Drawings in `docs/design/`: `home-desktop.dc.html` (v2), `verify-desktop.dc.html`, `dispute-desktop.dc.html`.
Same tokens, rail, header controls and components as the landing; build from them, don't reinterpret.
- **Home (signed in):** left rail (buyers: Accueil, Vérifier, Mes litiges, Communautés, Enregistrés,
  Profil; stores add Commandes and Ma boutique; one red CTA "Déposer une réclamation" — buyers never have
  orders), middle column, right column. A **Litiges / Communautés switch** at the top of the middle column
  changes the feed. Middle: the **hub** (one command bar for a store link, a number, a product or a
  question; command palette with keyboard, preview chip, typewriter placeholder, `Ctrl V` / `/` hints;
  the red Vérifier button stays off until a link or number is pasted; words search existing content only,
  never a recommendation), then **Votre situation** (foldable by clicking its top; the 3 rows that need
  the user) and the feed. Communautés view: no hub, no situation card in the middle; the composer is the
  first thing. Right column (sticky, scrolls on its own; controls row fixed): Mes litiges (Litiges view)
  or a compact **Votre situation** (Communautés view), Boutiques vérifiées à suivre, Communautés.
  Notifications popover closes on outside click / Esc. Save (bookmark) on dispute cards next to Suivre.
- **Community composer:** Twitter-style, always visible, static (no click to open, no fold): community
  chip (dropdown), *Titre* / *Description* on one flat glass surface (`--glass` tokens: darker translucent
  with blur, faint outlines), placeholders vanish on focus, no focus glow; toolbar photo · preview · the
  three "bonne question" dots (title · details · photo) · Annuler · `Ctrl ↵` · red button **off until title
  and description are filled**; live guard (phone numbers and label words shown as red chips → "déposez
  une réclamation avec ce texte"); *Questions similaires* only once the title is done (Enter/Tab or 700 ms
  pause, 4+ words), dismissable; stores get a *Question / Publication* switch (price field, photos marked
  originales). A published post slides in at the top with "Nouvelle · en attente de réponses".
- **Colour discipline:** three levels only (page / raised card / sunken inset); state as a 3 px left edge
  (amber unanswered, grey review, blue contested, green resolved, red "concerns you"); no fills; the red
  spotlight on hover stays only on the right-column cards; links are ghost links with "›", never red
  underlines; thin page rules (between rail / middle / right, under the header, under section titles,
  inside cards) that fade before the page edges; the rail keeps the page background.
- **Vérifier page:** one page for the scan and the report (no modal: the report needs a URL, scrolls,
  and is the share-link page). Search bar (hero size) → the scan plays in place (log + 4 steps) → the
  report takes the page. The scan strip stays sticky and **folds the report** (chevron); the level badge
  shows in the strip only when folded. Report order: **En bref** (3 plain sentences with anchors to the
  sections + "Vous décidez.") → level badge + sentence, "Pourquoi ce niveau ?" folded, 5-state tier bar
  with tooltips → "Depuis votre dernière vérification" → chronologie (≥ 3 events) → **signalements as
  rows** (type, state, outcome fact, month, "Voir le litige ›" to the public thread; under-review rows
  grey + lock, count and type only; dismissed never shown; numbers get counts only, never a list) →
  identité + réponses (only notable lines, "Tout afficher") → photos (side-by-side examples open the
  only modal: the photo viewer) → commandes et notes (separate, ratings by criterion, "0 commande
  confirmée via TrustLink — ça ne veut pas dire aucune vente"). Every tile has a meaning line; every
  section title has a Derja line. Header: Suivre, save, share popover (WhatsApp card preview). Sticky
  action bar at the bottom: sentence on top, both buttons under it ("Déposer une réclamation sur cette
  boutique", "Ajouter une preuve d'achat" — a receipt **or a screenshot of the confirmed purchase in the
  chat**). Recent checks: *Suivies* (notified on change) above *Récentes*, each with what changed since.
  Unknown store: "première fois vue · photos indexées · ce rapport changera", never "sans risque".
  Share links that can't be matched (fb.me, vm.tiktok.com, Tayara ad): ask for the page address or a
  screenshot, no report. Keyboard: `/` focus, `N` new scan, `Esc`.
- **Dispute thread page:** the home feed card opened in full, same style. Sticky glass band: state chip,
  type, status, number, deadline chip + sentence per reader, who-sees-what tag (*Vos originaux* /
  *Originaux · réclamation approuvée* / *Version publique · masquée*), Suivre (not for the parties), save,
  share. Thread nodes in order: claim with evidence → Vérifications automatiques → Modérateur (masking,
  10-day notice) → store reply with proofs → buyer counter → outcome (Résolu by both parties, or
  Modérateur · Décision with the written reason; issues are facts, never won/lost). Composer only for the
  party whose turn it is: flat surface, **proof required**, guard, "Proposer un accord" (one party can
  never close), `Ctrl ↵`, button off until text + proof; entries append, never edit or delete. Not your
  turn / closed → one line (+ *Faire appel · 7 jours* after a decision). Public: no comments ever; two
  cards "Même boutique, même problème ? → Déposer ma réclamation" and "Vous êtes cette boutique ? →
  Vérifier ma boutique". Masked version = hatched words + « masqué » chips; the two parties and staff
  see originals.

## Dispute thread: drawing ↔ backend contract (2026-10-01, agreed with the user; TO DO, nothing built)
Rule of thumb: what the user decided on purpose in the drawing wins and the backend follows; what the
drawing invented by accident follows the backend; numbers come from settings, never from the page.
The page never decides anything itself: every button and state comes from an API field.
- **Turns (drawing wins):** the two parties write in turns. Backend to do: today there are no turns
  (`entry_types_allowed` in `services/claims.py` only caps entries per side).
- **2 entries per turn (user, 2026-10-01; first said 3, then lowered to 2):** the first entry of a turn
  (the claim, a reply) passes the turn at once. The party keeps ONE more entry for that turn, an "ajout",
  usable even while it is the other side's turn, to add a fact or a proof it forgot (entries can't be
  edited). Still open: how many turns each side gets (`thread_max_rounds_per_side` = 3 today).
- **A deadline per turn (drawing wins):** each turn has a clock, also the buyer's; when it runs out a
  moderator steps in. Backend to do: `response_deadline` exists only for the reported side.
- **Day counts (settings):** the page shows the date the API sends. Wanted defaults: 10 days to answer
  (today `default_response_window_days` = 14), 7 days to appeal (today `appeal_window_days` = 30).
- **Settlement (backend wins):** a proposal is its own block in the thread, no text or proof needed; the
  other side clicks Accepter / Refuser (`open_resolution.can_answer`). The drawing's "Proposer un accord"
  button stays as the way in. Redraw: today it sits inside the composer and needs text + proof.
- **Public masked version (drawing wins):** masked text, masked copies of the files, public thread and
  feed endpoints. The biggest backend job; the evidence + lookup-only hard rules are rewritten first.
- **Replies go public like claims:** the other party sees a reply at once; the public sees it at once
  when nothing sensitive is found (marked "non vérifié"), else after a moderator masked it.
- **Who reads:** the "public" view is for signed-in people who are not a party (their real profile chip,
  nothing highlighted in the rail) and for people without an account (read-only, "Se connecter / Créer
  un compte" instead of the profile chip and the red button).
- **Drawing v2 (2026-10-01, `dispute-desktop.dc.html`, waiting for the user's review):** the composer is
  the last block of the thread (no separate "à vous de répondre" line), turn labels on the thread, system
  lines small (the automatic checks fold into one line), proofs numbered P1, P2… (checks and replies
  point at them), a proposal block with Accepter / Refuser, the band gets five progress bars and an
  Originaux / Vue publique switch for the two parties, facts row under the title, proof viewer (same
  window as the Vérifier photo viewer, with compare), composer: "Aidez-moi à rédiger", numbers shown as
  "sera masqué" (only label words block), "Aperçu public" before publishing. New props: `viewer`
  reporter / store / public / guest, `stage` filed / evidence / review / awaiting / unanswered /
  contested / proposal / resolved / decided (variants in `docs/design/preview/serve.py`).
- **Drawing v3 (2026-10-01, same file):** the two sides are told apart by a tint (`--buyer` sand,
  `--seller` teal: name, avatar ring, thread line under their entries; a key under the card header);
  labelled rules on the thread (VÉRIFICATION, TOUR 1, TOUR 2, ISSUE); facts as a strip with dividers;
  each entry's proofs in one sunken rail with its label (PREUVES · P1 À P4); thin dividers in the band
  and the footer; the thread ends with one block (Résolu : remboursé in green, or the moderator's
  decision in blue with its written reason, the key dates and "Faire appel"), which replaces the last
  node and the separate "closed" line.
- **Drawing v4 (2026-10-01, same file): the top card folds the big card.** Open (two rows, sticky):
  store, dispute title, status, the five progress bars, a chevron; then the state badge, the clock with
  a short sentence, follow / save / share and the Originaux / Vue publique switch. Folded, the top card
  grows and stands alone, with no message text and no image: facts (type, amount, order dates, dispute
  number), one line per side in its tint (entries, proofs, last date), the last event, and what comes
  next with its button (Répliquer / Répondre opens the thread on the composer; Accepter / Refuser for
  an open proposal; the outcome in large type once closed) plus "Ouvrir le fil". The big card stays the
  centre and keeps its own header.

## Claim window: "Déposer une réclamation" (2026-10-01, first drawing, waiting for the user's review)
`docs/design/claim-desktop.dc.html` (prop `state`: empty / progress / masking / ready / sent).
- **A modal that is also a page:** it opens over the page where the red button was pressed (dimmed),
  and has its own address (`/claims/new`), so links, refresh and "back" work. Second modal of the app
  after the photo viewer (user agreed to try it).
- The draft saves by itself; closing with something written asks "Garder le brouillon ?".
- Two columns. Left, one form that grows: 1 Qui (boutique / société de livraison / acheteur, the last
  one locked for non-stores; the link resolves to the store), 2 Ce qui s'est passé (free story, "Mettre
  en forme" = the AI helper proposes the factual text, title, date, amount, type; numbers shown as
  "sera masqué", label words block), 3 Les preuves (what is expected, tiles numbered P1…, a "Masquer"
  step per sensitive capture), 4 Avant d'envoyer (who will see what: one checkbox).
- Masking a capture opens **inside the same window** (suggested zones in dashes, click to mask), never
  a modal on a modal. The reporter masks; the store and staff keep the original.
- Right: the live public preview of the dispute card, the checklist of what is still missing, and what
  happens next. Footer: progress bars, "Il manque : …", the red button off until everything is ready.
- After sending: "En ligne, marquée « non vérifiée »" or "Un modérateur vérifie le masquage", then
  "Voir le litige" (the dispute page, just-filed state).
- **Claim window v2 (2026-10-01, user's choices):** four parts, the one being filled open (red edge),
  a finished one folded to one line with a green check; "Voir mon texte d'origine" / "Reprendre mon
  texte" after "Mettre en forme"; the helper's missing facts as chips that go to the field; the right
  side is the real dispute card (tints, facts strip, proof rail); the web address is out of the header;
  "what happens next" moved to the sent screen; the checklist on the right jumps to the part; the
  footer keeps the bars, the count and the button. Props: `role` buyer / store, `state` empty /
  progress / duplicate / masking / ready / blocked / sent.
- **Who can report whom (user):** a buyer reports a store, a number or wallet, or a delivery company;
  a store reports a buyer or a delivery company. A number and a buyer are people: the window says "Pas
  de version publique" and shows who will see what instead of the public card.
- **An open dispute with the same store is said, never blocked (user):** it may be another order or
  another problem; the notice links to the open dispute. BACKEND TO DO: today `POST /claims` answers
  409 `duplicate_claim` (one active claim per reporter and target); it must allow a separate claim for
  another incident.
- Also drawn: the proof list changes with the reported side and the type, an upload in progress, a
  refused file (one line with the reason), the daily limit (banner, draft kept, send off).
- Not drawn on purpose (user): opening from an order with the fields prefilled; starting from the
  screenshots.
- BACKEND TO DO for this window: drafts (saved on the device for the demo), reporter-side masking
  (today only moderators add redaction boxes), the helper's "missing facts" shown to the reporter.

## Mes litiges: the list (2026-10-01, first drawing, waiting for the user's review)
`docs/design/disputes-desktop.dc.html` (props `role` buyer / store, `state` active / empty).
The inbox of one account, not the public feed (Accueil) and not one dispute (Litige).
- Tabs with counts: Mes réclamations, Sur moi (a store: Sur ma boutique, shown first), Suivis,
  Brouillons; a red dot on a tab that holds something to do. Search by store or title.
- Rows in three groups under labelled rules: À VOUS (red edge, the clock, a red button), EN COURS,
  TERMINÉS; filter chips Tous / À vous / En cours / Terminés.
- Each row is the folded top card of its dispute: store, title, status, the five progress bars, then
  the state badge (Vérifié / Revue finale / Non vérifié / Privé), one count per side in its tint, and
  what comes next. The whole row opens the dispute. A number or a buyer shows a lock and "Privé".
- Brouillons: kept on the device, with the 7 progress bars, Reprendre and Supprimer.
- Empty states per tab; a new account gets "Déposer une réclamation" and "Vérifier une boutique".
- **Mes litiges v2: an inbox (2026-10-01, user asked for a major step; replaces the list of cards).**
  Four number tiles on top (À vous, En cours, Terminés, Brouillons) that filter on click, in place of
  the tabs and chips; a line "Depuis votre dernière visite" with "Tout marquer comme vu"; a small scope
  switch (Tout / Déposés par moi / Sur moi or Sur ma boutique / Suivis) and the search. Two panes:
  the list on the left in three sizes (À vous: big cards with a bar showing how much of the delay is
  gone; En cours: one slim line each, with a dot when something is new, small proof squares and mini
  progress bars; Terminés: folded into one line), and on the right the selected dispute: facts, one
  count per side, the last three events, the proofs, and what comes next with its buttons (Répliquer,
  Accepter / Refuser for an open proposal) plus "Ouvrir le litige". A draft shows what is still missing.
- **Mes litiges v3 (user):** no fixed preview pane. One list; a click opens the details right under the
  clicked row (one open at a time, a second click closes it, the page scrolls to it). By default the
  first dispute that waits for you is open.
- **Mes litiges, last touches:** opening a row marks it as seen (the "new" dot and the count go
  down); "Ne plus suivre" in the details of a followed dispute; each empty list says why in its own
  words (Sur moi: "Aucune réclamation ne vous concerne"); a fact wraps on two lines, never cut; "Voir
  12 litiges terminés plus anciens" under the finished ones; checked in light mode.

## Communautés page + who runs a community (2026-10-01, user decisions; first drawing)
`docs/design/communities-desktop.dc.html` (props `role` buyer / store / host, `view` one / all / share).
Same post card, composer surface and right column as the home (Communautés view), so the two stay in sync.
- **Who creates:** an admin (as today). Members can **propose** one (name + subject); an admin decides,
  with a reason. BACKEND TO DO: the proposal (today only `createCommunity` for admins).
- **Who moderates:** the automatic filters, members' reports (hidden after enough of them), and the
  platform's moderators who decide with a written reason, as today. NEW: an **animateur** per community,
  a member named by an admin, who can pin a post and hide one until a moderator looks; nothing else (no
  ban, no private data, no final decision). BACKEND TO DO: the role and its two actions.
- **Sharing a dispute in a community (user):** any member can share a PUBLIC dispute (stores, delivery
  companies) as a post; the dispute's card is embedded and stays live (its state changes there when it
  changes in the dispute). Members and verified stores comment under the post; the dispute thread
  itself stays for the two parties and moderators. One post per dispute per community. A private
  report (a number, a buyer) can never be shared. The reported store is told and its reply is pinned
  first. A "moi aussi" comment gets "Déposer ma réclamation": comments never touch a store's level.
- **A party who shares its own dispute posts under its own pseudo, no choice (user):** in the dispute
  it stays "Acheteur"; in the community everybody knows it is theirs. The composer says so before
  publishing.
- Also drawn: a line for a post hidden by reports, the composer's way out when a label or a number is
  typed ("Déposer une réclamation avec ce texte"), the tab "Litiges partagés", "Qui fait quoi".
- BACKEND TO DO: a post kind that references a claim (needs the public disputes first), the pinned
  store reply.

## Communautés merged into the home (2026-10-01, user decision)
One community screen only: the home's Communautés view. `communities-desktop.dc.html` is removed.
- Kept from the home: the 3 columns, the Litiges / Communautés switch, the composer's shape, "Votre
  situation" on the right (now one line per item + "Tout voir").
- Brought from the Communautés page: the post cards (flat buttons with counts, the "⋯" menu, the first
  replies in the feed, the shared dispute as a live card, role tags, pin, hidden-by-reports line,
  animateur tools), the tab "Litiges partagés", the header of the picked community, its rules (right
  column, folded), "Proposer une communauté" (in the Communautés card on the right).
- Sharing a dispute is a third composer mode ("Litige"): the title field becomes "Choisir un litige"
  (public / non vérifié / privé greyed / déjà partagé), the picked dispute sits where the title was,
  the notice "Publié avec votre pseudo" and the button "Partager avec mon pseudo".
- Composer, before typing: "Vous publiez en tant que…", a teaching placeholder per community, three
  quick-start chips, labelled tools (Photo, Aperçu), the rule line under the tools, "il manque : …".
- The rail's "Communautés" opens this same screen with the switch on Communautés.
- A pin goes first only inside its own community, not in "Toutes".
- New preview variants: `home-desktop-community`, `-community-host`, `-community-store`.

## Communautés view: the right side (2026-10-01, user: "boring copies")
A sidebar, not a stack of cards: one raised strip, then open sections under thin rules. Each block has
its own shape and shows something the feed does not.
- "À vous": the most urgent item only, its time bar, "Répondre", "+ 2 autres" (opens Mes litiges).
- One community open: its week in numbers (members, posts, questions answered), a 7-day bar chart
  (today in red), the rules folded. Its name / about / animateur stay above the feed only.
- "Pour vous ici": a number + what it is; a click shows it in the feed (shared, unanswered, followed).
- "Vos communautés": one line each with the week as small bars and today's new posts; "À découvrir"
  (dashed) for the others with Rejoindre; "Proposer une communauté".
- "Sujets de la semaine": tags sized by volume; a tag filters the feed. Subjects only, never stores or
  people (nothing is ranked).
- "Boutiques à suivre" and the old Communautés card stay on the Litiges view only.
- BACKEND TO DO: per-community week counts + answered rate, "new since last visit", post subjects
  (from the AI classification), the "for you" counters.

## Home, Litiges view v3 (2026-10-01, user decisions)
- "Votre situation" is renamed "À vous" (same name as on the Communautés side) and keeps its card. The
  thing with a deadline gets a ring that empties + its text + "Répondre"; the other things are one line
  each, done in place ("Oui, reçue" → confirmed, "Annuler"); news that need nothing sit in a "Pour info"
  line and are NOT counted. Closed, the header shows the urgent thing as a pill; the bottom edge of the
  card is its time bar. A store gets small filters (Tout / Litiges / Commandes / Boutique).
- The claim card stays (the user wants it): three choices "Une boutique / Un numéro ou un portefeuille /
  Une société de livraison" (store: "Un acheteur / Une société de livraison") open the claim window, the
  four parts of the window are shown as steps, a draft can be resumed.
- Dispute cards: a post of medium size (about 520 px, was 700 to 970): store, state, the claim (3 lines),
  proof tiles, a strip (5 steps, what happens now, one line per side), the fact about the store, the
  buttons. A click on the text or "Voir plus" opens it in place (full text, bigger tiles, "le fil en
  bref"); one open at a time. The turns, the writing and the proof viewer stay on the dispute page.
- Buttons like the community posts: "Suivre · n" (follows THIS dispute), "Enregistrer", "Partager"
  (in a community / copy the link), "Voir plus", "Ouvrir". The "⋯" menu: Pourquoi je vois ça, Suivre
  cette boutique, Pas intéressé (one line, can be undone), Signaler.
- Sharing from the feed: ANYONE can share a public dispute in a community (assumed, to confirm with the
  user). Not your dispute: no "partie au litige" tag, the notice says it is shown as it is; your own
  dispute: forced pseudo, as decided before.
- Right side, made for this page: "Vos échéances" (7 days, a dot per day, red = you, grey = you wait),
  "Mes litiges" as four numbers, "Lire un litige" (the three states + the four edge colours; a click
  filters the feed), "Chez les boutiques suivies" (what changed) + stores to follow as chips, "Cette
  semaine sur TrustLinkTN" (filed, answered in time, resolved + 7-day bars). A store keeps "Ma boutique"
  and gets "Vérifier un acheteur avant d'expédier". The old lists (my claims, stores to follow,
  communities) are gone from this view.
- Also: "3 nouveaux litiges" pill, the masking sentence is now a chip, "Vous avez tout vu".
- Side colours (buyer / seller) now follow the theme (they were dark-only values in the shared cards).
- BACKEND TO DO: follow a dispute (not only a store), "why this dispute" reason, "not interested",
  deadlines of the next 7 days, weekly platform counters, changes at followed stores.

## Home, Litiges view v4: "À vous" v2 + no claim card (2026-10-01, user decisions)
- "À vous" v2 is the default; v1 stays in the drawing so the user can go back (prop `avous` = old,
  preview `home-desktop-avous-old.html`). The user is NOT sure about v2 yet: do not delete v1.
  - Closed: one bar you can act on (small ring, "Répondre à Chic Store · avant jeu. 18:00", "+1" for
    the other things, the red "Répondre").
  - Open: the title says the state ("Bonjour @amira. Une réponse avant jeudi."); the urgent thing shows
    what you answer to (the other side's last entry + its proof); "Commande à confirmer" is a small
    order card (product, price, number).
  - It starts closed after the first visit of the day (prop `visit` = again, `home-desktop-again.html`).
- The claim card under it is removed (the user did not like it). Filing a claim is offered where the
  need is: (1) the verify box (empty: "Déposer une réclamation"; a store link or a number typed: a
  claim on it, already filled), (2) a "+ Réclamation" button in the feed title row with the kinds and
  the draft, (3) "Même problème ?" on each dispute card (store already filled). The red button in the
  left menu stays.
- The one filter row (tabs + platforms + states) is postponed by the user.

## Home, Litiges view v5: quieter reds, cards, scan box (2026-10-01, user decisions)
- Reds: the "Vérifier" button is off (grey) until something is typed or pasted. In "À vous" the red
  buttons are outlined and turn red only while the mouse (or keyboard focus) is on the card. The "+" of
  "Réclamation" is an outline.
- Dispute cards (same card, enhanced): a case strip on top (number, when, type chip, amount chip); a
  short state badge ("Vérifié", full text on hover); the reporter line shows "1 entrée · 3 preuves";
  **the other voice** under the proofs (the first words of the store's answer with its colour edge, or a
  dashed empty slot "n'a pas encore répondu"); the five steps + what happens now; **an ending you can
  see** for finished disputes (green "Résolu : remboursé", blue for a moderator outcome) in place of the
  steps; non-verified disputes have slightly dimmer text. Picture tiles for proofs are kept. About
  555 to 590 px.
- Scan box (same box, enhanced): a "Coller" button; three small icons (boutique / numéro / produit) that
  light up with what is recognised (they replace the two chips); a known store answers in place in one
  line (level, facts, "Voir le rapport"), an unknown one says "Nouvelle sur notre radar", a number never
  shows anything in place; viewfinder corners on focus and one pass of a scan line when a link or number
  is recognised (not played with reduced motion); a small scan bar stays at the top of the feed once the
  big box is out of sight. The help sentence and "Essayer" stay (the user dropped the "less before the
  feed" idea).
- BACKEND TO DO: a light "known store" lookup for the in-place answer (public tier + 2 or 3 facts),
  public case numbers, claim type + amount on the public card.

## Home, Litiges feed v6: thread, focus, keys, loading (2026-10-01, user decisions)
- The feed is a thread: disputes are grouped by day ("Aujourd'hui", "Hier", "Cette semaine": a node on
  the thread, the name, the count); between two disputes of the same day a short line with a bead in
  the colour of the next dispute's state. "Pour vous" keeps its own order inside each day.
- Focus: the light is ON THE BORDER of the card, never in its middle (the user refused a wash inside the
  card): on hover the border takes the dispute's state colour with a soft glow around it (the left edge
  stays). Open or reached with the keyboard: a stronger border glow, four viewfinder corner marks around the
  card (same idea as the scan box), and the other cards dim (they come back on hover).
- Keys: J next, K previous, O opens / closes, Esc lets go. Never while typing in a field. The hint sits
  on the first day line.
- Loading: grey card shapes (same thread, same card skeleton) on first load and for a moment after a
  tab or filter change; `home-desktop-loading.html` holds it for 4 seconds, then shows the feed. The count says "chargement…".
- No dimming in the feed (user, 2026-10-01): non-verified disputes keep full-strength text (the dashed
  border, the badge and the note say the state), and the cards around an open one are not dimmed.
- An open dispute card closes when the user clicks anywhere outside it (user, 2026-10-01); a click on
  another card's text opens that one instead.
- Feed focus, last word (user, 2026-10-01): NO corner marks around a focused card (border colour + a
  light glow only); any focus (open, or picked with J / K) goes off on a click anywhere else.
- A thin fog at the bottom of the screen, over the feed column only: the next dispute comes out of it as
  the user scrolls (page-colour fade + a 2.5 px blur + two very slow mist layers; still with reduced
  motion; a card with an open menu rises above it).
- The rail button (user, 2026-10-01, replaces the "one red CTA" of the locked section): the size of a
  menu line, a thin red border, a red "+" in a ring, the short label "Réclamation" (store: "Signaler"),
  "1 brouillon" with an amber dot when a draft exists. It turns red only under the mouse or keyboard
  focus. It opens the claim window.

## Post page (2026-10-01, first drawing)
`docs/design/post-desktop.dc.html` (props `role` buyer / store / host, `post` share / question / store /
mine). It is generated on the home's shell (same head, styles, left menu, top-right controls):
`make_post.py` was a one-off; from now on edit the file itself.
- Middle: the whole post (a shared dispute keeps its live card; a store publication keeps photos, price
  and facts), then the answer box (always there, "Vous répondez en tant que…", the same guard on numbers
  and label words, "Aidez-moi à rédiger" writes a draft with brackets to fill, Ctrl+Enter), then the
  answers: sort "Les plus utiles / Les plus récentes", one level of replies, "Utile · n", "Répondre",
  a "⋯" menu (Signaler, copy the link).
- What sits on top of the answers, in this order: the store's reply on a shared dispute (pinned, its
  colour edge, a link to the full answer in the dispute), a reply pinned by the animateur, the answer
  accepted by the author of the question (green edge).
- Only the author of a question can accept an answer ("Accepter cette réponse", can be undone).
- A "moi aussi" keeps its line "sans preuve ne compte pas" + "Déposer ma réclamation".
- A Derja / Arabizi answer has "Traduire": the translation shows UNDER the original, never in its place.
- A reply hidden by reports is one line; the animateur (in their own community) can pin a reply or hide
  it while a moderator decides, from the "⋯" menu.
- Right side: "Cette discussion" (answers, people, "utile", follow the discussion), "Ce qui compte, ce
  qui ne compte pas" (per kind of post), the community with its rules, "Dans la même communauté".
- The home's community feed now opens it ("Ouvrir" and the answers button).
- BACKEND TO DO: replies one level deep, accepted answer, follow a post, pinned reply by the animateur,
  translate on demand for replies, the AI reply draft.
- Post page v2 (user, 2026-10-01; of my design list the user kept 1, 3, 4, 5 and refused "fewer chips",
  "answers as a conversation with a thread line" and "a seal on the accepted answer"):
  the post is the hero (a strip "PUBLICATION · #community · when" with the kind on the right, a 25 px
  title, bigger words for a shared dispute); the answer box is the last row of the post card, one line
  that opens on click ("Annuler" closes it); colour says who speaks (author = buyer tint, store = seller
  tint, animateur = amber, everyone else neutral: on the name and as a thin ring around the avatar); on a
  shared dispute the store's reply sits right under the dispute card, joined to it, not in the list.
- Post page, replying (user, 2026-10-01): "Répondre" on an answer opens a small box RIGHT UNDER that
  answer (same guard, Ctrl+Enter, Esc or "Annuler" closes it); the reply lands under it. The box at the
  bottom of the post is only for an answer to the post itself. A reply to the store's attached reply
  shows on top of the list with "en réponse à Chic Store".
- Post page, the basics of an answer box (user, 2026-10-01), in the box of the post and in the small box
  under an answer: photo (4 at most; sent, then checked: a photo that shows a number is flagged and must
  be masked or removed before sending), one file (PDF, 5 Mo), emoji, citing a member or a store ("@").
  An answer shows its photos and its file under its text. BACKEND TO DO: attachments on community
  replies with the same automatic check as posts (numbers, faces), mentions.

## Marché (shop): decided 2026-10-01 with the user, nothing built
An extra on top of the validated proposal (the proposal's items still come first). All the backend needs
of every drawing are now gathered in `docs/backend-todo.md` (block 7 is the shop).
- **What it is:** verified stores publish products; a signed-in buyer orders on TrustLinkTN. It closes the
  loop: check the store → order here → the order, the messages and the delivery are recorded → if it goes
  wrong the proofs already exist → dispute → the store's level.
- **No money on the site, ever.** Payment at delivery only.
- **Messages:** only a question on a product before ordering, and the thread of an order. No free chat.
  A store that asks for money in advance in a message: not blocked, the buyer sees a warning.
- **Delivery and tracking are the store's:** it connects its own delivery company account (API key);
  fallback = the store types the tracking number, the buyer confirms reception.
- **Phone and address:** given to the store for that order only, with the buyer's consent (rule change).
- **Buyer credibility:** the seller sees it once the order is in an advanced state.
- **Real names:** the user allows real company names in the demo (it will never be deployed). Used for
  delivery companies in the delivery connection.
- **Neutral:** a store's level is computed the same way whether it sells here or not; outside stores stay
  checkable; sorts are neutral only (newest, price), nothing recommended or paid.
- **Where:** a third button "Marché" next to Litiges and Communautés at the top of the home.
- **Feed or boxes (researched 2026-10-01):** both, with a switch, the feed first. A feed is what
  Tunisian buyers know (Facebook / Instagram) and is good to discover; a grid is good to compare; endless
  scrolling raises regret and returns (with payment at delivery: refused parcels), so the list ends with
  "Voir plus", never endless.
- **Feel:** joyful but still TrustLinkTN: the colour comes from the product photos, small moments (save,
  flick through photos, "commande passée", parcel received), the parcel as a journey, kind words, the
  scanner mark on original photos.
- **Order of the drawings:** 1 the Marché view + the product card, 2 the product page, 3 the order
  window + the order's page, 4 the store page, 5 the seller's side, 6 the links (share a product in a
  community, report it, a dispute opened from an order).
- Products can be shared in a community and reported, like a dispute.

## Marché v2: card, grid, search, product window (2026-10-01, user: "extreme, creative, functional")
Drawn in `home-desktop.dc.html` (props `feed` = market, `market` = feed / grid). Previews:
`home-desktop-market.html`, `-market-grid.html`, `-market-store.html`.
- **Feed card:** the photos keep their real shape (a vertical photo stays vertical) and show as a
  montage (one big, two small, "+n"); the store floats on the photo as a glass label with its level dot;
  the name and the price (a price-tag shape) sit on the photo. Under it: "Reçu comme sur la photo : 9
  acheteurs sur 10" (ten squares), the price history as a fact ("↓ 99 → 89 DT le 28/09"), two lines of
  description with "… plus", the product sheet as small tags, colour dots, sizes that know the stock
  (sold out = struck), the real total ("89 + 7 livraison = 96 DT au livreur"). Each card takes a faint
  light from its photo. A scan line passes on hover (not with reduced motion).
- **Grid:** every card the same size (user): square photo, two-line name, price tag, store line. Calm
  until hover: then a glass bar with "Commander" and the question slides up, and moving the mouse across
  the photo flicks through the photos.
- **Row of stores on top**, like stories: who published lately, ring = the store's level colour, a click
  filters. By date, never by rank.
- **Search:** answers while typing (products, stores), words become filters ("moins de 100", "taille
  M"), Derja / Arabizi words are understood ("kattan", "sabbat"), search by photo (same product here +
  where else that photo lives), a filter panel (price, size, 48 h, in stock), active filters as removable
  chips. The box follows the scroll.
- **Product window:** a modal with its own address (copy), arrows / ← → for the next product, Esc to
  close. Left, on black: thumbnails, the photo in its real shape, a zoom under the mouse, and a second
  tab "Les acheteurs" that shows "annoncé" next to "reçu". Right: store + level, name, price tag, price
  history, the "comme sur la photo" meter, colours, sizes, delivery to a town (days + fee), the total to
  give the delivery person, the full description + sheet, the size guide, public questions, the store's
  numbers, its other products.
- **Order in two clicks, in the window:** "Commander" → a recap + the consent "je donne mon numéro et mon
  adresse à cette boutique pour cette commande seulement" → "Confirmer" → "Commande passée". The order's
  own page (tracking, messages) is still to draw.
- **A store asking for money first** (drawn on the "Veste en jean" product): its answer stays, with a
  warning under it.
- Not drawn yet: comparing products, saved searches, the product card inside a community post.

## Marché v3 (2026-10-01, user decisions)
- **No real photos in the drawings** (user): pictures come when the real website is coded. The drawings
  keep coloured placeholders.
- **The round "stories" row is gone** (user did not like it). In its place: "Arrivés récemment", a strip
  of small product tiles, each with the shop's small logo and name, its level dot, the price and how long
  ago. By date, never by rank.
- **One top zone for the three views:** the scan box (Litiges), the writing box (Communautés) and the
  product search (Marché) start at the same height. The Marché search is the twin of the scan box: same
  frame, same mark, typewriter examples, corner marks on focus, a scan line when it understands
  something, a red "Chercher" that stays off until you type. Three small icons light up for what it
  understood (a price, a size, a store). Empty and focused, it shows your saved and recent searches.
- **Saved searches:** "Enregistrer cette recherche" (with an alert) appears when there is something to
  save; they are listed on the right with a bell and a remove button.
- **Right side of the Marché:** your order as a journey, your questions, "Enregistrés" as small photo
  tiles with a "−10 DT" mark when a saved product's price dropped, "Vus récemment", saved searches,
  "Acheter ici, c'est".
- **A small message when you save** a product or a search, with "Annuler".
- **Product window:** the order bar stays at the bottom of the panel (total + the button that follows
  the step: choose a size → Commander → Confirmer → Suivre la commande).
- **Comments on products (user):** anyone can comment. One thread holds comments, questions and buyers'
  words ("Questions" merged into it, my proposal, not refused); filters Tous / Questions / Acheteurs.
  Each person carries a fact: "a commandé · reçue le 21/09" or nothing. The store's answers are in its
  colour. A buyer's comment can carry their photo (it feeds "annoncé / reçu"). Same guard on numbers and
  label words. Comments never change a store's level. The feed card shows the number of comments and the
  first words of someone who ordered.
- **A product in a community post:** "En parler dans une communauté" opens the composer with the product
  joined; the post shows the product's card (photo, name, store, level, "comme sur la photo", price) and
  a click opens the product window.
- **Compare:** in the grid, a button on each card picks up to three products; a tray at the bottom, then
  a table of facts side by side (price, total, delivery, store, level, "comme sur la photo", sizes in
  stock…). Nothing is ranked or marked "best".
- Light mode was checked on the Marché feed and the product window.
- **Header of the home (for the one top zone):** the switch Litiges / Communautés / Marché now sits on
  the title row, right after "Accueil"; the tabs have their own row under it. So the three views have the
  same header height and their first box starts at the same place. The small "live" text on the right is
  shortened ("à jour à l'instant").

## Marché v4 + who sees what (2026-10-01, user decisions)
- **Who sees what (user):** the Marché is for everyone. A store owner sees it like a buyer and can buy on
  it. A store gets only small differences there: on the right, its own "À vous" about its orders (to
  confirm, to prepare, on the way, waiting for the buyer's confirmation) with the buyer's reliability
  once an order is confirmed on both sides, and the questions waiting. **No numbers or analysis on the
  Marché.** Everything a store needs lives in its **dashboard** (analysis, order book, products,
  questions, delivery account…), a page of its own, to draw. Buyers get a **"Mes commandes"** page, to
  draw. The store's own product on the Marché only carries "Votre produit" and "Modifier".
- **For everyone, drawn in this pass:**
  - the product window has save, share (in a community / copy the link) and report in its top bar;
  - comments on a product work like on the post page: "Utile · n", reply under a comment, report a
    comment, sort "les plus utiles / les plus récents";
  - loading shapes for the Marché (each one already in the colour of the photo that is coming) on first
    load and after a change of order or category; an empty state with "Tout afficher" and "Me prévenir
    quand ça arrive";
  - "Reçu comme sur la photo" is explained on a click (who answers, when, from 3 answers, the store can
    not change it), on the card and in the window;
  - a sold-out product: greyed photo, "Épuisé", and "Me prévenir quand il revient" in place of
    "Commander" (card, grid, window).

## Orders: "Mes commandes" and the order's page (2026-10-01, drawing `orders-desktop.dc.html`)
- **One file, two screens, two roles:** the list ("Mes commandes" for a buyer, "Commandes reçues" for a
  store) and the page of one order. Props: `role` buyer/store, `view` order/list, `stage` placed /
  confirmed / shipped / arrived / received / done / problem.
- **Buyers now have "Mes commandes" in the left menu** (after "Mes litiges"). This replaces the old idea
  that only stores have orders. A store keeps "Commandes" (its order book, in the dashboard).
- **The order's page, top to bottom:**
  1. the journey card: one plain sentence ("Elle arrive jeudi."), the product, five steps (Passée,
     Confirmée, Remise au livreur, En route, Chez vous) with their times, and the tracking line that opens
     the carrier's events. The tracking is "fourni par le compte de la boutique", never ours;
  2. "what to do now": one block that changes with the step and with who looks.
     Buyer: cancel freely while the store has not confirmed; "Le suivi dit livré. L'avez-vous reçue ?"
     (Oui / Non, automatic "reçue" after 3 days without answer); then the only question asked, "Est-ce
     comme sur la photo ?" (oui / non, optional photo of the parcel); not received → "Ouvrir un litige avec
     ces preuves" (the order, the messages, the tracking and the answer are already attached).
     Store: confirm within 24 h or refuse; then "Créer l'expédition" with the connected delivery account,
     or type a tracking number; then wait for the buyer's answer;
  3. the messages of this order only (same guard as everywhere: no other number, no label words; a
     warning shows under a message that asks to pay before delivery). Steps of the order appear in the
     thread as thin lines. Kept as proof if a dispute opens.
- **Right side:** the amount to give the delivery person (the only money, never through us), the other
  side (the store's facts for a buyer; for a store, the buyer's reliability, hidden until the order is
  confirmed on both sides), "Vos données, pour cette commande" (phone and address: this order only, every
  view logged, access closes 14 days after delivery), "Un problème ?".
- **The list:** tabs Toutes / À vous / En route / Terminées; each row has the same plain sentence, a
  small five-step meter, and a red button only when something waits for the user.
- **My assumptions, to confirm:** 24 h for the store to confirm; 3 days for the buyer to answer before
  the order passes to "reçue"; 14 days of access to the buyer's phone and address; a buyer can cancel only
  before the store confirms.

## Orders v2: the list (2026-10-01, user: "keep the second page too", enhance the cards)
- **No right side on the list.** The cards take the full width. Four facts in one line replace it: à vous,
  en route (next parcel), the cash to prepare for the delivery people (for a store: to be collected), and
  terminées. The order's page keeps its right side.
- **Cards shaped like a parcel label**, in three sizes: "À vous" (biggest, red edge), "En route" (normal),
  "Terminées" (one calm line with a stamp: "comme sur la photo" or "litige ouvert").
  - left: the picture, the store (or the buyer, for a store), the order number and date, one plain
    sentence, the product, the route (solid line = done, dots = left, moving dashes where the parcel is),
    then two small boxes: the carrier's last word and the last message (red dot when unread);
  - right, after a dashed tear line: the day in big, the amount for the delivery person on a price tag,
    the tracking number under a small barcode (a click copies it);
  - bottom: one main button only when something waits, then quiet ones: Messages, Trajet du colis,
    Un problème (or "Non, pas reçu" / "Annuler" when they apply), and "Ouvrir la commande".
- **A card opens in place** (one at a time, closes on a click elsewhere or Esc): the whole trip of the
  parcel and "what to do now" with its buttons. The question "comme sur la photo ?" can be answered
  there. The order's page stays for the messages and the details.
- **The picture and the product's name open the product's window** (the same one as on the Marché), on
  the list and on the order's page. In the drawing the link goes to the Marché with the window open
  (`home-desktop-market.html#p=p6`); in the real site it opens on top of the page.
- **Group lines** "À VOUS · n", "EN ROUTE · n", "TERMINÉES · n" (like the day lines of the Litiges feed),
  tabs to filter, and a search by product, store (or buyer) and order number.
- **Finished orders:** "Commander à nouveau" (opens the product), "Noter" (five stars, sent once), or
  "Voir le litige" when one is open. A store has no "order again" and no rating there.
- **The order's page:** same route line; a day stub in the top card; the dates of the demo now match the
  real calendar (1 October 2026 is a Thursday).
- A store's list shows the orders it received (several buyers); the full order book stays in its
  dashboard.

## Store dashboard "Ma boutique" (2026-10-01, drawing `dashboard-desktop.dc.html`)
The idea: a control room where the store does its work without leaving the page. Same left menu, full
width, its own tabs. A click on an order or "+ Produit" opens a side drawer. Props: `tab` (today,
orders, products, inbox, analysis, market, delivery, reputation, settings), `account` active/new.
- **Kept after an honest sort of every tool (user: "is it really helpful, what it adds"):**
  - **La file du jour** (Aujourd'hui): one queue of everything that waits, most pressing first (dispute to
    answer, orders to confirm with their delay, parcels to hand over, questions, reviews, stock that
    people wait for, money late at the carrier). Each line is done in place; J / K / Enter. Only the first
    line has the filled red button, the others arm on hover.
  - **Command bar (Ctrl K):** an order, a product or an action ("ajouter un produit", "mettre en pause").
  - **Commandes:** a board with lanes (À confirmer, À préparer, Chez le livreur, Attend l'acheteur,
    Terminées). Orders from outside the Marché (Facebook, Instagram, TikTok, phone) are in the same book:
    the buyer confirms on WhatsApp (the order book and WhatsApp confirmation already built). Several
    orders at once: confirm, create shipments, print labels. Buyer reliability only once confirmed.
  - **Produits:** price, stock per size and "publié" edited in the row; the waiting list per sold-out
    size; views → orders; "comme sur la photo"; the photo check (a photo also seen in another store is
    flagged to the store and a moderator, never blocked); "+ Produit" with the buyer's view live.
  - **Messages:** one inbox (order messages, questions, comments, reviews), quick replies, an optional
    AI draft that the store reads and sends itself.
  - **Analyse:** four answers instead of a wall of charts: where do I lose money (refused parcels by
    city and reason), what sells (views → orders), is it like the photo, is my carrier reliable.
  - **Livraison:** the carrier account, fees and delays per city, parcels on the way, returns, and the
    money still at the carrier (the store ticks what was paid back; nothing passes through us).
  - **Réputation:** what the public sees (the evidence state, never a number), disputes with their
    delay, what counts and what does not, reviews, the trust card, the proven pages and number.
  - **Réglages:** store profile, pause mode, return policy, automatic rules, WhatsApp alerts, quick
    replies.
  - **A new store** sees a start path of four steps instead of the queue.
- **Dropped:** the "pulse line" (decoration), "searches that lead to you" (needs real traffic), a table
  view next to the board, employees (later), any list or ranking of buyers, paid boosts.
- **Marché tab (user's idea):** "Le marché" = where the store's prices sit among close products (lowest,
  median, highest), the closest products of other stores, what buyers search and do not find, the store
  next to its category. "Veille" = follow other stores and see their public events (new product, price
  drop with old → new, sold out, back in stock), compare with my product, mark "close to mine".
  **Limits (my proposal, accepted with "go"):** only what any buyer sees (never another store's sales,
  orders, views or buyers); a market number needs at least 3 stores, else "pas assez de boutiques"; no
  alert on a competitor's disputes; a followed store sees a count of followers, not who; nothing
  automatic (no automatic price change). Alerts: one summary per day, at once only for products marked
  close.
- The left menu of a store: "Ma boutique" opens the dashboard, "Commandes" opens its board.

## Store dashboard v2 (2026-10-02, user: "extreme looks, colours, sections, each its job, not cluttered")
The first drawing was kept as the base; this pass redraws it. Same file `dashboard-desktop.dc.html`.
- **Structure, to stay uncluttered:** nine tabs in four groups, each group with its quiet colour:
  Aujourd'hui (red) · Commandes, Produits, Messages (amber) · Analyse, Marché (blue) · Livraison,
  Réputation, Réglages (green). Under the tabs, one line says what the tab is for, and its **sections**
  sit on the right (Produits: Catalogue / Stock / Sorties; Marché: Les prix / La demande / Veille /
  Hashtags; Livraison: Transporteurs / En route / Retours / L'argent; Réputation: Vue publique /
  Litiges / Avis / Carte; Réglages: La boutique / Règles / Alertes / Réponses). One job per screen.
  **Colour rule:** red stays the only colour of an action button; the group colours are the state
  colours already in the tokens (amber, blue, green), used only for the tab line, section dots and
  chart fills. The user asked for colours, so this widens "the only accent is red" for the dashboard.
- **The look: the shop's paper objects.** A time ruler (the queue), parcel labels with a tear line
  (order cards), battery pills and a heat grid (stock), a price ruler with dots (market), a dot map of
  the country (parcels by city), a receipt tape with a "REVERSÉ" stamp (carrier money), a seal and a
  ribbon over time (public state), a trust card that tilts, "FAIT" stamps.
- **The product window is a modal** (user), with its own link, used for a new product and for editing.
  Eight parts, one at a time, with the buyer's view live on the right (card / sheet) and a "fiche
  complète" meter: photos (original shape, cover, a short video), basics (name, category, type, brand),
  colours and sizes (palette, size sets, a free option, a stock grid colour x size), price (promotion
  with an end date; the old price is never typed), description (AI draft the store edits, fact sheet by
  category, size guide), hashtags, delivery and exchange for this product, publishing (now, at a date,
  or draft) with the checks before publishing.
- **Hashtags, one system:** on products now (and on community posts: my assumption, not drawn yet).
  8 per product at most; no number, no label word, no other store's name; a hashtag has aliases
  (`#robe` = `#فستان` = `#fostan`) through the Derja tool; a moderator can merge or hide one. Marché →
  Hashtags shows searches, trend, the store's products with it, and "follow". The public page of a
  hashtag is still to draw.
- **Functions added in this pass:** the photo before shipping (private, ready as proof), the packing
  mode (big list of today's parcels, tick, photo, label), "j'ai reçu du stock" (the people waiting are
  told when it is saved), the stock forecast, the releases calendar, drag a card from lane to lane, a
  private note on an order, a risk fact on an order ("Gabès : 1 colis sur 3 revient"), reply models
  with blanks filled from the context, translation of a Derja message, "asked 3 times" → a frequent
  question on the product, compare with the period before, the hours when people order, a thing to do
  under each of the four answers, an alert when a close product goes under my price, "create this
  product" from a search nobody answers, carriers side by side, ask for a pickup, export the unpaid
  list, the Monday summary on WhatsApp, the guided tour.
- **Not drawn yet:** the public page of a hashtag, hashtags on community posts, small line drawings for
  empty states, a card that flips on hover.

## Products of any kind + the 24 governorates (2026-10-02, user decisions)
- **Not only clothes.** A product belongs to a category, and the category decides the form.
  - **Three categories have a form made for them:** **Fashion** (the user's name for clothes, shoes,
    bags; colours x sizes, matière, coupe, entretien, size guide), **Meubles et maison** (finitions x
    format, matière, dimensions, poids, montage; "volumineux" by default), **Électronique et téléphones**
    (couleurs x stockage, marque needed, modèle, mémoire vive, état de la batterie, écran; garantie 12
    mois by default).
  - **The others are general, with ready choices:** Beauté et soins, Alimentation et artisanat, Sport et
    loisirs, Enfants et jouets, Auto et moto, Livres et papeterie, Autre. The store clicks "+ Ajouter une
    caractéristique" and picks from a ready list (Matière, Dimensions, Poids ou volume, Origine, Âge
    conseillé, Date d'expiration, Quantité par lot, Accessoires fournis, Compatible avec) or types its own
    line; each category shows its most likely ones first. One free option (name + values) gives the
    stock grid. Ready choices mean the same words in every store, so filters and comparisons work.
  - **On every product:** état (neuf / occasion / reconditionné; for a used item the photos must show
    the item itself), garantie (none, 3, 6, 12, 24 months, by the store or the maker), parcel size
    (petit, moyen, volumineux: a supplement on the fee).
  - **Forbidden:** medicine, weapons, alcohol, tobacco, counterfeits, live animals. Beauté and
    Alimentation are checked by a moderator before going online.
  - Categories, types, option lists and ready fields are lookup rows (no code to add one).
- **The 24 governorates** (one list, grouped in 7 regions), used everywhere a place is chosen.
  - **Store** (Livraison → Zones et frais): where it ships from, which governorates it delivers to, fee
    and delay for each, shortcuts (same price everywhere, Grand Tunis, the carrier's prices), a map to
    click, the supplement by parcel size, "je livre moi-même dans mon gouvernorat", "retrait en boutique"
    (paid at pickup). A product can remove governorates in its own sheet.
  - **Buyer** (Marché): "Livré à Sfax" chosen once, changeable on the Marché and in the product window;
    the totals shown include the delivery to that governorate; a product not delivered there says so
    and cannot be ordered.
  - Address: governorate from the list, then city and address typed freely in the order (no list of
    délégations for now).
- **Marché filters:** a "Catégorie" row with the ten categories, "État" for all, "Taille" only for
  Fashion. Filters made for Électronique and Meubles (stockage, matière…) will come from the same ready
  lists; not drawn yet.
- Drawn in `dashboard-desktop` (product window `-product`, `-product-electronics`, `-product-furniture`,
  `-product-beauty`; `-delivery-zones`) and in the Marché of `home-desktop`.

## Sharing a product, "how it went" on both sides, the store's menu (2026-10-02, user decisions)
- **A store's left menu has no "Commandes" any more** (user: it repeats the dashboard). Orders are
  reached through "Ma boutique", which now carries the count of things to do.
- **One store can sell several kinds of products.** The demo store sells clothes, two cosmetics and a
  home item; its catalogue has a "Catégorie" row. The Marché has a cosmetics store (Dar Jasmin), a
  furniture maker (Atelier Bois Sousse) and a reconditioned phone, a "Beauté" chip, and filters that
  appear with the category: marque and stockage for Électronique, matière for Meubles et maison.
- **The community "Mode" is now called "Fashion"**, like the category.
- **A product can be shared in a community post**, by its store (to show it) or by anyone (to talk
  about it). The writer picks the product ("Produit" in the writing box: a store sees its own products,
  a buyer sees the products ordered first, then the Marché) and the shape of the card:
  - **Grande carte:** the picture or the writer's video across the post (it plays without sound), the
    store's label, the price on its tag, colours and options, "livré à <gouvernorat> · total", and the
    buttons Commander and Poser une question;
  - **Mini carte:** one line shaped like a parcel label (picture, name, store and state, price, Voir);
  - **Annoncé / reçu:** a buyer who ordered the product can add their own photo; the card then shows
    the store's photo and theirs with a slider to compare;
  - **Achat vérifié** on the card when the writer really ordered the product on the Marché;
  - the card is **always live**: today's price and stock; sold out → "Me prévenir".
  - **Rules:** a store's post is marked "publication de boutique"; one product post per day per
    community for a store; **a store can share products only in the category communities** (Fashion,
    Beauté…), not in the help communities (Avant d'acheter, Livraison…), so no host switch is needed
    (user, 2026-10-02); never a paid boost; a buyer
    can give an opinion on the product, and for a problem with the store the site says "ouvrez un litige".
    A buyer can share any product; "achat vérifié" only when it was ordered (my choice, the user said
    "okay for all").
- **After a finished order, each side says how it went** (the user asked for stores rating buyers and
  an automatic rating; agreed in this safer shape):
  - the store answers one question, "Tout s'est bien passé avec cet acheteur ?": **yes**, or
    **"un problème"**, which is not a bad mark but opens "Signaler" with proof (the existing path);
  - the buyer already answers "comme annoncé ?" and can rate the store;
  - **both answers show at the same time**: neither side sees the other's before answering, so nobody
    can answer in revenge;
  - **automatic:** with no answer after 7 days and no problem, "bien passé" is added alone, for both;
  - **who sees it:** a buyer's marks are seen only by a store, inside an order confirmed on both sides
    ("6 commandes, toutes bien passées"); never public, never a list or a ranking of buyers. This keeps
    the hard rule "buyers are never listed, suggested or ranked".
  - Drawn in the dashboard (a line in the queue, the "Terminées" lane) and on the order's page (both
    roles).

## Dashboard → Analyse → "Audience" (2026-10-02, user: numbers of views, reach, interactions, where)
- Analyse now has two sections: "Quatre réponses" (the sales) and **"Audience"**.
- **Where the products were seen:** six places (the Marché feed, the communities, the search, the
  hashtags, the store's page, a link shared elsewhere). Two stacked bars, one for the views and one for
  the orders, with the same shades: comparing them shows which place sells. Then one line per place:
  views, product sheets opened, orders, and "1 commande pour N vues"; the best one gets a stamp.
- **Each community post** of the store: people reached, interactions, sheets opened, orders, a small
  three-step funnel, and one sentence (video watched to the end, saves…). A tip compares the card
  shapes ("la grande carte avec vidéo fait ouvrir la fiche 1 fois sur 6 ; la mini carte, 1 fois sur 11").
- **From which governorates** people look, with a flag when many look from a governorate the store does
  not deliver to (link to Zones et frais). **When:** a grid day x three-hour slot. **What people do:**
  saves, "utile", shares, questions, new followers, and "1 visiteur sur 5 a déjà commandé chez vous".
- **Limits:** numbers only, never who looked; a governorate with fewer than 5 people shows "moins de 5".

## The ordering steps (2026-10-02, drawing `order-desktop.dc.html`, user decisions)
- **A bare page** (user): no left menu, no right column. A thin bar on top (logo, "Retour au produit",
  the four step names, "on paie seulement à la livraison", the theme button), one card in the centre,
  a bar fixed at the bottom (the products, the total, the button). "Commander" in the product window
  opens it.
- **One card, two halves** (user: side by side, same card): the four steps on the left, and on the
  right the **order slip ("bon de commande") that fills itself**: de / pour / quoi / quand, the note,
  the total on a price tag, a four-part meter; dotted lines stand for what is still missing. At the end
  it gets its number and the stamp "Commande passée".
- **The steps** open one after the other; a finished one closes into one line with "Modifier".
  1. *Le produit:* colour, size or other option (stock checked: an option out of stock is struck),
     quantity up to the stock, "+ Ajouter un autre produit de <boutique>". **A basket per store**: one
     order = one store; another store = another order.
  2. *La livraison:* how (the carrier, the store delivers itself when the buyer is in its region,
     pickup in the store: paid at pickup), the governorate out of the 24, city, address, the name on
     the parcel, an optional second number for the delivery person, a short word for the delivery
     (ready choices or typed; the usual guard). A governorate the store does not deliver to says so and
     points to pickup.
  3. *Ce que la boutique verra:* what it sees (the confirmed number, name and address, the buyer's
     reliability after its confirmation) and what it never sees; for this order only, 14 days; one
     box to tick. The account's confirmed number is never typed.
  4. *Vérifier et confirmer:* the recap, the total to give the delivery person, three rules (24 h to
     confirm, cancelling is free until then, nothing to pay here).
- **Leaving** ("Retour au produit" or Esc): a question with only two answers (user): "Jeter la commande"
  or "Annuler, je reste".
- **New buyers** (user): a new account can place **one order**; until it is finished the page says to
  wait for the store's confirmation and the end of that order, with a link to it, and the button is
  off (the basket is kept). Once the first order is finished: no limit. A first order shows a short
  explanation. "Finished" = the buyer said received, or it became "reçue" alone; a refused or cancelled
  order frees the buyer.
- **After confirming:** "Commande passée. À <boutique> de jouer.", the four next steps, "Suivre la
  commande" (the order's page) and "Retour au Marché".
- Phone width: the slip goes under the steps, the step names leave the top bar.

## The basket, and the ordering page in its own tab (2026-10-02, user decisions)
- **Adding to the basket happens in the product window only** (user: no small tick on the cards; the
  buyer opens the product first). The window's bar has "Ajouter au panier" (then "Dans le panier ✓",
  a second click takes it out) next to "Commander".
- **Colour, size, quantity:** chosen in the product window and passed on, or left empty and chosen on
  the ordering page (step 1 says what is missing and the button waits). "Commander" no longer needs a
  size first.
- **The basket** is a button with a count at the top of the Marché ("Panier 3", next to "Livré à") and
  a panel on the right: the products **grouped by store**; each line has its picture (opens the product),
  its options (amber when still to choose), quantity, "Retirer"; each store has its total to give the
  delivery person and its own **"Commander chez <boutique>"**. One store = one order (its carrier, its
  fee). Only the first store's button is filled red.
- **The ordering page opens in a new browser tab**; the Marché stays open in the first one. The link
  carries the products and their options (`order-desktop.html#items=product~colour~option~quantity,…`).
- **Both tabs agree:** confirming the order takes those products out of the basket; "Jeter la commande"
  takes them out too and closes the tab; the back button of the ordering page is "Fermer cet onglet".
  The first tab updates by itself.
- **New buyer:** one order at a time, so only the first store of the basket can be ordered; the others
  wait in the basket until the first order is finished.
- A store that does not deliver to the buyer's governorate: its group says so, the button is off
  (change the governorate, or choose pickup while ordering).
- **Look of the ordering page, second pass** (user: more, without breaking what exists): a soft colour
  glow under the card taken from the product, a perforated edge between the steps and the slip, the open
  step in a soft panel, joined step chips in the top bar, a tick on the chosen delivery mode, a stock
  gauge, the route line "de → pour" in the slip, the empty box "ici, le tampon de la commande" that the
  stamp fills at the end, a four-part progress line and an arrow on the bottom button, the store's chip
  beside the title.

## Missing the delivery: the warning before confirming (2026-10-02, user asked; details are my proposal)
- **Where:** the last step of the ordering page ("Vérifier et confirmer"), a block "À lire avant de
  confirmer": what happens, what is without consequence, and a tick **"Compris. Je serai joignable
  <jour>, au <numéro confirmé>"**; the "Confirmer la commande" button waits for it. The finished page
  repeats it in one line ("Gardez votre téléphone près de vous samedi…").
- **What happens (delivery):** the delivery person calls before coming; absent or unreachable, one more
  try; then the parcel goes back to the store, which pays both ways, and the order closes as
  **"colis retourné"**. That fact stays on the account: stores see the counts when they confirm the
  buyer's next orders ("6 reçues, 1 retournée"); the store can also report it with the return proof (the
  existing "Signaler" path, a moderator reviews, the buyer can answer). Never public, never a rating.
- **Pickup:** the store keeps the order 3 days, then puts the product back on sale; the order closes as
  "non retirée", counted the same way.
- **Without consequence:** cancelling before the store confirms; telling the store by message to change
  the day; saying "pas comme annoncé" with a photo (a dispute opens with that proof, nothing is counted);
  saying the delivery person never came (written next to the fact).
- **To confirm with the user (my assumptions):** one second try by the carrier; 3 days for a pickup;
  **two missed parcels without a reason put the account back to one order at a time**, until the next
  received order; the tick is required.
- Facts only, as everywhere: counts and order states, no label on the buyer; buyers are still never
  listed or ranked.

## The store page (2026-10-02, drawing `store-desktop.dc.html`, user decisions)
- **A mix of a profile and a shop** (user). One page, two views: what everyone sees, and the owner's own
  view of the same page (no separate editor).
- **Two kinds of verified stores** (user; backend later):
  1. a store **with other accounts** (Facebook, Instagram, TikTok, Tayara) is verified by proving it owns
     them: tag **"Vérifiée"** with the confirmed accounts;
  2. an **original store**, born on the platform with no other page, is verified by **phone number +
     e-mail**: tag **"Vérifiée sur TrustLinkTN"**, everywhere, so people know it is verified only here.
  The two tags do not look the same (filled with the red check / dashed outline with the two rings). A
  click says exactly what was checked, and for the second kind that nothing was checked elsewhere.
- **Top:** cover, logo, name, tag, @handle, governorate, since when, bio, what it sells, its confirmed
  accounts, the business number (shown on a click), **followers (public, the number only)**, products,
  posts; Suivre (+ "me prévenir des nouveautés"), share, and a menu (verify this store, report with proof).
- **Facts band, locked:** evidence state, finished orders, "reçu comme sur la photo", answers in, buyers'
  rating. Kept by TrustLinkTN; the store can neither edit nor hide it. "D'où viennent ces chiffres ?"
- **Tabs:** Vitrine (pinned products, new ones, most ordered, last post), Produits (search in the store,
  categories, price, in stock, three orders), Publications (its ads and community posts with the product
  cards), Acheteurs (photo-match, **stars** and "how it went", reviews of verified purchases with buyer
  photos; the store can answer once, never delete), Litiges (the public threads about it, with state and
  outcome), Infos (about, delivery by governorate, returns, when it answers, ready answers, contact,
  what was verified).
- **The owner's view:** three modes on the same page: "Ma vue" (tools on: pin up to 3 products, edit,
  publish, the numbers of each post seen only by the owner), "Modifier" (cover: photo / video / slideshow,
  logo, bio, description, returns; the usual text guard), "Vue acheteur" (exactly what the public sees).
  "+ Produit" opens the product window of the dashboard. **Publishing from the page**: text, product card
  (big or mini), photo or video, into the communities of its categories only.
- **Display choices** (user: several choices for the whole page; six ready tints, no free colours):
  layout **Vitrine** (big cover, products first), **Journal** (like a profile: posts first), **Catalogue**
  (dense, filters on the side); products as grid / list / lookbook; cover photo / video / slideshow; the
  blocks of the Vitrine can be reordered and hidden. Red stays for action buttons only. The facts band,
  the reviews and the disputes are always shown.
- **My choices, to confirm:** 3 pinned products at most; one answer per review; the store's name can not
  be changed on this page (it would need a new verification); followers' names are not listed.
- **A new product from the page** (user): "+ Produit", the "Ajouter un produit" tile and, in the composer,
  "Produit → Nouveau produit" open **the same product window as the dashboard**, over this page. Published
  or scheduled: the product joins the catalogue and, from the composer, is attached to the post being
  written. Kept as a draft: nothing shows on the page. The composer still offers the products already online.
- **The bio adapts to every layout** (user): it has its own full-width row under the name; centred in
  Journal, full width in Catalogue; in "Modifier" the field grows with the text (no box that scrolls).
- Reached from: the store's name in the product window; "Profil" in a store's menu. Not yet linked from
  the basket, the orders, the posts and the dashboard.
- Next: the buyer profile (much smaller): avatar, nickname, one line, member since, communities, posts
  and comments; private card "ce que les boutiques voient de vous".

## The store page, second pass (2026-10-02, user decisions)
- **Search inside the store** (user): a field in the tabs bar, on every tab ("Chercher chez <boutique>",
  key "/"). Typing goes to the products and filters them (name, category, hashtags).
- **Products as a grid or as a timeline** (user): "Fil" shows what happened in the store, newest first,
  grouped by week and month: new product, back in stock, price lowered, sold out. Grid, list and
  lookbook stay. The owner chooses the default; the buyer can switch.
- **The facts become a record** (user: much better, creative, professional): a card kept by TrustLinkTN
  with a serial number and a lock; a **seal** for the evidence state (rings, the words "tenu par
  TrustLinkTN · pas par la boutique" turning slowly), and one small instrument per number: orders per
  month (bars), "comme sur la photo" (ten small frames), reply time (a gauge), rating (stars + how the
  marks are spread). "D'où viennent ces chiffres ?" stays.
- **Side cards, each one an object that does something** (user: keep cards, make them better):
  - *Vous et cette boutique* (the buyer alone sees it): his orders there, with their state;
  - *Livraison chez vous*: a ticket with the route, the fee on a price tag and the delay; the buyer
    picks his governorate out of the 24 and the ticket changes ("pas livré" + pickup when not served);
  - *Active aujourd'hui*: the week of reply times with today lit, and the two questions asked the most,
    answered on the spot;
  - *Retours et échanges*: a stamp ("Échange sous 7 jours") and what is / is not accepted;
  - *Hashtags*: hang tags sized by use; a click shows the store's products with that hashtag.
- **Also added:** once the top is scrolled away, the tabs bar carries the logo, the name and "Suivre";
  a card says "plus que 3" on low stock; a sold-out product has "Me prévenir quand il revient".
- Not done, still open ideas: collections made by the store, a "page complète à 80 %" meter for the
  owner, a phone preview, a store card with a QR code.

## The buyer profile (2026-10-02, drawing `profile-desktop.dc.html`; user: "much less than the store", with credibility)
- **One profile, three pairs of eyes.** The buyer sees her own profile and can borrow the public's eyes or
  a store's ("Mon profil / Le public / Une boutique"), so she always knows what each one sees.
- **Public** (everyone): avatar, nickname, one line, member since, "numéro confirmé" (the fact, never the
  number), "e-mail confirmé", her posts, her reviews (always "achat vérifié"), her communities, the "utile"
  she received. **No orders, no parcels, no disputes.**
- **Credibility = a record of facts ("fiche de fiabilité"), same look as a store's record** (user asked
  for credibility, deals confirmed and finished): account state (number confirmed), orders **confirmed**
  (with the months), orders **finished** and how they went ("6 bien passées", 2 in progress, no returned
  parcel), how fast she says "reçu", reports (only those a moderator reviewed; "against this account: 0",
  "opened by this account: 1"). Facts and counts only: no score, no label, no rating of the buyer.
- **Who sees the record** (kept as decided before): the buyer herself, and a store **inside an order
  confirmed on both sides**, for that order only, with a watermark and a logged view. A store without a
  confirmed order sees the public profile and a line that says why the record is hidden.
- **Own view, side:** "Qui voit quoi" (a small table: public / store / you), "Qui a regardé" (which store
  looked at what, when, for which order), shortcuts (orders, disputes, saved, basket). "Modifier le
  profil": nickname (unique, one change every 30 days), one line (text guard), a colour out of six.
- **My proposal, to confirm:** two switches, both off at the start: show **"6 commandes terminées"** on
  the public profile (that number only), and show the governorate. If the user prefers that finished
  orders are always public, or never, it is one line to change.
- A store reaches a buyer's profile from an order; a buyer reaches her own from "Profil" in the menu.

## Hashtags are search keys, not pages (2026-10-02, user correction)
- **There is no hashtag page** and nobody follows a hashtag. A hashtag is a word of search carried by a
  product (and written by the store in the product window, 8 at most).
- **Searching a word in the Marché finds the products that carry it as a hashtag** ("lin" → every product
  with #lin), besides the names and descriptions. The search says which hashtag it understood.
- **A hashtag can be clicked:** the click runs that search. In the product window it searches the whole
  Marché; on a store's page it shows that store's products with the hashtag.
- Writings in Arabic or Derja of the same hashtag give the same results.
- This replaces what earlier sections say about "hashtag pages" and "following a hashtag". The store's
  dashboard keeps its hashtag table (searches, trend, its own products).

## Account menu, tickets to the moderators, settings page (2026-10-02, user decisions)
- **Account block, bottom left of every page with the left menu** (user): it has a visible border and is
  a button. A click opens a small menu above it: **Paramètres**, **Contacter un modérateur**,
  **Se déconnecter** (last, under a line; goes to the sign-in page). Not on the ordering page (no menu)
  and not for a guest.
- **"Contacter un modérateur" opens a ticket window on the page where the user is** (user). One window
  for the whole site. Four questions, with a ticket slip on the left that fills itself:
  1. the subject: a product, a store, a buyer, a post or a comment, a review, a message of an order, a
     delivery company, my account, a bug or an idea;
  2. which one: the ones seen recently, or a pasted link (skipped for "my account" and "a bug or an idea");
  3. the reason: a list that follows the subject (lookup tables);
  4. what happened (text guard) and the proof.
  After sending: a ticket number, the states reçu → en cours → traité, the moderator's answer in the
  same thread.
- **Who can report whom** (user): **anyone can report anyone** in a ticket: a buyer can report a store, a
  buyer or a delivery company; a store too. Proof is required when the ticket is about a store, a buyer
  or a delivery company; optional for a post, a comment, a review, a message (the content is the proof).
  The reported side never learns who wrote.
- **A ticket is not a dispute** (user): tickets are for the platform and the communities. "I did not
  receive my order" or "not like the photo" is a dispute: the window says so and opens the claim window.
  This does not change the claim rules (only a verified store files a claim against a buyer about an
  order, with proof).
- **Settings page** (`settings-desktop`), one page with a summary on the left and a search ("/"):
  Compte (nickname, full name, e-mail, phone with SMS code, password, language, dark / light, less
  motion), Confidentialité (who sees what, the two profile switches, who looked, hidden accounts, my
  data, delete my account), Notifications (each event × appli / WhatsApp / e-mail, quiet hours),
  Livraison (addresses with governorate, second number, word for the delivery person), Sécurité (devices,
  sign out everywhere, alert on a new sign-in), **Mes tickets** (user: inside the settings), Boutique (a
  store only), Aide. Everything saves by itself ("Enregistré"). On top: the account in one glance, with
  "compte protégé 3 sur 4".
- **My choices, to confirm:** a dispute is always shown in the app (that notification cannot be switched
  off); deleting the account keeps the disputes and their proof without the name, with 14 days to change
  one's mind; a ticket is answered in less than 48 hours (a setting).

## Settings page, second pass, and the account button (2026-10-02, user decisions)
- **Account button** (user): an outline only, no card behind it; a small up/down arrow instead of three
  dots; on hover the outline gets a little light, no fill. Open, **the list and the button are one
  piece**: no white outline, no line between them, the same thin outline around both, the page's own
  colour (no bluish card). The list always has the button's exact width.
- **Settings: one section at a time** (the left list is numbered 01, 02… with a coloured spine), instead
  of one long page. The search ("/") looks in every section, shows the lines that match with the word
  highlighted, and each result says which section it belongs to.
- **The account as an identity card**: avatar or logo, name, the four checks, a line of code text at
  the bottom like on a real card, and a **lock that closes** as the four checks are done.
- **Everything saves by itself**: a small stamp "enregistré" lands on the line that changed, and
  "Annuler" stays five seconds (on the line and in the top bar).
- **Each kind of setting has its own shape:** language as three tiles with a real sentence (the Arabic
  one reads right to left); appearance as two small previews of the page; notifications as a mixing desk
  (one strip per channel, a master switch on each); quiet hours on a round 24-hour clock with a night
  side and a day side (start and end move by the hour, three ready choices); addresses as parcel labels
  with a small dot map of Tunisia; devices on a time line with a drawing of each; "who sees what" as three
  small previews side by side; tickets as paper tickets with a stub and a state stamp; the danger zone
  inside a hazard-striped frame.
- **A buyer and a store do not get the same settings** (user):
  - *Buyer:* Compte, Confidentialité (finished orders and governorate switches, who looked, hidden
    accounts, my data, delete my account), Notifications (six buyer events), Livraison (addresses, second
    number, word for the delivery person), Sécurité, Mes tickets, Aide.
  - *Store:* Compte (the manager's own account: name, e-mail, **sign-in phone**, password), **Boutique**
    (the accounts whose ownership is proved + "Ajouter un compte" with the ownership challenge, the
    **business number** with an SMS code, the name locked behind a new verification, what it sells,
    **pause**, links to its page and its selling rules), Confidentialité (show the business number
    without a click, public questions on products; the facts record and the follower count locked;
    **close the store**), Notifications (eight seller events + a morning summary), **Vente et livraison**
    (pickup and return addresses, pickup on/off, own delivery, and what is set in "Ma boutique"),
    Sécurité (an SMS code for sensitive actions, always on), Mes tickets, Aide.
  - The store's selling rules, zones and ready answers stay in "Ma boutique"; the settings page links
    to them instead of repeating them.
- **My choices, to confirm:** the sign-in phone of a store is not its business number; closing a store
  keeps its facts, reviews and disputes visible and can be undone for 30 days; a paused store stays
  visible but cannot be ordered from.

## The saved page "Enregistrés" (2026-10-02, drawing `saved-desktop.dc.html`, user decisions)
- **What is kept here:** products, posts, public dispute threads, searches, and the stores the user
  follows (in their own tab). Everything is private: a store only sees how many people saved its
  product, never who.
- **Not just a list: what changed since it was saved.** On a product: the price now against the price
  when it was saved (with five small bars), "plus que 2", "de retour en stock", "plus en vente". On a
  post: new comments. On a dispute: a new answer, or the outcome. On a search: new results. A strip on
  top, "Depuis votre dernière visite", counts these changes and filters on a click; one button removes
  what is no longer on sale.
- **Alerts:** per product, "prix" (if the price drops) and "stock" (if it comes back); per search, "new
  results".
- **Lists** made by the user ("Cadeaux", "Pour la maison", "Été", a new one in one line); one saved
  thing can be in several lists. **A private note** on any saved thing.
- **Look:** each card carries a bookmark ribbon in the colour of its kind (the ribbon removes it, with
  "Annuler" for five seconds); grid or timeline (by the week / month it was saved); search inside ("/").
- **To order, the product is opened first**: no "add to basket" from this page (the basket rule).
- **A store gets the same page plus two things** (user: yes): a tab **"Prix à suivre"** (products of
  other stores it saved: price now, the week's change, its own nearest product, a price alert; only what
  any buyer sees; linked to "Veille"), and a line **"Chez vous"** (how many people saved its own products
  this week; the count only). A store can never save a buyer; drafts stay in "Ma boutique".

## Two kinds of store at sign-up, the verification window, the lock, the set-up (2026-10-02, user decisions)
- **Sign-up, drawn on the existing drawing** (user: so the coded page only gets the additions). For a
  store, one new question: "Votre boutique a-t-elle déjà une page ailleurs ?"
  - "Oui, elle a une page": the link, then the code to publish (unchanged).
  - "Non, elle commence ici": the store's name (it must not look like a store already verified); the
    e-mail becomes required, and the last step is "Confirmez votre e-mail" instead of the code.
- **The verification window** opens right after sign-up and from the banner (`start-desktop`):
  - a store with a page: the code, where to put it, "Vérifier maintenant" (we read the public page);
    code not found: try again, or send a screenshot that a moderator reviews in less than 24 h; a page
    already verified by someone else goes to a moderator, never automatic; then the tag "Vérifiée";
  - a store born here: the e-mail (link or 6-digit code); its number was confirmed at sign-up; then the
    tag "Vérifiée sur TrustLinkTN".
  "Plus tard" closes the window; the lock stays.
- **Before verification a store is a normal buyer** (user): it can browse, buy, read, contact a
  moderator. Locked: add a product, receive orders, publish as a store, report or check a buyer, its
  public page, file a claim as a store. A banner on its first page reopens the window.
- **The three protections for a store born here** (user: yes): its name cannot look like a verified
  store; one such store per phone number; 5 open orders at most until 3 orders are finished.
- **A store born here never re-verifies** (user, 2026-10-03): verified once (number at sign-up + e-mail),
  no expiry, no 90-day re-check — there is no outside page to re-read. The 90-day ownership (2026-09-28)
  applies only to stores with an outside page. If it later adds an outside page it becomes `social`
  (STO-9) and that page follows the 90-day rule.
- **The business number stays as it is** (user): optional, added after verification, its own SMS code,
  separate from the account number. No "same number" choice.
- **"Mise en route"** after verification (a checklist in the store's first page, any order): the store's
  identity (name, one line, what it sells, logo), delivery (from where, carrier / own delivery / pickup,
  starting fees), returns (three ready rules or its own), a first product (the dashboard's product
  window). Until the four are done the page is "en préparation" and nobody can order; then "Ouvrir la
  boutique". Cover, description, ready answers, business number, other accounts and notifications can wait.
- **My idea, to confirm:** "Remplir depuis ma page": for a store with a page, the name, the line and the
  category are filled from its public page, and the store corrects them.

## New store, second pass: store type, shop hashtags, the real shop (2026-10-02)

The user asked for more in the set-up and for a far stronger look ("the face of the platform").
- **Store type** (user): one of four, asked in "Mise en route": Je fabrique / Je revends / Une marque /
  Seconde main. A lookup table, not a fixed list. Shown as the first chip on the store page.
- **Shop hashtags** (user): up to 5 words that describe the shop itself (not a product). Shown under the
  bio. A buyer who searches the word in the Marché also finds the stores that carry it. Same rules as
  every hashtag: no phone number, no label word.
- **A real shop** (user): the set-up asks "Avez-vous un magasin où l'on peut venir ?". If yes: address,
  governorate, opening hours and a pasted Google Maps link (optional, checked to be a Maps link). The
  store page shows a card "Le magasin": address, hours, the open days, "Copier le lien Maps", "Ouvrir
  dans Maps", marked "Adresse déclarée par la boutique" (we do not verify it). No shop = no card.
- **"L'enseigne"** is the first step now: name, one line, type, what it sells, shop hashtags, the real
  shop, logo tint. It is done when the line, the type and one category are given; the rest is optional.
- **Look** (user: all ten ideas): three stations on a line with a red marker (Vérifier, Préparer,
  Ouvrir); the locked state is a hero with the closed shop front and a padlock; the verification window
  has a small copy of the store's own page where the code is shown, a scanner beam while we read it, the
  code as a ticket with a 48 h ring, then the seal on the page; a store born here gets an envelope and
  six code boxes; after verification the locked actions appear as "déverrouillé" one after another;
  in the set-up a shop front with a shutter rises one notch per step done, and the store's page builds
  itself beside the form (the part being filled is lit); each step has its own object (shop sign, dot
  map of the 24 governorates, return stamps, a ghost product card); "Lever le rideau" opens the shop;
  the open screen has the seal, the page link with a share code, and "your first order" in four cards.
  Everything stays readable with reduced motion.
- **"Remplir depuis ma page"** is drawn (line, category, type, hashtags are proposed, the store corrects).
  Still to confirm by the user.

## Upload wording, and the shop's details in sync (2026-10-02)

- **A file is "imported", never "sent"** (user): the word is "Importer" (upload), and the control is a real
  upload action: a click opens the file picker, then the page shows the file (small picture, name, size)
  with "Retirer". "Envoyer au modérateur" stays only for the step that submits. Drawn for the screenshot
  of the store's page (sign-up last step and the verification window) and for the logo in the set-up.
- **One source for the shop's details** (user: "synced"): store type, shop hashtags and the real shop
  (address, governorate, hours, Maps link) are asked in the set-up, edited later in Paramètres > Boutique
  (block "L'enseigne et le magasin"), and shown on the store page: type chip, hashtags under the bio,
  card "Le magasin" beside the products and in the Infos tab ("Boutique en ligne seulement" when there
  is no shop). "Modifier" on the store page opens that settings block.
- **Marché:** a search on a word that is a shop hashtag also lists the stores that carry it, in a strip
  above the products ("BOUTIQUES AVEC #lin"), each with its type and a link to its page.

## The Messages page, and one left menu everywhere (2026-10-02, drawing `messages-desktop.dc.html`)

The user asked for a Messages page for buyers and stores, in the left menu, and said "go" on my proposals.
- **Only two kinds of conversation** (as decided for the Marché): a question about a product before
  ordering, and the conversation of an order. No free chat between strangers. Disputes stay in their
  threads, tickets in Paramètres; a conversation only links to them.
- **Three columns:** the list (search, filters Toutes / Commandes / Questions / Non lues, plus "À répondre"
  for a store), the conversation, the context. The head of a conversation is the ticket of its order
  (with the five steps as a line) or of its product (with its price tag). The order's events show inside
  the conversation as small dated lines.
- **Context column:** the order slip (article, option, price, delivery, total "payé au livreur", steps,
  "Voir la commande", "Ouvrir un litige") or the product (with "Commander"); then the other side's facts.
  A buyer sees the store's tag and three facts. A store sees the buyer's reliability record only when the
  order is confirmed on both sides (watermarked "vu par …, enregistré"), locked otherwise; a question stays
  anonymous. The buyer's phone and address sit on the order slip, masked until "Afficher"; each display
  is recorded and the buyer sees it.
- **Guards in the composer:** a label word blocks sending ("décrivez les faits, ou ouvrez un litige"); a
  phone number is sent masked; a store that asks for money in advance is told the buyer will see a
  warning. Under such a message the buyer sees the warning ("on paie au livreur"), never a block.
- **Other tools:** "Traduire" under a Derja / Arabizi message (the original stays), "Signaler" on a
  message (opens the ticket window), a photo by a real upload, ready replies for a store, "vu" on one's
  own messages, Ctrl + Entrée to send.
- **My proposals, accepted with "go":** a conversation closes 7 days after the order is finished and
  stays readable (then: "Ouvrir un litige"); nobody else reads a conversation, except a moderator for a
  reported message; a dispute opened from an order carries its conversation as proof (already decided).
- **The dashboard's "Messages" tab stays** (it also holds comments and reviews, which are not
  conversations); it now links to the Messages page. One place for conversations.
- **One left menu on every page:** Accueil, Vérifier, Mes litiges, Mes commandes (buyer) or Ma boutique
  (store), **Messages**, Communautés, Enregistrés, Profil. The older pages (Vérifier, the dispute thread,
  Mes litiges, the post page) had no "Mes commandes" and a store had "Commandes": fixed. A guest has no
  Messages. The menu of Vérifier, the dispute thread and Mes litiges still does not navigate (old gap).
- **Widths (user, same day):** the conversation is the widest column; the list and the context are
  narrower (252 px and 272 px on a 1440 px screen, the conversation takes the rest). In the list the
  "à répondre" chip sits under the row; on the order slip the two buttons are stacked.

## Hard rules rewritten after the drawings (2026-10-02, phase 0, user: "okay")

The hard rules in `CLAUDE.md` still described the first backend. I proposed the new wording; the user approved it.
- **Changed:** public threads for disputes against stores and delivery companies (people, buyers, agents, numbers and
  seller→buyer claims stay private and lookup-only); originals unchanged, public = masked copies; the three public
  states replace "established reporters"; the one exception to "a phone is never shown" (the store of an order, with
  consent, logged, shown to the buyer); two kinds of verified store; the Marché with no money through the site;
  demo data (invented stores in disputes, real delivery company names allowed elsewhere).
- **Added:** conversations only around a product or an order; neutral Marché sorting; the store's facts record kept by
  TrustLinkTN; the buyer's record private; tickets ≠ disputes; phone numbers and label words blocked in
  conversations and hashtags too.
- **Masked files need a moderator (my proposal, accepted with the same "okay"):** in *Non vérifié* (and *Revue
  finale*) the masked **text** may go public automatically, but a masked copy of a **file** goes public only after
  a moderator confirmed its masking, because the detectors (OCR, faces) can miss a number in a screenshot.
- The code still follows the old rules; phase 1 changes it.

## Build section 0 — app frame, URL names (2026-10-03)
- **URL names** (user: "change some as professionally and go"): English, one word per place, plural for
  lists: `/home`, `/check` (Vérifier; never `/verify`: it would read like store verification), `/disputes`,
  `/disputes/new`, `/orders`, `/messages`, `/notifications`, `/saved`, `/settings/{section}`,
  `/dashboard/{tab}`, `/setup`, `/market`, `/products/{id}`, `/checkout`, `/stores/{slug}`,
  `/profile/{nickname}`, `/posts/{id}`, `/moderation/...`; share links `/d/{code}` and `/s/{code}`. The old
  landing links moved with them (`/account`, `/check-number`, `/scan`, `/claims/new`, `/store/verification`).
- **Two layouts:** the public site (landing, sign-in, sign-up, 404) keeps its header and footer; every app
  page sits in the app frame (left menu, title row with the language pill, theme switch and bell, phone
  bottom bar). Open pages have a guest frame (Accueil, Vérifier, Communautés, "Créer un compte" in solid
  red, "Se connecter").
- **A verified store is a store** in the frame and the counters even when its account predates the
  sign-up form's account type (the old demo seed has none).
- **"Contacter un modérateur"** stays out of the account menu until tickets exist (build map TKT-1).
- **A store not verified yet keeps the drawing's frame** (user, 2026-10-03: option A): "Ma boutique (à
  vérifier)" and the red "Signaler"; the claim window shows the lock ("Vérifiez votre boutique d'abord")
  instead of hiding the button, so the store sees what verification unlocks.
- **Sign-in still lands on the landing page** until the home has its feeds (section 3); `/home` shows the
  frame and the title only for now.

## Build section 1 — store verification after sign-up (2026-10-03)
Contract: `docs/contracts/section-1-store-verification.md`. Built by four helper agents (backend: stores
born here, store status, details and delivery; frontend: the sign-up's store part, the verification window,
the set-up card) and the lead (the `/setup` page, the join, the seed). **To confirm with the user** where
marked *(ask)*.
- **A store with a page elsewhere keeps its page's name** (the drawing's note "Le nom vient de votre page
  vérifiée"): renaming it on TrustLinkTN answers `422 name_locked`. **A store born here renames under the
  sign-up's rule** (not close to a verified store's name or handle; its own names left out).
- **Refused, two cases** *(ask: wording)*: the drawing's "Cette page est déjà vérifiée par quelqu'un
  d'autre" shows when a check found the page owned by another account; a moderator's refusal shows "Un
  modérateur n'a pas confirmé que cette page est à vous" with the moderator's reason as a quote. Both keep
  the drawing's three small steps and "Contacter un modérateur".
- **The moderator's screenshot decision reaches the bell** (`store.verified` / `store.refused`), as the page
  promises ("la réponse arrive dans vos notifications"); the e-mail of a store born here also sends
  `store.verified`.
- **Thresholds are settings:** the store name's length (3 to 60), the e-mail code tries (5 an hour), the
  delivery step's starting fees (7 DT, 9 DT in the South), a new store born here's order cap (5 open until 3
  delivered); the app reads them from `GET /reference/stores` `limits`, never from code.
- **A store born here has no page elsewhere to read:** no page snapshot when a claim names it.
- **The set-up page saves one change at a time per form, always with the latest values** (an older answer
  arriving late can't undo a newer change; found by the browser test).
- **Links to app pages that don't exist yet are not prefetched** (`src/i18n/navigation.ts`): in production,
  Next 16 prefetched a two-segment unknown path (`/settings/tickets`) again and again, thousands of times a
  second.
- **Demo data:** the verified stores that sell in the demo are open, with their details and delivery; two
  new demo accounts show the other stages: `atelier_owner` (code not placed) and `jasmin_owner` (verified,
  two of four steps done); scenario 18 of `docs/demo-script.md`.
- **Browser tests run on an isolated copy** (`trustlink_e2e` database, Redis db 7, bucket `trustlink-e2e`,
  backend on :8001 and a production build on :3100, `.claude/launch.json` `backend-e2e` / `web-e2e`,
  `E2E_BASE_URL` / `API_ORIGIN`), seeded fresh, so the dev data is never touched.
- **Still open:** the share link of a store with a page elsewhere ends with its internal id until the store
  page decides its slugs (SPG); "Remplir depuis ma page" (STO-8, ask) is not built; the first product step
  can only be skipped until the product window (CAT-2); pause / close and the SMS code for sensitive store
  actions (rest of STO-6); upload progress for the logo.
- **Words written during the build, not in the drawings** *(ask: review, Arabic and English too)*: the
  refused variants above; the window's moderator-refusal, expired and no-code screens ("Le code a expiré.",
  "Un code pour votre page.", "Nouveau code") and its error lines; the set-up card's hints ("{min}
  caractères au moins.", "Enregistrement…", "Enregistré", "passé", "Importation…") and error lines; the
  sign-up's store-born-here monitor ("Votre page, sur TrustLinkTN.", its status line) and its notices; the
  bell lines "Votre boutique est vérifiée." / the refusal; the page's "Ce compte n'a pas de boutique.". The
  drawing's demo-only line "Dans cette démonstration : tapez 6 chiffres." was dropped; the carrier mode never
  says "ColisExpress : compte connecté" until carrier accounts exist (DLV-3).

## Build section 2 — public disputes and thread turns (2026-10-05)
Contract: `docs/contracts/section-2-public-disputes.md`. Backend by two helper agents (2a public, 2b turns),
the dispute page by the lead; joined, tested and compared with `dispute-desktop` the same day.
- **Public states.** Filing is always private. When every required automatic check passed, the claim is
  public as *Non vérifié* (`unverified_published_at`, setting `claims_publish_unverified`); the AI fast-track
  gives *Revue finale*; a moderator's confirm gives *Vérifié* (pull back: private again). One field
  `public_state` on every claim answer. Only *Vérifié* counts in the level (score weight 0 otherwise).
- **The AI never gates publishing.** A type the external AI reads differently, or an image it did not read,
  stops only the fast-track: the claim still goes public as *Non vérifié* if its checks passed (the type is
  optional; a moderator classifies it). Router tests updated to say so.
- **One projection** (`services/public_disputes.py`) for every public answer: only buyer→store claims and
  company delivery reports; the buyer is `{kind, member_since}`; masked text (phones, e-mails, addresses,
  both parties' names, AI-labelled names; store names never); label words withhold a text (the author is
  told: `public_title_withheld`, `public_withheld_entry_ids`); files only from a moderator-confirmed
  `redacted/` copy, images only (`awaiting_masking` / `not_public` otherwise).
- **Endpoints:** feed `GET /public/disputes` (tabs latest / open / unanswered / resolved; filter named
  `against`, not `target`, because a guarantee test forbids a GET parameter `target`; sorted by last
  activity, cursor = activity + case number), thread `GET /public/disputes/{case}` (reader role; a party gets
  `claim_id`; `turn_holder` / `turn_deadline` for the band's clock), masked proof, a store's / a company's
  disputes, `POST /claims/public-preview`. Case number `TL-<year published>-<sequence>`. A store reporting a
  delivery company stays anonymous; `viewer_role` "store" also covers a company's representative.
- **Turns** (`services/turns.py`, no schema change): the claim is turn 0; a reply passes the turn; one ajout
  (entry type `correction`) per turn, usable during the other side's turn; 3 reply turns per side
  (`thread_max_rounds_per_side`, decided by the lead, can change); then a moderator decides. A hidden entry
  counts but does not pass the turn. **A proposal blocks nothing** (the drawing greys the composer while a
  proposal is open; the backend wins). Answer window 10 days (setting, and claim types too: migration 0026),
  later turns `thread_turn_window_days` = 10, appeal window 7 days. A late turn is not locked: moderators get
  `claim.turn_overdue` once (job `alert_overdue_turns`). "À répondre" counts only turns the reader can write
  plus the other side's open proposals. Errors `409 not_your_turn`, `409 ajout_used`.
- **The parties' claim answer** gains `target` (the store / company as the public sees it; null for a
  person, a number, a buyer, an agent), `appeal_until` and `appealed` (moderator outcomes and dismissals).
- **The page `/disputes/[id]`** takes a claim id (parties: originals) or a case number (public, signed out
  too); a party opening the public link gets its originals first, with "Originaux / Vue publique". Drawing
  order kept: the claim, then VÉRIFICATION (the "Réclamation déposée" line only when the claim isn't shown),
  then TOUR n. With an order behind it, the facts under the title are the order's (paid at delivery,
  ordered, received, order number). Proofs posted from the composer get the evidence kind `other`. Follow
  and save stay hidden until THR-5 / SAV-1; "Traduire" is hidden until `POST /ai/translate` is wired; the
  store's level words in the outside card wait for the store page (SPG). Platform codes are written as
  brands ("Facebook", "TikTok").
- **Demo seed:** scene 19 adds a *Non vérifié* claim (Promo Nabeul); every public dispute's entries are
  back-dated with their claim (the opening at filing, replies after the review).
- **A claim needs a photo** (user, 2026-10-05): at least one photo or screenshot among its files; a PDF or a
  video alone is refused (`422 photo_required`, setting `claim_min_photos` = 1, shown in `reference.limits`).
  Replies keep "a proof of any kind".
- **Still open:** the watcher's `final_review_backlog` counts only fast-tracked claims; the setting
  `credibility_min_established` is unused (kept: the admin list names it); THR-5 (follow a dispute); the
  phone layout of the drawing.
- **Words written during the build, not in the drawings** *(ask: review)*: the "next step" texts of the
  folded card for proposals, the turn limit and late answers; the appeal window; the not-public / sign-in /
  error screens; "numéro vérifié · membre depuis {year}"; the bell line for an overdue turn (moderators).

## Build section 3 — the home (2026-10-05)
Contract: `docs/contracts/section-3-home.md`. Schema by the lead (migration 0027: `dispute_feed_marks`,
`user_tours`, `community_proposals`, `community_animateurs`, pins on posts and comments,
`community_follows.last_visit_at`, `content_reports.source` widened); backend by two helpers (H: the home's
Litiges side, C: communities); the page `/home` by the lead.
- **Endpoints:** `GET /me/todo` (À vous: one item per dispute, the other side's open settlement first;
  orders to confirm in three states; a store's orders to ship and reviews without an answer grouped; an
  unread "photo used elsewhere" notice), `GET /me/deadlines` (every day of the range, `mine` = à vous),
  `GET /stats/week` (counts only, cached), `GET /me/following/stores/news` (public disputes only),
  `GET /lookup/store/brief` (a number, a wallet or a wa.me link answers `400 not_a_store`; a store with
  only private claims answers `known: false`), `POST|DELETE /public/disputes/{case}/not-interested`,
  `GET /public/disputes/{case}/why` (five fact codes, never a rank), `GET|PUT|DELETE /me/tours/{key}`.
  Communities: proposals (`POST /communities/proposals`, admin decision with a written reason, accept creates
  the community), animateurs (named by an admin, pin a post or one top-level reply, hide until a moderator
  decides: content `hidden` + a report with source `animateur`; they never touch tiers, facts or ratings),
  a community's week, visits, subjects of the week (a lexicon setting, then hashtags; store names,
  nicknames, numbers and label words dropped), "pour vous" counts from the reader's unread notifications.
- **The feed card** (lead, at the join): the claim's first proofs (masked copies only), the store's latest
  answer as first words (masked first, then cut, never inside a masked part), and `mine` (reporter / store)
  for a signed-in party. The feed leaves out the reader's "pas intéressé" disputes.
- **The page:** the disputes view (tabs Récents / En cours / Sans réponse / Résolus, platform chips, cards
  grouped by Tunisian day, "Voir plus" = the thread in short, "Ouvrir" = the dispute page), the hub (a store
  link answers in one line, a number opens Vérifier, words search posts / communities / verified stores),
  À vous, a first-visit card; the communities view (composer, community chips, posts, the open community's
  week and its hidden posts as lines, the animateur's pin / hide); right columns for both views. The reading
  guide filters the loaded feed by state and edge ("Contesté" also covers a moderator's outcome). On phones
  the view switch has its own row (the title row holds the language and theme controls).
- **Shared words:** `outcomes`, `claimTypes`, `evidenceKinds` are top-level message namespaces (like `tiers`,
  `errors`); the masked-text conversion is `src/lib/masked-text.ts` (dispute page and home).
- **Not in this section:** the Marché view (catalogue), "Litiges partagés" and sharing a dispute or a
  product in a post (COM-3, COM-4), "Mes litiges" as four numbers (CLM-5: only "à vous" for now), the store
  owner's "Ma boutique" box, "Pour vous" for disputes (no backend sort), subjects as feed filters. Questions in
  `docs/open-questions.md`.
- **Words written during the build, not in the drawings** *(ask: review)*: À vous titles for orders, reviews
  and late answers; "Pour info" lines; the agenda's kinds; the hub's number line and brief facts; the
  first-visit card; the community proposal form; the animateur's hide reasons; the hidden-post lines.

## Build section 4 — Vérifier (2026-10-05)
Contract: `docs/contracts/section-4-verify.md`. Backend by one helper (migration 0028: `store_checks`,
`store_share_codes`), the page `/check` (`src/features/verify`) by the lead.
- **The store's answer** gains its report rows (newest first, at most `lookup_report_rows`; a claim under review
  shows type and month only, no link; dismissed, removed, pulled back and private claims never show; a public
  dispute links to its thread), a timeline (first seen, owner verified, name changes, first report, first
  public dispute, resolved, decided; a private claim gives only a month), "since your last check" (signed in),
  and the store's `profile_id` and `name` (both null until the store has something public, so a lookup never
  reveals a store known only through a private claim). Company lookups gain rows and timeline too; numbers
  gain nothing.
- **My checks** (`GET /me/checks`, `DELETE /me/checks/{id}`): followed stores, then the other checked stores, each
  with today's state and what changed since that check. One live row per reader and store keeps the last and
  the previous snapshot. Only stores with something public are kept; a number never.
- **Share** (`POST /lookup/store/share`, `GET /public/checks/{code}`): one 8-character code per store, a neutral
  preview (name, level, counts) and nothing else; a number answers `400 not_a_store`; an unknown store and a
  store with only private claims answer the same `404`.
- **Following a store needs a verified owner, not a page here** (lead, at the join): `PUT /stores/{id}/follow`
  used to need the store to be in the directory or to have posted; Vérifier follows from the report, so the
  page rule is dropped (an unverified owner still answers `422 store_not_verified`).
- **The page:** the hero search (store link or number; words go to the home), the scan steps in place, then the
  report as the page (in short, the level and its rule, the timeline, the rows, identity and answers, photos
  with the side-by-side window, orders and ratings apart), a sticky "Déposer une réclamation"; a store's
  report opens from `?q=<store link>`; a number's report is private (signed in) and never travels in a URL.
  The drawing's Darija second lines ("Bel mokhtasar", "Chkoun 9al chnowa ?"…) are kept as written.
- **Not in this section:** "Signaler une erreur dans ce rapport" (VER-5, needs tickets), save (SAV-1), the receipt
  proof action, the `/check/s/<code>` preview page (the API answers; the page comes with sharing previews).

## Build section 5 — Claims, Mes litiges, the post page (2026-10-05)
Contract: `docs/contracts/section-5-claims.md`. Schema by the lead (migrations 0029: drafts, views, dispute
follows, reporter masks, shared-dispute posts, post follows, comment mentions; 0030: one open claim per
incident), backend by two helpers (A: claims, B: posts), the three pages by the lead.
- **A claim needs a photo** (user, 2026-10-05): at least `claim_min_photos` (1) image among its proofs; a PDF or a
  video alone answers `422 photo_required`. Hard rule updated in CLAUDE.md.
- **Another incident with the same target is allowed** (CLM-1): the open-claim uniqueness is now per claimant,
  target, incident date and order. `POST /claims/open-check` says an open dispute exists ("déposez quand même"),
  never blocks; `POST /claims` answers `open_dispute` too.
- **Drafts live on the account** (CLM-2; the drawing said "sur cet appareil"): the client makes the id, the data
  is encrypted at rest, at most `claim_drafts_max` (10) of `claim_draft_max_kb`; filing with `draft_id` removes it.
  Mes litiges lists them with "Reprendre" (`/disputes/new?draft=<id>`).
- **The reporter masks their own screenshots** (CLM-3): `GET /evidence/{id}/mask-suggestions` proposes zones
  (numbers, faces), `POST /evidence/{id}/reporter-masks` keeps them; a moderator adopts or dismisses them before a
  masked copy goes public. Masking never blocks sending (a moderator checks it anyway).
- **The helper says which facts are missing, per field** (CLM-4: `missing[{field, code}]`). With the AI keys empty
  it answers from the rules only.
- **Counters and "moved since your last visit"** (CLM-5): `GET /me/claims/counts`, `POST /me/claims/seen`,
  `POST /claims/{id}/seen`; each claim says `moved` and `seen_at`.
- **Following a public dispute** (THR-5): anyone signed in may follow a public dispute; a `dispute.moved` notice at
  most every `dispute_moved_notice_hours` (24).
- **A dispute shared in a community** (COM-3): post kind `shared_dispute`, once per dispute per community, posted by
  a party under their own nickname; the card is the public (masked) card; the store's reply under it is marked
  "Réponse de la boutique"; a comment never marks anyone as the buyer except the post's author when they are the
  reporter.
- **Posts** (COM-6): follow a post (author follows by default), pictures and one PDF on replies with the same
  automatic check (a visible number or face must be masked first), `@member` / store mentions.
- **The claim window** (`/disputes/new`, drawing claim-desktop): steps Qui / Ce qui s'est passé / Les preuves, the
  live public preview and "Avant l'envoi" checklist (target, story, date, facts not labels, required proofs, a
  photo; masking only warns). "Un acheteur" is offered only to a verified store; a verified store reporting a
  delivery company files as the store. Autosave 1.5 s after the last change.
- **The post page** (`/posts/{id}`, drawing post-desktop): public to read, an account to reply / react / follow.
  "Les règles, en 4 lignes" are the platform's four rules (no per-community rules in the API yet); a "moi aussi"
  under a shared dispute gets the nudge to file a claim; "Traduire" is offered for Arabic script or Arabizi.
- **Not in this section:** the "Suivis" tab of Mes litiges (followed disputes; the API exists: `GET
  /me/followed-disputes`), the store name on Mes litiges rows (the list items carry no target yet), the
  "Je ne sais pas" type chip, drawing a mask zone by hand (zones are proposed only), a demo shared-dispute post.

## Build section 6 — catalogue and Marché (2026-10-05)
Contract: `docs/contracts/section-6-catalogue.md`. Schema by the lead (migration 0031: product lookups,
categories' forms, products, variants, events, alerts, comments, product photos as media, shared-product posts,
category communities, the parcel supplement; 0032: a draft may have no price), backend by two helpers (A: the
store's catalogue CAT-1…5, CAT-10, step 4; B: the Marché CAT-6…9, COM-4, the demo seed), the pages by the lead.
- **One hashtag key** (`services/catalogue/hashtags.py`): the shop-hashtag normaliser, then the Derja base
  normaliser, then the Marché's own word list (`data/hashtag_terms.json`) — never the AI's live glossary, so a
  stored key never changes under a product. "#Lin", "kattan" and "كتان" meet; "lin" never finds "lina".
- **A draft may have no price** (lead, migration 0032; the helper had a 0.001 placeholder): publishing needs a
  price (0.100 to 1,000,000 TND), a photo, stock, a name and the form's needed fields (`missing[]`).
- **Stock lives on variants** (one live cell per options); a product without options has one cell `{}`; the free
  option's value is keyed `free`. A cell crossing 0 logs `sold_out` / `back_in_stock`; the latter (on a product
  that was public) queues `product.back_in_stock`, which tells the matching "Me prévenir" alerts once.
- **The category can change** only while the product is a draft, refused or paused (409 `category_locked`). A
  sensitive category (Beauté, Alimentation) goes to a moderator on first publication; forbidden categories are
  refused (`category_forbidden`). Moderator queue `/admin/products/review`, decision with a written reason to
  refuse or remove.
- **Totals**: price (or the running promotion) + the store's fee for the reader's governorate + the store's
  supplement for the parcel size (lead wired it); nothing else, no money passes through the site. The reader's
  governorate is kept on the device and on the account (`/me/market/governorate`).
- **The price history** is facts (`price_changed` events): a promotion's old price is never typed by hand.
- **Comments on a product**: comments and questions in one thread, one reply level, the store answers as the
  store; a store's message asking to pay first is flagged with a warning, never blocked (`pay_first_phrases`,
  a setting). Reports reuse `content_reports` (target types `product`, `pcomment`); a product is never hidden
  by reports, only queued (`/moderation/market`); removal stays a moderator decision.
- **Shared products in posts** (COM-4): anyone may share a published product; a store shares its own only in a
  category community (`communities.product_category_code`), once a day per community.
- **The pages**: the Marché `/market` (the home's switch gains "Marché"; neutral sorts, search, filters, four
  categories then "Toutes les catégories", "Arrivés récemment", feed or grid, "Voir plus"), the product window
  (`?p=<id>` over the Marché, `/products/<id>` as a page), "Ma boutique › Produits" `/dashboard/products` and its
  product window (eight steps, autosave, the buyer's preview; `/dashboard` opens on Produits until slice 9), and
  "Créer mon premier produit" in the new-store steps. Placeholders show the store tint and the category's icon
  (the demo has no real photos).
- **Not in this section:** ordering ("Commander", the basket: section 7), "comme sur la photo" and "a commandé"
  (need orders), the Marché's right column beyond "Acheter ici, c'est" (my order, my questions, saved products,
  recently seen, saved searches), the "Suivies" sort, per-category filters, search by photo on the page (the API
  exists), duplicate a product, the store's header chip and "Voir comme un acheteur", the delivery toggles of the
  product window (free delivery, own delivery, exchange, pickup).

## Build section 7a — orders on the Marché (2026-10-05)
Contract: `docs/contracts/section-7a-orders.md`. Schema by the lead (migration 0033), backend by two Sonnet helpers
(A: the basket, the ordering, the buyer's orders, the order record PDF; B: the store's orders, the timers, the demo
orders), every page by the lead.
- **Section 7 is split.** 7a = orders (ORD-1…7, REV-2, CLM-6, typed tracking); 7b = Messages (MSG-1…6) and tickets
  (TKT-1). Reviews as drawn (REV-1) wait for the user's answer; the existing four-criteria rating stays.
- **One table for both kinds of order**: `orders.source` is `book` (typed by the store in its order book, WhatsApp
  confirmation, as before) or `market` (placed on the Marché). The states are a lookup (`order_statuses`, new:
  `declined`, `not_picked_up`); one state machine (`services/order_flow.py`) moves both, writes the event, the date,
  and gives the stock back when a Marché order ends without the parcel (cancelled, declined, returned, not picked up,
  refused). The order book's `POST /orders/{id}/status` refuses Marché orders.
- **The basket lives on the server**, one group per store; one order = one store. Delivery modes are `carrier` (the
  store's courier), `own` (the store delivers) and `pickup`; the fee comes from the store's governorates. The stock
  is taken when ordering.
- **A new buyer orders one at a time**: an account with no finished order has one open order; after
  `missed_deliveries_limit` (2) missed deliveries the same limit comes back (`409 first_order_pending`, `reason`
  first_order / missed_deliveries, with the order to finish first). A store born here keeps its own limit (5 open
  orders until 3 are finished).
- **Consent and commitment** are two required ticks. The store sees the buyer's phone and address only inside a
  confirmed order, until `order_contact_access_days` (14) after delivery; each display is logged
  (`order_contact_views`) and listed for the buyer under "Vos données, pour cette commande". The store also sees
  the buyer's facts (received, returned, not picked up) inside a confirmed order, logged the same way.
- **Timers** (`order_jobs.py`, every 5 minutes): not confirmed after `order_confirm_hours` (24) → cancelled;
  delivered without an answer after `order_auto_received_days` (3) → received; pickup not collected after
  `pickup_hold_days` (3) → not picked up; "how it went" shown after `order_outcome_days` (7).
- **How it went (REV-2)**: the buyer answers "Comme sur la photo ?", the store "Tout s'est bien passé avec cet
  acheteur ?"; both show together (or at the timer). A "no" is never a mark: it opens a claim draft, the buyer's
  with the order record PDF attached (`order_record` evidence, CLM-6), the store's on the seller→buyer path, which
  still needs the store's proof.
- **Declining needs a reason code** (setting `order_decline_reasons`); the buyer may contest a returned / refused /
  not picked up order (an event note; the next-order rule then ignores it).
- **Tracking is the typed number** given at "Remis au livreur" (carrier connectors stay dropped, 2026-09-29).
- **The ordering page opens in a new tab**, opened at the click itself (popup blockers), then sent to
  `/checkout?store=<profile id>` once the basket line is saved. It opens on the first step not done; after that only
  "Continuer" moves to the next step (filling a field never jumps). It is a bare page (route group `(bare)`).
- **Mes commandes**: parcel labels grouped "À vous / En route / Terminées" with counts on the tabs; "Oui, je l'ai
  reçu" answers from the list; "Non, pas reçu" opens the order first (what happens next is explained there).
- **One order page for both sides**: `/orders/<id>` is the buyer's view, `?as=store` the store's (confirm, decline
  with a reason, typed tracking, delivered, returned, not picked up, private note, contact, "how it went"). A
  verified store opening a buyer link (a notification) is sent to its view.
- **Ma boutique › Commandes** `/dashboard/orders`: tabs with counts, bulk confirm, "à encaisser", the packing list.
- **Notifications**: words for `order.*` (placed, confirmed, declined, shipped, delivered, returned, not picked up,
  expired, auto received, outcome shown, cancelled, contested) and `product.*` (back in stock, approved, refused,
  removed, comment, reply); a `product_id` opens the product.
- **Words written during the build, not in the drawings**: the bell sentences above; the order page's status pill
  and its "La boutique" card; the list's section hints ("une réponse de votre part", "rien à faire, on vous
  prévient à chaque étape", "reçues ou fermées"); the decline reasons (Plus en stock, Erreur de prix, Livraison
  impossible, Acheteur injoignable, Autre raison).
- **Not in this section:** messages of an order and "Dernier message" (7b), "Trajet du colis" (no carrier
  tracking), "Je ne serai pas là", printed labels and the photo before shipping (ORD-5 rest), the store's facts in
  the order's store card (confirmed orders, answers in, "comme sur la photo" 9 sur 10: with the store page), reviews
  as drawn (REV-1), a store cancelling a confirmed order.

## Build section 7b — messages and tickets (2026-10-05)
Contract: `docs/contracts/section-7b-messages-tickets.md`. Schema by the lead (migration 0034: conversations, their
messages, ready replies, tickets with subjects / reasons / states as lookups, proof attachments, the ticket thread),
backend by two Sonnet helpers (A: conversations MSG-1…6; B: tickets TKT-1 + the staff queue), every page by the lead.
- **Conversations exist only around a product question or an order.** A question is opened from the product window
  ("Écrire à la boutique"), one per buyer and product; an order's conversation from the order page ("Messages avec
  …"), one per order. Nobody else reads them; staff only through a ticket about one of its messages (each reading
  audited, refused to staff who are a side), or the order record of a dispute opened from that order (the record
  PDF now lists the conversation).
- **One place for conversations:** the order page links to its conversation in Messages instead of copying the
  thread (the drawing showed it inside the order page).
- **Guards on the server** (`guard_message`): a label word refuses the message (the community's envelope, the
  composer shows the hint while typing), a phone number is masked before saving ("numéro masqué" under it), a store
  asking to be paid first is saved with a flag and the buyer sees the warning under it, never a block. A question
  stays anonymous for the store (no nickname, no record) until an order exists.
- **The order's events are merged when reading** (not copied); a conversation closes `conversation_close_days` (7)
  after the order is finished (closed or received) and stays readable; empty conversations are listed.
- **Read state:** each side's read time; "vu" under my message once the other side read it; unread counts in the
  list, the filters and the left menu (`messages_unread`); `message.new` only when the other side had nothing
  unread (no flood).
- **The store's side:** "À répondre" (the last message is the buyer's), ready replies (a store's own rows; the first
  time, four defaults in the owner's language; variables {pseudo}, {commande}, {jour}), the buyer's phone and
  address on the slip behind "Afficher" (logged, shown to the buyer), the buyer's record only in a confirmed order
  (logged once per 10 minutes, watermarked). MSG-6: the store's reply time (median, 90 days, at least 3 answers).
- **Tickets** ("Contacter un modérateur" in the account menu, "Signaler" on a message): one window for the site, the
  four questions of the drawing with the slip; subjects and reasons are lookups; "which one" offers what the account
  met recently (its orders, basket, comments, follows, checks…) or a pasted link; proof required for a store, a buyer
  or a delivery company (private evidence rows, never public, never shown to the reported side, never reusable in a
  claim); a ticket about a post or a comment also files a content report so the community queue keeps working. Staff
  queue `/admin/tickets` (open first, 48-hour due time), answers and states notify the author. A suspended account
  can still write a ticket (to contest a decision).
- **Words written during the build, not in the drawings:** the bell sentences (new message, ticket answered, ticket
  state); "numéro masqué" under a masked message; "Vu par votre boutique · <commande> · enregistré" on the buyer's
  record; "Écrire à la boutique"; "Messages avec …" on the order page; the ticket window's "Un problème avec une
  commande ?" for both kinds of account.
- **Not in this section:** the "Mes tickets" page (Paramètres, slice 8; its API exists), the dashboard's Messages
  tab and "Gérer" for ready replies (slice 9), an AI draft in a conversation, the FAQ proposal from repeated
  questions, "Dernier message" on the order cards, moderator screens (slice 10).

## Build section 8a — the store page and the buyer profile (2026-10-05)
Contract: `docs/contracts/section-8a-store-profile.md`. Schema by the lead (migration 0035: a buyer's one line and
colour, "notify me of new products" on a follow, a store's pins and showcase order), backend by two Sonnet helpers
(A: the store page SPG-1…6; B: the buyer profile ACC-1, ACC-2), every page by the lead.
- **URLs:** `/stores/{slug}` (public, no sign-in) and `/profile/{nickname}` (reached by its nickname only; people are
  never listed). A store's nickname leads to its page (its "Profil" is its page). Every verified store has a slug.
- **The facts record is TrustLinkTN's** (`services/store_page/facts.py`): finished orders (the buyer said "reçu") by
  month, "comme sur la photo" (only answers already shown), reply time, buyers' rating (mean of the four criteria),
  delivery days, photos seen elsewhere, public disputes, the evidence state (the Vérifier tier), a stable record
  number; never the trust score (a test checks no "score" or "trust" key). The store can neither edit nor hide it; the
  owner's "Affichage" panel says so.
- **The showcase** is the store's choice of blocks (À la une: 5 pins at most; Nouveautés; Les plus commandés, a
  count; Dernières publications), in its order; sorts stay neutral (never "recommended").
- **"Vous et cette boutique"** shows the reader's own orders and disputes with the store, to the reader only.
- **Notify me of new products:** a follower's choice; `store.new_product` once per product, at its first publication.
- **The buyer's record** (`GET /me/record`) is the same function a store reads inside a confirmed order (7a); the
  profile shows it to her, with "Le public" and "Une boutique" eyes to see what others see; a store sees it only with
  its own confirmed order (`?order=`), watermarked "VU PAR <store> · <commande> · <date>" and logged; "Qui a regardé"
  merges the order views (record, phone, address) and the buyer checks by verified stores.
- **Left out on purpose:** "disputes opened by this account" in her record (a store could link her to the anonymous
  "Acheteur" of its own dispute); buyer photos on reviews (a parcel photo may show an address label).
- **Words written during the build, not in the drawings:** "Vu par votre boutique · <commande> · enregistré" on the
  record, "Me prévenir des nouveaux produits", the display panel's note ("La fiche de faits n'est pas ici : personne
  ne la modifie"), the empty states of each tab, "Signaler une erreur dans ce rapport" opening the ticket window.
- **Not in this section:** the lookbook and journal layouts, video or slide covers, "Ajouter un produit" and the
  composer on the store page, the owner's preview while the store is in preparation, REV-1 reviews as drawn.

## Build section 8b — the settings page (2026-10-05)
Contract: `docs/contracts/section-8b-settings.md`. Schema by the lead (migration 0036: saved addresses, the date of the
last nickname change), backend by two Sonnet helpers (A: account and security ACC-3, ACC-6; B: notification choices
and addresses ACC-4, ACC-5), the page by the lead.
- **One section at a time** (`/settings/{section}`), numbered on the left; "/" searches every section's lines; the
  account card counts the account's own protections ("3 sur 4": number, password, sign-in alert, confirmed e-mail),
  never the trust score.
- **Every change is confirmed:** a nickname once every 30 days; a new e-mail by the link or the 6-digit code of the
  same mail (the pending change waits in Redis: the e-mail token table only knows "verify_email"); a new number by an
  SMS code to the new number, and a notice to the old one; a new password asks the current one and signs out the
  other devices.
- **Notifications are groups** (data file): a channel switched off is not sent; a dispute always shows in the app
  (locked); during quiet hours WhatsApp and e-mail wait for the morning (an outbox job with a later run), the bell
  does not; e-mail only to a confirmed address.
- **Addresses** are encrypted (address, recipient, second phone), one default, at most five, soft-deleted; the word
  for the delivery person is three ready choices.
- **Confidentialité** shows her two profile switches (8a) and leads to "Qui a regardé" on her profile.
- **Words written during the build, not in the drawings:** the e-mail code step, "Ce lien ne marche plus", the help
  section's text.
- **Not in this section (8b-2):** Boutique (a store's settings), hidden accounts, data export, account deletion, the
  account-level "second number" row of the drawing (a second number is per address).

## Build section 8c — the saved page (2026-10-05)
Contract: `docs/contracts/section-8c-saved.md`. Schema by the lead (migration 0037: saved lists, the details around a
saved thing, saved searches), backend by two Sonnet helpers (A: the saved things, lists, "seen", SAV-1 and SAV-2; B:
alerts, saved searches, a store's "Prix à suivre" and weekly saves, SAV-3 and SAV-4), the page by the lead.
- **A saved thing stays where it lives:** a product or a post is a save reaction, a public dispute is its follow, a
  store is its follow, a search is a `saved_searches` row. The page only reads them together and adds what is its
  own (`saved_details`: list, private note, price at save, price alert, seen date). So "Suivre" and the bookmark of
  a dispute are one state: both light up together (the dispute page now wires them).
- **Never a person:** only products, posts, public disputes, stores and searches can be saved.
- **"Depuis votre dernière visite"** counts facts, not guesses: a price lower than at save, back in stock, no longer
  for sale, new results / products / posts / messages, a dispute whose state changed. "Tout marquer comme vu" starts
  it again (a saved search also takes its result count then). The menu badge is `saved_unseen`; a chip at zero is
  not shown, and "rien de neuf" says so.
- **One list per thing** (the schema holds one `list_id`): "Ranger dans une liste" moves it.
- **A dispute's id on the page is its case number** (public), never the claim id.
- **Alerts:** a price drop on a saved product (when its alert is on) and new results of a saved search (when its alert
  is on), through `notify_user` and the member's groups (8b); a daily job at 09:15 and a check on each price event.
- **A store's "Prix à suivre"** lists the other stores' products it saved with their price history and its own
  closest product (same category, closest price now); it never learns who saved its own products, only how many
  ("saves-week").
- **The Marché's "Enregistrer la recherche"** (a search with words, signed in) keeps the words and filters with the
  alert on; saving the same search twice counts as done.
- **Not in this section:** the Marché's right column of saved searches, editing a saved search from the page (the
  routes exist), a bulk "retirer ce qui n'est plus en vente".

## Build section 8b-2 — hidden accounts, data, deletion, a store's settings (2026-10-06)
Contract: `docs/contracts/section-8b2-settings.md`. Schema by the lead (migration 0038), backend by two Sonnet helpers
(A: hidden accounts, "Mes données", deletion, ACC-7; B: a store's settings, ACC-8; A was stopped at about 80 % when the
user stopped the run on 2026-10-05 and finished by the lead on 2026-10-06), the screens by the lead.
- **The settings page has two audiences:** a store gets "Boutique" and "Vente et livraison" (a buyer's "Livraison"
  sends a store there); the sections are data (`sectionsFor`).
- **Hiding an account changes only what she reads:** its posts and comments leave her feed, threads, search and
  product questions, its community notices leave her bell. Never a report, a fact, a dispute, an order or a message.
- **"Mes données" is one zip of JSON files** built by a job, with a link for 72 hours, one copy a day: her own data
  only; never another person's phone or address, a reporter's identity or another person's evidence; evidence is
  listed (kind, date), not copied.
- **Deleting an account takes 14 days; signing in again cancels it** (password or SMS code; the welcome says
  "Votre compte est revenu"). Then: name, e-mail, nickname, bio, password, addresses, saved things, follows, sessions
  gone; posts and comments removed; disputes, entries, evidence, ratings, orders stay without her name. A store owner
  closes the store first; an order still moving blocks it. **Her number cannot sign up again** (`409
  phone_account_deleted`) until a moderator frees it (a later step).
- **A store pauses or closes:** paused = its products stay on the Marché and its page, nobody can order (the window
  says so, the basket and the ordering page show it); closed = off the Marché, basket lines removed, its page stays
  public with its facts, reviews and disputes ("Boutique fermée"); 30 days to reopen; closing needs an SMS code to the
  owner's own number and the typed name.
- **The business number on the page** shows only when the store turns "sans clic" on (there is no "show on a click"
  route yet); public questions off → the window offers "Écrire à la boutique".
- **The morning summary** (orders to confirm, unanswered questions, low stock) goes at 8 h Tunis time, only when one is
  above 0, through the store's "orders" notification group.
- **Not in this section:** the "L'enseigne et le magasin" block in Boutique (still in `/setup`), the dashboard's
  Réglages tab (delay, automatic rules, ready replies: slice 9), freeing a deleted account's number (moderator screens).

## Build section 9a — "Ma boutique": Aujourd'hui, Livraison, Réputation, Réglages (2026-10-06)
Contract: `docs/contracts/section-9a-dashboard.md`. Schema by the lead (migration 0039: the carrier's money paid back
per parcel, the day a returned parcel came back, a store's automatic rules and its Monday summary), backend by two Sonnet
helpers (A: the queue of the day, the search bar, the rules and their effects, the Monday summary; B: the delivery board,
"payé" / "revenu", reputation month by month), the screens by the lead.
- **One frame for every tab** (`@/features/shell` `DashboardFrame`): the search bar (Ctrl K), the nine tabs in their
  four colour groups (data: `shell/dashboard/data.ts`; a tab not built yet is hidden), the tab's job line and its
  sections (kept in the address as `?sub=`). Produits and Commandes now use it. "Ma boutique" opens on Aujourd'hui.
- **Aujourd'hui** is a queue of facts with deadlines, on a time ruler: orders to confirm (they cancel themselves),
  orders to ship, disputes to answer (the turn's deadline), product questions, reviews to answer, "tout s'est bien
  passé ?", low stock, a "call before" reminder. Each task opens the place where it is done; "Oui, tout s'est bien
  passé" is answered in place. No buyer's phone or address ever.
- **Messages** is not a second inbox: the tab opens the Messages page.
- **Livraison** shows what TrustLinkTN knows, never money it holds: parcels on the way, returns ("le colis est
  revenu"), the cash each carrier still holds ("payé" when the carrier paid it back). The zones and fees are shown;
  they are edited in the set-up page.
- **Réputation** shows the public tier (the evidence state, never a score), six months of facts, the disputes, the
  reviews (answered in place) and the trust cards. A review with a label word stays hidden here too.
- **Réglages**: the shop's words and address, the automatic rules (they apply: confirm by itself when in stock, a
  message at shipping, a reminder to call before shipping to chosen governorates, a photo asked before sending), the
  alerts (Paramètres › Notifications), the ready replies. The Monday summary goes at 9 h (Tunis), the morning one at 8 h.
- **The demo keeps "confirmer toute seule" off** (the end-to-end order flow confirms by hand); the presenter turns it
  on live.
- **Not in this section (9b):** Analyse and Audience (DSH-4, DSH-5), Marché and Veille (DSH-6, DSH-7), Stock and Sorties
  (DSH-8); also not built: "plus tard" on a task, the counts on the tabs, the right column of Aujourd'hui, editing the
  zones, hours, type, hashtags and FAQ here (still in `/setup`).
- **Aujourd'hui as drawn** (reworked the same day after comparing it with the drawing, the user said "not finished"):
  the store chip with its public level and "Voir comme un acheteur" on the title row of every tab, "+ Produit" next to
  the search bar, the numbers on the tabs (red for Aujourd'hui and Réputation), the hero ("16 choses vous
  attendent." and the most urgent one), "Depuis hier HH:MM" (orders, questions, reviews, parcels delivered), the four
  tiles as drawn (orders today against yesterday at the same hour, to ship, the cash with the carriers, the reply time
  its page shows), "Confirmer" / "Refuser : plus en stock" done in place, the ruler's dotted line and dates, and the
  seven days of orders on the right. Backend by the lead: `GET /me/store/today/glance`, `GET /me/store/tab-counts`.
  **Left out on purpose:** the buyer's "fiabilité" line in the queue (a store sees a buyer's record only inside a
  confirmed order, logged), the guided tour, "+ Commande hors Marché" (no order-book form yet), J / K keys; "Chez les
  boutiques suivies" and "Analyse ›" come with 9b.

## Build section 9b — "Ma boutique": Analyse, Audience, Marché, Veille, Stock, Sorties (2026-10-06)
Contract: `docs/contracts/section-9b-dashboard.md`. Schema by the lead (migration 0040: who-less product views, Marché
searches), backend by two Sonnet helpers (A: views, the four answers, audience; B: close products and prices, the demand,
hashtags, the watch, stock, reception, releases, the "close product cheaper" alert), the screens by the lead, each
compared with the drawing.
- **Views are counted, never who:** the Marché records the cards a page shows and the product windows opened; the server
  keeps a keyed hash of the account or the device (`X-Device-Key`), counts a person once per place for 30 minutes and
  never counts a store's own views. A cell under 5 people shows "moins de 5" and gives no number.
- **Analyse answers four questions** (where money is lost, what sells, as pictured, the carriers) for 7, 30 or 90 days,
  against the period before, with orders per day and per hour. Returns are counted by governorate and by the reason
  written on the "returned" move.
- **Close products** are other open stores' products of the same category with similar names (no embeddings: words in
  common, small spelling slips allowed). Prices are public prices; nothing here changes anyone's place on the Marché.
  When a close product goes under one of mine, I am told once per pair and day (`market.close_cheaper`).
- **The demand** shows what buyers search (3 times at least), what finds nothing, sold-out sizes with a waiting list and
  saves by category (only where at least 3 stores sell); no account, no device in the logged searches.
- **Stock** shows each cell's stock, the last 14 days' sales and the days left; a reception adds several quantities at
  once and tells the waiting list. **Sorties**: scheduled products and how the last ones started.
- **Not in this section:** the drawing's "Vous et votre catégorie" (category medians of reply time, delay, as pictured),
  the preparation delay setting, a daily aggregate / purge job for the views, the reason chips on the "returned" move,
  the store page's views (only the Marché records them so far).
- **A shipped order now says what happened** (added after 9b): "Livré" or "Le colis est revenu" with its reason (data `RETURN_REASONS`, the codes of `analysis_return_reasons`), so Analyse can count the reasons; before, a store had no button after shipping.

## Build section 9c — what the drawings show and the build had left out (2026-10-07)
Contract: `docs/contracts/section-9c-drawn-gaps.md`. The open questions that asked "it is drawn: add it?" are built as
drawn (an approved drawing is the answer); the choice taken for each is written in `docs/open-questions.md`. Schema by
the lead (migration 0041: the lookups `preparation_delays` and `order_channels`, a product's delivery terms, the daily
totals of product views, an order's parcel photo and channel), backend by four Sonnet helpers (A: commerce, B: numbers,
C: small gaps, D: more drawn gaps), the screens by the lead.
- **A product's delivery terms** (product window, "Livraison"): a preparation delay (24 / 48 / 72 h, made to order),
  free delivery (the store pays: an order whose every line is free has no fee), an exchange within 7 days, own delivery
  and pick-up (null = as the store; true only when the store has that mode). The Marché's window says them in one line.
- **"Ma boutique › Commandes" is the drawn board**: five columns (à confirmer, à préparer, chez le livreur, attend
  l'acheteur, terminées), Marché and order book together, filtered by source and governorate; the list stays as "Tout
  le carnet" (`?view=list`). No buyer record on the board (a buyer's record is shown only inside one confirmed order,
  logged). "Mode préparation" packs today's parcels with the private photo before shipping (`orders.parcel_photo_
  evidence_id`, seen by the store and staff, by the buyer only once a dispute is approved). "Imprimer l'étiquette"
  prints the reference, the product, the city and the cash to collect: never a phone or an address.
- **"+ Commande hors Marché"** types an order-book order: where it was taken (lookup `order_channels`), the buyer's
  number (with "Vérifier": the existing buyer report, logged), the product, the WhatsApp text; the buyer confirms with
  a word, as for every order-book order.
- **"Visite guidée"**: one step per tab, `?tour=<n>`; the Messages step stays on the page (Messages is its own page).
- **"Vous et votre catégorie"**: my reply time, delivery days and "comme sur la photo" against the median of my main
  category's stores (verified, open, a finished Marché order in 90 days), with the 10th and 90th percentiles as the
  range; under 5 stores: no median. No other store is named; the Aujourd'hui tile shows the reply-time median too.
- **Product views are folded after 180 days** into daily totals (Analyse and Audience compare up to 90 days with the
  90 before, so 180 keeps them exact).
- **A product shared in a community post** shows as its big card or mini line (feed, post page, store page); a store
  shares from "Ma boutique › Produits" ("Dans une communauté"), the composer shows the card first. Its views count as
  `community_post`.
- **Also built:** photo search on the Marché, "Suivies" (products of the stores I follow, newest first, signed in), the
  Marché's right column (my questions to stores, seen lately, links to saved things), "Suivis" in Mes litiges, the
  store's facts on an order's "La boutique" card, last message + unread on Mes commandes, correcting a tracking number
  (logged in the order's events), the owner's "Ajouter un produit" and "Publier depuis votre page" on the store page.
- **Reviews as drawn (REV-1, choice taken):** stars, "comme annoncé", a text and up to 3 photos after a received Marché
  order (30 days), one store answer, "utile" votes (never on tiers, facts or ratings), filters "Avec photo" / "Pas tout
  à fait comme annoncé" and "Les plus utiles"; a buyer's photo shows only once a moderator checked it. The older
  four-criteria ratings stay as they are; the rating fact reads both shapes.
- **"Achat vérifié" is real now:** a product shared in a post carries it when the writer received that product in a
  finished Marché order (never for a store sharing its own product).
- **Video evidence:** OpenCV reads its duration, size and 6 private still frames; faces found on them are suggestions a
  moderator decides (a record only: a video is never public and is published as-is after a moderator looked at it).
- **Masking proposals from words:** phone numbers, e-mails, handles and address lines read on a screenshot become
  suggested boxes with a label; nothing is masked without a moderator.
- **Every notice is declared:** a test reads every `notify_user` call; 15 notices that stayed in the app now also go
  outside it by their group (`bell_only` keeps one in the bell).
- **Smaller ones:** a closed store's products stay in baskets as "plus en vente"; the morning summary counts
  order-book orders and has its own sentence; demo communities have French names; "Traduire" without a key gives the
  Derja plain reading; a moderator can free a deleted account's number; the owner previews a store in preparation;
  "Afficher le numéro" (logged); "Retirer tout ce qui n'est plus en vente"; her own files in "Mes données"; the old
  e-mail is told of a change; a new sign-in alert passes quiet hours; the order's conversation goes with a claim.
- **"Ma boutique › Messages" is one inbox** (DSH-3): order messages (private), questions and comments on the products,
  reviews (public answers), filtered as drawn; each answer goes through its own place's service and rules. "Proposer
  une réponse" fills the box from the store's own FAQ, its ready replies or its delivery fees (the AI only with a key);
  nothing is ever sent by itself. The Messages page stays the place of every conversation.
- **A proposed day:** "Je ne serai pas là" shows on both sides of the order; the store takes the day or sets another,
  and the buyer is told the new expected day.
- **The set-up's editors open in place** after opening: "L'enseigne et le magasin" in Paramètres › Boutique, the zones
  and fees in Livraison › Zones (open questions 55, 65). Paramètres also gets "Réduire les animations", one switch per
  channel for every notice, and a store's "code SMS pour les actions sensibles" row.

## Build slice 10 — the moderator pages (2026-10-07)
- **Built without a drawing**, at the user's request ("make it meet all the other pages"): the moderator pages take the
  look of "Ma boutique" (the same frame: a search bar, tabs in four colour groups with counts, the job line with the
  section's parts). To compare with a moderator drawing when one exists.
- **One frame, twelve sections** (`ModerationFrame` in `src/features/shell`): Décider (Vue d'ensemble, Réclamations,
  Preuves à masquer, Recours), Membres (Tickets, Comptes, Communautés), Commerce (Marché, Avis, Boutiques), Plateforme
  (IA, Système). "Modération" shows in the left menu for staff only; the account card names the staff role.
- **Every staff route of the API is reachable from a page** (one feature folder per area, `src/features/mod-*`), with
  split views (the list and the opened case), keys (J / K, Enter, one key per main decision), filters with counts,
  required written reasons, confirmations before what cannot be undone, links between the pages.
- **The system section is where the platform is edited without code**: settings rows with the input of their type and
  "back to default", the lookup lists, carriers and their representatives, jobs, the audit log, tools.
- **The trust score number** shows on staff pages only (tiers to confirm, the target of a claim), never elsewhere.
- **Desktop first**: the phone version of the moderator pages comes later (the user: "no phone version now"); the
  moderator e2e specs skip the phone project.
- **One short form for ids** on staff pages (`src/lib/ids.ts`): the random tail of a UUIDv7, not its time head.
- **Demo:** every moderator queue has items (`app/demo/moderation.py`, scenes M1-M15 in the demo script); a demo
  persona `admin` (role admin) signs in like the others; claim evidence shows the fictional carrier ColisExpress.
- **"Remplir depuis ma page" (STO-8, 2026-10-08):** a store whose page elsewhere is proven gets its line, categories,
  hashtags and (when it has none) its logo PROPOSED from the latest reading of its page; nothing is saved until the
  store says so; never for a store born here. The rules (category words, page noise, ages) are settings rows.
- **Words for every list (migrations 0044-0045):** every lookup list a user or a moderator sees has its words in fr /
  ar / en in the database; the pages read them for their language and keep their own richer wording where they have it.
- **No phone versions of the web pages (the user, 2026-10-08):** a dedicated phone app will be built later, only
  when the user says so; the web pages stay desktop-first (they keep working on a phone, no phone drawings).
- **Label words unchanged (the user, 2026-10-08):** "guilty" / "coupable" stay blocked in the AI brief only, not in
  community posts.
- **YuNet face detector (final touch, 2026-10-08):** every face suggestion (evidence photos, video still frames,
  community pictures) goes through one function, `services/faces.py`: OpenCV's YuNet (`cv2.FaceDetectorYN`, OpenCV
  4.14, model `app/assets/models/face_detection_yunet_2023mar.onnx`, MIT, from the OpenCV Model Zoo, kept in git so
  the demo runs offline). Engine, model file and thresholds are settings rows (`image_face_*`: score 0.7, NMS 0.3,
  pictures scaled to 1920 px first). The old Haar cascade stays as the fallback (model missing or broken, YuNet
  failing on a picture, `image_face_detector` = `haar`). Still suggestions only: a moderator confirms every box.
- **Arabic in receipts (final touch, 2026-10-08):** the receipt PDF prints every text from people (store handle,
  product names and options, payment wording, carrier, tracking number) in its own script: Noto Sans (Latin) with
  Noto Naskh Arabic as its fallback, shaped by HarfBuzz (fpdf2 `set_text_shaping` + `set_fallback_fonts`), so Arabic
  joins and runs right to left inside a line and one line can mix both. Labels stay French (a receipt has no
  language yet). Fonts (OFL 1.1, Google Fonts repo) live in `app/assets/fonts/` with a README; they are static
  Regular / Bold instances of the upstream variable fonts (fpdf2 needs ~5 s per receipt to build them from the
  variable files, 0.01 s from the static ones). Which fonts and in which order is `fonts.json` (config, not code).
  Missing font file, broken file or no uharfbuzz: the receipt still renders with Helvetica and "?" as before, with a
  logged warning. Long names are cut to the column width with "…" (was 48 characters).
- **PaddleOCR engine (final touch, 2026-10-08):** `OCR_ENGINE=paddle` reads evidence with PaddleOCR 3.4 (CPU,
  `services/ocr_paddle.py`): detector `PP-OCRv5_mobile_det` + the Arabic recognizer `arabic_PP-OCRv5_mobile_rec`
  (Arabic, Latin with French accents, digits on one line), models named in settings, downloaded once from
  PaddlePaddle's official host (Apache-2.0). Same words and boxes as RapidOCR (`ocr.words_from_lines`), so masking
  proposals, label rules and the AI checks are unchanged. Optional install (extra `ocr-paddle`: paddleocr 3.4,
  paddlepaddle 3.2 — 3.3 breaks oneDNN on Windows, newer paddleocr would downgrade numpy); its opencv-contrib build
  is blocked (it breaks the headless `cv2`) and the adapter lets PaddleX use the headless one. Package missing or
  models failing to load: RapidOCR reads, with a warning. **Default stays `rapid`** until the real screenshots are
  benchmarked: on 27 drawn screenshots (`docs/ocr-benchmark.md`) PaddleOCR reads Arabic (97% against 0%), keeps
  words apart (90% against 34%) at the same speed, never invents a phone number, but costs ~480 MB of RAM and a
  ~460 MB install; numbers written after Arabic words are weak for both (RapidOCR reverses their groups into a wrong
  number, PaddleOCR often drops them).

## Phone app — push notifications (2026-10-16)
- **Push is a fourth channel, `push`, next to the bell, WhatsApp and e-mail** (the groups file and Paramètres >
  Notifications), with the same rules: per group on / off, held until the end of the quiet hours, the sign-in alert
  sent at once. **On by default in every group** (the phone asks for permission first; she can switch it off per
  group). It goes only to a phone registered with a live sign-in (`push_devices`, migration 0047: one Expo token per
  sign-in, one live row per token, stopped and kept on sign-out, a device signed out, the others signed out, a
  suspension, an account deletion asked for, Expo's `DeviceNotRegistered`); no phone = no job. The push is the bell
  on the phone: it carries the group's neutral sentence (never a name, a number, evidence or a label) and the page
  to open (`data.url`, the website's path built from the payload's ids, the same order as the bell's links), sent
  through the outbox job `notification.deliver` (Expo Push API, batches of 100, network errors retried by the
  outbox). For `claim.approved` the push goes with the bell; the dedicated WhatsApp sender never sends it.
  Settings rows: `push_enabled`, `push_ttl_seconds` (1 day), `push_devices_per_user_max` (10); `EXPO_ACCESS_TOKEN`
  optional. Expo's later push receipts are not read yet.

## The holes' product decisions: one rule for both kinds of store (2026-10-16)

The user, on the 13 open decisions ("Holes found 2026-10-16"): "be smart about this, be fluid between the
platform-based shops and the outer shops". The rule taken: **a store with a page elsewhere (Facebook,
Instagram, TikTok, Tayara) and a store born on TrustLinkTN get the same tools and the same weight of facts**;
neither is second-class. What it decides:

- **Evidence strength (built 2026-10-16):** each claimant file gets its level from the automatic checks
  (`services/evidence_strength.py`, run with the checks): 2 when the reported number / store / wallet /
  company or the claim's amount is read in it and it shows no edit sign and was not reused; 3 when it shows a
  TrustLinkTN receipt number of the reported store (the same registry for order-book and Marché receipts) or
  the server made it (an order's record); else 1. Before, only Marché/order-book records reached level 3 and
  nothing reached 2, so claims about stores outside the platform always weighed less.
- **Proof locker + unboxing / packing recorder:** to build (no drawing, in the existing look): it gives a
  buyer of a store outside the platform what a Marché order records by itself.
- **Directory of verified stores:** to build: both kinds in one opt-in neutral list ("Vérifiée" and
  "Vérifiée sur TrustLinkTN"), the same order rules.
- **Marketplace listing link -> seller:** to build: Vérifier answers for a store link from any platform.
- **Identity links and leaked-report tracing (staff tools, built 2026-10-16):** they serve both kinds
  of store. "Modération › Identités" (`/moderation/identity/*`): the suggested links (shared photos,
  and now the numbers / store links / @handles read in a claimant's evidence: reason
  `found_in_evidence`, never her own number, at most `identity_evidence_links_per_claim` per claim)
  wait for a moderator, who confirms (the groups merge) or refuses (kept removed, never proposed
  again), finds a group (a full number in a POST body), reads it with its numbers in full (the view
  is logged), links two identifiers or removes a link (the group may split); every decision has a
  written reason, in `cluster_actions` (new kinds link / unlink / confirm / reject) and the audit
  log. "Modération › Rapports acheteurs" (`/moderation/buyer-reports/*`): a report's watermark code
  traces to the account and the store it ran then, the number (masked) and its checks against its
  orders; staff revoke the account's buyer reports through a new sanction kind
  `buyer_checks_revoked` (the store is told, reads the reason in Paramètres and can appeal; its
  other lookups stay; staff give them back), and a nightly scan through the outbox flags accounts
  whose buyer checks of 30 days reach 20 and pass 5 x their orders (settings
  `buyer_check_flag_*`). Migration 0053.
- **Message box in the order page, footer pages (rules of disputes, who sees what, help):** to build.
- **Kept as they are:** public files are photos only (a video is never public); the public pages built
  without a drawing stay as built (polished the same day); a recycled number keeps its old reports (choice
  9c-b) until identifier periods are built.
- **Still the user's call:** installing ffmpeg (a download), real SMS / WhatsApp codes (they reach real
  phones), the four app packages.
- **Linked pages (built 2026-10-16, the user: "give the stores born here the ability to link their social pages
  and verify them, synchronized with everything"):** a store born on TrustLinkTN proves its Instagram /
  Facebook / TikTok / Tayara page with the same code as any store (Paramètres › Boutique "Ajouter une page
  ailleurs"; the set-up's open view now offers it: "Vos pages ailleurs"). A proved page joins the owner's
  identity group (its facts join the store's), shows on the store page as a confirmed account, on the facts
  card as another page of the same owner, and leads to the store: `GET /public/stores/by-profile/{id}`
  answers a linked page with its store (`linked: true`, `name`), so Vérifier says "Cette page fait partie de
  la boutique X sur TrustLinkTN" and every link that only knows a page id (disputes, cards, posts) reaches the
  store's page. For every store: verifying one more page never changes which store the account runs (the
  page the store was set up on stays "my store"; before, the newest page took over and Ma boutique emptied).
  Demo: Safa Créations' Instagram.
- **Proof locker + recorder (built 2026-10-16):** "Mes preuves" `/proofs` (no drawing, the look of "Mes
  commandes"): a purchase is a Marché order, an order-book order or a purchase outside (store link and / or a
  few words, the day, a private note); its files are the account's own evidence rows, kept before any problem
  and attached to a claim or a reply in one tap ("Depuis mes preuves": the same file, no re-upload; once in a
  claim a file stays there). A store keeps its orders' packing videos the same way ("Mes envois"). The
  Vérifier proof of purchase shows in the locker (each receipt rating gets its purchase; migration 0052 does
  it for the older ones) and can take a kept receipt. The recorder: the server opens a capture session (its
  time, a one-time nonce), the browser films (MediaRecorder, WebM or MP4, `proof_video_max_seconds`), the
  upload is asked within the longest recording plus `proof_recording_grace_seconds`, the bytes are checked
  and their SHA-256 kept with the two server times; the file is `captured_in_app` and at least level 2 while
  no check finds it edited or reused and the video is no longer than the server's window (bytes someone else
  already sent are kept but never marked). Packing is filmed while the order is in
  `proof_packing_order_states` (confirmed, shipped), like the photo before shipping. Videos stay private.
  Limits and lists are settings (`services/proofs/settings.py`).

## The guide "Premiers pas" (2026-10-16)

The user: "when a user first signs up, of any kind, a full guide about the important things of the website,
extremely professional; users can get rid of it; synced and adapted to our platform; show it in the demo (I
will turn it off)". Approved choices: lit-up parts on the real pages (not a slideshow); the essentials first
(6 or 7 steps), then optional chapters ("Pour aller plus loin"); one guide replaces the home tour and the
"Ma boutique" tour; "Plus tard" comes back at the next sign-in, at most 3 times; the phone app has the same
guide; demo accounts see it (a setting turns it off). Contract: `docs/contracts/guide.md`.

- **Tracks:** the server computes the account's track each time: `buyer`, `store_pending` (a store not
  verified yet: verify first, then a buyer's steps, since it has a buyer's rights until then), `store` (a
  verified store, with its kind: a page elsewhere or born here; a store born here also gets "Reliez vos pages
  ailleurs"). A store that finished the guide before being verified gets its chapter once, when verified.
- **The steps** are one data list (`frontend/src/features/guide/data.ts`, shared with the app by `pnpm sync`):
  a step is a real page, the part it lights (`data-guide` / `useGuideAnchor`) and two lines of facts. Adding a
  step is one item, its words and one anchor.
- **State on the account** (`user_guides`, migration 0055): new, active, later, dismissed, finished; the step
  reached and the chapters done, so the website and the app resume at the same step. "Plus tard" belongs to a
  sign-in (the refresh tokens' family), not to an access token that rotates every few minutes.
- **Never by itself** for staff, on the ordering page, over another open window, or with the setting
  `guide_auto_start` off (Système › Réglages: the switch for the demo). Always reachable: the account menu
  "Guide de démarrage", Paramètres › Aide "Revoir le guide", Ma boutique's "Visite guidée".
- **Demo:** the seed leaves the guide new for every persona (it opens on each first visit); `--guide-seen`
  closes it for all (the e2e copy uses it). The e2e `signInAs()` closes it too.

## AI evidence: cited words, signs inside the picture, injection tripwire, PDF pages (2026-10-19)
- **Cited words:** the target, amount and dates checks keep, per file, the OCR line ids they matched and what
  they read (`data.cited`; a phone number is never repeated). The moderator's cite chip opens the evidence
  viewer with those lines boxed; checks stored before keep the file-level cite. A box is a whole OCR line.
- **Signs inside the picture** (`services/forensics.py`): status-bar clock earlier than the latest message time,
  an OCR line whose error level stands out (JPEG re-saved at several qualities, luminance), a chat or call-log
  screenshot whose size is no phone screen's. Signs, never verdicts: a separate check `screenshot_signs` that
  is not required, does not lower a file's strength level and only lowers the fast-track confidence; staff only
  (never on public disputes). Thresholds and lists are settings (`forensics_*`).
- **Prompt-injection tripwire** (`services/ai/injection.py`, phrases in `data/injection_patterns.json`): a fact
  `no_instruction_text` for the moderator (never a block); the external AI is not asked about that item (router
  reason `instruction_text`, the rules decide); no silver training label from a poisoned text; a counter on the
  AI dashboard.
- **PDF evidence:** the worker renders the first pages (`pdf_render_max_pages` 5, `pdf_render_max_side` 1600 px)
  with pypdfium2 and reads them with the local OCR, so the checks read PDF receipts and a pending PDF is waited
  for like an image. Parties and staff read the rendered pages; the PDF file itself goes only to staff (behind
  a warning, logged) and back to its uploader; the order records TrustLinkTN makes itself stay files. A claim
  still needs a photo. Replaces "Video / PDF: manual
  review for now" above for PDFs. Not yet: community reply files (PDF) are still served as files.

## Coordinated claims and the score explained (2026-10-19)
- **Score version v2.** The formula per claim is unchanged; what changed is who counts as one reporter, so
  the version moved from v1 to v2. The breakdown now keeps each claim's five factors (type, evidence,
  credibility, outcome, age) and whether it is the claim that counts in its group, each group's reporters,
  reasons and links, the raw sum and the alerts holding the top tier. Staff only, as before.
- **New joins** (all settings rows): a network address shared within `score_ip_window_days` (30) only when at
  most `score_ip_max_accounts` (5) accounts used it, because mobile operators put many people behind one
  address; accounts created on one address within `score_created_together_hours` (24), same cap; a
  near-identical photo in claims about the same target. Filing now keeps the address as a keyed hash
  (`claims.filed_ip_hash`, migration 0060); sign-up already kept it on the code challenge.
- **A photo match needs the same words.** Measured on the demo images: two receipts of the same payment app
  with different amounts are 0 to 2 bits apart by pHash, two different chats of the same app 6 bits apart, so
  pHash alone would join real, independent victims. The join also needs the words read on both files to match
  (character trigrams and the numbers, `score_photo_words_min_share` 0.9), and only files of claims about the
  target being scored count (two stores' monthly statements of one carrier are not a ring).
- **Watcher alerts hold the top tier.** While a `claim_spike` or `sybil_filing` alert is open on the target,
  "Corroborés" is not proposed (`score_hold_alert_kinds`); a tier already confirmed stays. Nothing is hidden or
  unpublished.
- **What if** (`POST /moderation/scores/{cluster}/{side}/what-if`): staff leave claims out or try settings;
  nothing is saved.
- **Tests:** every test account signs up from the test client's one address, so `tests/db/conftest.py` sets
  `score_ip_max_accounts` to 0 by default; the tests of the network join set it back.

## Recycled numbers (2026-10-19)

Tunisian operators give an unused number to someone else. Until now the person who signed up with a number
became the respondent of every claim ever filed about it, and once a claim was past "submitted" she could open
the claimant's original files (chats with another person's name, number and address). The recommended choice
of improvement 24 is taken (docs/improvements.md):

- **A claim about a number belongs to its holder at the time.** An account is the respondent of a claim about
  its phone number (or a wallet linked to it) only if the claim was filed after the account proved the number,
  minus a short grace (setting `phone_holder_grace_days`, 2 days: a person reported just before signing up to
  answer still answers). "Proved the number" = the day of sign-up (the SMS code comes before the account), or
  the day of a phone change confirmed by its code (`users.phone_since`, migration 0061; empty = the sign-up
  day). One rule in `services/parties.py` serves every place that asks who answers a claim: the thread, its
  files, "Mes litiges", the notices, the home page.
- **Older claims show only as a count.** Her own number in Vérifier says "N signalements datent d'avant que ce
  numéro soit à vous (le <date>)": no text, no file, no thread. They stay with the number: lookups by others
  and the trust score still count them (choice 9c-b is unchanged here; identifier periods, improvement 25, are
  the next step).
- **Risk accepted:** a person reported more than 2 days before signing up does not see those claims until a
  moderator links them (the "Je réponds pour ce numéro" request of improvement 24 is not built yet).

## Phone app offline copy and the shared order logic (2026-10-19, improvements 32 and 34)

- **Offline copy (phone app only):** `mobile/src/lib/offline` keeps the last answer of Mes commandes, each opened
  order (the buyer's own view) with its store's public facts, Vérifier's Mes vérifications and the store reports
  opened there, and the Mes litiges list. App-private storage (`expo-file-system`, the document folder;
  localStorage in the web preview). On a dropped network (status 0, `network_error`) the screen shows the copy
  with "Hors ligne · données du <jour> à <heure>" and its actions off; a 5xx or a 404 is never hidden behind
  it. A cold start without network opens the copy and retries the session when the app comes back to the front.
- **Never kept:** a store's view of an order (the buyer's record, phone and address: each display must stay
  logged), phone lookups, claim details and evidence files, staff screens, anything of another account. The
  copy carries its owner: it is wiped at sign-out, on an account switch, and when the switch "Copie hors ligne
  sur ce téléphone" (Paramètres › Confidentialité) is turned off. At most 30 orders, 30 store facts and 20
  store reports (`OFFLINE_LIMITS`, a data list).
- **Shared order logic:** the ordering page's form and view (`frontend/src/features/checkout/flow.ts`) and one
  order's view and "what each side may do now" (`frontend/src/features/orders/flow.ts`) are pure functions,
  tested once with Vitest and synced to the app (`checkout-orders/shared.json`). The screens of both clients
  are cut into parts under about 400 lines; ESLint warns from 600 lines. The backend's `demo/seed.py`,
  `services/ai/brief.py` and `api/v1/community.py` are split the same way (scenes, brief parts, sub-routers),
  with the same behaviour and the same OpenAPI.

## Staff accounts and the staff console (decided 2026-10-27, built from 2026-10-28)

- **Staff never sign up.** The system's owner creates each admin and moderator account and gives it an e-mail and a
  password (the CLI for the first admin, then admins in the console). A staff account has no phone. This is the one
  exception to the hard rule "accounts come from the sign-up form": a user account never becomes staff, a staff
  account never becomes a user.
- **Second step: an e-mail code, opt-in.** After the first sign-in the console asks the staff member to turn on a
  6-digit code sent to the account's e-mail; it replaces the SMS code of the old staff sign-in. An admin can turn
  it off for a member who lost access.
- **A dedicated console**, not the user app: its own frame, sign-in page, dashboard and admin sections (staff
  accounts, system, AI), synchronised with the platform's design (same tokens, colours, fonts, motion) with the
  rank plainly visible as a control point. The 20 moderation pages and their API are reused; the URLs stay
  `/moderation/...`. Contract: `docs/contracts/staff-console.md`.

## The bio receipt after a store check (2026-11-16)
Decided with the user: once the automatic check finds the code, the sign-up page (website and app) shows what it
read on the store's page (the screenshot it took, the page's title and bio, when it read it) as a receipt, not a
step that blocks: the code already proves ownership.
- "Ce n'est pas mon compte" (asked once more before it acts) undoes that verification at once: the ownership period
  ends (`ended_reason = owner_withdrew`), the challenge becomes `withdrawn` (migration 0068), the owner link and the
  business number go as when a store changes owner, and the account keeps a buyer's rights.
- The picture is a close-up of the page's header (logo, name, numbers, bio: `snapshots/<id>-bio.png`, taken at twice
  the pixel density), shown full width with no tap; pages without a known header fall back to the full
  screenshot. Pop-ups (a captcha box, a login window) are hidden before the pictures are taken: the page was
  already read, nothing on them is touched.
- The page's own profile picture (the file, not a crop of the screenshot; TikTok's from its page data when there is
  no `og:image`) becomes the store's logo as soon as the code check verifies it, only if the store has no logo yet
  (logged in the store's changes, changed by its owner). It shows everywhere a logo shows, starting with the
  card beside the sign-up; the owner changes it in "Mise en route" or the store settings. Done by the worker
  after the check and again once the picture is copied (`StorePrefillService.adopt_page_picture`).
- API: `GET /stores/ownership/{id}/receipt` (the user who started it; the screenshot is a short-lived link) and
  `POST /stores/ownership/{id}/withdraw` (only the check that made the user the owner, `409 challenge_closed`
  otherwise).

## The wrong kind of proof and each file's dates (2026-11-26, checks@v4)

Decided with the user: a moderator who asked for more evidence found the same chat screenshot filed as both the
conversation and the photo of the item, and nothing had noticed.
- **The same file twice in one claim is refused at upload**, a plain rule, no AI: `POST /evidence/{id}/complete`
  returns `same_as_id` (the uploader's own earlier upload with the same SHA-256) and the claim window refuses the
  file when that id is already one of its proofs ("it is already proof P1"), on the website and in the app.
- **A screenshot in the photo-of-the-item slot is a warning, never a block** (the AI never blocks a person).
  `GET /evidence/{id}/mask-suggestions` gives `looks_like` (screenshot | photo) from plain facts: a
  screen-shaped picture (setting `forensics_screen_ratios`), at least 80 characters of text read, no camera
  data in the EXIF. The window offers "File it as a conversation" or "Keep it as a photo". The claim windows now
  ask for up to about a minute (30 polls) because a large picture can take 20 seconds to read.
- **New check `kind_matches`** (weight 1): an item photo that looks like a screenshot, or the same file twice,
  fails it, and it is added to `ai_fast_track_blocking_checks`, so such a claim never goes fast; a moderator
  decides.
- **New fact-only check `dates_by_file`** (weight 0): for each file, the date read in it (OCR) and, for an item
  photo or an unboxing / packing video, the day it was taken (EXIF `DateTimeOriginal`, the video's creation
  time), with the gap to the incident date. A photo taken before the incident, or any date far from it, is
  pointed out. It never stops the claimant; the moderator page lists P1, P2… with their dates.
- The date reader also reads English month-first dates ("Jul 18, 2023", even glued by the OCR: "JUL18,2023").
- `checks@v3` becomes `checks@v4` (fourteen checks). The report (chapter 4, Table 4.7, appendix) still says v3
  and twelve checks.

## A photo of the item must show a product (2026-11-26, exception to "the AI never blocks")

Decided by the user: a picture filed as "Photo of the item" that shows no product (a screenshot, a receipt, a
document, a selfie) is refused, not only flagged.
- How it is seen: the CLIP image model already used for similar photos, plus the CLIP text model
  (`Qdrant/clip-ViT-B-32-text`, downloaded with the user's approval into `backend/data/models`). The picture is
  compared with short descriptions: product ones ("a photo of shoes or boots", "a photo of a bag"…) and other ones
  ("a screenshot of a chat conversation", "a payment receipt"…); the share of the product ones is kept in
  `extracted_fields.product.share`. Settings: `product_photo_check_enabled`, `product_photo_kinds`
  (`item_photo`), `product_photo_min` (0.5), `product_photo_prompts`. Measured on 25 pictures: products 0.98 to
  1.00, screenshots and receipts 0.00 to 0.17.
- What happens: the worker checks the picture after upload; `mask-suggestions` gives `looks_like: no_product`;
  the claim window removes it with "it shows no product. Add a photo of the item you received". The server also
  refuses a claim or a thread entry holding such a file (`422 not_a_product_photo`).
- When the check cannot run (model missing, still reading), nothing is refused. A video is not checked yet.
- This is the one place where an automatic model blocks a person's file. It never decides a claim, an outcome or
  a sanction.

## Approving a claim answers at once; shoe sizes for any fashion product (2026-11-26)
- Approving a claim (and adding an entry to a public dispute) no longer waits for the AI that looks for person
  names in the texts: that look runs in the worker (outbox job `claim.names`). The rule-based name finder still
  masks names at once, so a public page never waits on the AI. The approve went from about 20 s (Gemini slow or
  failing, then the fallbacks) to under a second.
- In the product form, a fashion product has a size choice: "Taille" (XS–XXL) or "Pointure" (35–46). The type
  picks the default (Chaussures → Pointure), the store can change it; switching clears the sizes already chosen.
  The saved product keeps its choice. Shoe sizes 35 and 46 added (migration 0069).
