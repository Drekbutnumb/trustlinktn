# Frontend API map

What the web app (Next.js) builds from, organised by **user space and screen**. Source of truth for exact
field types: the OpenAPI page at http://127.0.0.1:8000/docs. This file says which endpoints each screen
uses, who may call them, which error codes to handle and which product rules shape the UI.

Mapped from the code (OpenAPI of `app.main`) on 2026-09-29. Every route below exists and works
(open backend asks: section 12). Names like `listFeed` next to a path are the typed-client functions
(the OpenAPI `operationId`). Two modules can be switched off in `.env`: communities
(`COMMUNITY_ENABLED`) and AI (`AI_ENABLED`, both on by default). **Feature-detect**: a 404 on
`GET /community/reference` or `POST /ai/assistant` = hide that module (the web app probes the AI module
before offering it with `GET /ai/help/topics`, the cheapest `/ai` route; none exists when the module is off).

All paths below start with `/api/v1` unless shown otherwise.

## 0. Screens -> endpoints checklist

Tick a screen when it works end to end. Details and error codes: the section in the last column.

| Space | Screen | Calls (client functions) | § |
|---|---|---|---|
| Everyone | App start | `checkHealth`, `refreshTokens`, `getMe`, `getReference`, `getCommunityReference` | 1, 2 |
| Everyone | Assistant bubble + help center | `assistantAsk`, `assistantFeedback`, `assistantConversation`, `helpTopicsList`, `translate` | 11.1 |
| Visitor | Store scanner | `lookupStore` (+ `listPublicStoreRatings`) | 3.1, 3.4 |
| Visitor | Delivery companies | `listCarriers`, `lookupCarrier` | 3.2 |
| Visitor | Trust card `/c/{slug}` | `getTrustCard`, `checkTrustCard`, `getTrustCardQr`, `getTrustCardStory` | 3.3 |
| Visitor | Receipt `/r/{n}`, order link `/o/{token}` | `verifyReceipt`; `getPublicOrder`, `confirmPublicOrder`, `markPublicOrderReceived`, `markPublicOrderNotReceived` | 3.5, 3.6 |
| Visitor | Communities, feed, post, search, store page | `listCommunities`, `getCommunity`, `listFeed`, `explainFeedPost`, `getPost`, `listPostComments`, `getComment`, `searchCommunity`, `listStoreDirectory`, `getStorePage`, `listStorePosts`, `listSuggestedCommunities`, `listSuggestedStores` | 3.7 |
| Sign-in | Phone + code, profile | `requestOtp`, `verifyOtp`, `updateMe`, `logout` | 2.1, 4.1 |
| Demo | Demo drawer (dev only) | `listDevPersonas`, `devLoginAs`, `readDevInbox`, `devExpireDeadline` | 4.2 |
| Buyer | Home + bell | `getMe`, `listMyNotifications` (**always with `limit`**), `markNotificationRead`, `markAllNotificationsRead` | 5.1, 5.2 |
| Buyer | My claims + thread | `listMyClaims`, `listClaimsAgainstMe`, `getClaim`, `addClaimEntry`, `proposeResolution`, `acceptResolution`, `declineResolution`, `viewEvidence`, `draftReply` | 5.3 |
| Buyer | File a claim (wizard) | `claimHelper`, `checkContentText` (label hints), `createEvidenceUpload`, PUT, `completeEvidenceUpload`, `fileClaim` | 5.4, 2.4 |
| Buyer | Appeals, restrictions | `fileAppeal`, `listMyAppeals`, `listMySanctions`, `listMyStoreVerifications` | 5.5 |
| Buyer | My orders + rating | `listMyOrders`, `getMyOrder`, `confirmMyOrder`, `markMyOrderReceived`, `markMyOrderNotReceived`, `rateStore` | 5.6 |
| Buyer | Check a number / self-check | `lookupPhone` | 5.7, 5.8 |
| Store | Verification | `startStoreVerification`, `getStoreVerification`, `runStoreCheck`, `submitStoreScreenshot`, `listMyStores`, `listMyStoreVerifications` | 6.1 |
| Store | Order book | `createOrder`, `listOrders`, `getOrder`, `setOrderStatus`, `getOrderWhatsappMessage`, `getOrderClaimDraft`, `getDeliveryReportDraft`, `issueReceipt` | 6.2 |
| Store | Ratings, trust card, originals | `listMyStoreRatings`, `replyToRating`, `createTrustCard`, `listMyTrustCards`, `revokeTrustCard`, `registerOriginal`, `listMyOriginals` | 6.3, 6.4, 6.7 |
| Store | Buyer check | `lookupPhone` (buyer / agent report, watermark) | 6.5 |
| Store | Store posts | `createMediaUpload`, PUT, `completeMediaUpload`, `postCaption`, `createPost`, `editPost`, `deletePost` | 6.8 |
| Carrier rep | Claims against the company | `listClaimsAgainstMe`, `getClaim`, `addClaimEntry`, `proposeResolution`, `lookupCarrier` | 7 |
| Member | Post, comment, react, follow, report | `createPost`, `createComment`, `editComment`, `deleteComment`, `acceptAnswer`, `unacceptAnswer`, `reactToPost`, `reactToComment` (+ remove), `followCommunity`, `followStore` (+ unfollow), `markNotInterested`, `undoNotInterested`, `reportContent`, `listContentReportReasons`, `checkContentText`, `getComposerHints`, `getMyPostingLimits` | 10 |
| Member | My lists | `listMyPosts`, `listMyComments`, `listMySavedPosts`, `listMyCommunities`, `listFollowedStores` | 10 |
| Moderator | Claim queues (4 tabs incl. Final review) | `moderationQueue` (`stage`) | 8.1 |
| Moderator | Case view | `openClaimCase`, `approveClaim`, `requestClaimEvidence`, `classifyClaim`, `addClaimNote`, `hideClaimEntry`, `setClaimOutcome`, `getClaimTargetScore`, `publishClaimEvidence`, `finalReviewClaim`, `rerunClaimAiChecks`, `summarizeClaim` | 8.2 |
| Moderator | Evidence + blur editor | `listEvidenceToReview`, `getEvidenceReview`, `addRedactionBox`, `decideRedactionBox`, `publishEvidence`, `findSimilarToEvidence`, `findSimilarImages`, `webSearchImage` | 8.3 |
| Moderator | Appeals, ratings, ownership, tiers, users | `listAppealQueue`, `decideAppeal`, `listPendingRatings`, `decideRating`, `listOwnershipReviews`, `decideOwnership`, `getSnapshot`, `snapshotProfile`, `listPendingTopTiers`, `confirmTopTier`, `getModerationUser`, `imposeSanction`, `liftSanction` | 8.4-8.8 |
| Moderator | Community content queue | `listContentQueue`, `getContentQueueStats`, `getContentCase`, `decideContent` | 8.9 |
| Staff | AI dashboard + watcher | `getAiOverview`, `aiStatus`, `listAiModels`, `getAiModel`, `listAiModelVersions`, `tryAiModel`, `addAiModelExample`, `listAiModelExamples`, `listAiPredictions`, `listDerjaTerms`, `upsertDerjaTerm`, `watcherAlerts`, `watcherRun`, `watcherResolve`, `adminBriefing`; admin: `retrainAiModel`, `activateAiModelVersion` | 9.8 |
| Admin | Dashboard, settings, tables | `getAdminStats`, `getAdminTimeseries`, `listSettings`, `setSetting`, `resetSetting`, `recomputeAllScores`, claim types / outcomes / evidence kinds / carriers (`list*`, `upsert*`, `updateClaimOutcome`), `addCarrierRepresentative`, `removeCarrierRepresentative` | 9.1-9.3 |
| Admin | Users, audit, jobs, WhatsApp, communities | `findUserByPhone`, `getAdminUser`, `setUserRole`, `revealUserPhone`, `signOutUserEverywhere`, `listAuditLog`, `listJobs`, `retryJob`, `reprocessEvidence`, `sendWhatsappTest`, `createCommunity`, `editCommunity`, `archiveCommunity`, `unarchiveCommunity` | 9.4-9.7 |

---

## 1. Setup (Next.js, CORS, public page routes)

### Recommended: Next.js rewrites (same origin)
```js
// frontend/next.config.mjs
const API = process.env.API_ORIGIN ?? "http://127.0.0.1:8000";
export default {
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API}/api/:path*` }];
  },
};
```
- The app calls `fetch("/api/v1/...")`: same origin, no CORS preflight.
- The refresh cookie (`tl_refresh`, `SameSite=Strict`, `path=/api/v1/auth`) then just works, also from a
  phone on the LAN (`pnpm dev -H 0.0.0.0`, `PUBLIC_BASE_URL=http://<LAN IP>:3000`).
- Relative URLs the API returns (`/api/v1/public/cards/{slug}/qr.png`, `story.png`) work as-is.
- Per-IP rate limits: uvicorn trusts `X-Forwarded-For` from 127.0.0.1 by default. Check once that two
  devices don't share one IP limit.

### Without rewrites (direct calls)
- API base `http://127.0.0.1:8000`, every call with `credentials: "include"`.
- CORS allows `CORS_ORIGINS` (default `http://127.0.0.1:3000, http://localhost:3000`) + `PUBLIC_BASE_URL`.
- The page must be on the **same host name** as the API (`127.0.0.1:3000` with `127.0.0.1:8000`).
  `localhost:3000` -> `127.0.0.1:8000` is cross-site: the `SameSite=Strict` refresh cookie is not sent.

### Storage (presigned URLs)
- Upload and view URLs point straight at storage (`S3_PUBLIC_ENDPOINT_URL`, dev `http://127.0.0.1:8333`),
  not at the API. The browser `PUT` is cross-origin: SeaweedFS must allow it (CORS). **Test one upload
  early.**
- A phone on the LAN can't reach `127.0.0.1:8333`: evidence upload/view from a phone needs
  `S3_PUBLIC_ENDPOINT_URL` set to a LAN-reachable address.

### Pages the backend links to (must exist in the web app)
| Route | Built by | Data |
|---|---|---|
| `/o/{token}` | WhatsApp order message | `GET /public/orders/{token}` |
| `/r/{number}` | QR code printed on receipts | `GET /public/receipts/{number}` |
| `/c/{slug}` | Trust card link + QR + story image | `GET /public/cards/{slug}` |

Links are built from `PUBLIC_BASE_URL`, so the web app must serve these exact paths.

### Health
`GET /health` (no `/api/v1`): 200 `{status: "ok", ...}` or 503 when Postgres/Redis/storage is down.
Use it for a "services starting" banner (services cold-start in about 30 s). `GET /health/live`: 200
while the API process runs (checks nothing else).

---

## 2. Conventions

### 2.1 Auth (phone OTP, Bearer + refresh cookie)
| Step | Call | Notes |
|---|---|---|
| Ask for a code (sign-in) | `POST /auth/otp/request {phone}` | 202 `{expires_in}` (300 s). Same answer whether the number has an account (no enumeration). |
| Verify (sign-in) | `POST /auth/otp/verify {phone, code, device_key?, platform:"web"}` + header `X-Client-Type: web` | 200 `{access_token, token_type, expires_in, user_id, role, is_new}` + `Set-Cookie tl_refresh`. `refresh_token` is null for web. **Never creates an account**: unknown number → 404 `no_account` (send to sign-up). |
| Sign-up | see 4.0 | phone code → sign-up token → form. |
| Call the API | header `Authorization: Bearer <access_token>` | Keep the token **in memory**, never localStorage. |
| Refresh | `POST /auth/refresh` (no body) + `X-Client-Type: web` + cookie | New access token + rotated cookie. Call on app load (restore session) and on 401 `token_expired`. |
| Sign out | `POST /auth/logout` (Bearer) | 204, cookie cleared. |
| Who am I | `GET /me` | `{id, phone (masked), role, status, display_name, language, verified_store, represented_carriers[], unread_notifications, preferences {personalization}}` |
| Profile | `PATCH /me {display_name?, language?: ar|fr|en, preferences? {personalization}}` | Show after sign-in when `is_new = true`. `personalization: false` = the "For you" feed is plain `hot` (settings switch). |

- `phone`: any common format; Tunisian default (8 digits works). Code: 6 digits.
- `device_key`: generate once (random, 16-128 chars), keep in localStorage, send on every verify. It feeds
  reporter independence and "one reaction per device"; it is not a secret.
- Access token lasts `ACCESS_TOKEN_TTL_MINUTES` (15; 120 for the demo). Refresh lasts 30 days.
- **Single-flight refresh**: one refresh at a time per tab; share the result across tabs
  (BroadcastChannel). Two tabs refreshing at once: the second gets 401 `refresh_superseded` (session
  kept): retry the refresh once.
- Menus come from `/me`: `role` (user | moderator | admin), `verified_store` (store tools),
  `represented_carriers` (company space), `status` (`suspended` = limited mode, see 2.9).
- Mobile (later): no header, refresh token in the body.

Auth errors: `otp_invalid`, `otp_locked` (too many tries: request a new code), `rate_limited` (3 codes /
10 min, 10 / day per number, 20 / hour per IP), `invalid_identifier` (not a phone number), `unauthorized`,
`token_expired`, `refresh_superseded`, `account_inactive` (403).

### 2.2 Error envelope
Every error, whatever raised it:
```json
{"error": {"code": "missing_evidence", "message": "missing evidence: chat_screenshot", "...": "extra"}}
```
- **Translate by `code`** (ar/fr/en in the app). `message` is English, for logs and fallback only.
- Branch on `code`, not on the HTTP status: many business errors are plain 400.
- 422 `invalid_input` carries `fields: [{loc, msg, type}]` (never echoes the input): map `loc` to form fields.
- Extras: every `rate_limited` adds `retry_after_seconds` (seconds left in the current window; also sent
  as the `Retry-After` header): show a countdown, then re-enable the button. Community `rate_limited`
  also adds `action, window, limit`; community `ContentBlockedError` adds `suggest, field, spans,
  label_words`; `posting_paused` adds `until`.

