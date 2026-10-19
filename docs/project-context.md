# TrustLinkTN — Full Project Context

Consolidated from the brainstorming sessions. This is the source of truth for vision, rules and design decisions.

> **2026-10-02:** the drawings changed some principles (public disputes against stores and delivery companies, the
> Marché, two kinds of verified store, conversations, tickets). Section 2 is updated; for the rest, the hard rules
> in `CLAUDE.md` and the newest sections of `docs/decisions.md` win over older text here.

---

## 1. What TrustLinkTN is

A cross-platform **scam and abuse reporting platform** for Tunisian online commerce (Facebook Marketplace & Pages, Instagram, TikTok, Tayara, WhatsApp-based selling).

- It is **not a payment or delivery service**: no money ever passes through the site and delivery stays the store's. It sits on top of the platforms people already use, and since 2026-10-01 it has a **Marché** (products of verified stores, orders paid at delivery only).
- **Main focus: reporting scammers and abusers** through evidence-backed claims and controlled dispute threads.
- It is **two-sided**: buyers report sellers AND sellers report buyers (refused COD parcels, fake orders, abusive returns — a real problem for Tunisian delivery sellers).
- It is a **PFE (final-year project)** but must be built for real, at full potential — nothing mocked in the final version.
- **Legal/compliance work (INPDP, Law 2004-63, Decree-Law 54, cross-border data rules) is parked for later.** Protective product design (no labels, redaction, right of reply) stays in.

---

## 2. Non-negotiable product principles

1. **We never label anyone.** No "scammer", "fraud", "guilty", no verdicts — in the UI, in AI output, and user text containing such labels is flagged. We show facts: claims, counter-claims, evidence, resolutions.
2. **No claim without proof.** Every claim AND every entry in a thread (response, rebuttal) requires evidence. Required evidence depends on claim type.
3. **Claims are threads, not accusations.** The claimed party can respond in plain sight after verifying who they are (phone OTP, store ownership, or as the buyer).
4. **Threads are extremely controlled:** only the two parties + moderators post; capped rounds; immutable entries; every entry needs its own evidence; toxicity filtering.
5. **Public states (changed 2026-10-02).** Anyone with an account can file: there are no "established reporters". A dispute against a store or a delivery company goes public as **Non vérifié** once the automatic proof checks pass (weight 0), **Revue finale** after an AI fast-track (weight 0), and **Vérifié par un modérateur** after review (counts). Masked text may be public at once; masked copies of files only after a moderator checked the masking. Corroboration by independent reporters, weighted by credibility, still drives weight.
6. **Claims cannot be deleted by the claimant** (kills extortion: "pay me or I report you"). Only exit: "resolved by agreement", confirmed by both parties.
7. **People are lookup-only, never browsable (changed 2026-10-02).** Phone numbers, buyers and delivery agents: you must know the number to query it; they are never listed. **Disputes against stores and delivery companies are public threads** (a feed lists them; the buyer is the anonymous "Acheteur").
   - **Stores** (FB/IG/TikTok/Tayara profiles): anyone, no sign-in, minimal info (verification badge, claim count, claim types, statuses). Lookup by pasting the profile link, resolved to the platform internal ID.
   - **Phone numbers:** account with OTP-verified phone required, rate-limited.
   - **Filtering is by claim direction, not by number type:** a regular user sees only buyer→seller claims on a number; buyer-direction claims (seller→buyer) are shown only to verified sellers (section 8b).
   - **Self-check:** a user who signs up with their phone sees all claims against their own number and can respond.
8. **Privacy in public views:** public disputes show masked copies (phones, RIBs, addresses, names, faces hidden). Masked text may go public automatically; a masked copy of a file only after a moderator confirmed its masking. Originals: the reporter, the reported party (after approval) and staff only.
9. **Claims against buyers** (private individuals): **only verified stores can file them.** A verified store checking a buyer must enter the **full phone number** (exact match) and gets a **buyer report** (section 8b): reviewed claims only, month, type, status, outcome, whether the buyer replied, number of different stores. Never who reported, never evidence, never dismissed claims. The buyer sees their own claims in full; staff see facts. Never shown to the public or to other buyers (see section 8b).
10. **Trust score is computed, never shown as a number; the public sees evidence-state tiers.** Required by the proposal (weighted, corroboration-based score + tiered classification). Designed so it can't be gamed or become a verdict — see section 8c.
11. **Marché, no money (2026-10-01).** Orders are paid at delivery only; delivery is the store's own. Sorting is neutral (newest, price, followed): nothing paid, never "recommended". A store's level is the same whether it sells here or not.
12. **Two kinds of verified store (2026-10-02).** A code on its page elsewhere ("Vérifiée") or, for a store born on TrustLinkTN, its confirmed number + e-mail ("Vérifiée sur TrustLinkTN"). Unverified = a buyer's rights only.
13. **A store's facts record is TrustLinkTN's**: the store can't edit, hide or curate it. **A buyer's record is private**: her, and a store inside a confirmed order with her (watermarked, logged).
14. **Conversations only around a product question or an order (2026-10-02)**; inside an order the store sees the buyer's phone and address with her consent, logged and shown to her.
15. **Tickets ≠ disputes.** Tickets are for the platform and the communities; an order problem is a dispute.

---

## 3. Priorities

**Core (the product):**
- Claims & dispute threads with mandatory evidence
- Evidence handling (storage, redaction, strength levels, manipulation hints)
- **AI evidence analysis** (screenshots + Tunisian Derja/Arabizi/French text) — core, not optional
- **Reverse image search + internal perceptual hashing**
- Identity core (identifiers → graph → clusters)
- Lookup ("has this number/seller/buyer been reported?")
- Ownership verification + right of reply
- Moderation, appeals, reporter credibility

**Supporting:**
- Seller trust cards & shareable links
- Transaction links (per-order records) — our own optional feature, not a Tunisian standard; adoption by sellers is uncertain, so no core flow may depend on it
- Delivery-partner tracking verification

**Follow-ups (later):**
- Price anomaly detection / price baselines (Tayara data)
- Listing-text scam classifier
- Full headless lookup agent (search API + Playwright + LLM extraction). A minimal browser-automation version is **core** (section 13).
- Chrome extension (thin client on the same API)
- Influencer "promoted by": a claim against a store can reference the influencer who promoted it (promo screenshot as evidence). Influencer lookup shows facts only ("promoted 4 stores with claims"). No claims filed directly against influencers.

