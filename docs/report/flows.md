# Main flows

Sequence diagrams of the main use cases, drawn from the service code (snapshot 2026-09-29).
All paths are under `/api/v1`. "Worker" = arq worker fed by the outbox
(see [architecture.md](architecture.md#5-background-flow-outbox---redis---worker)).
The community and AI modules were still being finished at that time: check flows 4 and 9
against the final code.

## 1. Store lookup ("scan" a store before buying)

```mermaid
sequenceDiagram
    autonumber
    actor B as Buyer (no sign-in)
    participant API as POST /lookup/store
    participant L as LookupService
    participant RD as Redis
    participant PG as PostgreSQL
    B->>API: {url: "tiktok.com/@store"}
    API->>L: store(url, ip)
    L->>RD: rate limit per IP hash (store_lookups_per_ip_per_hour)
    L->>L: parse_profile_url: platform + internal id or handle
    Note over L: a phone link -> "sign in to look up numbers"
    L->>PG: identifier by HMAC("profile", key)
    L->>PG: cluster of the identifier (active links)
    L->>PG: claims on the cluster, direction buyer_to_seller:<br/>counts by type / status / outcome (visible ones only)
    L->>PG: public tier from trust_scores (never the number)
    L->>PG: photo facts (images), buyer-confirmed orders, ratings,<br/>owner verified since, previous handles, response record
    L->>PG: INSERT lookups (query HMAC, purpose seller_check)
    L-->>B: facts + tier (unknown store = all zeros)
```

Rules: no sign-in and minimal facts for stores; linked phone numbers are never shown; an
unknown store and a store with only private claims give the same answer (existence is never
confirmed). Phone lookups (`POST /lookup/phone`) need an OTP account, have a daily limit,
and show seller→buyer claims only to verified stores (as a watermarked buyer report) or to
the number's owner (self-check).

## 2. Filing a claim with evidence upload

```mermaid
sequenceDiagram
    autonumber
    actor C as Claimant (OTP account)
    participant EV as /evidence
    participant S3 as Storage (S3)
    participant CL as POST /claims
    participant PG as PostgreSQL
    participant W as Worker
    C->>EV: POST /evidence/uploads {kind, mime, size}
    EV->>PG: evidence row (pending_upload)
    EV-->>C: presigned PUT URL
    C->>S3: PUT file (straight to storage)
    C->>EV: POST /evidence/{id}/complete
    EV->>S3: copy to a frozen key, check size + magic bytes, sha256
    EV->>PG: status uploaded, duplicate_of_id if another user sent the same file,<br/>outbox evidence.uploaded
    PG-->>W: evidence.uploaded
    W->>S3: read file
    W->>PG: metadata (staff only), pHash, face boxes, OCR text,<br/>suggested redactions, image index row
    C->>CL: {title, text, target, type?, incident_date, evidence_ids}
    CL->>PG: checks: not suspended, direction allowed,<br/>required evidence of the type, not against yourself,<br/>no other open claim on this target, rate limit
    CL->>PG: identity graph: add target identifier, find cluster
    CL->>PG: INSERT claim (visibility pending_public if established reporter, else private)<br/>+ opening entry + attach evidence
    CL->>PG: outbox claim.submitted (+ profile.snapshot if the target is a store)
    Note over PG: COMMIT: trigger checks the entry has uploaded evidence
    CL-->>C: claim (status submitted)
```

Rules: the claim type is optional (free-form claims are classified later); "established"
reporter = account age, no removed claims, credibility >= setting; only verified stores can
file against buyers.

## 3. Moderation approval (target confirmation), reply and settlement

```mermaid
sequenceDiagram
    autonumber
    actor M as Moderator
    actor R as Respondent (store owner / phone owner)
    actor C as Claimant
    participant MOD as ModerationService
    participant TH as ThreadService
    participant OUT as OutcomesService
    participant PG as PostgreSQL
    participant W as Worker
    M->>MOD: GET /moderation/claims (queue, oldest first, triage flags)
    M->>MOD: GET /moderation/claims/{id} (case view, assigns it 30 min)
    M->>MOD: POST /moderation/claims/{id}/approve {target_confirmed: true, type?}
    alt target_confirmed missing
        MOD-->>M: error confirm_target
    end
    MOD->>PG: status awaiting_response, visibility public,<br/>response_deadline, reviewed_by, audit_log
    MOD->>PG: in-app notifications + outbox claim.approved
    PG-->>W: claim.approved
    W->>PG: recompute trust score + tier
    W->>R: WhatsApp template (neutral wording), SMS fallback
    R->>TH: POST /claims/{id}/entries {response, text, evidence_ids}
    TH->>PG: party check, rounds cap, evidence attached,<br/>status disputed, outbox claim.entry_added
    C->>TH: rebuttal (max rounds per side, evidence each time)
    R->>OUT: POST /claims/{id}/resolutions {outcome: refunded}
    OUT->>PG: open proposal (one per claim), notify the other side
    C->>OUT: POST /claims/{id}/resolutions/{rid}/accept
    OUT->>PG: status resolved_by_agreement, outcome_code, outbox claim.closed
    PG-->>W: claim.closed
    W->>PG: reporter credibility (+ small gain), score recompute
```

Rules: the moderator must confirm the reported number or store appears in the evidence
(otherwise a mistyped number would show evidence to a stranger); the respondent sees the
claim's content only after approval; entries are immutable (DB trigger); one side can never
close a claim alone; moderators never handle claims they are party to.

## 4. AI fast-track and final review

```mermaid
sequenceDiagram
    autonumber
    participant PG as PostgreSQL
    participant W as Worker (analyze_claim_job)
    participant CK as ai/checks.py
    participant MOD as ModerationService
    actor M as Moderator
    PG-->>W: outbox claim.submitted
    W->>PG: evidence images processed yet?
    alt still processing (within ai_evidence_wait_minutes)
        W-->>PG: "waiting" (job retried later)
    end
    W->>CK: deterministic checks on OCR text, fingerprints, metadata<br/>+ internal claim-type model
    CK-->>W: checks {code, passed, weight, evidence_ids}, confidence
    W->>PG: claims.ai_checks, ai_confidence, ai_predictions log
    alt confidence >= ai_fast_track_threshold, required checks passed, no moderator on it
        W->>MOD: fast_track()
        MOD->>PG: public + reply window (like approval), reviewed_by empty,<br/>fast_tracked_at, audit (actor "ai"), outbox claim.approved
        Note over PG: public tier "under final review": count + type only, weight 0
    else not eligible
        W->>PG: decision left_for_moderator (+ reasons)
    end
    M->>MOD: GET /moderation/claims?stage=final_review
    M->>MOD: POST /moderation/claims/{id}/final-review {confirm | pull_back, reason}
    alt confirm
        MOD->>PG: reviewed_by set: the claim now counts in tiers and score
    else pull_back (written reason >= 10 chars)
        MOD->>PG: removed_by_moderation, private, open proposal cancelled,<br/>both sides notified, credibility untouched
    end
    MOD->>PG: outbox claim.final_reviewed -> score recompute, audit_log
```

Rules: the AI never blocks, dismisses or sets outcomes; its checks describe evidence, never
people; a claim it published weighs 0 until a moderator confirms it. When checks pass
`target_in_evidence`, the moderator's `target_confirmed` is pre-filled in the case view.

## 5. Appeal decided by another moderator

```mermaid
sequenceDiagram
    autonumber
    actor MA as Moderator A
    actor P as Party (claimant or respondent)
    actor MB as Moderator B
    participant OUT as OutcomesService
    participant AP as AppealsService
    participant PG as PostgreSQL
    participant W as Worker
    MA->>OUT: POST /moderation/claims/{id}/outcome {code, reason}
    OUT->>PG: closed_by_moderation or removed_by_moderation,<br/>outcome + written reason, audit, outbox claim.closed
    PG-->>W: claim.closed -> credibility change (credibility_events), score
    P->>AP: POST /appeals {target_type: claim_outcome, target_id, text}
    AP->>PG: one appeal per person per decision, within the appeal window
    MB->>AP: GET /moderation/appeals
    MB->>AP: POST /moderation/appeals/{id}/decision {overturn, reason}
    AP->>AP: conflict check: not moderator A, not the appellant, not a party
    alt overturn
        AP->>PG: claim reopened (queue if dismissed at intake,<br/>else fresh response window), outcome cleared
        AP->>PG: credibility effect reversed (reversal event), outbox claim.reopened
    else uphold
        AP->>PG: status upheld
    end
    AP->>PG: notify appellant, audit_log
```

The same flow covers rejected store verifications (overturn = ownership granted) and
sanctions (overturn = sanction lifted; account suspensions: admin only).

## 6. Store ownership by bio code (browser automation)

```mermaid
sequenceDiagram
    autonumber
    actor O as Store owner
    participant ST as /stores/ownership
    participant PG as PostgreSQL
    participant W as Worker (check_ownership_job)
    participant BR as Playwright (headless Chromium)
    participant PL as Public store page
    participant S3 as Storage
    O->>ST: POST /stores/ownership {url}
    ST->>PG: profile from the link (internal id first), no valid owner already
    ST-->>O: code TL-XXXXXX (bound to user + store, 48 h)
    O->>PL: puts the code in the store bio
    O->>ST: POST /stores/ownership/{id}/check
    ST->>PG: status checking, outbox ownership.check
    PG-->>W: ownership.check
    W->>BR: open the page as a visitor
    BR->>PL: GET (no login, no CAPTCHA bypass)
    PL-->>BR: HTML (og:description = bio, TikTok: data in page source)
    BR-->>W: ok | blocked | not_found | error + text
    W->>S3: snapshot: HTML + screenshot
    W->>PG: snapshots row, store photos queued (image.index)
    alt code found
        W->>PG: ownership_periods (valid 90 days), challenge verified,<br/>edge owner_linked (owner phone <-> store), outbox store.verified
    else not found / blocked
        W->>PG: back to pending: retry, or screenshot for a moderator
    end
    O->>ST: GET /stores/ownership/{id} (poll)
```

Fallback: `POST /stores/ownership/{id}/screenshot` → moderator review
(`/moderation/ownership`, never their own store). A store verified by someone else is never
taken over automatically. A new owner of a sold store starts a new period; the previous
owner's `owner_linked` edge is removed so the two people are never merged.

## 7. Order → WhatsApp confirmation → receipt → rating

```mermaid
sequenceDiagram
    autonumber
    actor S as Verified store
    actor B as Buyer
    participant O as OrdersService
    participant L as LookupService
    participant PG as PostgreSQL
    participant S3 as Storage
    participant R as RatingsService
    S->>O: POST /orders {buyer_phone, items, payment_method, carrier}
    O->>PG: order (total computed server-side), order_events row
    O->>L: automatic buyer check (reviewed claims only, watermarked, logged)
    O-->>S: order + buyer report
    S->>O: GET /orders/{id}/whatsapp
    O-->>S: text + wa.me link with the confirmation link /o/{token}
    S->>B: sends the WhatsApp message (from the store's phone)
    B->>O: opens /o/{token}, signs in with that number (OTP)
    B->>O: POST /public/orders/{token}/confirm
    O->>PG: buyer_confirmed_at, status confirmed, order_events
    S->>O: POST /orders/{id}/status shipped, then delivered
    S->>O: POST /orders/{id}/receipt
    O->>S3: PDF (A5, QR -> public verification)
    O->>PG: receipt_number, receipt_key, order_events
    B->>O: POST /me/orders/{id}/received
    B->>R: POST /ratings {order_id, 4 criteria 1-5, comment}
    R->>PG: proof checks: buyer confirmed + delivered/received,<br/>one rating per order -> published at once
    S->>R: POST /ratings/{id}/reply (once)
    Note over B,R: anyone: GET /public/receipts/{number} shows store, date, total
```

A refused or returned order gives the store a pre-filled claim draft
(`GET /orders/{id}/claim-draft`); "not received" gives the buyer one. Only buyer-confirmed
delivered orders count as positive history; they are never mixed into the trust score.
Ratings can also use a receipt photo as proof (moderator check, reused files refused).

## 8. Delivery report (company or agent)

```mermaid
sequenceDiagram
    autonumber
    actor S as Verified store (or buyer)
    actor REP as Company representative
    participant O as OrdersService
    participant CL as ClaimsService
    participant MOD as Moderator
    participant PG as PostgreSQL
    actor V as Visitor
    S->>O: GET /orders/{id}/delivery-report-draft
    O-->>S: carrier, order, suggested storyline
    S->>CL: POST /claims {direction to_delivery, carrier_code,<br/>target carrier or agent phone, timeline, evidence, as_store}
    CL->>PG: type allowed for this reporter role (claim_types.reporter_roles),<br/>order must be the store's order with that carrier
    CL->>PG: claim + opening entry (several open reports per company allowed)
    MOD->>PG: approve (target confirmed)
    PG-->>REP: notified (company claims go to every active representative)
    REP->>CL: response with evidence / settlement "cash paid back"
    V->>PG: POST /lookup/carrier {carrier} -> public reports + order-book stats
    Note over V,PG: agents are never public: a verified store's phone lookup<br/>gets a private agent report, the agent sees facts in self-check
```

`related_claim_id` links two claims (for example a buyer blamed for a refused parcel reports
the agent who never called); moderators see both. Company stats use buyer-confirmed orders
only, shown from 5 orders from at least 2 stores (settings).

## 9. Community post with stolen-photo detection

```mermaid
sequenceDiagram
    autonumber
    actor S as Store owner
    participant MD as MediaService
    participant S3 as Storage
    participant P as POST /posts (community core)
    participant IM as Image index
    participant PG as PostgreSQL
    participant W as Worker (community AI)
    actor O as Owner of the original
    actor M as Moderator
    S->>MD: POST /media/uploads -> presigned PUT -> POST /media/{id}/complete
    MD->>S3: magic bytes, size, re-encoded copy (EXIF/GPS dropped) + thumbnail
    MD->>PG: media ready (sha256, pHash)
    S->>P: create post {community, text, media_ids, store_profile_id}
    P->>P: text rules: no phone numbers, no labels on people, posting limits
    P->>PG: post + attach own ready media
    P->>IM: index photos as this store's photos
    IM->>PG: matches (identical sha256 / same photo pHash) on OTHER stores
    alt registered original of another store, or seen earlier elsewhere
        IM->>PG: media.facts (public fact on the post)
        IM->>O: notification "photo used elsewhere" + suggested phash_match edge
    end
    P->>PG: outbox community.post_created, community.media_ready
    PG-->>W: community AI jobs
    W->>PG: stolen-photo flag -> AI content report (reason scam_ad),<br/>accusation/insult check, price fact vs similar posts
    M->>PG: content queue: remove | hide | restore | dismiss (audited)
```

Rules: facts about content, never verdicts about people; AI reports never hide anything by
themselves; suggested identity edges never merge clusters without a moderator; reports and
removals never touch trust tiers, store facts or ratings.