Cross-cutting codes:
| Status | Codes | UI |
|---|---|---|
| 401 | `unauthorized`, `token_expired`, `auth_required` | refresh, else go to sign-in (keep the page to come back) |
| 403 | `forbidden`, `account_inactive`, `conflict_of_interest`, `store_required`, `filing_suspended`, `lookups_suspended`, `admin_only` | explain, hide the action |
| 404 | `not_found` | also used on purpose to **hide that something exists** (claims, evidence you can't see): show a neutral "not found" |
| 409 | `conflict` (double submit / race: reload and retry), `duplicate_claim`, `claim_not_open`, `assigned_to_other`, `newer_claim_open` | reload the object |
| 422 | `invalid_input`, `invalid_identifier` (bad phone / link) | field errors |
| 429 | `rate_limited` | countdown from `retry_after_seconds` / `Retry-After`; disable the button until then |
| 500 | `internal_error` | generic error + retry |

### 2.3 Pagination
| Style | Where | How |
|---|---|---|
| `before` + `limit` (keyset on created time) | `GET /orders`, `GET /me/orders`, `GET /admin/audit` | Next page: `before = created_at` of the last item. Default limit 50, max 200. |
| `limit` only, oldest first | moderation queues (`/moderation/claims`, `/moderation/evidence/to-review`) | Work queue: take from the top, reload after each decision. |
| Page object `{items, next_cursor}` | community: feed, comment tree, my posts / comments / saved, directory, store posts, followed stores, search sections, content queue; AI dashboard: predictions, model examples, glossary, watcher alerts; also `GET /public/stores/ratings` (default 20, max 50) and `GET /me/notifications?limit=` (+ `unread_count`; default 20, max 100: **always send `limit`**, see 5.2) | Pass `next_cursor` back as `?cursor=` with the **same** filters (a feed cursor is bound to its tab + filters); `null` = end. Bad or stale cursor: 422 `invalid_cursor` (reload the list). `limit` max 50 (content queue 100; AI dashboard lists 200, glossary 500). |
| No paging | `/me/claims`, `/me/claims-against`, `/me/appeals`, `/me/sanctions`, `/me/ownership-challenges` (latest 100), `/stores/*` lists | Small lists. |

### 2.4 Evidence upload (presigned)
| Step | Call | Notes |
|---|---|---|
| 1. Ticket | `POST /evidence/uploads {kind, mime, size_bytes}` | `kind` from `reference.evidence_kinds`. Returns `{evidence, upload_url, method:"PUT", headers, expires_in}` (15 min). |
| 2. Bytes | `PUT upload_url` with exactly `headers` (Content-Type) and the exact file | Straight to storage. **No Authorization header.** Size must equal `size_bytes`. |
| 3. Confirm | `POST /evidence/{id}/complete` | Server checks size + real type (magic bytes), hashes, flags reuse. Returns `EvidenceOut` with `status: "uploaded"`. |
| 4. Use | pass the ids in `POST /claims`, `POST /claims/{id}/entries`, `POST /ratings`, `POST /stores/originals`, ownership screenshot | Each file is usable **once**, only by its uploader. |

- Types: `image/jpeg|png|webp|heic` (15 MB), `video/mp4|quicktime` (200 MB), `application/pdf` (10 MB).
  Limits come from `GET /reference` `limits`. 60 uploads / day / user.
- `EvidenceOut`: `id, kind, mime, size_bytes, status, strength_level (1-3), reused_elsewhere,
  uploaded_at, processing_status (pending | done | skipped | failed), viewable, shared_with_other_party`.
- Errors: `invalid_kind`, `invalid_file_type`, `file_too_large`, `upload_missing` (PUT didn't land: redo
  step 2), `upload_mismatch` (size), `evidence_rejected`, `rate_limited`.
- Upload several files in parallel; show a per-file progress bar (use XHR for progress); keep the ids.
- Suggest the right `kind` from the step (chat screenshot, call log, delivery slip, unboxing video...).
  Push for **order confirmation in chat**, **unboxing video**, **call logs** (product rule).

### 2.5 Viewing evidence and other short-lived links
- `GET /evidence/{id}/view[?variant=redacted|original]` -> `{url, expires_in: 300}`.
- Who: the uploader; the **other party once a moderator approved the claim** (files of visible entries);
  staff (audited). Everybody else: 404. `variant=redacted` only when a blurred copy exists
  (`not_published` otherwise).
- Ask for the link when the user opens the file; never cache, prefetch, or put it in a share button.
- Other short-lived links: receipt `pdf_url` (10 min), snapshot `screenshot_url`, photo examples in
  lookups, community media (1 h). Re-fetch the parent object when they expire.

### 2.6 Reference data (forms are data, never hardcoded)
`GET /reference` (public): `claim_types[] {code, description, direction, required_evidence (list of
groups: one kind from EVERY group), reporter_roles, response_window_days}`, `evidence_kinds[]`,
`platforms[]`, `carriers[] {code, name, website}`, `claim_outcomes[] {code, description, category, set_by
(both_parties | moderator | system), applies_to}`, `payment_methods[] {code, label}`, `label_words[]`,
`limits {evidence_max_*_mb, thread_max_rounds_per_side, default_response_window_days,
appeal_window_days}`. Load once per session; admins can change it any time. The outcomes alone:
`GET /claim-outcomes` (`listClaimOutcomes`, public, same fields).

### 2.7 Wording rules (apply on every screen)
- **Never** show "scammer", "fraud", "guilty", "trusted", "safe", "risky", "won/lost". Show facts.
- **Tiers** describe the evidence, never the person. Suggested wording:

| `tier` | Show |
|---|---|
| `no_reports` | No reports on record |
| `under_review` | Reports under review (count + type only) |
| `under_final_review` | **Under final review** (published after automatic evidence checks; a moderator still reviews it) |
| `disputed` | Reports answered with evidence |
| `single_report` | 1 reviewed report |
| `multiple_reports` | Several reviewed reports from different people |
| `corroborated` | Corroborated reports (independent reporters, confirmed by a moderator) |
| `resolved` | Resolved by agreement |

- Badge: "Owner verified" (API `badge`), never "trusted". Expired: "Verification expired".
- **Trust score is never shown** outside staff screens; no API returns it to users.
- Outcomes: show `reference.claim_outcomes[].description` (e.g. "Resolved: refunded", "Answered with
  contradicting evidence"). Never a verdict.
- Claim statuses: `submitted` (In review), `awaiting_response` (Waiting for the other side's answer),
  `disputed` (Both sides answered), `resolved_by_agreement`, `unanswered` (Not answered: not final, a late
  reply reopens it), `closed_by_moderation` (Outcome recorded), `removed_by_moderation` (Not published).
- Phone numbers: the API returns them **masked**; never show a full number the user didn't type
  themselves. Lookup inputs go in POST bodies: never in URLs, query strings, page titles, history,
  analytics or localStorage.
- Lookup-only: no page lists or browses people. No "recently checked numbers" feed.
- Label words (`reference.label_words`): warn in the claim/reply form ("describe what happened, not the
  person"). The moderator sees them flagged anyway.
- i18n: ar / fr / en, RTL for Arabic. Dates in the user's locale; claim months as YYYY-MM.

### 2.8 Rate limits a user can hit
| What | Limit (setting) |
|---|---|
| Store / carrier lookup | 60 / hour / IP |
| Phone lookup | 30 / day / user (own number free) |
| "Check it's really them" | 30 / hour / IP |
| Evidence uploads | 60 / day / user |
| OTP | see 2.1 |
| Ownership checks | `too_many_checks` |
| Community posts / comments / reactions | per hour and day, stricter for new accounts (`GET /me/posting-limits`) |
| Community pictures / reports / live text check | 100 uploads / day, 20 reports / day, 300 checks / hour (per user) |
| Community search / store follows | 60 searches / minute (user or IP), 60 follow changes / hour |

### 2.9 Suspended accounts
`/me.status = "suspended"`: the user can still sign in, read `/me`, their claims, notifications, reply
**as respondent** (right of reply), upload evidence for that, and appeal. Everything else answers 403
`account_inactive`. Show a banner and hide the rest. Filing / lookup suspensions are separate
(`filing_suspended`, `lookups_suspended` errors; self-check still works).

---

## 3. Visitor (no sign-in)

### 3.1 Store scanner ("Is this store OK to buy from?") — Built
| Endpoint | Sends | Gets |
|---|---|---|
| `POST /lookup/store` | `{url}`: FB page, IG, TikTok, Tayara, Marketplace, share links (fb.me, vm.tiktok.com) | `LookupOut` (below) |

`LookupOut` for a store: `kind, display, claims_by_buyers (SideOut), store (StoreFactsOut), photos
(PhotosOut), commerce (CommerceOut), link_unresolved, unresolved, resolved_from, lookalikes`; other fields null.
- `lookalikes` (built 2026-10-19, `services/lookalike`): for a page that is not verified, the verified
  stores whose handle or name looks like its own and that it is not linked to: `platform, handle, name,
  verification_kind, store_slug, url` (the band "Cette page n'est pas reliée à @… (Vérifiée)").
- `resolved_from` (a marketplace listing or a share link whose public view names its seller, built
  2026-10-16, `services/listing_seller`): `platform, listing_url, seller_url, seller_name (a shop's /
  Page's name, null for a person), found_at`. Everything else in the answer is the seller's page, the
  same facts as pasting `seller_url`: show "Annonce de <seller>" above the report and use `seller_url`
  for "Partager", the receipt and the claim. Read from the public view only (no login, robots.txt
  obeyed, a few seconds, cached a day): Tayara shop listings resolve; Facebook's robots.txt forbids
  automatic reading, so its listings stay unresolved.
- `unresolved` (with `link_unresolved`): `reason, platform, listing`. `reason`: `short_link` (a platform
  not read), `not_allowed` (robots.txt says no: Facebook), `not_read` (not readable just now),
  `seller_hidden` (the public view does not show the seller), `no_shop` (a Tayara listing by a private
  seller: check the number instead), `gone` (the listing no longer exists). Word it as a fact and say
  what to paste: the seller's profile or page (on the listing, tap the seller's name).
- `SideOut`: `under_review, under_review_by_type{type: n}, under_final_review,
  under_final_review_by_type{type: n}, reviewed_total, by_type, by_status, by_outcome, tier`.
  `under_final_review*` = claims published by the AI fast-track that a moderator hasn't confirmed yet:
  count + type only, not in `reviewed_total` (same card style as "under review"). In both `*_by_type`
  maps a claim without a type counts under the key `unclassified`.
- `StoreFactsOut`: `owner_verified, verified_since, first_seen, current_handle, previous_handles[],
  name_changes, reviewed_claims, answered, settled`.
- `PhotosOut`: `photos_indexed, also_on_other_stores, originals_registered, examples[] {match
  (identical | same_photo | similar), photo_url, other_photo_url, other_store, other_first_seen}`.
- `CommerceOut`: `orders_delivered_confirmed, distinct_buyers, ratings {count, averages{criterion:
  1-5}}`.

Errors: `invalid_identifier` (not a store link), `auth_required` 401 (a wa.me / phone link: "sign in to
check a number"), `rate_limited`.

UX:
- Unknown store = all zeros, same as a store with only private claims (the API never confirms existence).
  Say "No reports on record", not "clean".
- `link_unresolved = true`: nothing matched this link, and it is a kind the backend cannot match offline
  (a share link: fb.me, vm.tiktok.com, tiktok.com/t/…; or a listing whose public view did not name a
  shop, see `unresolved.reason`). Ask for the store / seller-profile address or a screenshot. Never say
  "private" or "unreachable": the API does not state that.
- Show facts as cards: tier, under-review counts (count + type only), outcomes, name-change history
  ("renaming doesn't erase history"), "X of Y photos also on other stores" with side-by-side examples,
  owner verified since, response record, buyer-confirmed orders, ratings (link to 3.4).
- Never mix ratings and claims into one score.

### 3.2 Delivery companies — Built
| Endpoint | Gets |
|---|---|
| `GET /lookup/carriers` | `[{code, name, website, claims: SideOut, stats: CarrierStatsOut}]` |
| `POST /lookup/carrier {carrier: code}` | `LookupOut` with `claims_as_delivery` + `delivery_stats` |

`CarrierStatsOut`: `orders, delivered, refused, returned, delivered_rate, avg_days_to_deliver,
enough_data`. Stats show only with enough buyer-confirmed orders from several stores
(`enough_data=false`: "not enough data yet").
Errors: `not_found` (unknown company), `rate_limited`.
UX: companies only. **Individual delivery agents are never public** (no agent search, no agent list).

### 3.3 Public trust card `/c/{slug}` — Built
| Endpoint | Sends | Gets |
|---|---|---|
| `GET /public/cards/{slug}` | | `{store, badge, verified_since, verified_until, business_phone (null or full number), other_stores[], name_changes, claims_by_buyers: SideOut, photos, commerce, recent_ratings[3], views, generated_at, url, story_url}` |
| `POST /public/cards/{slug}/check` | `{value}` number or link the buyer is chatting with | `{match: true | false | null, lookalike: LookalikeOut | null}` (null = unreadable input; `lookalike`: no match for a page whose name looks like the store's) |
| `GET /public/transparency` | | `ImpactOut` counts only, small counts null (`min_count`); page `/transparency` |
| `GET /public/cards/{slug}/qr.png` | | PNG |
| `GET /public/cards/{slug}/story.png` | | 1080x1920 PNG |

Errors: 404 (card revoked or ownership expired: "this card is no longer active"), `rate_limited` (check).
UX: "Check it's really them" answers match / no match only, never reveals the number. Live page
(`generated_at`): no "certified" wording. Each GET counts a view.

### 3.4 Store ratings (public list) — Built
`GET /public/stores/ratings?url=<store link>&cursor=&limit=` -> `{items: [{id, month, proof_type
(order | receipt_photo), scores{matches_photos, delivery_time, communication, packaging}, comment,
comment_hidden, store_reply, store_reply_hidden}], next_cursor}` (newest first; items only show the
month, so page with `next_cursor`; `null` = no more). Errors: 404 (unknown store), `not_a_store`,
`invalid_identifier`, `invalid_cursor`.
UX: never who rated. `comment_hidden`: "Comment hidden (wording)"; scores stay. Label as "buyer
ratings", separate from reports.

### 3.5 Receipt check `/r/{number}` — Built
`GET /public/receipts/{number}` -> `{valid, receipt_number, store, issued_at, total, items (count),
order_status}`. `valid=false`: "No receipt with this number".

### 3.6 Order confirmation link `/o/{token}` — Built
| Endpoint | Auth | Gets |
|---|---|---|
| `GET /public/orders/{token}` | none | `{reference, store, items[], total, currency, payment_method, delivery_company, status, buyer_confirmed, buyer_answer, delivered, rated}` |
| `POST /public/orders/{token}/confirm` | signed in **with the order's number** | same |
| `POST /public/orders/{token}/received` | same | same (then the buyer can rate) |
| `POST /public/orders/{token}/not-received` | same | `{order, claim_draft}` |

Errors: 404 (bad token), `not_the_buyer` (signed in with another number: "sign in with the number the
store used"), `order_cancelled`, `invalid_transition`, `already_received`.
UX: never shows the buyer's own data. Flow: view -> "Confirm" -> OTP sign-in (come back to the same
page) -> confirmed. Once `delivered`: "Rate this store" (`POST /ratings {order_token}`, 5.6).
`not-received` returns a pre-filled claim: open the claim wizard with it.

### 3.7 Communities, read-only — Built
Anyone reads without signing in (public talk, no personal data). With a token the same calls add the
viewer's flags (`viewer.following`, `viewer.upvoted / saved`, `is_author`) and the personalized "for
you". A bad or expired token on these public routes answers 401 (`token_expired`: refresh), never a
silent signed-out view.

| Screen | Endpoint (client function) | Gets |
|---|---|---|
| Communities | `GET /communities?include_archived=` (`listCommunities`) | `[CommunityOut]`, most members first (short list, no paging) |
| Community page | `GET /communities/{slug}` (`getCommunity`) + `GET /feed?community={slug}` | `CommunityOut`; its posts (an archived community is read-only but its own feed still lists its posts) |
| Feed | `GET /feed?tab=&period=&community=&kind=&platform=&verified_only=&min_price=&max_price=&has_media=&language=&cursor=&limit=` (`listFeed`) | `FeedPageOut {items: [PostCardOut], next_cursor, tab, personalized}` |
| Why this post | `GET /feed/explain/{post_id}` (`explainFeedPost`) | `{post_id, personalized, reasons[] {code, message, params}}` |
| Post page | `GET /posts/{post_id}` (`getPost`) | `PostOut` = card + `body`, all `media`, `accepted_comment_id`, `accepted_comment`, `removal_reason` (author / staff only). Counts one view per signed-in reader |
| Comments | `GET /posts/{post_id}/comments?sort=best|new|old&cursor=&limit=` (`listPostComments`) | `Page[CommentOut]`: top-level page (best: accepted answer first), replies nested up to depth 8 |
| Continue a thread | `GET /comments/{comment_id}?sort=` (`getComment`) | `CommentOut` with all its replies |
| Search | `GET /search?q=&type=posts|communities|stores&community=&cursor=&limit=` (`searchCommunity`) | `SearchOut {query, hint, posts, communities, stores}` (each a Page, or null when not asked for) |
| Verified-store directory | `GET /directory/stores?community=&platform=&q=&sort=name|followers|active&cursor=&limit=` (`listStoreDirectory`) | `Page[StoreCardOut]` |
| Store social page | `GET /stores/{profile_id}/page?posts_limit=` (`getStorePage`) | `StorePageOut {store: StoreCardOut, claims_by_buyers: SideOut, facts: StoreFactsOut, photos: PhotosOut, commerce: CommerceOut, recent_ratings[3], can_follow, posts: Page}` |
| Store's posts | `GET /stores/{profile_id}/posts?cursor=&limit=` (`listStorePosts`) | `Page[PostCardOut]` |
| Suggestions | `GET /suggestions/communities?limit=` (`listSuggestedCommunities`), `GET /suggestions/stores?limit=` (`listSuggestedStores`) | `[{community: CommunityOut, reason}]`, `[{store: StoreCardOut, reason}]` |
| Composer / buttons data | `GET /community/reference` (`getCommunityReference`) | `{post_kinds[] {code, label, store_only}, reaction_kinds[] {code, label, targets[post | comment]}, report_reasons[] {code, label}, limits {max_depth, title_max_chars, body_max_chars, comment_max_chars, media_per_post, media_per_comment, media_max_mb, media_mimes}}` |

Feed tabs: `for_you` (hot boosted by your follows, reads and reactions; signed out or personalization
off: served as `hot`, so check `tab` and `personalized`), `hot`, `latest`, `top` and `most_discussed`
(within `period` = day | week | month | all, default week), `unanswered` (questions without a visible
comment: the last 7 days oldest first, then older ones), `following` (sign-in, else 401
`auth_required`). Filters combine; `platform` = store posts from that platform + posts mentioning one.

Models:
- `CommunityOut`: `id, slug, name, description, category, icon, member_count, post_count, archived,
  created_at, viewer {following}`.
- `PostCardOut`: `id, community {id, slug, name, icon}, kind, title, body_preview, author, media (first
  4), media_count, price, currency, language, mentions[], counts {comments, upvotes, helpful, saves,
  shares, views}, viewer {upvoted, helpful, saved, shared, is_author, reported}, ai_facts {price
  {below_similar_pct, similar_count, median_price}} | null, has_accepted_answer, created_at, edited_at,
  last_activity_at, status`.
- `AuthorOut`: `kind: user | store, display_name, user_id (user only), store {profile_id, platform,
  handle, url, verified} (store only), badges[]` (`verified_store`, `verified_seller`,
  `confirmed_buyer`, `official_carrier`).
- `MediaOut`: `id, status, mime, url, thumb_url` (short-lived links, 1 h, setting
  `community_media_url_ttl_seconds`: re-fetch the post instead of caching the URLs), `width, height, facts
  {registered_original_of | seen_earlier_on: {platform, handle, url, first_seen, match}}`.
- `MentionOut`: `profile_id (verified stores only), platform, handle, url, verified`.
- `CommentOut`: `id, post_id, parent_id, depth, author (null = placeholder), body, media, counts
  {replies, upvotes, helpful}, viewer {upvoted, helpful, is_author, reported}, is_accepted, created_at, edited_at,
  status, replies[], more_replies`.
- `StoreCardOut`: `profile_id, platform, handle, url, display_name, verified, verified_since, followers,
  posts, communities[] {community, posts}, trust_card_url, facts {claims_tier, claims_under_review,
  claims_reviewed, orders_delivered_confirmed, ratings}, viewer {following, is_owner}`.
- `reason` (explain, suggestions): `{code, message, params}`: translate `code`, fill with `params`.

Errors: `community_not_found`, `post_not_found`, `comment_not_found`, `store_page_not_found` (store not
public here: offer the store scanner), `auth_required`, `invalid_cursor`, `invalid_period`,
`invalid_sort`, `query_too_short`, `rate_limited` (search). Unknown `tab` / `sort` values: 422
`invalid_input`.
UX:
- Authors are a display name + badges or a store, **never a phone number or a store's owner**.
- Mentions of stores render as fact cards: open the store scanner with `POST /lookup/store {url}`.
- Search `hint = lookup_phone`: numbers are never searched, offer the phone lookup (5.8);
  `hint = lookup_store`: offer the store scanner (the matching directory store, if any, is in `stores`).
- `more_replies > 0`: "Continue this thread" (`getComment`). Placeholder comments (author null, status
  removed / hidden): show "[removed]" and keep the replies.
- `media.facts` are facts, never verdicts: "This photo is a registered original of @x" / "Seen earlier
  on @x". `ai_facts.price`: "60 % below similar posts (12 posts)".
- Reactions and ranking never touch tiers, ratings or store facts. Store cards are never sorted by
  claims; the directory is opt-in (stores with an active trust card).

---

## 4. Sign-in and demo tools

### 4.0 Sign-up — Built (2026-09-30)
| Step | Call | Gets / errors |
|---|---|---|
| 1. Phone | `POST /auth/signup/start {phone}` | 202 `{expires_in}`. Tunisian numbers only: 422 `phone_not_tunisian`; `invalid_identifier`; 429 `rate_limited`. Same answer whether the number has an account. |
| 2. Code | `POST /auth/signup/verify-phone {phone, code}` | `{signup_token, expires_in}` (single-use, 15 min). 401 `otp_invalid` (with `attempts_left`, 5 tries per code) / `otp_locked`; 409 `account_exists` (only after the code is proven: offer sign-in). |
| Live nickname check | `GET /auth/nickname-available?nickname=` | `{available, reason}` (`reason` = a nickname error code below). 30 / min per IP. |
| 3. Form | `POST /auth/signup {signup_token, full_name, nickname, email, password, account_type: buyer\|store, store_url?, language?, device_key?, platform}` + `X-Client-Type: web` | **201** `TokenOut` (signed in, `is_new: true`, refresh cookie) + `email_verification_sent`, `store_challenge` (null, or `{challenge_id, code, expires_at, platform, handle}` for stores → go to 6.1 with it). 401 `signup_token_invalid` (start again); 409 `account_exists` / `nickname_taken` / `email_taken` / `store_already_verified`; 422 `full_name_invalid`, `nickname_invalid` / `nickname_reserved` / `nickname_not_allowed` (phone number or label word), `email_invalid`, `password_too_short` / `password_too_long` / `password_too_common` / `password_contains_personal`, `store_url_required`, `not_a_store`, `profile_link_needed`, `invalid_identifier`. A refused form can be fixed and resent with the same token. |
| Confirm email (optional) | `POST /auth/email/verify {token}` (no sign-in; token from the link `/verify-email?token=`) | `{verified: true}`; 400 `email_token_invalid`. |
| Resend the link | `POST /auth/email/resend` (signed in) | 202 `{sent: true}`; 400 `no_email`, 409 `email_already_verified`, 429 `rate_limited`, 503 `email_unavailable`. |

`GET /me` also returns `nickname`, `full_name`, `email`, `email_verified`, `account_type`, `has_password` (own data only; the phone stays masked). Public author names show the nickname. Demo accounts: the password and emails are in `backend/app/demo/personas.py`; emails appear in `GET /dev/inbox` (channel `email`).

### 4.1 Sign-in — Built
**Password sign-in (2026-09-30):** `POST /auth/login {identifier, password, device_key?, platform}` + `X-Client-Type: web`
(identifier = phone, Tunisian by default, or e-mail) -> `TokenOut` + refresh cookie. `401 invalid_credentials` (same for an
unknown account, a wrong password and an account without a password: those use the SMS code), `429 rate_limited` after 5
failures in 15 min for that identifier (`retry_after_seconds`, lock 5 min; settings `login_max_failures`,
`login_failure_window_seconds`, `login_lock_seconds`), `403 account_inactive`, `422 invalid_identifier`.
`403 staff_use_console`: a moderator or admin account never signs in here (nor by SMS code): staff use the console, `/moderation/sign-in` (e-mail + password, optional e-mail code); see `docs/contracts/staff-console.md`.
**Forgot password:** `POST /auth/password/reset/start {phone}` -> 202 (same answer for any number; Tunisian only) ->
`POST /auth/password/reset/verify {phone, code}` -> `{reset_token, expires_in}` (`otp_invalid` + `attempts_left`, `otp_locked`,
`404 no_account` after the code) -> `POST /auth/password/reset {reset_token, password}` -> signed in (`TokenOut`), every
other session signed out; `401 reset_token_invalid`, password rule errors as in sign-up.
Screens: phone -> code (6 boxes, resend after cooldown, `expires_in` countdown) -> optional name /
language if `is_new`. Calls: 2.1. Keep a `next` path to return to (order link, card, claim).

### 4.2 Demo panel (dev only) — Built
| Endpoint | Sends | Gets |
|---|---|---|
| `GET /dev/personas` | | `[{key, label, kind (moderator | store | buyer | carrier_rep | number), role, phone, can_sign_in, account}]` |
| `POST /dev/login-as` + `X-Client-Type: web` | `{key}` | same as OTP verify (cookie set) |
| `GET /dev/inbox?persona=&limit=` | | `[{at, channel (sms | whatsapp), to, persona, text}]` (OTP codes, claim notices) |
| `POST /dev/claims/{id}/expire-deadline` | `{when: passed | soon}` | `{claim_id, response_deadline, status, closed_unanswered, reminders_sent}` |

- Every `/dev` route is 404 unless `APP_ENV=dev` and `DEMO_TOOLS`. **Feature-detect**: show the panel
  only if `GET /dev/personas` answers 200.
- Errors: `persona_not_found`, `no_account` (a "number" persona can't sign in), `not_awaiting_response`.
- Suggested UI: a floating "Demo" drawer: persona switcher, inbox (auto-refresh), "skip reply window"
  button on claim pages.

---

## 5. Buyer (signed-in user)

### 5.1 Home — Built
`GET /me` (bell count, menus) + quick actions: check a store (3.1), check a number (5.8), file a claim
(5.4), my orders (5.6). Lists: `GET /me/claims` (filed), `GET /me/claims-against` (self-check).

### 5.2 Notifications (bell) — Built
**Frame counters (2026-10-03, build map NTF-1):** `GET /me/counters` -> `{notifications_unread,
disputes_to_answer, orders_to_act, store_to_do, messages_unread}`, one call per page load for the left
menu's badges and the bell (`useCounters()`, reloaded when the window gets the focus back and after
"read one / read all"). `disputes_to_answer` = my disputes (reporter or reported party) where the next
move is mine: the other side wrote last, I'm the reported party and haven't answered yet, the other side
proposed an outcome, or a moderator asked me for more evidence (only while the thread rules still let me
post). `orders_to_act` = as a buyer, orders to confirm or to mark received / not received.
`store_to_do` = null for a non-store account; 1 while a store is not verified; then the orders it
confirmed and still has to ship (more to-dos join with the dashboard). `messages_unread` = null until
conversations exist. A suspended account can read it. 401 signed out.

| Endpoint | Gets |
|---|---|
| `GET /me/notifications?limit=&cursor=` | `{items: [{id, kind, payload, created_at, read}], next_cursor, unread_count}` (newest first; `unread_count` = all unread, for the bell). Error: `invalid_cursor` |

**Always call it with `limit`** (e.g. `?limit=20`, max 100), also for the first page. Without `limit`
and without `cursor` the route returns the **old shape**: a plain array of the latest 100, no
`next_cursor`, no `unread_count` (kept only for compatibility). The generated client types the response
as either shape: always pass `limit` and read `items`.
| `POST /me/notifications/{id}/read` | 204 |
| `POST /me/notifications/read-all` | `{marked, unread_count: 0}` ("mark all as read") |

Payloads carry ids only; **the app words each kind** (neutral wording):
| kind | Words / link |
|---|---|
| `claim.approved` | A claim you filed / a claim about you is now open for replies -> claim. `fast_tracked: true` in the payload = published after the automatic evidence checks; a moderator still does a final review |
| `claim.response` | The other side answered -> claim |
| `claim.proposal` | The other side proposed a settlement -> claim |
| `claim.outcome` | The claim has an outcome -> claim |
| `claim.reopened` | The claim was reopened (late reply, appeal) -> claim |
| `claim.deadline_soon` | Your reply deadline is close -> claim |
| `claim.evidence_requested` | A moderator asked for more evidence -> claim |
| `claim.pulled_back` | A moderator unpublished the claim at final review (reason in the claim's `outcome_reason`; not a dismissal) -> claim |
| `appeal.decided` | Your appeal was decided -> my appeals |
| `sanction.imposed` | A restriction was put on your account (`sanction_id`, `kind`) -> my sanctions (5.5), with "Appeal" |
| `photo_used_elsewhere` | Your registered photo appears on another store -> originals |
| `order.received` / `order.not_received` | The buyer answered -> order (`order_id`) |
| `rating.new` / `rating.replied` / `rating.decided` | -> ratings (`rating_id`, `status`) |
| `community.comment` / `community.reply` | Someone commented on your post / replied to your comment -> post (`post_id`, `comment_id`) |
| `community.answer_accepted` | Your answer was accepted -> post (`post_id`, `comment_id`) |
| `content.hidden` / `content.removed` / `content.restored` | Your post or comment was hidden (`auto: true` = by members' reports, waiting for a moderator) / removed / restored; `reason_code` = report reason code -> the post (`target_type`, `target_id`, `post_id`) |
| `content.report_decided` | A moderator decided on content you reported (`outcome`: `actioned` | `dismissed`) -> the post |

Unknown kinds: show a generic "Update" and link by the ids present. Infinite scroll with `next_cursor`;
"Mark all as read" = `POST /me/notifications/read-all`; bell count = `unread_count` (or `/me`).

### 5.3 My claims and the thread — Built
| Endpoint | Sends | Gets |
|---|---|---|
| `GET /me/claims` | | `[ClaimSummaryOut]` |
| `GET /me/claims-against` | | `[ClaimSummaryOut]` (your number and its wallets, your stores, companies you represent) |
| `GET /claims/{id}` | | `ClaimDetailOut` |
| `POST /claims/{id}/entries` | `{entry_type: response | rebuttal | correction, text (10-2000), evidence_ids (1-20)}` | `ClaimDetailOut` |
| `POST /claims/{id}/resolutions` | `{outcome, note?}` | `{id, outcome, proposed_role, note, created_at}` |
| `POST /claims/{id}/resolutions/{rid}/accept` | | `ClaimSummaryOut` |
| `POST /claims/{id}/resolutions/{rid}/decline` | | 204 |
| `GET /evidence/{id}/view` | | `{url, expires_in}` |

`ClaimSummaryOut`: `id, title, type (null = not classified yet), classified_by, carrier_code,
reporter_role, direction, status, outcome, visibility (private | pending_public | public), platform,
incident_date, amount, currency, created_at, content_hidden, fast_tracked, final_review_pending`.
`classified_by`: `user | moderator | ai` (ai = type set by the fast-track model). `fast_tracked` +
`final_review_pending`: published after the automatic evidence checks, a moderator's final review is
still to come: show "Published after automatic evidence checks, final review pending" (never "verified").
`ClaimDetailOut` adds: `viewer_role (claimant | respondent | staff), timeline, related_claim_id,
response_deadline, outcome_reason, outcome_set_at, open_resolution {id, outcome, proposed_role, note,
can_answer}, more_evidence_request {note, requested_at}, allowed_entry_types[],
can_propose_resolution, entries[] {id, role, entry_type, round, text, status, created_at, evidence[]}`.

**Buttons come from the API**, never computed in the app:
- `allowed_entry_types` -> "Answer" (response), "Rebuttal", "Correction". Empty = no reply button.
- `can_propose_resolution` -> "Propose a settlement": outcomes from `reference.claim_outcomes` where
  `set_by = "both_parties"` and `applies_to` is `either` or the claim's `direction`.
- `open_resolution.can_answer` -> Accept / Decline. If you proposed: "Waiting for the other side".
- `more_evidence_request` (claimant) -> banner with the moderator's note + "Add evidence" (correction).

Errors: `not_found` (not yours / hidden on purpose), `claim_not_open`, `rounds_exhausted` (3 per side),
`invalid_entry_type`, `newer_claim_open` (reply in the newer claim), `evidence_invalid`,
`missing_evidence`, `invalid_outcome`, `resolution_pending` (answer the open proposal first),
`own_proposal`, `account_inactive`.

UX:
- **Respondent before moderation** (`content_hidden = true`): title "Claim under review" (or "Claim not
  published"), no text, no amount, no evidence: "A claim about you is in review. You'll see it and can
  answer once a moderator reviews it." Never a verdict.
- Entries are immutable: no edit/delete anywhere. Corrections are new entries. Claimants can't delete a
  claim (only a settlement accepted by both sides closes it).
- Every reply needs its own evidence: the reply form embeds the upload flow (2.4).
- Evidence is visible only to the two parties and staff: file tiles open via `/evidence/{id}/view`
  on click. `EvidenceOut.viewable` follows the same rule as the view call (uploader; the other party
  once a moderator approved the claim, files of visible entries; active staff): `false` = show a
  locked tile, the view call would 404. `shared_with_other_party` only means a blurred copy exists
  (`?variant=redacted`).
- Draft helper: "Help me write a reply" = `POST /ai/draft-reply` (11.1), both parties.
- `response_deadline`: countdown for the respondent. `unanswered` is not final: the respondent can still
  answer (reopens as disputed).
- Show `timeline` (storyline) as a vertical list; `related_claim_id` as "Linked report".
- Outcome with `outcome_reason` (moderator outcomes): show the reason as written.
- Hidden entries (moderator) simply don't appear for parties.

### 5.4 File a claim (wizard) — Built
`POST /claims` -> 201 `ClaimDetailOut` (status `submitted`).

| Step | Fields | Source / rule |
|---|---|---|
| 1. Who | `direction`: `buyer_to_seller` (a store / seller number), `seller_to_buyer` (only if `/me.verified_store`), `to_delivery` (company or agent) | |
| 2. Target | `target {type: profile | phone | payment_handle | carrier, value, provider?}` | store link, phone, D17/Flouci wallet (`provider`), carrier code. Delivery: `carrier_code` required; `as_store: true` to report as your verified store |
| 3. Type (optional) | `type` | `reference.claim_types` filtered by `direction` (or `either`) and `reporter_roles`. "I don't know" = leave empty (classified later) |
| 4. What happened | `title` (5-120), `text` (20-2000), `incident_date` (not future), `amount?` (TND, 3 decimals), `platform?`, `timeline?` (<= 30 `{at, event}`), `related_claim_id?`, `order_id?` | label-word hint while typing |
| 5. Evidence | `evidence_ids` (1-20) | checklist from the type's `required_evidence` groups: one kind from **every** group |
| 6. Review + submit | | |

Pre-filled drafts (open the wizard with them): `GET /orders/{id}/claim-draft`,
`GET /orders/{id}/delivery-report-draft` (store), `claim_draft` from "not received" (buyer). Drafts carry
`required_evidence`; a draft `target.value` may hold the full number the store typed: **display
`target_display`**.

Errors: `filing_suspended`, `store_required` (buyer reports need a verified store), `invalid_reporter`
("this report is for stores/buyers"), `invalid_direction`, `invalid_type`, `invalid_date`,
`missing_evidence` (message lists the missing groups), `evidence_invalid`, `too_much_evidence`,
`self_claim`, `duplicate_claim` 409 (one active claim per reporter and target: link to it),
`invalid_target`, `invalid_carrier`, `invalid_order`, `invalid_related`, `invalid_platform`,
`invalid_timeline`, `invalid_identifier`.

UX:
- Free-form first: title + story + proof. The type only adds the evidence checklist.
- After submit: "Your claim is in review. Before a moderator reviews it, the public sees at most 'under
  review' (count + type), never details." Only established reporters' claims show that count.
- Tell the user the reported side will see the claim **and its evidence** after approval (so don't upload
  unrelated private files).
- "Tell us what happened" first step: `POST /ai/claim-helper {story, direction, target_hint?}` (11.1)
  returns a draft (title, factual text, storyline, suggested type + its evidence groups, label words)
  and questions about missing facts: pre-fill the wizard; the user edits everything, nothing is filed.
  Label-word hints while typing: `label_words` of `POST /content-check` (10; it normalizes Arabizi /
  Arabic spellings; ignore its `blocked_code`, which is for community text) or `reference.label_words`.
- After submit the claim may be **fast-tracked** (automatic evidence checks, `claim.approved`
  notification with `fast_tracked: true`): published as "under final review" until a moderator
  confirms or pulls it back.

### 5.5 Appeals — Built
| Endpoint | Sends | Gets |
|---|---|---|
| `POST /appeals` | `{target_type: claim_outcome | ownership_rejection | sanction, target_id, text (20-3000)}` | `AppealOut {id, target_type, target_id, text, status (open | upheld | overturned), decision_reason, created_at, decided_at}` |
| `GET /me/appeals` | | `[AppealOut]` |
| `GET /me/sanctions` | | `[{id, kind (filing_suspended | lookups_suspended | account_suspended), source (staff | strikes), reason, starts_at, ends_at (null: until lifted), lifted_at, active, appealable, appeal_id, appeal_status}]` newest first (a suspended account too) |
| `GET /me/ownership-challenges` | | `[MyChallengeOut]` (6.1): rejections carry `decision_reason`, `appealable`, `appeal_id` |

`target_id`: the claim id / the ownership challenge id / the sanction id (from `GET /me/sanctions` /
`GET /me/ownership-challenges`, where `appealable = true` shows the "Appeal" button). One appeal per decision, within
30 days (`reference.limits.appeal_window_days`).
Errors: `already_appealed`, `appeal_window_passed`, `not_appealable`, `appeal_moot`, `newer_claim_open`.
UX: "Appeal this outcome" on claims with a moderator outcome; decided by a different moderator.
"My account" -> restrictions (`GET /me/sanctions`): active ones first, never who imposed them.

### 5.6 My orders (as a buyer) and rating — Built
| Endpoint | Sends | Gets |
|---|---|---|
| `GET /me/orders?before=&limit=` | | `[MyOrderOut {id, reference, store, status, buyer_confirmed, buyer_answer, delivered, rated, items, total, currency, payment_method, delivery_company, tracking_number, created_at}]` |
| `GET /me/orders/{id}` | | `MyOrderOut` + `history[] {status, at}` (store notes stay private) |
| `POST /me/orders/{id}/confirm` | | `MyOrderOut` |
| `POST /me/orders/{id}/received` | | `MyOrderOut` |
| `POST /me/orders/{id}/not-received` | | `{order, claim_draft}` |
| `POST /ratings` | proof = exactly one of `order_id`, `order_token`, `evidence_id` (+ `store_url` for a receipt photo); `matches_photos, delivery_time, communication, packaging` (1-5); `comment?` | `RatingOut {id, status (published | pending | rejected), proof_type, scores, comment, store_reply, created_at}` |

Receipt-photo evidence kinds: the setting `rating_proof_kinds`, given by `GET /reference`
(`rating_proof_kinds`; default `purchase_receipt`, `delivery_slip`, `parcel_label`, `payment_receipt`).
Errors: `not_the_buyer`, `invalid_transition`, `order_cancelled`, `already_received`, `already_rated`,
`proof_required`, `not_delivered`, `own_store`, `receipt_reused`, `order_not_confirmed`, `not_a_store`,
`evidence_invalid`.
UX: "Rate" only when `delivered && !rated`. Order proof publishes at once; receipt photo goes `pending`
(a moderator checks it). Ratings are opinions, shown apart from claims.

### 5.7 Self-check — Built
`GET /me/claims-against` + `POST /lookup/phone` with your own number (`is_self = true`, not
rate-limited): shows `claims_by_sellers` (claims stores filed about you as a buyer) and
`claims_as_delivery`. UX: "Claims about your number" with the right to answer each.

### 5.8 Check a number — Built
`POST /lookup/phone {phone}` -> `LookupOut`. A regular user sees `claims_by_buyers` (buyer->seller claims
on that number), `photos`, `commerce`. `claims_by_sellers`, `buyer_report`, `delivery_agent_report` are
null for them.
Errors: `lookups_suspended`, `rate_limited` (30 / day), `invalid_identifier`, 401 when signed out.
UX: result screen shows the number **masked** (`display`). Don't keep a history of checked numbers.

---

## 6. Store (verified store owner)

Store menus show when `/me.verified_store = true`. Buyer checks unlock **7 days** after verification.

### 6.1 Store verification — Built
Business number (shown publicly on the store lookup `store.business_phone` and the trust card; the owner's own phone never is): `POST /stores/{profile_id}/business-phone/start {phone}` → 202 `{expires_in}`; `POST /stores/{profile_id}/business-phone/verify {phone, code}` → `{business_phone, verified_at}`; `DELETE /stores/{profile_id}/business-phone` → 204. Owner of the store's active ownership period only (403 `not_store_owner`); Tunisian numbers only. `GET /stores/mine` gives `profile_id` + `business_phone`.

| Endpoint | Sends | Gets |
|---|---|---|
| `POST /stores/ownership` | `{url}` | 201 `{challenge, store {platform, handle, url}}` |
| `GET /stores/ownership/{id}` | | `ChallengeOut` |
| `POST /stores/ownership/{id}/check` | | `ChallengeOut` (status `checking`) |
| `POST /stores/ownership/{id}/screenshot` | `{evidence_id}` (kind `profile_screenshot`) | `ChallengeOut` (status `pending_review`) |
| `GET /stores/mine` | | `[{store, verified_since, valid_until, active, badge}]` |
| `GET /me/ownership-challenges` | | `[MyChallengeOut]` newest first (latest 100; a suspended account too) |

`ChallengeOut`: `id, code (TL-XXXXXX), status (pending | checking | pending_review | verified | rejected
| failed | expired), method, expires_at (48 h), last_check_result, last_check_message, instructions`.
`last_check_result`: `code_found | code_not_found | blocked | not_found | error | other_account |
store_already_verified` (translate by this code; `last_check_message` is English).
Flow: paste link -> show code big + copy button -> "Put it in your bio, save, then Check" -> poll
`GET` every ~3 s while `checking` (10-30 s, browser automation) -> `blocked`: offer screenshot upload ->
moderator review.
Errors: `not_a_store`, `profile_link_needed`, `store_already_verified` (moderator handles transfers),
`challenge_expired`, `challenge_closed`, `too_many_checks`, `evidence_invalid`.
UX: verification lasts 90 days (`valid_until`); `active=false` -> "Verification expired: verify again".
`MyChallengeOut` = `ChallengeOut` + `store, created_at, decided_at, decision_reason, appealable, appeal_id`:
resume an open verification or appeal a rejection from this list (no need to keep the id). A `pending`
one past `expires_at` is expired: start again.

**The new-store page `/setup` (build map section 1, 2026-10-03; contract
`docs/contracts/section-1-store-verification.md`, shapes `app/api/v1/my_store_schemas.py`):**

| Endpoint | Sends | Gets |
|---|---|---|
| `GET /me/store` | | `StoreSetupOut {kind page\|here\|null, profile, verification {state none\|pending\|checking\|review\|refused\|expired\|verified, kind social\|native, method, challenge_id, code, expires_at, attempts, last_check_result, email_hint, verified_at, valid_until, refused_reason}, locked_actions[], available_actions[], steps[{key identity\|delivery\|returns\|first_product, done, skipped}], ready_to_open, status, opened_at, page_url}`; a buyer gets `kind: null` |
| `GET /reference/stores` | | store types, categories, governorates (fr/ar/en, region, lat/lng), return rules, delivery modes, fee plans, tints, layouts, `limits` (hashtags, tagline, return text, name, FAQ, a store born here's order cap) |
| `GET` / `PATCH /me/store/details` | `StoreDetailsIn` (only what changed; `null` clears) | `StoreDetailsOut`; 422 with `field`: `unknown_code`, `phone_number_not_allowed`, `accusation_not_allowed` (+ `index` for a hashtag / FAQ line), `name_too_long`, `too_many_faq`, `return_policy_conflict`, `shop_hours_invalid`, `media_not_found`, `invalid_input` |
| `GET` / `PUT /me/store/delivery` | the whole delivery set-up | `StoreDeliveryOut`; 422 `fee_required` (a per-governorate plan needs a fee on every served zone) |
| `GET /stores/{profile_id}/delivery-quote?governorate=` | | `{served, fee, delay_days}` |
| `POST /me/store/skip-first-product` | | `StoreSetupOut` |
| `POST /me/store/open` | | `StoreSetupOut`; 409 `setup_incomplete` (+ `missing[]`), `already_open` |
| `GET /me/store/qr.png` | | PNG QR code of the open store's page; 409 `store_not_open` |
| `POST /auth/email/verify-code` | `{code}` (6 digits, signed in) | `{verified, native_store_verified}` (a store born here is verified by its e-mail) |

Every `/me/store/*` write: `404 no_store`, `403 store_not_verified` before verification.

### 6.2 Order book — Built
| Endpoint | Sends | Gets |
|---|---|---|
| `POST /orders` | `{store_url?, buyer_phone, items[{name, size?, color?, qty, unit_price}], payment_method (code), carrier_code?, delivery_company?, tracking_number?, city?, note?}` | 201 `{order, buyer_check: LookupOut | null, buyer_check_unavailable (daily_check_limit | lookups_suspended), whatsapp_message, whatsapp_link}` |
| `GET /orders?status=&before=&limit=` | | `[OrderOut]` |
| `GET /orders/{id}` | | `OrderOut` + `history[] {status, note, at}` |
| `POST /orders/{id}/status` | `{status, note?, tracking_number?}` | `OrderOut` |
| `GET /orders/{id}/whatsapp` | | `{message, link}` |
| `GET /orders/{id}/claim-draft` | | draft (refused / returned only) |
| `GET /orders/{id}/delivery-report-draft` | | draft for the carrier |
| `POST /orders/{id}/receipt` | | `{receipt_number, pdf_url (10 min), verify_url}` |

`OrderOut`: `id, reference, status, buyer_phone (masked), buyer_confirmed, items, total (computed by the
server), currency, payment_method, delivery_company, carrier_code, tracking_number, city, note,
receipt_number, buyer_answer, created_at`.
Status moves: `pending_confirmation -> confirmed | cancelled`; `confirmed -> shipped | cancelled`;
`shipped -> delivered | refused | returned`; `delivered -> returned`. Offer only these buttons.
Errors: `store_required`, `not_your_store`, `own_number`, `invalid_items`, `invalid_payment_method`,
`invalid_carrier`, `invalid_transition`, `order_not_confirmed` (receipt), `not_claimable`, `no_carrier`,
`invalid_identifier`.
UX:
- After create: show the **buyer check** (6.5 layout, with watermark) and a big "Send on WhatsApp" button
  (`whatsapp_link`, opens wa.me). Buyer check null: explain `buyer_check_unavailable` or "available 7
  days after verification".
- Refused / returned -> "Report this buyer" (claim draft) and "Report the delivery company" (delivery
  draft). Receipt: open `pdf_url` in a new tab; re-POST for a fresh link (same number).
- Carrier stats count only buyer-confirmed orders: nudge the store to send the confirmation link.

### 6.3 Ratings and replies — Built
| Endpoint | Sends | Gets |
|---|---|---|
| `GET /stores/ratings?store_url=&limit=` | | `[RatingOut + store]` (published ratings of my stores) |
| `POST /ratings/{id}/reply` | `{text (3-1000)}` | `RatingOut` |

Errors: `already_replied` (one reply), `not_your_store`. UX: reply is public and permanent.

### 6.4 Trust card, QR, story image — Built
| Endpoint | Sends | Gets |
|---|---|---|
| `POST /stores/cards` | `{store_url?}` | 201 `CardOut {id, slug, url, qr_url, views}` |
| `GET /stores/cards` | | `[CardOut]` |
| `DELETE /stores/cards/{id}` | | 204 |

Story image: `/api/v1/public/cards/{slug}/story.png` (download button). Errors: `store_required`,
`not_your_store`. UX: opt-in; the card shows the store's full claim history (not curatable). Show the
view counter. Creating a card also lists the store in the community directory (opt-in rule).

### 6.5 Buyer check (and agent check) — Built
`POST /lookup/phone {phone}` (full number, exact match) as a store verified for >= 7 days.
- `buyer_report`: `{reported, total, distinct_stores, items[] {month, type, status, outcome,
  buyer_replied}, tier, orders_delivered_confirmed, stores_delivered, watermark}`.
- `delivery_agent_report` (the number as a delivery agent): `{reported, total, distinct_reporters,
  items[] {month, type, status, outcome, agent_replied}, tier, watermark}`.
UX:
- **Show `watermark` over the result** (visible, repeated): it traces leaked screenshots to the store.
- Reviewed claims only; month only (never the day); never which stores reported, never evidence, never
  dismissed claims. "Reported by N different stores" matters more than N claims.
- Also show positive history: "N orders delivered and confirmed, from M stores".
- Never offer "share" or "export" on this screen.

### 6.6 Report a buyer / a delivery company — Built
Claim wizard (5.4) with `direction: seller_to_buyer` or `to_delivery` + `as_store: true`. Several open
reports against one company are allowed (several parcels); link the order (`order_id`).

### 6.7 Original photo registry — Built
| Endpoint | Sends | Gets |
|---|---|---|
| `POST /stores/originals` | `{evidence_id}` (kind `original_photo`), `store_url?` | 201 `{original {id, registered_at, width, height}, seen_on_other_stores}` |
| `GET /stores/originals` | | `[OriginalOut]` |

Errors: `photo_already_registered` (another store registered it first), `already_registered`,
`not_processed`, `store_required`, `not_your_store`, `evidence_invalid`.
UX: first to register owns it. Copies elsewhere trigger `photo_used_elsewhere` notifications.

### 6.8 Store posts and store social page — Built
Posts of a `store_only` kind (`store_post`, see `GET /community/reference`) are posted **as the store**
(the owner stays private: `author.kind = "store"`, no `user_id`), with a `price` (TND) and photos.
A verified store can also comment / answer as the store (`store_profile_id` on the comment).

| Step | Call (client function) | Notes |
|---|---|---|
| 1. Photo ticket | `POST /media/uploads {mime, size_bytes}` (`createMediaUpload`) | 201 `{media: MediaOut (pending_upload), upload_url, method: "PUT", headers, expires_in}` (15 min). Images only (`image/jpeg|png|webp|heic`), 10 MB |
| 2. Bytes | `PUT upload_url` with exactly `headers` | Straight to storage, **no Authorization header** (same as evidence, 2.4) |
| 3. Confirm | `POST /media/{media_id}/complete` (`completeMediaUpload`) | `MediaOut` `status: "ready"`: re-encoded JPEG (max 2048 px) without EXIF/GPS + 480 px thumbnail |
| 4. Post | `POST /posts {community, kind: "store_post", title, body, price, media_ids[], store_profile_id}` (`createPost`) | 201 `PostOut`. `store_profile_id` from `GET /stores/mine`. Up to 10 photos per post (4 per comment), each usable once |
| Edit / delete | `PATCH /posts/{id} {title?, body?, price?}` (`editPost`), `DELETE /posts/{id}` (`deletePost`) | `price: null` clears it |
| Store page | `GET /stores/{profile_id}/page`, `GET /stores/{profile_id}/posts` (3.7) | Header, facts (same as a lookup), photo facts, ratings, posts, followers |

Photos of store posts go into the image index as the store's photos: when a photo is a registered
original of another store, or was seen earlier on another store, `media.facts` says so
(`registered_original_of` / `seen_earlier_on {platform, handle, url, first_seen, match}`). The AI may add
a price fact to the post (`ai_facts.price`, only with >= 3 similar store posts). Both are facts, never
verdicts.
Errors: `store_required` (store kind without `store_profile_id`), `not_your_store` (not a store you own
and verified now), `price_not_allowed` (price on a non-store kind), `too_many_media`, `media_invalid`
(not your own ready, unused picture), `invalid_file_type`, `file_too_large`, `upload_missing` (PUT not
done yet), `upload_mismatch`, `invalid_image`, `media_rejected` (upload again), `media_not_found`,
`phone_number_not_allowed`, `accusation_not_allowed` (+ `suggest`, `field`, `spans`), `invalid_title`,
`body_too_long`, `community_archived`, `posting_paused` (+ `until`), `rate_limited` (+
`retry_after_seconds`). Store follows: `store_not_verified`, `own_store` (10).
UX: the store's page link comes from `author.store.profile_id`. Price shows with `currency`.
"Write a caption for me": `POST /ai/post-caption {title, notes?, language?}` -> `{caption, hashtags[],
engine}` (verified stores only, 11.1), then the user edits and posts.

---

## 7. Carrier representative (company account) — Built

Shown when `/me.represented_carriers` is not empty (accounts added by an admin).
| Screen | Endpoints |
|---|---|
| Claims against the company | `GET /me/claims-against` (filter `direction = to_delivery`, `carrier_code`) |
| Thread + reply | `GET /claims/{id}`, `POST /claims/{id}/entries` (5.3) |
| Settle | `POST /claims/{id}/resolutions` with delivery outcomes (e.g. cash paid back, parcel found) |
| Public page of the company | `POST /lookup/carrier {carrier}` (3.2) |

UX: the company answers claims against **the company** only, never claims against an individual agent's
phone. Agents answer their own claims as normal users (self-check 5.7). Badge `official_carrier` on
their community posts and comments (`author.badges`).

---

## 8. Moderator (role moderator or admin)

All `/moderation/*` routes: 403 for users. Moderators never see or act on claims they're a party to
(`conflict_of_interest`): hide actions, show "You're involved in this claim".

### 8.1 Claim queues — Built
`GET /moderation/claims?stage=submitted|evidence_requested|disputed|final_review&mine=&limit=`
(`moderationQueue`) -> `[QueueItemOut {claim (ClaimSummaryOut), assigned, assigned_to_me,
evidence_count, reused_evidence, unprocessed_evidence, other_claims_on_target, label_words_found[],
more_evidence_note, more_evidence_requested_at, fast_track {fast_tracked_at, final_review_pending,
ai_confidence}, ai_failed_checks[]}]`, oldest first (default limit 50, max 200).
Tabs: **To review** (`submitted`), **Waiting for evidence** (`evidence_requested`), **Answered**
(`disputed`: record an outcome), **Final review** (`final_review`: claims the AI fast-track published,
shown publicly as "under final review"; decide with `finalReviewClaim`, 8.2).
UX: triage chips (reused files, unprocessed files, other claims on target, label words, failed AI check
codes from `ai_failed_checks`), "assigned to someone" lock icon. Counters: `GET /admin/stats` `queues`
(admin only).

### 8.2 Case view — Built
| Endpoint | Sends | Gets |
|---|---|---|
| `GET /moderation/claims/{id}` | | `CaseOut` (assigns the case to you for 30 min) |
| `POST /moderation/claims/{id}/approve` | `{type?, note?, target_confirmed: true}` | `ClaimSummaryOut` |
| `POST /moderation/claims/{id}/request-evidence` | `{note (10-2000)}` (shown to the claimant) | `ClaimSummaryOut` |
| `POST /moderation/claims/{id}/classify` | `{type}` | `ClaimSummaryOut` |
| `POST /moderation/claims/{id}/notes` | `{text (3-2000)}` | `{id}` |
| `POST /moderation/entries/{entry_id}/hide` | `{reason (5-500)}` | 204 |
| `POST /moderation/claims/{id}/outcome` | `{outcome, reason (10-2000)}` | `ClaimSummaryOut` |
| `GET /moderation/claims/{id}/score` | | `ScoreOut {score, tier, proposed_tier, score_version, breakdown, computed_at}` |
| `POST /moderation/claims/{id}/evidence/publish` | | `{published[], needs_review[]}` |
| `POST /moderation/claims/{id}/final-review` (`finalReviewClaim`) | `{decision: confirm | pull_back, reason?}` (pull_back: reason 10+ chars, shown to both sides; confirm: optional, kept as a private note) | `ClaimSummaryOut` |
| `POST /moderation/claims/{id}/ai-checks` (`rerunClaimAiChecks`) | | `AiChecksOut` (re-runs the evidence checks; never fast-tracks; audited) |
| `POST /ai/summarize-claim` (`summarizeClaim`) | `{claim_id}` | `AiClaimBriefOut` (case brief with citations, 11.1) |

`CaseOut`: `claim, response_deadline, outcome_reason, entries (incl. hidden + staff notes), reporter
{user_id, account_age_days, claims_by_status, dismissed, active_sanctions}, target {identifier_id, type,
display, cluster_size, other_claims_by_status}, timeline, linked_claims[], label_words_found,
more_evidence_note, more_evidence_requested_at, ai_checks (AiChecksOut | null = not run yet),
fast_track {fast_tracked_at, final_review_pending, ai_confidence}, suggested_target_confirmed`.
`AiChecksOut`: `version, confidence (weighted share of passed checks), decision (fast_tracked |
left_for_moderator | rechecked), reasons[] (why not fast-tracked), checks[] {code, passed (true | false |
null = couldn't run), weight, detail (plain words), evidence_ids[], data}, type_suggestion {code,
confidence, explanation[], model} | null, evidence_pending, evaluated_at`. Check codes (weights in the
setting `ai_check_weights`): `target_in_evidence, required_evidence, evidence_not_reused,
reporter_in_good_standing, facts_only_wording, dates_consistent, no_edit_signs, type_confident,
amount_in_evidence`. Translate by `code`; `detail` is English.
Errors: `assigned_to_other` 409, `conflict_of_interest`, `claim_not_open`, `confirm_target`,
`invalid_type`, `invalid_outcome`, `cannot_hide_opening` (dismiss instead), `reason_required`,
`not_in_final_review` (final review on a claim that isn't waiting for one), `ai_disabled` (re-check with
the AI module off), `staff_only` (brief).
UX:
- **Approve needs a checkbox**: "The reported number/store appears in the evidence" (`target_confirmed`).
  Explain: after approval the reported side sees the claim and the evidence originals.
- Outcomes: `reference.claim_outcomes` with `set_by = "moderator"`; contested outcomes ("answered...")
  only on `disputed` claims, dismissals at any stage; **reason required**, shown to the parties.
- Staff notes are never shown to parties (label them "Private note").
- Score panel: staff-only styling ("internal, never shown publicly").
- AI panel: checks as a list of facts (passed / not passed / couldn't run) with the files they cite,
  the confidence, the type suggestion with its words; "Re-run checks" (`rerunClaimAiChecks`) when
  `evidence_pending > 0` or files were processed later; "AI brief" (`summarizeClaim`) with clickable
  `entry:<id>` / `evidence:<id>` citations. Label it "suggestion, never a decision".
- Approve dialog: pre-tick `target_confirmed` with `suggested_target_confirmed` (the moderator still
  confirms it).
- Final review (`fast_track.final_review_pending`): two buttons, "Confirm" and "Pull back" (reason
  required, shown to both sides; not a dismissal: the reporter's credibility is untouched).

### 8.3 Evidence review and blur editor — Built
| Endpoint | Sends | Gets |
|---|---|---|
| `GET /moderation/evidence/to-review?limit=` | | `[{evidence, claim_id, claim_status, entry_role, entry_type, suggested_boxes}]` |
| `GET /moderation/evidence/{id}` | | `{evidence, processing_status, width, height, metadata, reading {text, description, sources[] (e.g. ocr/rapid, gemini/...), phones[], handles[], links[], dates[], amounts[] {value, currency, as_written}} | null, redactions[], similar[] {evidence_id, distance}, published, claim_id, entry_role, preview_url, published_url}`. Show `reading` next to the image ("what was read"; the file is the source of truth) |
| `POST /moderation/evidence/{id}/redactions` | `{kind: face | phone | name | address | rib | plate | other, x, y, w, h}` | `RedactionOut` |
| `POST /moderation/redactions/{id}/decision` | `{status: confirmed | rejected}` | `RedactionOut` |
| `POST /moderation/evidence/{id}/publish` | | `EvidenceOut` |
| `GET /moderation/evidence/{id}/similar` | | `ImageOut {matches[] {source, kind, distance, similarity, evidence_id, store, source_url, view_url, seen_at}, web_search}` |
| `GET /moderation/images/{image_id}/similar` | | `ImageOut` |
| `POST /moderation/images/{image_id}/web-search` | | `[{title, link, source, thumbnail}]` (SerpApi) |

Boxes are in the image's pixel space (`width`/`height`): scale them onto the displayed image.
`metadata` (device, edit software, dates, GPS presence) is staff-only. Opening `preview_url` is audited:
say so. Errors: `not_processed` (worker hasn't indexed it yet), `invalid_box`, `unreviewed_redactions`,
`not_publishable`, `not_configured` (no SerpApi key), `not_public` (web search only for public store
photos, never private evidence), `web_search_failed`.

### 8.4 Appeals — Built
`GET /moderation/appeals` -> `[AppealOut + appellant_id, context, decision_current]`;
`POST /moderation/appeals/{id}/decision {decision: uphold | overturn, reason (10-2000)}`.
UX: only appeals you may decide (never your own decisions). `decision_current = false`: only "uphold".

### 8.5 Ratings with receipt photos — Built
`GET /moderation/ratings` -> `[RatingReviewOut {..., store, proof_evidence_id, order_id,
order_reference, rater_user_id}]`; open the photo with `GET /moderation/evidence/{proof_evidence_id}`;
`POST /moderation/ratings/{id}/decision {decision: publish | reject, reason (3-500)}`.
Check: store, amount and date on the receipt match.

### 8.6 Store ownership reviews and snapshots — Built
`GET /moderation/ownership` -> `[ReviewItemOut {..., store, requested_by, requested_at, evidence_id,
snapshot_id, attempts, store_currently_verified, verified_by_requester}]`;
`POST /moderation/ownership/{challenge_id}/decision {decision: approve | reject, reason (5-1000)}`;
`GET /moderation/snapshots/{id}` -> `{taken_at, store, result, final_url, title, description,
has_screenshot, screenshot_url}`; `POST /moderation/profiles/snapshot {url}` (opens the page now,
10-30 s: show a spinner).
UX: `store_currently_verified = true` -> approving is refused (moderator handles the dispute).

### 8.7 Trust tier confirmations — Built
`GET /moderation/scores/pending` -> `[ScoreOut]` (targets that reached "corroborated");
`POST /moderation/scores/{cluster_id}/{side: seller | buyer | delivery}/confirm`.
Errors: `conflict_of_interest`, `nothing_to_confirm`.
`POST /moderation/scores/{cluster_id}/{side}/what-if {without_claim_ids, settings}` -> `WhatIfOut`
(the score, tier and breakdown as they would be; `saved: false`, nothing changes). The breakdown
(score version v2) keeps per claim its five factors and `counted`, per group its `reasons` and
`links`, the `raw` sum and `held_by` (open watcher alerts that hold the top tier): `src/features/mod-score`.

### 8.8 Users and sanctions — Built
| Endpoint | Sends | Gets |
|---|---|---|
| `GET /moderation/users/{user_id}` | | `UserOut {id, phone (masked), role, status, display_name, language, created_at, last_active_at, claims_filed, claims_against, active_sanctions, sanctions[], stores[], credibility (0-1), strikes}` |
| `POST /moderation/users/{user_id}/sanctions` | `{kind: filing_suspended | lookups_suspended | account_suspended, reason, days?}` | `SanctionOut` |
| `POST /moderation/sanctions/{id}/lift` | `{reason}` | `SanctionOut` |

Reached from the case view (`reporter.user_id`). Errors: `self_sanction`, `admin_only`
(account suspension and sanctions on staff are admin-only), `already_lifted`.
UX: replying to claims is never blocked (right of reply): say so in the dialog.

### 8.9 Community content queue — Built
| Endpoint (client function) | Sends | Gets |
|---|---|---|
| `GET /moderation/content?status=open|actioned|dismissed&source=user|ai&target_type=post|comment&cursor=&limit=` (`listContentQueue`) | | `Page[ModerationItemOut]` (open: oldest report first; history: latest decision first) |
| `GET /moderation/content/stats` (`getContentQueueStats`) | | `{open_items, open_user_items, open_ai_items, auto_hidden}` |
| `GET /moderation/content/{post|comment}/{id}` (`getContentCase`) | | `ModerationItemOut` (full text, every report) |
| `POST /moderation/content/{post|comment}/{id}/decision` (`decideContent`) | `{action: remove | hide | restore | dismiss, reason?, reason_code?}` | `{target_type, target_id, action, previous_status, status, reports_closed, reason_code}` |

`ModerationItemOut`: `target_type, target_id, post_id, community, status, auto_hidden, content {kind,
title, body, price, media, mentions, ai_facts, ...}, author {user_id, display_name, role, status,
joined_at, recent_removals, store} (never a phone), reasons[] {code, label, count}, report_count,
ai_flagged, reports[] (reporter identity not shown), first_reported_at, last_reported_at, decided_at,
can_decide, cannot_decide_reason (own_content)`.
Errors: `reason_required` (remove/hide), `own_content`, `invalid_action`, `no_open_reports`,
`not_restorable`, `not_visible` (hide on removed content), `not_found`, `invalid_cursor`, `conflict`.
UX: `source = ai` items are AI suggestions (never auto-removed): show the AI facts that drove them.
The author and the reporters (`content.report_decided`) are notified; every decision is audited.

### 8.10 Identity graph — not available to the web app
Merge / split / unlink tools exist only as internal endpoints (`/internal/*`, header `X-Internal-Key`,
never from the browser). See 12.

---

## 9. Admin (role admin)

### 9.1 Dashboard — Built
`GET /admin/stats` -> `{users {total, new_7d, by_role, suspended}, claims {by_status, new_7d}, queues
{claims_to_review, stores_to_review, claims_waiting_for_evidence, ...}}`;
`GET /admin/stats/timeseries?days=30` -> per day: claims filed / approved / closed (by outcome category),
lookups; totals by type, platform, direction; average hours to first decision. Counts only, never people.
`GET /admin/impact?days=` (moderators and admins, built 2026-10-19) -> `ImpactOut`: answers (asked,
answered, answered_in_time, median_hours), outcomes by claim type x category, appeals, fast_track,
public_path, abuse (refusals, reused files, edit signs, strikes, lookalike checks, pay-first warnings),
lookups before an order; Vue d'ensemble › "Impact". The same with small counts hidden: `GET /public/transparency`.

### 9.2 Settings — Built
`GET /admin/settings` -> `[{key, value, default, overridden, updated_at}]`;
`PUT /admin/settings/{key} {value}`; `DELETE /admin/settings/{key}` (back to default). Both return the
full list. `value` has the shape of the default: number, true/false, text, a list (items like the
default's; word lists are trimmed, lowercased, deduplicated) or an object (e.g. `ai_provider_limits`
`{"gemini": {"per_minute": 8, "per_day": 200}}`; a new key takes the shape of the default's first
value; `ai_prompt_versions` takes plain values). Texts can't be blank; numbers can't be negative
where the default isn't; minimums (e.g. `score_saturation`) and 0-1 fractions still apply. The error
message names the part (e.g. `ai_provider_limits.gemini.per_day can't be negative`).
Errors: `not_found` (unknown key), `invalid_setting`. After changing score thresholds:
`POST /admin/scores/recompute-all` -> `{recomputed}` (button next to score settings).

### 9.3 Configuration tables — Built
| Table | List | Change |
|---|---|---|
| Claim types | `GET /admin/claim-types` | `PUT /admin/claim-types/{code} {description?, direction?, required_evidence?, reporter_roles?, weight?, response_window_days?, active?}` |
| Outcomes | `GET /admin/claim-outcomes` | `PATCH /admin/claim-outcomes/{code} {description?, score_weight?, claimant_credibility_penalty?, claimant_strike?, active?}` |
| Evidence kinds | `GET /admin/evidence-kinds` | `PUT /admin/evidence-kinds/{code} {description?, active?}` |
| Delivery companies | `GET /admin/carriers` | `PUT /admin/carriers/{code} {name?, website?, active?}` |
| Company representatives | | `POST /admin/carriers/{code}/representatives {phone}`, `DELETE /admin/carriers/{code}/representatives/{user_id}` |
| The other lists (report reasons, post / reaction kinds, payment methods, platforms, store states, verification kinds, roles, identifier types, edge reasons) | `GET /admin/lists/{list_key}` -> `{key, descriptions, switchable, kept_active, rows: [{code, name, descriptions, active}]}` | `PATCH /admin/lists/{list_key}/{code} {name?: {fr?, ar?, en?}, descriptions?: {fr?, ar?, en?}, active?}` (words only; `descriptions` where the list has them; `active` where `switchable`, never a `kept_active` code; roles: words only) |

Codes: `^[a-z0-9_]{2,32}$`. No delete: switch `active` off (history kept). The other lists' codes are
never added, renamed or deleted here (a migration does it); a change is logged as `lookup.update`
(target type: the list, target id: the code, detail: each column from / to).
Errors: `invalid_required_evidence`, `invalid_carrier`, `invalid_input`, `kept_active`, and on any
word of any list `accusation_not_allowed` / `phone_number_not_allowed` (with `field`, e.g. `name.fr`).

### 9.4 Users — Built
`POST /admin/users/find {phone}` -> `UserOut` (lookup-only: there is no user list);
`GET /admin/users/{id}`; `POST /admin/users/{id}/role {role}`; `POST /admin/users/{id}/reveal-phone`
-> `{phone}` (**audited**: confirm dialog, show once, don't store);
`POST /admin/users/{id}/sign-out-everywhere` -> `{sessions_revoked}`. Sanctions: 8.8.
Errors: `invalid_role`, `last_admin` (there is always one admin). A role change signs the user out.

### 9.5 Audit log and jobs — Built
`GET /admin/audit?actor_id=&action=<prefix>&target_id=&before=&limit=` -> `[{id, actor_id, action,
target_type, target_id, detail, created_at}]`.
`GET /admin/jobs?state=all|waiting|parked|failing&limit=` -> `[{id, job_type, payload, created_at,
dispatched_at, attempts, last_error}]`; `POST /admin/jobs/{id}/retry` (`already_dispatched`);
`POST /admin/evidence/{id}/reprocess` -> `{processing_status}`.

### 9.6 WhatsApp setup check — Built
`POST /admin/whatsapp/test {phone, template?, lang?}` -> `{ok, detail}`. `not_configured` without a
token. Test mode: the number must be a registered recipient.

### 9.7 Communities admin — Built
| Endpoint (client function) | Sends | Gets |
|---|---|---|
| `GET /communities?include_archived=true` (`listCommunities`) | | `[CommunityOut]` (archived last) |
| `POST /communities` (`createCommunity`) | `{slug (a-z, 0-9, dashes, 2-48), name, description?, category?, icon?}` | 201 `CommunityOut` |
| `PATCH /communities/{slug}` (`editCommunity`) | `{name?, description?, category?, icon?}` (the slug never changes) | `CommunityOut` |
| `PUT /communities/{slug}/archived` (`archiveCommunity`) | `{reason?}` | `CommunityOut` (`archived: true`) |
| `DELETE /communities/{slug}/archived` (`unarchiveCommunity`) | | `CommunityOut` |

All audited (`community.created | updated | archived | unarchived` in `GET /admin/audit`). Archived =
read-only: no new posts, comments or followers (`community_archived`), out of the feed tabs, still
readable (its own feed and posts). No delete (history kept). Errors: `slug_taken`, `invalid_slug`,
`invalid_name`, `community_not_found`, `forbidden` (not admin). Community settings (limits, weights,
label words...) are rows in `GET /admin/settings` (9.2).

### 9.8 AI dashboard and watcher — Built
Staff (moderator, admin) read everything; **admin only** for retrain / activate. All under `/ai/admin`.

| Screen | Endpoint (client function) | Gets |
|---|---|---|
| Home | `GET /ai/admin/overview` (`getAiOverview`) | `{ai_enabled, providers {external_enabled, any_available, order[], providers[] {name, configured, model, calls_today, errors_today, per_day, cooling_down}, cache_hit_rate, cache_entries, cache_total_hits} | null, models[AiModelOut], predictions_24h[] {task, source, count, avg_confidence, avg_latency_ms}, fast_track {analyzed, fast_tracked, awaiting_final_review, confirmed, pulled_back, fast_tracked_7d, avg_confidence, threshold}, glossary {terms, active, suggested, by_category, seed_terms}, feedback_7d[] {signal, count}}` |
| Home: how right the AI findings are | `GET /ai/admin/findings?days=90` (`getPrecision`, `src/features/mod-findings`) | `{days, claims, right, wrong, precision, kinds[] {kind, source (check | brief), section, code, state (passed | not_passed | not_run | null), right, wrong, precision}}` (the latest verdict per finding counts) |
| Claim case: Juste / Faux on each check line and brief item | `GET /ai/findings/{claim_id}` (`listVerdicts`), `PUT /ai/findings/{claim_id} {finding {section, code, cites[], text}, verdict (right | wrong | cleared)}` (`putVerdict`) | `[{finding, kind, verdict, by_me, at}]` / one of them; `404 finding_not_found` when the case changed; never changes the claim |
| Providers (detail) | `GET /ai/status` (`aiStatus`) | `{ai_enabled, external_enabled, order[], providers[] {name (gemini | groq | openrouter), configured, in_order, model, calls_today, errors_today, skipped_budget_today, used_today, per_day, per_minute, cooling_down}, any_available, cache_hits_today, cache_misses_today, cache_hit_rate, cache_entries, cache_total_hits}` |
| Models | `GET /ai/admin/models` (`listAiModels`), `GET /ai/admin/models/{name}` (`getAiModel`) | `[AiModelOut]` / `AiModelOut` |
| Versions | `GET /ai/admin/models/{name}/versions` (`listAiModelVersions`) | `[AiModelVersionOut]` newest first |
| Retrain (admin) | `POST /ai/admin/models/{name}/retrain` (`retrainAiModel`) | `{version: AiModelVersionOut | null, activated, reason}` (a few seconds: spinner) |
| Activate / roll back (admin) | `POST /ai/admin/models/{name}/versions/{version}/activate` (`activateAiModelVersion`) | `AiModelVersionOut` |
| Playground | `POST /ai/admin/models/{name}/predict {text, version?, direction?, reporter_role?}` (`tryAiModel`) | `{prediction {label, confidence, explanation[], model, scores[] {label, score}, latency_ms, prediction_id} | null, normalized, version}` |
| Teach | `POST /ai/admin/models/{name}/examples {text, label}` (`addAiModelExample`), `GET .../examples?cursor=&limit=` (`listAiModelExamples`) | 201 `{id, model, text, label, added_by, created_at}` / `Page` |
| Predictions log | `GET /ai/admin/predictions?task=&source=internal|external|rules&target_type=&target_id=&cursor=&limit=` (`listAiPredictions`) | `Page[{id, task, source, model, target_type, target_id, label, confidence, explanation[], input_preview, output, latency_ms, created_at}]` |
| Derja glossary | `GET /ai/admin/glossary?q=&category=&active=&cursor=&limit=` (`listDerjaTerms`), `POST /ai/admin/glossary {term, normalized, meaning?, category?, active}` (`upsertDerjaTerm`) | `Page[{term, normalized, meaning, category, active, added_by, created_at}]` / the term. `active=false` = pending terms (e.g. read by the external AI in evidence) to confirm |
| Watcher | `GET /ai/admin/watcher?status=open|resolved|all&kind=&cursor=&limit=` (`watcherAlerts`), `POST /ai/admin/watcher/run` (`watcherRun`), `POST /ai/admin/watcher/{alert_id}/resolve {note?}` (`watcherResolve`) | `Page[WatcherAlertOut]` / `{raised, updated, resolved, findings}` / `WatcherAlertOut` |
| Briefing | `GET /ai/admin/briefing` (`adminBriefing`) | `{text, engine (external | rules), lines[], stats, first_alert_ids[], generated_at}` |

- `AiModelOut`: `name (claim_type | accusation | help_intent), title, description, status (active |
  not_trained: trains on first use), active, latest (may be newer and kept inactive), versions,
  labels[] {code, description}, real_labels (gold: moderators, staff examples, helpful answers),
  teacher_labels (silver: external AI answers), predictions_24h, teacher {items_30d, agreement_30d,
  weekly[] {week, items, agreement}, local_trusted}, gold {items_30d, accuracy_30d}`.
- `AiModelVersionOut`: `id, name, version, tag ("claim_type@v3"), active, samples, metrics {accuracy,
  macro_f1, mean_confidence, confident_share, confident_accuracy, classes, holdout, samples_seed,
  samples_real, samples_silver, skipped_classes[], per_class[] {label, samples, precision, recall, f1,
  support}, features, train_seconds, algo, compared_with {version, macro_f1}}, trained_at, trained_by
  (null = automatic), notes (why it was / wasn't activated)`.
- `WatcherAlertOut`: `id, kind (claim_spike | vote_ring | sybil_filing | outbox_failing | outbox_stuck |
  claims_backlog | final_review_backlog | content_backlog), severity (info | attention), subject_type
  (cluster | carrier | user | store | null), subject_id, detail (the numbers), created_at, resolved_at,
  resolved_by, auto_resolved`.
- Charts that tell the "local AI learns from the teacher" story: `teacher.weekly` (agreement per week,
  oldest first) and `gold.accuracy_30d` per model; `metrics.compared_with` for "v4 vs v3".
- Errors: `model_not_found`, `model_version_not_found`, `not_enough_data` (retrain), `invalid_label`,
  `invalid_text`, `invalid_term`, `invalid_cursor`, `already_resolved`, `not_found` (alert), `forbidden`
  (a moderator on an admin action). Retrain / activate / teach / glossary / resolve are audited.
- Wording: alerts are facts with numbers ("5 claims on one target in 24 h vs 0.4 / day before"), never
  about a person's guilt; subject ids open staff screens only.

---

## 10. Community member actions (signed in) — Built

All need a signed-in, active account (suspended: 403 `account_inactive`). Posting limits: 2.8.

Posts and comments:
| Endpoint (client function) | Sends | Gets |
|---|---|---|
| `POST /posts` (`createPost`) | `{community (slug), kind (default discussion), title (3-200), body?, media_ids[]?, price? (store kinds), store_profile_id? (store kinds), language?}` | 201 `PostOut` |
| `PATCH /posts/{id}` (`editPost`) | `{title?, body?, price?}` (author) | `PostOut` (`edited_at` set) |
| `DELETE /posts/{id}` (`deletePost`) | (author) | 204 |
| `POST /posts/{id}/comments` (`createComment`) | `{body (1-5000), parent_id? (reply), media_ids[]?, store_profile_id?}` | 201 `CommentOut` |
| `PATCH /comments/{id}` (`editComment`) | `{body}` (author) | `CommentOut` |
| `DELETE /comments/{id}` (`deleteComment`) | (author) | 204 (replies stay under a placeholder) |
| `PUT /posts/{id}/accepted-answer` (`acceptAnswer`) | `{comment_id}` (author of a question) | `PostOut` |
| `DELETE /posts/{id}/accepted-answer` (`unacceptAnswer`) | | `PostOut` |
| Pictures | `createMediaUpload` -> PUT -> `completeMediaUpload` (6.8), then `media_ids` | |

Reactions, follows, feed feedback:
| Endpoint (client function) | Gets |
|---|---|
| `PUT` / `DELETE /posts/{id}/reactions/{kind}` (`reactToPost`, `removePostReaction`) | `{post_id, counts, viewer, counted}` |
| `PUT` / `DELETE /comments/{id}/reactions/{kind}` (`reactToComment`, `removeCommentReaction`) | `{comment_id, counts, viewer, counted}` |
| `PUT` / `DELETE /communities/{slug}/follow` (`followCommunity`, `unfollowCommunity`) | `CommunityOut` |
| `PUT` / `DELETE /stores/{profile_id}/follow` (`followStore`, `unfollowStore`) | `{profile_id, following, followers}` |
| `POST /feed/not-interested {post_id}` (`markNotInterested`), `DELETE /feed/not-interested/{post_id}` (`undoNotInterested`) | `{post_id, hidden}` |
| `GET /feed/explain/{post_id}` (`explainFeedPost`, 3.7) | "Why am I seeing this" |

My lists (`Page` + cursor unless shown):
| Endpoint (client function) | Gets |
|---|---|
| `GET /me/posts` (`listMyPosts`) | `Page[PostCardOut]` (with `status` when a moderator hid or removed one) |
| `GET /me/comments` (`listMyComments`) | `Page[MyCommentOut]` (= `CommentOut` + `post {id, title, kind, community}`) |
| `GET /me/saved` (`listMySavedPosts`) | `Page[PostCardOut]`, last saved first |
| `GET /me/communities` (`listMyCommunities`) | `[CommunityOut]` (no paging) |
| `GET /me/following/stores` (`listFollowedStores`) | `Page[StoreCardOut]` |

Reactions: kinds per target from `GET /community/reference` (default post: `upvote | save | share`;
comment: `upvote | helpful`). One per user, kind and target; PUT / DELETE are idempotent. `counted =
false`: kept for the user (the saved list, the highlighted button) but not counted in counters and
ranking (own content or your store's, account younger than 3 days, another account on the same device
already counted). Send the same `device_key` at sign-in (2.1). Reactions never touch tiers, facts or
ratings.

Errors: `post_not_found`, `comment_not_found`, `community_not_found`, `community_archived`,
`post_not_editable` / `comment_not_editable` (hidden by moderators), `not_post_author`,
`thread_too_deep` (reply higher up), `not_a_question`, `own_answer`, `invalid_kind`, `invalid_title`,
`body_too_long`, `invalid_body`, `invalid_reaction`, `store_required`, `not_your_store`,
`price_not_allowed`, `too_many_media`, `media_invalid`, `phone_number_not_allowed` /
`accusation_not_allowed` (+ `suggest`, `field`, `spans`, `label_words`), `posting_paused` (+ `until`),
`rate_limited` (+ `action, window, limit, retry_after_seconds`), `own_store`, `store_not_verified`,
`store_page_not_found`, `invalid_cursor`.

Reports, live text check, limits:
| Endpoint (client function) | Sends | Gets |
|---|---|---|
| `GET /content-reports/reasons` (`listContentReportReasons`) | | `[{code, label}]` (public; "other" last) |
| `POST /content-reports` (`reportContent`) | `{target_type: post | comment, target_id, reason, note?}` (`note` required for "other") | 201 `{id, target_type, target_id, reason, status, created_at, content_hidden}` |
| `POST /content-check` (`checkContentText`) | `{text}` | `{allowed, blocked_code (phone_number_not_allowed | accusation_not_allowed), message, suggest (file_claim | remove_phone), spans[] {start, end}, label_words[], mentions[]}` |
| `POST /community/composer-hints` (`getComposerHints`) | `{title, body?, post_id?}` (`post_id` when editing: left out of the results) | `{communities[] {community {id, slug, name, icon}, score}, similar[] PostCardOut (answered first), engine: local | rules}`. Signed in; rate-limited like `/content-check` (debounce). Empty lists for a short text or with the AI off |
| `GET /me/posting-limits` (`getMyPostingLimits`) | | `{can_post, can_comment, can_react, reason (account_suspended | posting_paused | rate_limited), paused_until, new_account, new_account_until, actions[] {action, per_hour, per_day, used_hour, used_day, allowed, retry_after_seconds}}` |

Errors: `already_reported`, `own_content`, `invalid_reason`, `note_required`, `not_found`,
`rate_limited`.
UX:
- Call `/content-check` while typing (debounced, it is rate-limited): highlight `spans`
  (`start`/`end` like `String.slice`). `suggest = file_claim` -> button "File a claim with evidence"
  (accusations belong in claims). `suggest = remove_phone` -> "Phone numbers are never public".
- Publishing with blocked text: 422 with `code = blocked_code`, `spans`, `suggest`, `field`.
- `content_hidden = true`: "Thanks, this content is hidden until a moderator decides".
- Composer hints (same debounce as the text check): "Post it in Delivery?" chips from `communities`
  (the member picks), and "A similar question was already answered" cards from `similar`
  (`has_accepted_answer` / `counts.comments`). Hints only, never block posting.
- Before "Post": `GET /me/posting-limits` to disable the button with the reason and `retry_after_seconds`
  / `paused_until` (a 429 / 403 can still happen: show the same message).
- Store posts: only show the "post as store" switch when `/me.verified_store`; list the stores with
  `GET /stores/mine`.

---

## 11. AI — Built

Router `/api/v1/ai` (only when `AI_ENABLED`). Every answer says who produced it: `engine` =
`internal` (local model), `external` (Gemini / Groq / OpenRouter, the "teacher") or `rules`. Without an
external provider key everything still answers (internal or rules); never show an error for that.

### 11.1 User-facing helpers
| Screen | Endpoint (client function) | Who | Sends | Gets |
|---|---|---|---|---|
| Assistant bubble | `POST /ai/assistant` (`assistantAsk`) | anyone (signed in: knows your claims, deadlines, notifications, stores, orders) | `{message (1-1000), conversation_id?, page? {route, entity_id?}, language? ar|fr|en}` | `{conversation_id, message_id, answer, actions[] {id, label, route}, sources[] {id, title}, suggestions[], engine, language (ar | fr | en | derja)}` |
| Restore the chat | `GET /ai/assistant/conversations/{id}` (`assistantConversation`) | its owner | | `{conversation_id, messages[] {id, role (user | assistant), content, actions[], suggestions[], engine, created_at}}` oldest first |
| "Was this helpful?" | `POST /ai/assistant/feedback {message_id, helpful}` (`assistantFeedback`) | anyone | | `{message_id, helpful, recorded_at}` |
| Help center | `GET /ai/help/topics?lang=ar|fr|en` (`helpTopicsList`) | anyone | | `[{id, title, answer, actions[]}]` |
| Translate button | `POST /ai/translate {text (1-4000), target: ar|fr|en}` (`translate`) | anyone | | `{translated (null = no provider now), target, source_language (ar | derja | fr | en | mixed), engine (external | none), cached, reason ("unavailable")}` |
| Claim helper (5.4) | `POST /ai/claim-helper {story (20-4000), direction?, target_hint?}` (`claimHelper`) | signed in, active | | `{questions[], draft {title, text, timeline[] {at | null, event}, type_suggestion {code, description, confidence, explanation[], source (internal | external)} | null, required_evidence (groups of kind codes), label_words_found[]}, engine}` |
| Reply draft (5.3) | `POST /ai/draft-reply {claim_id, evidence_ids[]? (<= 10, your uploads), notes?}` (`draftReply`) | a party of the claim (a suspended respondent too) | | `{claim_id, role, entry_type, can_post, draft, cited_evidence_ids[], attach_evidence_ids[], missing[], engine (external | rules)}` |
| Store post caption (6.8) | `POST /ai/post-caption {title (1-120), notes?, language? ar|fr|en|derja}` (`postCaption`) | verified store | | `{caption, hashtags[] (no '#'), engine (external | rules)}` |
| Case brief (8.2) | `POST /ai/summarize-claim {claim_id}` (`summarizeClaim`) | staff, not a party | | `{claim_id, summary, points[] {text, cites[] ("entry:<id>" | "evidence:<id>")}, evidence_notes[] {evidence_id, shows, does_not_show}, missing[], engine, notice}` |

Rate limits (settings, 429 `rate_limited`): assistant 40 / hour per user, 15 / hour per IP signed out;
translate 60 / hour; helpers (claim helper, reply draft, caption, brief) 30 / hour per user.
Errors: `conversation_not_found`, `message_not_found`, `not_a_party` (403), `claim_not_public` (409:
the claim isn't reviewed yet, no draft), `account_inactive`, `verified_store_required` (403),
`staff_only` (403), `conflict_of_interest`, `not_found` (claim), `rate_limited`.
UX:
- Assistant: show `actions` as buttons (open `route`), `suggestions` as chips, `sources` as "From the
  help center: ..."; keep `conversation_id` for the tab (restore with `assistantConversation`). Send
  `page` so it can answer "what do I do here?". A thumbs up/down under each answer.
  `actions[].route` values are the help base's names (`backend/app/services/ai/data/help_kb.json`:
  `/check`, `/check?tab=phone`, `/signin`, `/me`, `/me/orders`, `/stores/verify`, `/help/tiers`...),
  not the web app's English route names: the web app translates them (`src/features/assistant/data.ts`
  `ACTION_ROUTES`, listed in docs/frontend-architecture.md section 15) and hides an action whose page
  does not exist yet. The `page.route` the app sends back is its own route (`/`, `/claims/new`...), so
  the help base's per-topic `routes` (`/check`, `/me`...) only match where the two coincide.
- Drafts are always editable text, never posted automatically. Reply draft: `[placeholders]` are the
  user's to fill (the AI never admits or denies for them); `attach_evidence_ids` pre-select the files in
  the reply form; `can_post = false` = nothing can be posted right now (explain with `entry_type` null).
- Claim helper: show `questions` as a checklist next to the form; the type is a suggestion the user can
  change ("I don't know" stays possible).

### 11.2 Behind the scenes (no route; what the UI shows of it)
- **Evidence reading**: each image is read by local OCR and, when a provider is configured, by the
  external vision model (text in Arabic / Derja / Arabizi / French, numbers, handles, dates, amounts).
  It feeds the checks; it is not returned by any route yet (gap 11).
- **Fast-track** (`claim.submitted`): after the evidence is processed, the checks run; confidence >=
  `ai_fast_track_threshold` (0.9) and the must-pass checks passed (`ai_fast_track_required_checks`,
  e.g. `target_in_evidence`, `required_evidence`) -> published as "under final review"
  (lookups: `under_final_review`, 3.1) + `claim.approved` with `fast_tracked: true`; the moderator's
  final review follows (8.1, 8.2). Otherwise the claim just waits in the normal queue.
- **Community**: AI content reports (`source = ai` in 8.9, accusation wording or a reused store photo:
  flags only, never removal) and the price fact on store posts (`ai_facts.price`, 3.7).
- **Teacher / student**: the external AI's answers train the local models (silver labels, lower weight
  than moderators' gold labels); low-risk tasks are answered by the local model at once, high-risk ones
  (anything that changes what the public sees) never by the local model alone (setting `ai_task_risk`).
  The dashboard (9.8) shows agreement and accuracy over time.

UX rules for every AI screen: suggestions with the words / evidence ids that drove them, **never a
verdict** about a person; label everything "suggestion"; the AI never blocks, approves, dismisses or
sets outcomes; external providers can be off (the app must work without AI answers).

---

## 12. Gaps found while mapping (backend asks, not built here)

| # | Gap | Impact on the UI | Owner |
|---|---|---|---|
| 1 | ~~`EvidenceOut.viewable` follows the old "blurred copy" rule~~ Fixed: `viewable` = the view call's rule (uploader, the other party once approved, active staff); `shared_with_other_party` = a blurred copy exists (5.3) | | evidence |
| 2 | ~~`SideOut` has no final-review counts~~ Fixed: `under_final_review` + `under_final_review_by_type` (3.1) | | lookup |
| 3 | ~~No final-review stage / routes, no AI re-check, no AI checks in `CaseOut`~~ Fixed: `stage=final_review`, `finalReviewClaim`, `rerunClaimAiChecks`, `CaseOut.ai_checks / fast_track / suggested_target_confirmed`, queue `fast_track` + `ai_failed_checks` (8.1, 8.2) | | moderation |
| 4 | ~~No `GET /me/sanctions` and no notification when sanctioned~~ Fixed: `GET /me/sanctions` + `sanction.imposed` notification (5.2, 5.5) | | sanctions |
| 5 | ~~No "list my ownership challenges"~~ Fixed: `GET /me/ownership-challenges` (6.1) | | stores |
| 6 | Identity graph (merge / split / unlink, cluster view) only via internal key | No moderator graph screen for "graph-based identity resolution" in the demo | identity |
| 7 | ~~Notifications: last 100 only, no paging, no "mark all read"~~ Fixed: cursor pages + `POST /me/notifications/read-all` (5.2) | | inbox |
| 8 | ~~`PUT /admin/settings` accepts only scalars and lists of strings~~ Fixed: lists and objects, shape-checked against the default (9.2) | | admin |
| 9 | ~~`MentionOut` docstring points to `GET /lookup/store?url=`~~ Fixed: it now says `POST /lookup/store {url}` | none | done |
| 10 | ~~Storage CORS~~ Checked: browser preflight, presigned PUT and GET from `http://127.0.0.1:3000` are allowed (SeaweedFS answers with the request's origin). Phone demo only: presigned URLs use `S3_PUBLIC_ENDPOINT_URL`, so set it to `http://<laptop LAN IP>:8333` and make port 8333 reachable from the LAN (WSL forwards to 127.0.0.1 only: `networkingMode=mirrored` in `.wslconfig`, or a `netsh interface portproxy` rule + firewall rule, run by the user as admin) | Phone uploads / evidence views need that setup; the laptop browser works as is | config / storage |
| 11 | ~~The evidence reading is stored but no route returns it~~ Fixed: `GET /moderation/evidence/{id}` returns `reading` (text, description, sources, phones, handles, links, dates, amounts; staff only) (8.x) | | moderation evidence |
| 12 | ~~The low-risk AI helpers of the composer have no route~~ Fixed: `POST /community/composer-hints` (suggested communities + similar posts, answered first; logged as AI tasks `community_suggest` / `similar_question`). Posts have no tags, so no tag hints (10) | | community / AI |
| 13 | ~~Teacher / student metrics route not registered~~ Fixed: `GET /ai/admin/router?days=14` (`getAiRouterOverview`): `{days, since, settings, totals, tasks[] {task, risk, calls, engines {local, teacher, rules}, local_share, teacher_calls, saved_calls, compared, agreed, agreement, local_trusted}, daily[] {...}}` | | AI dashboard |
| 14 | `GET /reference` `limits` does not return `corroboration_min_reporters` (default 2) nor `ai_fast_track_threshold` (default 0.9); both are admin settings. Ask: add them to `FORM_LIMITS` in `api/v1/reference.py` | The landing copy states the defaults as text: `levels.tiers.multiple_reports` / `corroborated` (« ≥ 2 indépendants », « ≥ 2 · confirmés ») and `journey.steps.review.text` (« Voie rapide ≥ 90 % »), as in the drawing. If an admin changes either setting, the page states the old rule. Once exposed: pass them as ICU arguments (`{min}`, `{percent}`) from `useReference()` | reference / settings |