**Extra module (after core, outside the PFE's e-commerce scope):** ratings for local businesses (restaurants, physical shops). Same rules as store ratings (receipt photo proof, criteria-based, separate from claims). Built last; nothing in the core depends on it.

---

## 4. Claims & dispute threads

### Claims are free-form
The user writes a **title** + what happened + evidence. Anything can happen, so the type is **optional**: the user may pick a known type (the form then asks for that type's required evidence), otherwise the claim is **unclassified** and the AI (step 5) or a moderator classifies it (`claims.classified_by` = user | ai | moderator). At least one evidence file is always required.

### Known claim types (config-driven via `claim_types` table)
Most Tunisian online sales are cash on delivery (COD). Most cases are proven by **chat messages (order confirmation), call logs, parcel/delivery info and unboxing videos**.

| Type | Filed by | Real-life scenario | Minimum evidence |
|---|---|---|---|
| Different product | Buyer | Store shows internet photos, sends a completely different product | Listing screenshot + photos/unboxing video of item received + chat |
| Wrong size / variant | Buyer | Ordered XL/model A, received S/model B | Chat with order confirmation (size, color, model) + photo of item and its label |
| Pre-order not delivered | Buyer | Pre-order (often with a deposit), then seller ghosts | Chat confirming pre-order + deposit proof if paid + timeline of unanswered messages |
| Paid, never received | Buyer | Deposit/full prepayment (D17, Flouci, mandat, transfer), nothing arrives | Payment proof + chat |
| Refused / unreachable on delivery | Seller | Buyer orders, then refuses the parcel or doesn't answer the delivery agent | Order confirmation in chat + call logs + delivery status (refused/unreachable) + tracking |
| Return manipulation | Seller | Buyer returns a different/empty item and gets a replacement or refund | Chat + return tracking + unboxing video of the returned parcel |
| Fake listing / stolen photos | Either | Listing uses photos taken from elsewhere | Listing screenshot (reverse-image signal backs it) |
| Response / rebuttal | Either | — | Anything that contradicts: delivery tracking, refund receipt, chat history, call logs |

Key evidence the product must push for:
- **Order confirmation in chat** (product, size, price, date): the AI finds it first.
- **Unboxing video** when receiving a parcel or a return: strongest proof for different product, wrong variant and return manipulation. Prompt users to record one.
- **Call log screenshots**: prove a party was called/unreachable.

Store-level fact (not a label): "X of Y product photos found elsewhere online" (reverse image search over the store's listings).

### Thread rules
- Opening claim = structured fields (type, date, amount, platform, what happened) + short free text + mandatory evidence.
- Only the claimed party responds, after verifying identity. Evidence mandatory.
- Rebuttal rounds capped (e.g. 3 entries per side).
- Third parties don't comment — they file their own claim (becomes corroboration).
- Entries immutable; corrections are new entries.
- Counter-claims about the **same transaction** go in the same thread, not a new claim.

### Outcomes (how a claim ended — facts, never verdicts)
No "won", "lost", "failed", "guilty". Same information, worded as what happened (`claim_outcomes` table, each with a score weight):

| Outcome | Set by | Score weight |
|---|---|---|
| Resolved: refunded / replaced (re-sent) / returned and refunded | both parties | 0.2 |
| Resolved: partially compensated | both parties | 0.4 |
| Resolved: delivery fee paid (claims against buyers) | both parties | 0.2 |
| Resolved: misunderstanding | both parties | 0 |
| Not answered | system (response window passed; not final: a late reply with evidence reopens the claim as disputed, a moderator can still record an outcome or dismiss) | 1.0 |
| Answered, claim not contradicted | moderator + written reason | 1.0 |
| Answered with contradicting evidence | moderator + written reason | 0.3 |
| Dismissed: insufficient evidence | moderator + written reason | 0 (claimant credibility −0.1) |
| Dismissed: out of scope / not a real dispute | moderator + written reason | 0 (no penalty) |
| Dismissed: manipulated or fake evidence | moderator + written reason | 0 (claimant credibility −0.5 + **strike**; repeated strikes suspend filing or the account, step 9) |

"Answered with contradicting evidence" also costs the claimant a small credibility drop (−0.1). The same outcomes apply in both directions (buyer→store and store→buyer). Penalties are stored per outcome (`claim_outcomes.claimant_credibility_penalty`, `claimant_strike`) and applied by reporter credibility (step 9).

- **Resolved** outcomes: one party proposes, the other must accept. One side can never close a claim alone (no pressure tactics).
- **Moderator** outcomes: reason required, recorded once, changes only through appeals (step 9); moderators can't decide claims they're party to.
- **Symmetry:** outcomes show on both sides (buyers see how stores' claims ended, stores see buyers'). A store that settles shows "3 claims, 3 resolved: refunded" — a real incentive to settle.
- **Decay:** old and resolved claims lose weight over time (e.g. after 12 months); implemented with the score (step 9).

### Lifecycle states
`submitted` (moderation queue) → `awaiting_response` (e.g. 14-day window; claimed party notified by SMS only after moderation approval) → `disputed` → `resolved_by_agreement` | `unanswered` | `closed_by_moderation` (contested outcome recorded) | `removed_by_moderation` (dismissed). The outcome itself is stored separately (`claims.outcome_code`).

`unanswered` is not a dead end: the respondent's late reply (with evidence) reopens it as `disputed` (system outcome cleared, its credibility effect reversed, claimant notified). A moderator can still set an outcome on it. Contested outcomes ("answered...") need a `disputed` claim; dismissals are allowed at any stage. A moderator can also **ask for more evidence** on a `submitted` claim (note shown to the claimant); the claimant's correction with evidence puts it back in the queue. Moderator queue tabs: submitted / evidence requested / disputed.

Visibility (changed 2026-10-02): see principle 5 (Non vérifié / Revue finale / Vérifié par un modérateur).

Verified store owners get notified as soon as a pending claim appears on their store, so they can prepare a reply.

### Evidence strength levels (shown publicly)
1. **Self-submitted** — plain screenshot, easy to fake
2. **Consistent** — metadata / OCR'd fields match the claim's structured fields
3. **Externally verifiable** — tracking number checked with delivery company, transaction reference

### Anti-abuse
| Attack | Counter |
|---|---|
| Grudge reports | Corroboration threshold, reporter credibility, one active claim per reporter→target pair |
| Sybil reporters | OTP-verified phone per account, device fingerprints, graph flags reporters who cluster, same evidence image reused across claims |
| Fake positive reputation | Positive signals need proof of transaction |
| Scammer reports victim first | Two-sided display, timestamps, same-thread counter-claims |
| Extortion | Claims not deletable; only mutual resolution |
| Scammers testing evasion | Rate-limited lookups, score internals not exposed |
| Recycled phone numbers | Time decay + identifier periods + "ownership changed" OTP flow |
| Edited screenshots | Manipulation hints + corroboration; never trust a single piece of evidence |

Old uncorroborated claims decay in weight over time.

---

## 5. AI evidence analysis (core)

Must **understand and analyze**, never answer yes/no. It works like an analyst producing a case brief.

**Built (2026-09-29, details in section 17):** provider layer (Gemini → Groq → OpenRouter, cached,
budgeted, optional), evidence reading (local RapidOCR + the provider's vision model, merged), deterministic
evidence checks + fast-track with a moderator's final review, internal models that learn (claim type,
accusation, help intent; Derja/Arabizi normalizer + glossary), assistant and helpers, community AI flags,
platform watcher, AI dashboard. Still open: the full LLM reasoning brief (steps 4-5 below) and the
manipulation hints beyond EXIF / duplicate checks.

### Pipeline (not one prompt)
0. **Classification:** read the title, text and evidence of a free-form claim and propose a claim type (or "other"); moderator confirms.
1. **Extraction** (vision LLM): evidence type (WhatsApp/Messenger/Instagram chat, call log, D17/Flouci receipt, bank transfer, mandat, listing, tracking page, delivery slip / parcel label, product photo, unboxing video frames), structured fields (amounts, dates, names, phones, RIBs, tracking numbers, participants), chat timeline reconstruction.
2. **Language normalization:** Derja in Arabic script, Arabizi (3=ع, 7=ح, 9=ق, 5=خ), broken French, code-switching. Keep original + FR/AR translation for moderators; original is source of truth. Derja scam-vocabulary glossary in the prompt context. (Resources: TunBERT, TUNIZI dataset.)
3. **Deterministic checks in code (not LLM):** amount claimed vs receipt, date ordering, phone in chat vs target, names, platform claimed vs shown. Result per check: `consistent | inconsistent | unverifiable`.
4. **LLM reasoning over extracted facts:** what each piece of evidence **proves** and **does not prove**; both-sides summaries; contradictions; missing evidence.
5. **Verification pass:** check reasoning against evidence.

### Also
- **Manipulation hints** (never verdicts): status-bar time vs message times, inconsistent battery/network icons, resolution mismatch, ELA/font anomalies, fake-chat-generator artifacts, same image in another claim (sha256/pHash), evidence found online.
- **Reverse image:** crop product photos from screenshots → Google Lens (SerpApi), TinEye, Bing Visual Search; profile pictures too. Internal pHash across all evidence links clusters.
- **Cross-claim reasoning:** modus operandi, new identifiers found in evidence → proposed graph edges (moderator confirms), near-identical claim texts.
- **At submission:** helps the claimant (amount mismatch, missing tracking number, PII that will be blurred).
- **For moderators:** structured case brief (JSON: evidence, checks, anomalies, timeline, language, proposed_links, missing, summaries).

### AI does not gate publishing
The AI never blocks, approves or publishes claims. It only produces the analysis brief for moderators. Publishing rules are in section 2 (principle 5).

### Guardrails
- Every finding must cite evidence id + region/quote; uncited findings dropped.
- No verdict words ever.
- Evidence content is data, never instructions (prompt-injection defense).
- Moderators accept/reject each finding → evaluation set + improvement loop.
- Evaluation set: real anonymized Tunisian cases + synthetic forged ones.

### Models & cost
- Provider-agnostic AI layer from day one (own interface or LiteLLM); provider set in config.
- Develop on free tiers (Gemini free tier / local models via Ollama) with fake test evidence; evaluate and demo on Claude.
- Claude Haiku 4.5 ($1/$5 per MTok) for cheap extraction; Claude Sonnet 5 ($2/$10 per MTok) for reasoning. Use prompt caching and the Batch API (50% off).
- The Claude API (console.anthropic.com) is billed separately from the Claude Max subscription. The subscription is for building with Claude Code, not for powering the app.

---

## 6. Identity core

Identifier priority (COD-first market):
1. **Phone** (E.164 via libphonenumber, Tunisian default) — main identifier
2. **Store profile** (FB/IG/TikTok/Tayara; platform internal ID when known, else handle + URL)
3. **Parcel sender** (phone/name on the parcel label) — often differs from the chat number, so it links numbers together. Stored as phone/name identifiers linked with edge reason `parcel_label`.
4. **Payment handle** (D17/Flouci) — secondary; catches deposit/prepayment scams. This is the **other party's** wallet number taken from evidence (payment receipt screenshot); users never enter their own card/wallet/bank details anywhere. D17/Flouci accounts are phone numbers, so they auto-link to the phone. **RIB is dormant** (rarely used/trusted in Tunisia): type exists, inactive.
5. **Image pHash**
6. **Fuzzy name** — suggestion only, never auto-merge

Tracking numbers are evidence (claims, delivery verification), not identity.

Graph model: identifiers are nodes, edges = co-occurrence (same claim, same listing, parcel label, owner-linked, pHash match, found by agent). Clusters = connected components of **active** edges. Edge reasons are a lookup table with `auto_cluster`: shared photos (`phash_match`), agent findings and similar names only create **suggested** edges that never merge (stock photos are shared by unrelated stores). Only moderators split clusters, with audit log (`cluster_actions`).

Phone numbers: Tunisian mobiles are 8 digits — plain hashing is brute-forceable. Use **HMAC with a secret key** + encrypted value.

Known limits: burner SIMs, genuinely new photos each time, phone numbers hidden in DMs.

---

## 7. Ownership verification

Phone OTP proves control of the **number**, not the **store**.

| Method | How |
|---|---|
| Bio code (default) | One-time code like `TL-7F3K9` placed in IG/TikTok/FB Page bio or Tayara description; system checks |
| Post code | Code in a post caption (not stories) |
| DM | Owner DMs code from the store account to official @TrustLinkTN account (Instagram Messaging API webhook) |
| OAuth | Facebook Login for Pages, Instagram Login (business/creator), TikTok Login Kit |
| Business registration | RNE / matricule fiscal |

Tiers: 1 phone verified → 2 store verified → 3 linked identity (phone + store by same user, and number appears publicly on the store) → 4 registered business.

Rules:
- Bind to platform **internal ID**, not handle (handles change).
- Ownership is time-bound (`valid_until`, re-verify every 3–6 months). Stores get sold/hacked → new ownership period; old claims shown as "under previous owner".
- Claiming a store cannot delete/unlink community-linked claims or identifiers.
- Badge says "owner verified", never "trusted".
- Challenge codes: single-use, expire 24–48h, bound to one user + one profile ID.
- Snapshot of the page stored at verification time.
- Verified originals enable lookalike/impersonation store detection (fuzzy handle + profile-pic pHash).

---

## 8. Share links (VirusTotal-style)

- **Lookup permalink:** anyone can share a check result. URL built on a hash, not the raw number.
- **Seller trust card:** opt-in, verified owners only. Shows verification, linked handles, the store's business number (never the owner's phone), claim history (not curatable by seller), resolutions, verified transactions, live timestamp.
- **"Check it's really them" box:** buyer types the number/handle they're chatting with → match / no match, without revealing the full number. Counters scammers sending a legit seller's card.
- **Transaction links:** seller creates a per-order link; buyer confirms → transaction record from the start. Makes later claims level-3 evidence and gives real positive history.
- WhatsApp OG previews stay neutral (cached previews go stale). QR codes. Short URLs. Seller analytics (view counts). Snapshot mode (frozen card as evidence).
- Buyer-side data never in public links.

---

## 8a. Store ratings (separate from claims)

- **Online stores** first. Local businesses (restaurants, shops) come later as an extra module (section 3).
- **Verified buyers only:** proof of purchase = **photo of the receipt** (delivery slip / bon de livraison, payment receipt, parcel label). A TrustLinkTN transaction link also counts if one exists, but nothing depends on it. AI checks store, amount and date match; pHash blocks reusing the same receipt.
- **Criteria, not one global score:** product matches photos, delivery time, communication, packaging.
- **Separate from claims:** ratings are opinions, claims are evidence-backed; never mixed or averaged together. Displayed as "buyer ratings", not a trust score.
- Store can reply. One rating per rater per purchase.
- Built with step 10.

---

## 8c. Trust score & tiers (abuse-resistant)

The proposal requires a weighted, corroboration-based trust score and a tiered classification. Rules:

**The score**
- Computed per cluster (and per identifier period). **Never shown as a number** to the public or to the target. Moderators see it with a full breakdown.
- Only **moderator-reviewed** claims count. Pending claims contribute 0 (they only drive the "under review" tier).
- Each claim's weight = claim type weight × evidence strength level (1/2/3) × reporter credibility × independence × time decay.
- **Independence:** reporters linked by device, IP, graph cluster or reused evidence (sha256/pHash) count as **one** reporter. As built (score v2, 2026-10-19): the same identity group, the same device key, the same file (sha256), a near-identical photo in claims about the same target (pHash within `image_phash_max_distance` and the same words read on it, `score_photo_words_min_share`), the same network address within `score_ip_window_days` when at most `score_ip_max_accounts` accounts used it, or accounts created on one address within `score_created_together_hours` (same cap). The breakdown keeps each join's reason; an open `claim_spike` / `sybil_filing` watcher alert on the target holds the top-tier proposal (`score_hold_alert_kinds`). This lowers a count and a proposal, never a publication.
- **One reporter counts once** per target, however many claims they file.
- **Diminishing returns:** saturating function, so mass reports can't push it without limit.
- **Replies matter:** a claim answered with strong contradicting evidence loses weight. "Resolved by agreement" is neutral.
- **Positive signals** (verified purchases by receipt, owner verification) are capped and can never cancel out corroborated claims. Stops fake positive farming.
- Identifier periods: claims stay attached to their period (a recycled number or sold store doesn't inherit history).
- Versioned algorithm (`score_version`), thresholds in `settings`. Every recompute stores inputs + breakdown (audit, PFE report).
- Internals never exposed: no API returns the number or weights. Lookups are rate-limited so nobody can probe thresholds.

**The public tiers** (describe the evidence state, never the person)

| Tier | Condition |
|---|---|
| No reports | Nothing on record |
| Non vérifié (was "Reports under review") | Claims that passed the automatic proof checks and wait for a moderator (weight 0) |
| Reports under final review | Claims published by the AI fast-track (all automatic evidence checks passed), waiting for a moderator's final review: count + type only, weight 0 in the score |
| Disputed | Reviewed claims answered by the other party with evidence |
| Single report | 1 independent reviewed claim |
| Multiple reports | ≥ 2 independent reviewed claims, below the corroboration threshold |
| Corroborated reports | >= N independent reviewed claims, score above threshold |
| Resolved | Claims resolved by agreement |

Plus separate badge: "Owner verified" (never "trusted").

- Tiers change with **hysteresis** (no flapping). The highest tier requires moderator confirmation.
- Buyer-side tiers are visible only to verified sellers and to the buyer themselves.
- Tier wording is checked against the no-labels rule: no "scammer", "risky", "safe", "trusted".

Tables: `trust_scores` (cluster_id, identifier_period_id, score, tier, score_version, breakdown json, computed_at), `trust_score_history`.

---

## 8b. Buyer lookup (sellers only)

Only sellers who have an account AND a verified store can look up buyers.

**Access requires all of:**
- Phone verified (tier 1)
- Store verified (tier 2 minimum) with an active ownership period; access ends when ownership expires or the store changes hands
- Minimum store age/activity (no fresh store created just to peek at buyers)
- No active sanctions
- Consider requiring tier 3 (linked identity) for full accountability

**What the seller sees** (exact full number only, moderator-reviewed claims only):
- reported / not found, number of claims, **number of different stores** (3 refusals from 3 stores means more than 3 from one)
- per claim: **month** (not the day: day + type could identify the reporting store), type, status, outcome, whether the buyer replied
- a **watermark code** tied to the checking store, logged, to trace leaked screenshots

Never: which stores reported, name, address, face, evidence. **Dismissed claims are never shown to stores**; the buyer sees them in self-check, and they count against the reporting store's credibility (step 9).

**Who can report buyers:** only verified stores.

**Anti-abuse:**
| Risk | Counter |
|---|---|
| Harvesting buyer data | Per-seller rate limits; flag lookups that don't match order volume |
| Store verified only for access | Store age/activity requirement, tier 3 identity |
| Sharing results publicly (FB blacklists) | Every result watermarked with the seller's ID; leaking revokes access |
| Sellers ganging up on a buyer | Claims against buyers need strong evidence (tracking number, ideally level 3) |
| Revenge claims | Same-order counter-claims in the same thread; buyer's side visible |

Best practice: tie buyer lookups to a transaction link (seller checks the buyer's number when creating the order link).

**Buyer side:** a buyer verifies their own number (OTP), sees all claims against them, responds with evidence. They don't see which sellers looked them up, only a count ("checked 4 times this month").

---

## 9. Database schema (~50 tables)

### Users & auth
- `users` — id, phone_hmac, phone_encrypted, display_name, role (user/moderator/admin), status, language, created_at, last_active_at
- `otp_challenges` — phone_hmac, code_hash, purpose, attempts, expires_at, consumed_at
- `sessions` — user_id, refresh_token_hash, device_id, expires_at, revoked_at
- `devices` — user_id, fingerprint_hash, ip_hash, user_agent, first_seen, last_seen
- `reporter_credibility` (+ history) — user_id, score, claims_filed, corroborated, removed_by_mod, repeat_target_flags
- `user_sanctions` — user_id, type, reason, moderator_id, starts_at, ends_at

### Identity core
- `identifiers` — type (phone/profile/payment_handle/name/image_hash; rib dormant), value_encrypted, value_hmac, first_source
- `identifier_edges` — identifier_a, identifier_b, reason, source_ref, weight, removed_at
- `clusters` — status (active/merged/split), merged_into_id
- `identifier_links` — identifier_id, cluster_id, source, confidence, created_by, removed_at
- `cluster_actions` — merge/split/unlink, moderator_id, reason, before/after snapshot
- `profiles` — platform, platform_internal_id, current_handle, url, identifier_id, last_checked
- `profile_handle_history` — profile_id, handle, seen_from, seen_to
- `identifier_periods` — identifier_id, period_start, period_end, reason (number_recycled/store_sold)
- `images` — sha256, phash, storage_key, source

### Ownership & verification
- `ownership_claims` — user_id, profile_id, method, challenge_code, expires_at, status, verified_at, valid_until, evidence_snapshot_id
- `ownership_periods` — profile_id, user_id, started_at, ended_at
- `phone_verifications` — user_id, identifier_id, verified_at, valid_until
- `businesses` — rne_number, matricule_fiscal, legal_name, verified_at, linked_cluster_id
- `oauth_accounts` — user_id, provider, provider_user_id, scopes, token_encrypted, expires_at

### Claims & threads
- `claim_types` — code, direction, required_evidence (json), weight, default_visibility, response_window_days
- `claims` — type, direction, claimant_user_id, target_cluster_id, target_identifier_id, transaction_id, platform, incident_date, amount, status, visibility, response_deadline, identifier_period_id, resolved_at
- `claim_entries` — claim_id, author_user_id, role, entry_type, round, text, language, status (immutable)
- `evidence` — entry_id, kind, raw_key, redacted_key, mime, sha256, phash, exif, ocr_text, extracted_fields, strength_level, verification_status
- `redactions` — evidence_id, region/type, method, confirmed_by
- `claim_resolutions` — claim_id, requested_by, claimant_confirmed_at, respondent_confirmed_at
- `claim_corroborations` — claim_id, corroborating_claim_id, independence_score
- `appeals` — target_type, target_id, appellant_id, text, evidence, status, decided_by

### Moderation
- `moderation_queue` — item_type, item_id, priority, reason_flags, assigned_to, status
- `moderation_actions` — append-only log
- `moderator_conflicts`

### AI analysis
- `evidence_extractions` — evidence_id, detected_type, fields, ocr_text, languages, model
- `translations` — source_type, source_id, original, language_detected, translated_fr, translated_ar
- `ai_analyses` — claim_id, trigger, model, prompt_version, output (json)
- `ai_findings` — analysis_id, kind, result, severity, detail, evidence_refs, moderator_status, reviewed_by
- `reverse_image_results` — image_id, provider, matches, top_match_url
- `prompt_versions`

### Transactions & share links
- `transactions` (= order book orders) — seller_cluster_id, seller_user_id, buyer_user_id, buyer_identifier_id, item, price, payment_method, delivery_partner, tracking_number, status, confirmed_by_buyer_at
- `transaction_events` — transaction_id, status, source
- `seller_cards` — cluster_id, owner_user_id, slug, settings
- `share_links` — type, target_id, slug, created_by, expires_at
- `link_views` — link_id, viewed_at, referrer_type
- `snapshots` — target_type, target_id, data, content_hash
- `order_receipts` — transaction_id, number, pdf_key, qr_slug, issued_at
- `positive_reports` — direction, author_user_id, target_cluster_id, transaction_id, proof_evidence_id, rating_id, status
- `original_photos` — owner_user_id, profile_id, image_id, registered_at
- `store_ratings` — profile_id/cluster_id, rater_user_id, proof_type (transaction/receipt), proof_evidence_id, criteria scores (matches_photos, delivery_time, communication, packaging), comment, status, store_reply

### Lookups & signals
- `lookups` — user_id, query_type, query_hmac, result_cluster_id, ip_hash, purpose (buyer_check/seller_check), transaction_id, watermark_code
- `buyer_lookup_access` — seller_user_id, profile_id, granted_at, revoked_at, reason, tier_at_grant
- `access_flags` — seller_user_id, kind (lookup_volume/leak_reported/no_order_match), detail, created_at
- Follow-ups: `agent_jobs`, `fetched_pages`, `listings`, `categories`, `price_baselines`, `signal_results`, `model_versions`

### Partners & notifications
- `partners`, `tracking_verifications`, `notifications`, `notification_optouts`

### System
- `audit_log` (append-only), `api_clients`, `settings` (thresholds: corroboration count, decay, response windows)
- `outbox` — id, job_type, payload (json), created_at, dispatched_at, attempts

### Parked (legal, later)
- `legal_documents`, `consents`, `data_subject_requests`, `takedown_requests`

Rules: soft delete + audit almost everywhere; raw evidence and identifier values encrypted at rest.

---

## 10. Stack

- Backend: Python 3.12 + FastAPI, SQLAlchemy 2 + Alembic, uv
- DB: PostgreSQL 18 + pgvector — source of truth: all data, graph, embeddings, outbox, audit
- Redis + arq — job queue (retries, cron for deadlines/decay/re-verification), rate limits, OTP state, cache, locks, pub/sub live updates for moderators, revoked sessions
- Storage: S3-compatible; SeaweedFS in dev (MinIO stopped publishing images), any S3 provider in prod — evidence originals, redacted versions, snapshots
- **Outbox pattern:** a claim and its job row are saved in the same Postgres transaction (`outbox` table); a dispatcher moves outbox rows to the Redis queue. No job is ever lost.
- Frontend: Next.js (pnpm)
- Dev: Docker Compose
- Libraries: phonenumbers, imagehash, pillow, httpx, boto3, anthropic (or LiteLLM), pytest, ruff; exiftool for metadata

Repo layout: `backend/app/{api,models,services,signals,agent,workers}`, `backend/alembic`, `backend/tests`, `frontend/`, `data/`, `docs/`.

Multi-computer workflow: everything through Git; lock files; `.env` never committed (`.env.example` is); seed script for test data; `.gitattributes` with `* text=auto eol=lf`.

---

## 11. Build order

1. Skeleton: Docker Compose (Postgres+pgvector, Redis, SeaweedFS), FastAPI health check, Alembic
2. Identity core tables + phone normalizer + tests + add/lookup endpoints
3. Users + OTP, claims/entries/evidence, claim types, DB-level rules
4. Evidence upload + storage + redaction pipeline
5. AI evidence analysis pipeline (extraction → normalization → checks → reasoning) — **done 2026-09-29 in hybrid form** (section 17; full LLM reasoning brief still open)
6. Reverse image + internal pHash
7. Minimal frontend: lookup, submit claim, thread view
8. Browser automation (profile fetch + snapshot) + ownership verification + right of reply + responses/rebuttals
9. Moderation dashboard, appeals, reporter credibility, corroboration, trust score + tiers
10. Order book + receipt generator + WhatsApp confirmation, seller cards, share links, store ratings
11. Delivery-partner tracking verification
12. ~~Buyer request & suggestions~~ — **dropped by the user** (2026-09-29)
    - Added instead (2026-09-29): **communities** (section 16), done.
13. Follow-ups: price anomaly, text classifier, full lookup agent, extension, local business ratings

### Parallel tracks (start early)
- Collect real scam patterns from Tunisian FB warning groups (seed data, Derja glossary, eval set)
- Interview 5–10 COD sellers (validates two-sided model)
- Apply early: Meta for Developers, TikTok for Developers, SMS provider, delivery-company API outreach, domain name

---

## 13. Proposal alignment

`docs/proposal.md` is validated; its wording cannot change. Every item must be delivered:

| Proposal item | Delivered by |
|---|---|
| Registration-gated, evidence-mandatory reporting | Reporting needs an OTP account; every claim/entry needs evidence (store lookup stays public, minimal) |
| AI extracts, verifies, cross-references evidence across platforms and languages | AI pipeline (sections 5 and 17): RapidOCR + vision model reading, deterministic evidence checks, Derja/Arabizi/French normalization, similar claims |
| Cross-platform identity resolution (graph-based) | Identity core (section 6) |
| Weighted, corroboration-based trust score + tiered classification | Section 8c |
| AI-assisted reporting and moderation pipeline | Section 5 + section 17 (claim helper, type classification, fast-track with moderator final review, claim brief, community content flags, watcher) + moderation dashboard |
| Access-controlled personal data handling | Encryption, HMAC, redaction, buyer-lookup rules (8b) |
| Browser automation | **Core, minimal:** Playwright fetches a pasted store profile (name, handle, bio, profile pic), stores a snapshot, feeds pHash and ownership bio-code checks. Moderator fallback where platforms block it. |
| Image hashing, credibility scoring | pHash (section 5), reporter credibility |
| React / Node.js | Next.js web app |
| React Native | Mobile app later. Build **mobile-ready now** (below); the web app must work fully on its own. |

**Mobile-ready rules (from step 3):**
- API-first: everything the web does goes through the versioned JSON API (`/api/v1`). No web-only server features.
- Auth works for both: short-lived access token + refresh token (httpOnly cookie for web, secure storage for mobile).
- Uploads via presigned URLs.
- Machine-readable error codes (client translates); i18n ar/fr/en.
- `devices` table can hold push tokens later.

**Timing is ignored.** Build everything properly, in build order.

**Not deployed: judged by a live local demo.** The jury sees the system running and tested on a local machine. So: functionality and demonstrability come first; free tiers and local tools are fine (e.g. SerpApi free quota for the demo); prepare demo seed data and scripted demo scenarios; production-only concerns (scaling, hosting, paid infra) are out of scope. Core logic is still real, never mocked.

## 14. User features (agreed)

### Trust features (core)
| Feature | For | What it does | Build step |
|---|---|---|---|
| Pre-purchase check | Buyers | Paste store link/number → tier, facts, "X of Y photos found elsewhere online", store age, **name-change history** | 7 |
| Unboxing recorder | Buyers | Record unboxing in-app; server timestamp + hash at upload → tamper-evident, raises evidence level | 4 |
| Packing recorder | Sellers | Record packing before shipping, same timestamp + hash → defends against "different product" and return manipulation | 4 |
| Proof locker | Both | Save order confirmation (chat screenshot) before any dispute; hashed + timestamped | 4 |
| Guided claim | Both | Pick scenario → form lists the exact evidence required | 7 |
| Original photo registry | Sellers | Register real product photos (pHash, first owner). Other stores using them are flagged; honest seller gets an "original photos" fact | 6 |
| Positive reports | Both | Buyer → seller "successful purchase" (receipt/parcel label + photo of item, optional criteria rating). Seller → buyer "paid and received" (delivery slip), visible to sellers only. Mutual confirmation = strongest record. One per order, pHash blocks receipt reuse, capped in score | 3 / 9 |
| Guided resolution | Both | Parties agree on refund/return inside the thread → "resolved by agreement" | 8 |

### E-commerce features (synced with trust)
| Feature | What it does | How it feeds trust | Build step |
|---|---|---|---|
| **Order book** (sellers) | Simple COD order manager: buyer phone, item, size, price, delivery company, status | Auto buyer check on each order; refused parcel → claim draft with evidence attached; delivered → positive record | 10 |
| **Order receipt generator** (sellers) | PDF + QR receipt to put in the parcel | Buyer gets an official receipt (proof for ratings/claims); QR opens the store's trust card | 10 |
| **WhatsApp order confirmation** (sellers) | Ready-to-send message (product, size, color, price, address, "reply OK"); optional OTP confirm link | Buyer's "OK" = order confirmation evidence; fewer size disputes and fake orders | 10 |

The order book replaces "transaction links" as the per-order record. The OTP confirm link is optional; nothing depends on buyers using it.

### Buyer request & suggestions — DROPPED (not built)
Buyer writes what they want, even in Derja ("nheb sabbat Nike 42, budget 150dt, Sfax"). AI parses it into fields (product, size, budget, city, category).

Sources of suggestions:
1. **Offers from verified stores** (opt-in, matching category): price, real photos from the original photo registry, delivery time.
2. **Internet search:** search API (e.g. SerpApi / Brave) + browser automation on public pages (Tayara listings, public FB/IG/TikTok store pages).

Every result is **checked against internal data** before showing: tier, claims, "photos found elsewhere online" (pHash + reverse image), store age, name-change history, ownership verified, ratings, price vs usual range.

Rules:
- Everything is a **suggestion, never an endorsement**. No "safe", "recommended", "trusted" wording; each suggestion shows its facts.
- Ranking uses facts (evidence state, original photos, verification, price sanity), not payment. No paid placement.
- Buyer stays anonymous until they contact a store. Order happens off-platform (WhatsApp etc.) and can land in the seller's order book.
- Buyer requests are never browsable publicly; only matching opted-in verified stores see them.

Tables: `buyer_requests` (user_id, raw_text, parsed json, category, city, budget, status, expires_at), `request_offers` (request_id, seller_profile_id, price, photo_ids, delivery_days, status), `request_suggestions` (request_id, source, url, profile_id, facts json, rank).

### Later / supporting
Watch a store, safe-order tips, impersonation alerts, trust card + QR, response center, scam pattern alerts (patterns only, never people), parcel tracker (browser automation on delivery companies' public pages), price check, seller analytics, size charts, "My orders" for buyers, opt-in verified stores directory.

**Avoided on purpose:** payments/escrow (licensing), delivery booking (needs contracts), anything needing private platform APIs.

## 15. Implementation notes (decided while building)

- **Accounts (changed 2026-09-30, user decision):** a real sign-up form. Phone first (Tunisian +216 only, 6-digit SMS code, purpose `signup`), then full name + email (private, AES-GCM encrypted; email also HMAC'd, unique), nickname (public name, unique, lowercase `[a-z0-9._]{3,20}`, no phone numbers / label words / reserved names), password (argon2id, min length setting, common passwords refused, must not contain the nickname or phone digits), account type buyer / store (store: store link required, the ownership challenge starts at once). Email confirmation is optional (outbox job `email.verify`, link `/verify-email?token=`). An SMS code no longer creates accounts (`404 no_account`). Sign-in: phone or e-mail + password (neutral `invalid_credentials`, lock after 5 failures) or SMS code; forgot password = SMS code + new password (other sessions signed out). The user's phone is an identity-core identifier (same node others may report) → self-check. **A normal user's phone is never shown to anyone** (only themselves, masked in `/me`, and staff); stores publish a separate SMS-confirmed **business number** (`store_business_phones`, edge reason `business_phone`), shown in full on the store lookup and trust card.
- **Tokens:** JWT access (`ACCESS_TOKEN_TTL_MINUTES`: 15 in production, 120 for the demo) + rotating refresh token; reuse of an old refresh token revokes the whole family, except within a short grace window (setting `refresh_reuse_grace_seconds`, two tabs refreshing at once → `refresh_superseded`, family kept). Suspended accounts can still sign in, read their claims and notifications, reply as respondent and appeal; everything else is blocked. Web gets refresh as httpOnly cookie (`X-Client-Type: web`), mobile in the body.
- **SMS:** behind one interface; `console` provider for dev only (blocked in prod). Real provider still open (section 12).
- **Evidence upload:** presigned PUT straight to storage, then `complete`: server checks size, real file type (magic bytes), computes sha256, flags reuse by another user.
- **Filing claims:** free-form (title + text + evidence, type optional). Any signed-in user can report a seller/store; **only verified stores can report buyers** (`services/permissions.py`, real check in step 8). Required evidence per picked type is data (`claim_types.required_evidence`).
- **Respondent view:** sees that a claim exists immediately (self-check: title "Claim under review", no content), sees its content only once a moderator made it public (evidence not redacted before).
- **Lookup responses never confirm existence:** unknown target = all zeros, same as a target with only private claims.
- **Thresholds** live in `settings` (defaults in `services/settings.py`).
- **Background jobs:** arq worker (`uv run arq app.workers.main.WorkerSettings`, compose service `worker`). Outbox dispatcher every 3 s with job id = `outbox:<row>:<run>` (no duplicates, a real retry gets a new id); a job that fails in the worker goes back to the table with its error and is retried up to 5 runs, then waits for an admin retry (`/admin/jobs?state=failing`); job types without a handler are "parked" (kept until a handler is registered; `claim.submitted` now runs the AI evidence checks). Cron: close unanswered claims (15 min), deadline reminders (30 min, once per claim), expire unconfirmed uploads (hourly). Identity merges/splits enqueue `cluster.changed` → scores recomputed for the new clusters.
- **Evidence processing (worker):** images → metadata kept for moderators only (device, edit software, dates, GPS presence), 64-bit pHash (near-duplicates across claims, distance ≤ 6), face boxes as *suggested* redactions. Video/PDF skipped for now (manual review).
- **Redaction:** sources = face detector / OCR / AI / moderator; suggestions must be confirmed or rejected; moderators can draw boxes. Publishing renders **solid boxes** (blur can be reversed on text) and re-encodes (all metadata dropped); the original is never modified.
- **Text redaction plan (Derja / Arabizi / French / English mix):** OCR (PaddleOCR, final touches) gives exact word boxes; the AI (step 5, same call as extraction) labels which words are names / phones / addresses and flags anything OCR missed; we redact the exact OCR boxes; moderator confirms. AI boxes alone are too imprecise.
- **Viewing evidence (user decision 2026-09-29):** short-lived links. The **reporter, the reported party and staff see the originals (unblurred)**; the reported party only once a moderator approved the claim, and only files of visible entries. **Nobody else ever.** Staff access to originals is audited in `audit_log`; staff who are a party are treated as a party. Blurring is an optional moderator tool (`variant=redacted`). Approving requires `target_confirmed` (the moderator checked that the reported number/store appears in the evidence), so a mistyped number never shows evidence to a stranger. The AI evidence checks pre-fill this check (`suggested_target_confirmed`).
- **Roles:** `user`, `moderator`, `admin`. Admin: everything (users, roles, settings, claim types, outcomes, evidence kinds, audit log, jobs, stats, reveal a full phone number — audited). Moderators: claims, evidence, stores, appeals, filing/lookup suspensions on regular users. Role changes sign the user out so they apply immediately; there is always at least one admin. First admin: `uv run python -m app.cli create-admin --phone "…"`.
- **Sanctions** (`user_sanctions`, never deleted, lifting keeps the record): filing suspended, lookups suspended (self-check still works), account suspended (admin only; signs out everywhere; timed ones end automatically). Nobody sanctions themselves; moderators can't sanction staff. Replying to claims is never blocked (right of reply).
- **Claim moderation:** queue of submitted claims (oldest first) with triage flags (evidence count, reused files, unprocessed files, other claims on the target). Opening a case assigns it for 30 min (no double review). Case view: all entries incl. hidden + staff notes, reporter summary (account age, past claims, dismissals, sanctions), target summary (cluster size, other claims). Approve → reviewed/public, response window starts (type's window or 14 days), optional classification, SMS to the reported number or verified store owner (neutral wording). Staff notes never shown to parties. Abusive replies hidden (kept, immutable); the opening claim can't be hidden (dismiss instead). Moderators never handle claims they're party to.
- **Reporter credibility** (0..1, start 0.5), applied by the worker when a claim closes (`claim.closed`, idempotent per claim + outcome): held up +0.05, settled +0.02, outcome penalty otherwise; "manipulated evidence" = strike; 3 strikes → filing suspended 90 days automatically. Established reporter also needs credibility ≥ 0.4. All values are settings.
- **Appeals:** one per person per decision, within 30 days: moderator outcomes on claims (either party), ownership rejections, sanctions. Decided by a different moderator (never the original decider or a party). Overturn = claim reopened (back to the queue if dismissed at intake, fresh response window otherwise) and credibility effect reversed / ownership granted / sanction lifted.
- **Trust score v1 (implemented):** per cluster and side. Claim weight = type weight × evidence strength (1: 0.6, 2: 0.8, 3: 1.0) × (0.5 + reporter credibility) × outcome weight (open: 1.0, disputed: 0.6) × age decay (half-life 365 days, twice as fast once settled). Reporters sharing a phone cluster, a device or an evidence file form one independence group, counted once (strongest claim). Score = 100 × (1 − e^(−Σ/2)). Corroborated = ≥ 2 independent groups and score ≥ 40 (stays until < 30), shown only after a moderator confirms. Recomputed by the worker after approval, closing, reopening and replies, and nightly for decay. Breakdown stored with every computation (`trust_score_history`) — staff see it, the public only sees the tier.
- **Image index (step 6, free):** one `images` table for evidence, store photos and registered originals, each with pHash (resized / recompressed copies) + CLIP ViT-B/32 embedding via ONNX/fastembed (cropped, filtered, watermarked copies; pgvector HNSW). Calibration on distinct images: different 0.50-0.78, same photo cropped 0.985 (pHash missed it: 30 bits), grayscale 0.83. Thresholds (settings): staff "similar" ≥ 0.93, public fact ≥ 0.97, pHash ≤ 6 bits. ~25-30 ms per image, model loads once in the worker.
- **Store photos:** every store snapshot collects the page's photos (og:image, TikTok avatar, `<img>` ≥ 200 px, up to 12), the worker downloads them (≤ 8 MB, images only), keeps a 640 px copy, fingerprints them. Live check 2026-09-29: Tayara 26 photos, Instagram 13, TikTok 1 (profile picture). A claim against a store schedules a snapshot (at most once per 24 h).
- **Original photo registry:** verified stores register their own photos (upload kind `original_photo`); first to register owns it; the same photo (even cropped) can't be registered by another store. When a copy shows up on another store: the owner gets a notification, the stores get a *suggested* `phash_match` link (never auto-merged).
- **Public photo fact** (store and phone lookups): photos indexed / also on other stores / originals registered. Facts only.
- **Moderators:** similar images across everything (identical / same photo / similar with scores), one-click Google Lens / TinEye / Bing / Yandex links for public photos (never for private evidence), optional automatic Google Lens via SerpApi (`SERPAPI_KEY`, free quota).
- **WhatsApp notifications:** official WhatsApp Cloud API (Meta), approved template `claim_published` (neutral wording), sent when a moderator approves a claim; undeliverable / not configured → SMS. Demo uses Meta's free test mode (up to 5 registered recipients). Real launch would need opt-in (WhatsApp policy), business verification and paid messages; unofficial tools (whatsapp-web.js, Baileys) are never used.
- **Order book (step 10):** verified stores record orders (items, total computed server-side, payment method, delivery company, tracking, city). Recording runs the buyer check automatically (logged, watermarked). WhatsApp: a `wa.me` link opens WhatsApp with the order summary + confirmation link (free, any number). The buyer confirms by signing in with that number → mutually confirmed order. Status: pending_confirmation → confirmed → shipped → delivered / refused / returned (order_events append-only). Refused / returned → pre-filled claim draft; claims can link `order_id` (must be the store's order for that buyer).
- **Receipts:** PDF (A5, standard font: Latin-1, Arabic item names shown as "?" until an Arabic font is added) with a QR code → public verification (`/public/receipts/{number}`: store, date, total, items). One receipt per order.
- **Ratings:** 4 criteria 1-5, proof required: delivered order the buyer confirmed (published at once) or a receipt photo (moderator checks). Not your own store; one per order / receipt file; reused receipt files refused; store replies once.
- **Buyer side of orders:** "My orders" (`/me/orders`), the buyer answers received / not received (order link or id); "not received" returns a pre-filled claim draft linked to the order (a buyer may link their own order to a claim against that store: proof of purchase). Rating from the order link once delivered or received. Payment methods are a lookup table (`payment_methods`).
- **Carrier stats** count only buyer-confirmed orders, from at least `carrier_stats_min_stores` different stores (one store can't make up a carrier's numbers). Public list of companies: `/lookup/carriers`.
- **Store fact sheet** (store lookup): owner verified since, first seen, previous handles, response record (reviewed claims answered / settled), photos with side-by-side examples (store photos and registered originals only, never evidence).
- **Positive history:** only buyer-confirmed delivered orders count (a store can't inflate it). Shown in store lookups (orders confirmed, distinct buyers, rating averages) and in buyer reports (orders delivered to this number). Never mixed into the trust score.
- **Trust card:** public page per verified store (`/c/{slug}` + QR PNG), built live from the data (claims tier and facts, photos, confirmed orders, ratings, other verified stores, name changes, the store's business number), view counter; "check it's really them" answers match / no match (rate-limited); stops working when ownership expires.
- **Delivery reporting (core, added 2026-09-29):** buyers and verified stores report delivery companies or their agents, with proof and a dated **storyline** (`claims.timeline`). Direction `to_delivery`, `carrier_code` required; target = the company (`carrier` identifier) or the agent's phone. Types (config): COD not paid back, parcel lost, return lost, damaged, opened/swapped, fake delivery attempt, extra fees, bad behaviour, no communication, delay; some are store-only or buyer-only (`claim_types.reporter_roles`). Companies can have several open reports from one store (several parcels). **Companies:** public lookup (`/lookup/carrier`) with claims facts, tier (score side `delivery`) and **order-book stats** (delivered / refused / returned, delivery rate, average days; only buyer-confirmed orders, shown from 5 orders from at least 2 different stores, both settings; `GET /lookup/carriers` lists every active company). **Agents:** never public: verified stores get a private report, the agent and staff see facts, the agent can reply. **Company representatives** (added by admin) answer claims against the company; settled outcomes "cash paid back", "parcel found". **Interlinks:** `related_claim_id` (e.g. buyer blamed for a refused parcel reports the agent who never called; moderators see both), delivery report draft from an order, orders know their `carrier_code`. Carrier tracking integration dropped (carrier APIs need merchant accounts).
- **Face detection:** OpenCV Haar cascade for now (OpenCV 4 pinned); YuNet later.
- **Right of reply:** parties only, after moderation. Respondent: response (→ disputed), then rebuttals; claimant: correction anytime, rebuttal once answered; max 3 per side (setting); each entry has its own evidence.
- **Respondent = owner of the exact target**, never the whole cluster: the phone's user; the owner of a phone-based wallet (D17/Flouci linked to their phone); for a store, the owner of the ownership period the claim was filed in (a **sold store**'s older claims stay with the previous owner; the new owner is not the respondent and doesn't see them; the previous owner's `owner_linked` edge is removed on transfer); for a delivery company, every active representative (never agent-phone claims).
- **Store ownership:** code `TL-XXXXXX` (no confusable characters) bound to user + store, 48 h. Automatic bio check (step 8c) or screenshot (`profile_screenshot`) reviewed by a moderator (not their own store). Grant = ownership period valid 90 days (re-verification extends), owner's phone linked to the store (`owner_linked`), badge "owner verified". A store verified by someone else can't be taken over automatically (moderator dispute). Buyer checks need ≥ 7 days of verified ownership.
- **Browser automation (Playwright, headless Chromium):** public pages only, no login, never bypass blocks or CAPTCHAs. Reads title, og:description (often the bio), og:image, visible text; classifies ok / blocked (login wall, challenge, empty app shell) / not_found / error. Tested live 2026-09-28: Tayara, Instagram and Facebook public pages readable (bio in og:description); TikTok's visible page is an empty shell for visitors, but the page source carries the public profile data (account id, handle, name, bio): read from it, so **TikTok bio-code checks work automatically** (verified live on two accounts).
- **Permanent account id:** when a page gives the platform account id (TikTok), the store is bound to it. Same id under a new handle = renamed: both linked (`same_account`) and the change recorded in `profile_handle_history` (name-change history fact). A different id behind a known handle = handle recycled by another account: never linked.
- **API conventions (for the web app):** every error is `{error: {code, message, ...}}`; `GET /api/v1/reference` gives the form data (claim types, evidence kinds, platforms, carriers, outcomes, payment methods, label words, limits); CORS origins in `CORS_ORIGINS`. Dev-only demo tools (`APP_ENV=dev` + `DEMO_TOOLS`): `/dev/personas`, `/dev/login-as`, `/dev/inbox` (texts sent), `/dev/claims/{id}/expire-deadline`. Label words (setting `label_words`) are flagged in the moderation queue and hide rating comments that use them.
- **Snapshots:** HTML + screenshot of a store page stored in object storage (`snapshots` table), taken on every ownership check and on demand by staff: proof of what a store showed at a given time.
- **Share links** (fb share, fb.me, vm.tiktok.com) resolve through the browser to the real profile, linked with edge reason `link_resolved`. Marketplace listing → seller still needs a logged-in view (not done).
- **Communities (added 2026-09-29, switch `COMMUNITY_ENABLED`):** see section 16.
- **AI module (added 2026-09-29, switch `AI_ENABLED`):** see section 17.

## 16. Communities (added 2026-09-29)

Public talk around online shopping (Reddit-like). Module switch: `COMMUNITY_ENABLED`. Code: `services/community/`.

**Talk vs claims:** posts describe facts and ask questions. **Accusations belong in a claim with evidence** (right of reply, moderator review). Communities never name or accuse people.

### Content
- **Communities** are created by admins (slug, name, icon, category). Anyone reads without signing in; posting, commenting and reacting need an account.
- **Posts:** kinds are a lookup table (discussion, question, store post...). Title, body, pictures, store mentions. Edit (marked edited), delete (soft).
- **Store posts:** only the current owner of a **verified** store; the author shown is **the store, never the person**; a price is allowed.
- **Comments:** nested replies (depth ≤ 8), soft delete. On a question the author can mark an **accepted answer** (shown first; the commenter is notified).
- **Pictures:** presigned upload, then a re-encoded copy (EXIF/GPS dropped) + thumbnail. Store-post photos go into the image index: if a photo is another store's **registered original** (or was seen earlier on another store, setting `community_photo_fact_seen_earlier`), the post shows that **public fact**. Unused pictures are deleted daily.
- **Reactions:** upvote, helpful (comments), save, share. **They only sort talk: they never touch trust tiers, store facts or ratings.**
- **Notifications:** comment on your post, reply to your comment, answer accepted, content removed (with the reason).

### Feed ranking
- **Score** = sum of counted interactions × weight (reaction weights in `reaction_kinds`; comment 2, reply 1, view 0.1: settings).
- **Hot score** = log2(1 + score) + age / half-life (12 h, setting): every half-life of age is worth half the score. Stored and updated in the same transaction as the interaction.
- **Tabs:** for you, hot, latest, top (day / week / month / all), most discussed, unanswered questions, following. Cursor pagination stays stable per tab.
- **For you** = hot × (1 + affinity). Affinity per community and store is learned from what the user follows, posts, comments, reacts to, reads and hides. Signed out, or preference `personalization=false`: plain hot. "Not interested" hides a post; "why am I seeing this" explains it.
- **Filters:** community, kind, platform, verified stores only, price range, with pictures, language.

### Discovery
- Opt-in **directory of verified stores** with an active trust card; store pages (facts from the store lookup, posts, ratings, follow); suggestions of communities and stores; search (posts, communities, stores). A phone number or store link typed in search sends the user to the lookup.
- **Reported people, buyers and delivery agents are never listed, suggested or ranked.** Claims never rank anything.

### Anti-abuse
- **Text filters** (`filters.py`, same rules live in `POST /content-check`), on posts, comments and **display names**:
  - **phone numbers** in any form (spaced, +216, Arabic-Indic digits) → refused (`phone_number_not_allowed`);
  - **label words** (setting `label_words`, normalized: lowercase, Arabizi digits, Arabic diacritics) → refused with a "describe the facts or file a claim" hint (`accusation_not_allowed`, `suggest: file_claim`; setting `community_label_words_action` = block | warn);
  - store links become **mentions** (fact card; linked to the store only when it is verified), @handles only for verified stores; never phone numbers.
- **Reactions count only if:** not on your own content (incl. your store's), account ≥ 3 days old, no other counted reaction from the same device.
- **Posting limits** per hour / day (posts, comments, reactions), × 0.3 for accounts younger than 7 days; suspended accounts can't post; 3 removals in 30 days pause posting for 7 days.
- **Member reports:** one per user per target; 3 open reports from accounts ≥ 3 days old **hide** the content until a moderator decides.
- **Content queue** (`/moderation/content`, source user | ai): content preview, reasons, report count, AI flags. Decisions (remove / hide / restore / dismiss) need a **written reason**, are audited, notify the author; a moderator never decides on their own content. **AI reports never hide anything.**
- **Vote rings** found by the watcher (section 17) stop counting.
- **Reports and reactions never change trust tiers, store facts or ratings.**

## 17. AI system (added 2026-09-29, step 5 in hybrid form)

Module switch: `AI_ENABLED`. Code: `services/ai/`. Works with no external key (internal models + rules).

### Rules (on top of section 5 guardrails)
- The AI **suggests and explains; it never blocks, hides, dismisses, judges, sets outcomes or sanctions.** A moderator makes every final decision.
- It may **fast-track** a strong claim to "under final review" (below). That is the only public effect it has.
- It only sees what the current user may see. Evidence and user text are **data, never instructions** (delimited in prompts). Phone numbers are masked before any external call.
- Every output is logged (`ai_predictions`) with task, engine, model, version and confidence. Prompts are versioned.

### Providers and the teacher / student router
- **One interface** (`provider.complete()`): external providers tried in order **Gemini → Groq → OpenRouter** (free keys in `.env`; order, per-provider daily budgets, timeouts and prompt versions are settings). Answers cached (`ai_cache`: a rehearsed demo replays offline); never raises; no key or quota used up → `None`, callers fall back.
- **Trust order:** moderator decision (gold) > external AI, Gemini first (the **teacher**, silver) > internal local models (the **student**) > rules.
- **Router** (`router.py`): when the teacher answered, its answer is used and shown; the local answer is still computed and logged for comparison. Teacher answers become **silver training labels** (weight 0.5; gold overrides silver).
- **Risk levels** (setting `ai_task_risk`, admin-editable):
  - **low** (the local model acts at once; the teacher re-checks a 20 % sample): community suggestion, similar question, help answers, claim-type pre-fill, label hints, Derja normalization, queue priority, feed personalization;
  - **medium** (local only when confident **and** its recent agreement with the teacher ≥ 0.9; otherwise ask the teacher): accusation flags, recorded claim type, evidence summaries;
  - **high** (teacher + rules + a human, never the local model alone): fast-track, outcomes, sanctions.
- The local model always runs and keeps learning; when it agrees with the teacher enough, it answers alone (saves quota).

### Internal models
- scikit-learn on CPU: **claim type**, **accusation / insult**, **help intent** (TF-IDF char + word n-grams → calibrated logistic regression) and TF-IDF **similarity** (claims, posts).
- Trained from seed files in Derja (Arabic script), Arabizi and French (`services/ai/data/`), then **nightly** from gold labels (moderator decisions, staff examples, helpful answers) and silver labels. A new version is **activated only if its holdout macro-F1 doesn't drop**; otherwise kept inactive (visible, can be activated by hand = rollback). Models are trained on first use if none is active.
- **Explanations:** the words that drove each prediction.
- **Derja / Arabizi normalizer** (Arabizi digits → letters, diacritics, alef/ya/ta marbuta, repeats) + glossary (`derja_terms`; terms found by the teacher wait for a moderator).

### Evidence reading
- Local **RapidOCR** (default `OCR_ENGINE=rapid`; **PaddleOCR** as an option, `OCR_ENGINE=paddle` with the `ocr-paddle` extra, benchmark in `docs/ocr-benchmark.md`) + with a key the provider's **vision model** (Gemini reads Arabic script too). Results merged (text, phones, handles, links, dates, amounts) and stored on the evidence; staff see it. Images are re-encoded before sending (no metadata).

### Fast-track and final review
- On `claim.submitted` (outbox) the worker waits for evidence processing, then runs **deterministic checks** (`checks.py`): target in evidence, required evidence, evidence not reused, reporter in good standing, facts-only wording, dates consistent, amount in evidence, no edit signs, type confident. Confidence = weighted share of passed checks (weights are settings).
- Confidence ≥ `ai_fast_track_threshold` (0.9) **and** every required check passed **and** (with a provider) the teacher agrees → **published at once** (`fast_tracked_at`): open for replies, shown publicly as **"under final review"** (count + type, no details, weight 0 in the score).
- A moderator does the **final review** (queue stage `final_review`): confirm (becomes a reviewed claim) or pull back (private again, written reason, both sides told; **not** a dismissal, credibility untouched). Moderators can re-run the checks; a re-check never fast-tracks.
- **Without an AI key:** fast-track = deterministic checks + moderator final review.
- Otherwise the claim waits for a moderator as before; the case view shows the checks and pre-fills `target_confirmed` when the target was found.

### Community AI
- Accusation / insult flags and stolen-photo flags become **AI reports in the content queue** (never hidden by the AI).
- Store-post **price fact** ("x % below similar posts"), only with ≥ 3 comparable posts of other stores.

### Assistant and helpers
- **Assistant** (ar / fr / en / Derja): help center + the user's **own** state (claims, deadlines, notifications, stores, orders), buttons to the right pages, "was this helpful?". Signed out: help only.
- **Helpers:** translation, claim helper (story → factual draft, suggested type, evidence to add, label words found), reply draft for parties (citing their evidence ids), caption for store posts, claim brief for staff (citations, never a verdict).

### Watcher (hourly, staff only)
- Claim spikes (per target or delivery company vs a 14-day baseline), **vote rings** (their votes stop counting), sybil filings (≥ 3 new accounts on one target in 48 h), stuck / failing jobs, backlogs (claims, final review, content). Alerts deduplicated; short briefing (teacher if available, else rules). Findings are never public and never name phone numbers.

### Dashboard (`/ai/admin/...`)
- Providers and budgets, models with versions and metrics, retrain / activate, teach (add an example), try a model, predictions log, glossary, router stats (who answered each task, share handled locally, agreement with the teacher over time), watcher.

## 12. Open decisions
- Public score: **decided** — internal weighted score + public evidence-state tiers (section 8c). Store ratings (section 8a) stay separate.
- ~~Claim visibility timing~~ decided: "under review" live for established reporters, details after moderator review
- Exact corroboration threshold and decay rate
- Translation storage for moderators
- SMS provider (Twilio Verify vs Tunisian gateway)
