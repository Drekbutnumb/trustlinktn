# UML CONVENTIONS and CODE FACTS (single source of truth)

Written 2026-10-27 after the examiners' diagram review (35 figures). Every fact below was read in the code at commit
`15131e0` (paths relative to `backend/app/` unless said). Where this file and an old `.puml` or old chapter text
disagree, this file wins. `uml/style.iuml` is not edited. PlantUML was not run while writing: the snippets follow the
documented syntax, render each figure and look at it.

Reading order for an author: 1 (how to draw) -> 2 (who) -> 3 (classes, if your figure is a class diagram) -> 4 (states)
-> 5 (facts to put in the text).

---------------------------------------------------------------------------------------------------------------------
## 1. Notation (all diagram kinds)

### 1.0 Everywhere
- English only inside diagrams (screen words that must stay French are written in quotes, e.g. "Revue finale").
- Frame titles: none inside the picture (the caption in LaTeX is the title). No sprint number in any name.
- One figure = one story. Max about 12 classes, 8 lifelines, 12 use cases. Split rather than shrink.
- Class diagrams are named "Class diagram" (never "Object class diagram"). The LaTeX `\runin{...}` and captions too.
- Black on white, nothing coloured, `ref` fragments in black (they are by default in `style.iuml`; do not add colours).

### 1.1 Use case diagrams
- Actor-use case: a **plain line** `A -- UC` (no arrowhead, no `<<communicate>>`).
- Secondary systems: actors with stereotype `<<external>>`, drawn **on the right** (link from the use case with
  `-right-`). The three external systems are fixed in section 2.
- **Authentication is a precondition**, written in the textual description ("Precondition: the actor is signed in").
  Never `<<include>>` Authenticate/Sign in. "Sign up" and "Sign in" appear as use cases **only in the Sprint 1 diagram**
  (Figure 3.1); everywhere else they do not appear at all.
- No sprint number in names ("Sign in (Sprint 1)" is forbidden). One name per use case across the report (the names of
  the textual descriptions).
- **Internal processing is never a use case**: evidence checks, fast-track, text checks, flagging, scoring, outbox,
  indexing. They live in sequence diagrams. A use case is a goal an actor starts or receives (a notification received
  by the actor is a goal only if the actor asked for it).
- `<<include>>` only for a sub-goal that is a real use case reused by two parents; `<<extend>>` only with a condition
  note. Generalization of use cases (`Report a buyer -|> File a claim`) with a note giving the condition.
- Actor generalizations: only those of section 2.
- Snippet:
```
@startuml
!include ../style.iuml
left to right direction
actor "Visitor" as V
actor "Buyer" as B
B -up-|> V
actor "AI Provider" as AI <<external>>
rectangle "TrustLinkTN" {
  usecase "File a claim" as FILE
}
B -- FILE
FILE -right- AI
note right of FILE : Condition / precondition text
@enduml
```

### 1.2 Class diagrams (conceptual level, not the database)
- **Business attributes only.** No id, no foreign key (`..._id`), no hash, no HMAC, no key version, no JSON blob, no
  `created_at`/`updated_at` unless the text discusses it. Say what is protected in a note on the attribute:
  `phone : String {stored encrypted + HMAC}`. Technical tables (outbox, audit log, sessions' token hashes) are not
  classes unless a figure is about them.
- Types: `String`, `Integer`, `Boolean`, `Decimal`, `Date`, `DateTime` (capitalised, never `string/int/bool/uuid/bytes/
  text/float/datetime`). Optional = `[0..1]` after the type (`reason : String [0..1]`). Multi-valued =
  `hashtags : String [0..*]`. Money = `Decimal`. A code from a lookup table = a type that is an `<<enumeration>>`
  class (below), not `String`.
- **`<<enumeration>>` classes** for every code set the text discusses; the literals are the **real codes** of the
  lookup table or CHECK constraint (section 3.2 lists them). Show an enumeration only if the figure's text uses its
  values (max 3 per figure); otherwise the attribute is typed with its name and the table of 3.2 is cited in the text.
  Big lookup tables that users/admins extend (ClaimType, EvidenceKind, Category, ReactionKind, PostKind) are **classes**
  (`<<lookup>>`), not enumerations (CLAUDE.md: "never DB enums").
- **Association class** when the association carries data: `(User, Store) .. OwnershipPeriod`.
- **Role names at the ends**, no arrow characters (`>` `<` `^` `▲` `◄` are forbidden in labels). Put the role name
  first and the multiplicity second in the end label: `"owner\n0..*"`. Association *names* are not written (role names
  say it). Aggregation/composition only where section 3.4 says so.
- **Derived association** with a slash on the role: `: /respondent`. Add a one-line note giving the rule.
- **Constraints in braces** next to the element: `{readOnly}` (never changes after creation), `{addOnly}` (rows are
  only appended, never edited/deleted), `{one active period per store}`, `{xor}`, `{ordered pair}`.
- **Polymorphic targets** (a row pointing to "a post or a comment"): draw **one association per target class that is in
  the figure**, each `0..1`, and a note `{xor}` "exactly one target"; the target classes not in the figure are listed
  in that note. Never a `target_type`/`target_id` attribute and never a dashed "dependency with multiplicities".
- **Operations**: 2-4 key operations on the main classes only (User, Identifier, Cluster, Store, Claim, Evidence,
  Appeal, Order, Conversation, Post, Ticket, AiPrediction, TrustScore), named after the **real service function**
  (section 3.3 gives file and function). Signature without types: `file()`, `approve(targetConfirmed)`.
- A value that is only a database correspondence is not an association: OtpChallenge's phone HMAC equals the
  Identifier's HMAC => an attribute note on OtpChallenge, **no dashed arrow with multiplicities** (UML does not allow
  multiplicities on a dependency).
- `hide empty methods` is allowed; for a class with operations write the `--` separators yourself.
- Snippet:
```
@startuml
!include ../style.iuml
hide empty methods
class User {
  nickname : String
  phone : String {stored encrypted + HMAC}
  --
  signup()
}
class Store { handle : String
  hashtags : String [0..*] }
class OwnershipPeriod { startedAt : DateTime
  endedAt : DateTime [0..1] }
class ClaimStatus <<enumeration>> { submitted
  awaiting_response }
User "owner\n0..*" -- "store\n0..*" Store
(User, Store) .. OwnershipPeriod
note bottom of OwnershipPeriod : {one active period per store}
User "claimant\n1" -- "0..*" Claim
Claim "*" -- "/respondent\n0..*" User
note bottom of Claim : /respondent is derived (holder of the target)
@enduml
```

### 1.3 Sequence diagrams
- **Lifelines are objects named after classes or components**, never files, functions or URLs. The fixed names are in
  the table below; use these and no other. Stereotypes: `actor` for people, `boundary` for Website / MobileApp / API,
  `control` for services, `entity` for stored things (PostgreSQL, Redis, ObjectStorage), `participant ... <<external>>`
  for third parties.
- `<<external>>` participants: `SmsGateway`, `WhatsAppGateway`, `EmailGateway`, `AiProvider`, `SocialPlatform`
  (the page read by Chromium), `DeliveryCompanySite` only if a figure needs it. Nothing else is `<<external>>`
  (the Worker, Redis, PostgreSQL are our components, not third-party actors).
- **Asynchronous path, exactly as the code does it** (`services/outbox.py`, `workers/main.py`):
  1. The API service writes the data **and** an `outbox` row in **one** PostgreSQL transaction, then answers the user
     (the answer does not wait for the job).
  2. Inside the arq **Worker** process, the cron task `dispatch_outbox` (**Dispatcher**, every 3 s) selects the pending
     rows (`dispatched_at IS NULL`, `FOR UPDATE SKIP LOCKED`, at most 5 runs per row), calls `enqueue_job` on **Redis**
     with `job_id = outbox:<row>:<run>`, then sets `dispatched_at` in PostgreSQL.
  3. The arq **Worker** takes the job from Redis, runs the job function, reads and writes PostgreSQL (and the object
     storage), and may add new outbox rows (follow-up jobs, notifications).
  4. On failure `record_failure` puts `dispatched_at` back to NULL and stores `last_error`; the Dispatcher sends it
     again (5 runs, then an admin retries from the admin pages). Slow jobs may `Retry(defer=30 s)` through Redis
     (example: `analyze_claim_job` waiting for images, `ANALYZE_MAX_TRIES = 60`).
  A database **never sends** anything: PostgreSQL is only the target of `->` messages, never the source.
  Write this block with `box "Worker process (arq)" ... end box` containing `Dispatcher` and `Worker`. Do not use a
  `ref` for it (no figure of the report is dedicated to it); write the 4 messages in full.
```
box "Worker process (arq)"
  participant Dispatcher as DP
  participant Worker as W
end box
API -> PG : data + outbox row (one transaction)
API --> Client : 201 Created
...
loop every 3 s
  DP -> PG : select pending outbox rows
  DP ->> RD : enqueue_job(outbox:row:run)
  DP -> PG : dispatched_at = now
end
RD ->> W : job
W -> PG : read and write business rows
alt [job failed]
  W -> PG : dispatched_at = NULL, last_error
end
```
  Because it runs apart, put the worker steps in a `par` fragment or after a `... asynchronous ...` separator, never
  inside the user's `loop`/`alt`.
- **One rule for return messages**: every *synchronous* request between two lifelines has a dashed return arrow
  named by what it carries (`claim`, `404 not_found`, `429 rate_limited`); asynchronous messages (`->>`, to Redis or
  to the Worker) and self-calls have none. The HTTP status of the user's request is on the return of the first call.
- **Guards of `alt` are mutually exclusive** and together cover the cases (`[token valid]` / `[token expired]`). Never
  `[not confident]` next to `[nobody answered]` if one contains the other: order them as `alt ... else` chain.
- **Every exception of the textual description is an `alt` branch** (or `opt`) with the error code of the API
  (`429 rate_limited`, `422 phone_not_tunisian`, `401 otp_invalid`, `409 duplicate_claim`...). Put the check *before*
  the data it protects (permission before reading: Figure 4.3 reads nothing before `Permissions` answered).
- `ref over A, B : text` is allowed **only** to a figure that exists in the report: Sign up (3.2), Sign in of a staff
  member (3.3), Verify store ownership (3.4), File a claim (3.11), Review a claim (3.12), Check a store (4.2), Check a
  buyer (4.3), Run the checks (4.12), Place an order (5.2). `Authenticate`, `Send a page screenshot for review`,
  `Final review by a moderator` do not exist: write the steps or drop the fragment.
- Numbered messages (`autonumber`) and activation bars are kept. Use `== Title ==` dividers for phases.
- Participant table (use exactly these names; right column = real code):

| Lifeline | Kind | Real thing |
|---|---|---|
| Visitor, Buyer, StoreOwner, Moderator, Administrator, DeliveryRepresentative | actor | section 2 |
| Website, MobileApp | boundary | `frontend/`, `mobile/` |
| API | boundary | FastAPI routes `api/v1/*` (thin) |
| SignupService, AuthService, LoginService | control | `services/signup.py`, `auth.py`, `login.py` |
| IdentityService | control | `services/identity/service.py` |
| OwnershipService, StoreCheckService | control | `services/ownership.py`, `store_check.py` |
| LookupService | control | `services/lookup.py` (store, phone, carrier checks) |
| Permissions | control | `services/permissions.py` |
| ClaimsService, ThreadService, OutcomeService, ModerationService, AppealService | control | `claims.py`, `threads.py`, `outcomes.py`, `moderation.py`, `appeals.py` |
| EvidenceService, RedactionService | control | `evidence.py`, `redaction.py` |
| ChecksEngine | control | `services/ai/checks.py` (deterministic rules) |
| FastTrack | control | `services/ai/fasttrack.py` (`analyze_claim`, `decide`) |
| AiRouter, Teacher | control | `services/ai/router.py` (`run_task`), `teacher.py` |
| AssistantService | control | `services/ai/assistant.py` |
| TrustScoreService | control | `services/trust_score.py` |
| CheckoutService, StoreOrderService, OrderTimers | control | `market_orders/checkout.py`, `market_orders/store.py`, `order_jobs.py` |
| ConversationService, MessageGuard | control | `conversations/service.py`, `conversations/guards.py` |
| PostService, CommentService, TextRules | control | `community/posts.py`, `comments.py`, `filters.py` |
| ProofLockerService, RecorderService | control | `proofs/locker.py`, `proofs/recorder.py` |
| Notifier | control | `services/messaging.py` (WhatsApp template first, SMS if not sent) |
| PostgreSQL, Redis, ObjectStorage | entity | storage |
| Dispatcher, Worker | control, inside box "Worker process (arq)" | `workers/main.py` |
| SmsGateway, WhatsAppGateway, EmailGateway, AiProvider, SocialPlatform | `<<external>>` | third parties |

### 1.4 State machines
- State names in **Title Case** ("Awaiting Response"), mapping to the code literals in section 4. Initial `[*]` and
  **final** pseudo-state (`... --> [*]`) in every machine.
- Transition label: `event [guard] / action`. `[ ]` only for a boolean condition; parameters go inside the event
  (`store declines(reasonCode)`); `/` only introduces an action (never "or": draw two transitions). Time events
  `after 24 h`. No snake_case in labels.
- Appeals are **transitions** (`appeal overturned [claim was public] / reopen`), not notes.
- Composite states for groups that share an exit.
```
state "Awaiting Response" as AR
[*] --> Submitted : file(claim) [one photo at least]
AR --> Unanswered : after response window [no open proposal]
Closed --> [*] : appeal window over [no appeal]
```

---------------------------------------------------------------------------------------------------------------------
## 2. Actors

Fixed list of Chapter 2 (`chapters/chapter2.tex`, "Identification of the Actors"). **Exact names** (capitalisation as
written, singular):

| Name | Kind | Code |
|---|---|---|
| Visitor | primary | no account |
| Buyer | primary | `users.role_code = user`, SMS-confirmed number |
| Store owner | primary | a Buyer with an active `OwnershipPeriod` (`permissions.has_verified_store`) |
| Delivery company representative | primary | a user in `carrier_representatives` (`models/commerce.py`, granted by an administrator) |
| Moderator | primary, staff | `role_code = moderator` |
| Administrator | primary, staff | `role_code = admin` |
| AI Provider | `<<external>>` | Gemini, Groq, OpenRouter (`services/ai/provider.py`); optional, platform works without key |
| Messaging Gateway | `<<external>>` | SMS / WhatsApp / e-mail (`services/sms.py`, `messaging.py`, `email.py`) |
| Social Platform | `<<external>>` | public store pages read by headless Chromium (`services/browser.py`) |

Not actors, never in a use case diagram: **Reported party, Reporter, Member, User, AI module, Background worker,
Dispatcher**. Roles are shown as follows:
- *Reported party* = the person/store/company that holds the reported number, store or company: it is a **Buyer**
  (holder of a phone number), a **Store owner** (owner of the reported store page at filing time) or a **Delivery
  company representative** (`parties.respondent_user_ids`, derived, see 3.4). Use case "Answer a claim": actor **Buyer**
  (Store owner and Representative inherit it). In class diagrams the role is the derived `/respondent`.
- *Reporter* = **Buyer** for buyer->store and delivery reports; **Store owner** for "Report a buyer" (only a verified
  store, `permissions.can_report_buyers`) and for delivery reports "as a store".
- *Member* (communities) = **Buyer** (any account may post, comment, react); "Publish a store post" = **Store owner**.
- *User* of the assistant = **Visitor** (the assistant is open without sign-in; rate-limited by IP, `api/v1/ai.py`).
- *AI module* = not an actor: the system's own `AiRouter`/`FastTrack`; only `AI Provider` is an actor and only where an
  actor-visible goal exists (none: it only appears in sequence diagrams).

Generalizations (arrow = "is a"), each true to the code:
1. **Buyer -|> Visitor**: a signed-in user can do everything a visitor does (lookups of stores/companies, public pages).
2. **Store owner -|> Buyer**: a store account has a buyer's rights until verified (`my_store.require_my_verified_store`
   guards every store action); once verified it keeps them and adds selling, reporting and checking buyers.
3. **Delivery company representative -|> Buyer**: representative is just a registered user (a verified phone) to whom an
   administrator attaches a company; she keeps every buyer right (file, order). So "Answer a claim" is **not** drawn
   again for the representative: she inherits it (the review T2 asked for this). A user can be Store owner *and*
   Representative: do not draw that combination.
4. **Administrator -|> Moderator**: `require_role("moderator", "admin")`; the admin has the moderator's rights plus
   configuration, jobs and AI module (`api/v1/ai_dashboard.py` `Staff` vs `Admin`).
5. Moderator is **not** a Buyer in diagrams: staff never act as a party (`conflict_of_interest` checks everywhere).

"Verify store ownership": actor **Buyer** (the user is still a buyer until the check passes; Chapter 2 and Fig. 2.1);
the Moderator takes part only in "Review an ownership screenshot" (a separate use case); Social Platform (external) on
the right. Never Store owner for this use case.

---------------------------------------------------------------------------------------------------------------------
## 3. Canonical class model

### 3.1 Conventions of names
Conceptual name (UML) -> physical table. One name per concept in every figure:
User=`users`; Identifier=`identifiers`; Cluster=`clusters`; IdentifierLink=`identifier_links`; IdentifierEdge=
`identifier_edges`; **Store** = `profiles` + `store_details` (one class: a store page with an optional set-up; the
physical split is a database detail; platform `trustlinktn` = a store born on TrustLinkTN); OwnershipChallenge;
OwnershipPeriod; Claim; ClaimEntry; Evidence; Redaction; ClaimType; ClaimOutcome; ClaimResolution; Appeal;
TrustScore; **DeliveryCompany** = `carriers`; Representation = `carrier_representatives`; Order; OrderLine;
OrderEvent; OrderContactView; **Review** = `store_ratings`; Product; ProductVariant; Conversation; **Message** =
`conversation_messages`; Community; Animateur = `community_animateurs`; Post; Comment; Reaction; ContentReport;
Ticket; ProofPurchase; ProofFile; CaptureSession; AiPrediction; AiModel; AiCache; AiFeedback; AssistantMessage;
WatcherAlert; DerjaTerm; ReporterCredibility; UserSanction; OtpChallenge; Session; Lookup (a logged check).

### 3.2 Enumerations (real values)
| Enumeration | Literals | Source |
|---|---|---|
| Role | user, moderator, admin | `roles` (migration 0003) |
| AccountType | buyer, store | `ck_users_account_type` (`models/users.py:38`) |
| AccountStatus | active, suspended, deleted | `models/users.py:35` |
| Language | ar, fr, en | `models/users.py:36` |
| IdentifierType | phone, profile, payment_handle, name, carrier (+ image_hash, rib inactive) | migrations 0002, 0019 |
| Platform | facebook, instagram, tiktok, tayara, trustlinktn | migrations 0002, 0023 |
| ClusterStatus | active, merged | `models/identity.py:66` |
| EdgeStatus | active, suggested, removed | `models/identity.py:99` |
| EdgeReason (13) | merging (`auto_cluster`): same_claim, parcel_label, payment_handle_phone, owner_linked, moderator_link, link_resolved, same_account, business_phone. Suggested only: same_listing, phash_match, found_by_agent, name_similarity, found_in_evidence | migrations 0002, 0011, 0012, 0022, 0053, 0054 |
| VerificationKind | social, native | `verification_kinds` (0023) |
| ChallengeStatus | pending, checking, pending_review, verified, failed, expired, rejected | `models/ownership.py:26` |
| StoreStatus | in_preparation, open, paused, closed | `store_statuses` (0023) |
| ClaimDirection | buyer_to_seller, seller_to_buyer, to_delivery | `models/claims.py:87` |
| ClaimStatus | submitted, awaiting_response, disputed, resolved_by_agreement, unanswered, closed_by_moderation, removed_by_moderation | `models/claims.py:93` |
| Visibility | private, public (`pending_public` exists in the CHECK but no code sets it: do not show it) | `models/claims.py:98` |
| ClassifiedBy | user, ai, moderator | `models/claims.py:100` |
| EntryRole | claimant, respondent, moderator | `models/claims.py:177` |
| EntryType | opening, response, rebuttal, correction, resolution_request, moderator_note | `models/claims.py:179` |
| EntryStatus | visible, hidden_by_moderation | `models/claims.py:183` |
| EvidenceStatus | pending_upload, uploaded, rejected | `models/claims.py:200` |
| ProcessingStatus | pending, done, skipped, failed | `models/claims.py:203` |
| RedactionKind | face, phone, name, address, rib, plate, other | `models/claims.py:262` |
| RedactionSource | face_detector, ocr, ai, moderator | `models/claims.py:260` |
| RedactionStatus | suggested, confirmed, rejected | `models/claims.py:264` |
| OutcomeCategory | resolved, unanswered, contested, dismissed | `models/claims.py:63` |
| OutcomeSetBy | both_parties, moderator, system | `models/claims.py:65` |
| ClaimOutcome (class `<<lookup>>`, 14 active rows) | resolved: refunded, replaced, returned_refunded, partially_compensated, delivery_fee_paid, misunderstanding, cash_remitted, parcel_found; unanswered; contested: not_contradicted, contradicted; dismissed: dismissed_insufficient, dismissed_out_of_scope, dismissed_manipulated | migrations 0007, 0008, 0019 |
| AppealTarget | claim_outcome, ownership_rejection, sanction | `models/credibility.py:53` |
| AppealStatus | open, upheld, overturned | `models/credibility.py:56` |
| ScoreSide | seller, buyer, delivery | `models/credibility.py:81` |
| TrustTier (8) | no_reports, under_review, under_final_review, single_report, multiple_reports, disputed, corroborated, resolved | `services/trust_score.py:121-190`, `frontend/messages/fr.json:483` |
| PublicState (derived) | unverified, final_review, verified | `services/public_disputes.py:44` |
| OrderStatus | pending_confirmation, confirmed, shipped, delivered, declined, cancelled, refused, returned, not_picked_up | `order_statuses` (0033), `order_flow.TRANSITIONS` |
| OrderSource | book, market | `models/commerce.py:51` |
| ProductStatus | draft, review, scheduled, published, paused, refused, removed | `product_statuses` (0031) |
| ConversationKind | question, order | `conversation_kinds` (0034) |
| MessageSide | buyer, store | `models/messaging.py:64` |
| TicketStatus | received, in_progress, handled | `ticket_statuses` (0034) |
| TicketSubject | product, store, buyer, post, review, message, delivery, account, idea | `ticket_subjects` (0034) |
| ContentStatus | visible, hidden, removed | `models/community.py:29` |
| PostKind (class `<<lookup>>`) | discussion, question, store_post, shared_dispute, shared_product | migrations 0021, 0029, 0031 |
| ReactionKind (class `<<lookup>>`) | upvote, helpful, save, share | migration 0021 |
| ReportReason (class `<<lookup>>`) | accusation, personal_info, spam, scam_ad, offensive, other | migration 0021 |
| ReportStatus | open, actioned, dismissed | `models/community.py:307` |
| PurchaseSide | buyer, store | `models/proofs.py:25` |
| PredictionSource | internal, external, rules | `models/ai.py:61` |
| AssistantRole | user, assistant | `models/ai.py:90` |
| AlertSeverity | info, attention | `models/ai.py:104` |
| SanctionKind | filing_suspended, lookups_suspended, account_suspended, buyer_checks_revoked | `models/users.py:234`, migration 0053 |

Literals are written as in the database (snake_case) *inside enumeration boxes*; everywhere else (states, text) use
the Title Case names of section 4.

### 3.3 Classes: attributes, operations (all conceptual)
Format: `Class` (physical) - attributes; `ops` = operations with `file:function` checked.

- **User** (`models/users.py:32`) - nickname : String; fullName : String {stored encrypted}; email : String
  {stored encrypted + HMAC}; role : Role; accountType : AccountType; status : AccountStatus; language : Language;
  emailVerifiedAt : DateTime [0..1]. Password is not an attribute (argon2id hash, hidden). Phone is the association
  `phone` to Identifier. ops: `signup()` `services/signup.py:SignupService.signup`; `login()`
  `services/login.py:LoginService.login`; `refresh()` `services/auth.py:AuthService.refresh`.
- **OtpChallenge** (`models/users.py:147`) - purpose : String {signup, login, reset, staff_login}; attempts : Integer;
  maxAttempts : Integer; expiresAt : DateTime; consumedAt : DateTime [0..1]; phone : String {HMAC only}. No association
  to Identifier. ops: none (`AuthService.send_phone_code` / `check_phone_code` act on it).
- **Session** (`models/users.py:190`) - expiresAt; revokedAt [0..1]; revokedReason [0..1]. `User 1 -- 0..* Session`.
- **Identifier** (`models/identity.py:51`) - type : IdentifierType; value : String {stored encrypted + HMAC};
  displayHint : String; firstSource : String. ops: `add(type, value)` `services/identity/service.py:IdentityService.add`;
  `find()` `:IdentityService.find`; `addEdge()` `:IdentityService.add_edge`.
- **Cluster** (`models/identity.py:64`) - status : ClusterStatus. ops: `view()` `:IdentityService.cluster_view`;
  `link(a, b, reason)` `services/identity/staff.py:IdentityStaffService.link`; `unlink()` `:unlink`.
- **IdentifierLink** (assoc. class Identifier-Cluster, `models/identity.py:72`) - source : String; since : DateTime;
  removedAt : DateTime [0..1]. Constraint `{one active link per identifier}` (unique index
  `uq_identifier_links_active`). History is kept.
- **IdentifierEdge** (assoc. class Identifier-Identifier, `models/identity.py:95`) - reason : EdgeReason; status :
  EdgeStatus; weight : Decimal; confirmedAt : DateTime [0..1]; removedReason : String [0..1]. Constraints
  `{ordered pair}`, `{one live edge per pair and reason}`; note: **a Suggested edge never merges clusters; only an
  Active edge does** (`IdentityService.add_edge`: `status = active if reason.auto_cluster else suggested`, merge only if
  active; a moderator's `confirm_edge` turns a suggestion into Active and merges). ops: `confirm()`
  `:IdentityService.confirm_edge`; `remove()` `:remove_edge`.
- **Store** (`models/identity.py:159` + `models/stores.py:115`) - platform : Platform; handle : String; url : String;
  name : String [0..1]; hashtags : String [0..*]; status : StoreStatus [0..1] (born/verified stores only).
  ops: `start verification` `services/ownership.py:OwnershipService.start`; `checkPage()`
  `services/store_check.py:StoreCheckService.run_check`; `open()` `services/store_setup.py:StoreSetupService.open`.
- **OwnershipChallenge** (`models/ownership.py:23`) - code : String; status : ChallengeStatus; method : String [0..1];
  expiresAt : DateTime (48 h, setting `ownership_challenge_ttl_hours`); attempts : Integer (10 max,
  `store_check.MAX_CHECKS_PER_CHALLENGE`); decisionReason : String [0..1]. ops: `requestCheck()`
  `StoreCheckService.request_check`; `decide(approve)` `OwnershipService.decide`.
- **OwnershipPeriod** (assoc. class User-Store, `models/ownership.py:56`) - startedAt : DateTime; validUntil : DateTime
  (90 days for `social`, no end for `native`); endedAt : DateTime [0..1]; endedReason : String [0..1]; kind :
  VerificationKind. Constraint **`{one active period per store}`** (unique index `uq_ownership_periods_active` on
  `profile_id WHERE ended_at IS NULL`). Plus association `OwnershipPeriod "0..1" -- "1" OwnershipChallenge` (the
  challenge that granted it).
- **Claim** (`models/claims.py:83`) - caseNumber : String [0..1]; title : String; direction : ClaimDirection; status :
  ClaimStatus; visibility : Visibility; incidentDate : Date; amount : Decimal [0..1]; currency : String;
  responseDeadline : DateTime [0..1]; classifiedBy : ClassifiedBy [0..1]. ops: `file()`
  `services/claims.py:ClaimsService.file_claim`; `approve(targetConfirmed)` `services/moderation.py:ModerationService.approve`;
  `finalReview(decision)` `:ModerationService.final_review`; `setOutcome()` `services/outcomes.py:OutcomeService.set_by_moderator`.
- **ClaimEntry** (`models/claims.py:174`) - role : EntryRole; type : EntryType; round : Integer; text : String; status :
  EntryStatus. `{addOnly}`: entries are immutable (the only change is a moderator hiding one). ops: `addEntry()`
  `services/threads.py:ThreadService.add_entry`.
- **Evidence** (`models/claims.py:197`) - kind : EvidenceKind (lookup class); mime : String; sizeBytes : Integer; status :
  EvidenceStatus; strengthLevel : Integer {1..3}; capturedInApp : Boolean; ocrText : String [0..1]; processing :
  ProcessingStatus; hasMaskedCopy : Boolean {derived from `redacted_key`}. Hash/phash/storage key are hidden. ops:
  `upload()` `services/evidence.py:EvidenceService.create_upload`; `complete()` `:EvidenceService.complete`; `view(variant)`
  `services/redaction.py:RedactionService.view_url`.
- **Redaction** (`models/claims.py:257`) - kind : RedactionKind; source : RedactionSource; status : RedactionStatus;
  box (x, y, w, h) is hidden. `Evidence 1 *-- 0..* Redaction`.
- **ClaimType** (`<<lookup>>`, `models/claims.py:40`) - code : String; direction : ClaimDirection; weight : Decimal;
  responseWindowDays : Integer. Optional on a claim (free-form claims, classified later by AI/moderator).
- **ClaimOutcome** (`<<lookup>>`, `models/claims.py:59`) - code : String; category : OutcomeCategory; setBy :
  OutcomeSetBy; appliesTo : ClaimDirection [0..*]. Never "won/lost".
- **ClaimResolution** (`models/claims.py:235`) - proposedRole : EntryRole {claimant, respondent}; note : String [0..1];
  acceptedAt : DateTime [0..1]; cancelledAt : DateTime [0..1]. ops: `propose()` `OutcomeService.propose`; `accept()`
  `:accept`.
- **Appeal** (`models/credibility.py:49`) - target : AppealTarget; text : String; status : AppealStatus; decidedAt :
  DateTime [0..1]; decisionReason : String [0..1]. ops: `file()` `services/appeals.py:AppealService.file`; `decide(overturn)`
  `:AppealService.decide`.
- **UserSanction** (`models/users.py:231`) - kind : SanctionKind; source {staff, strikes}; reason; startsAt; endsAt [0..1];
  liftedAt [0..1]. ops: `impose()` `services/sanctions.py:SanctionService.impose`; `lift()` `:lift`.
- **TrustScore** (`models/credibility.py:79`, key = cluster + side) - side : ScoreSide; tier : TrustTier; proposedTier :
  TrustTier [0..1]; version : String. **The number is internal: attribute `score : Decimal {internal, never returned
  by any API}`.** ops: `recompute()` `services/trust_score.py:TrustScoreService.recompute`; `confirmTopTier()`
  `:confirm_top_tier`.
- **ReporterCredibility** (`models/credibility.py:24`) - score : Decimal {internal}; closedClaims; dismissed; strikes.
  `User 1 -- 0..1 ReporterCredibility`. ops: `applyClaimClosed()` `services/credibility.py:apply_claim_closed`.
- **Lookup** (`models/system.py:50`) - purpose : String {self_check, buyer_check, seller_check, store_check,
  carrier_check}; watermark : String [0..1]; at : DateTime. `User 0..1 -- 0..* Lookup` ("who checked"), `Lookup * -- 0..1
  Cluster`. ops: `checkPhone()` `services/lookup.py:LookupService.phone`; `checkStore()` `:LookupService.store`.
- **DeliveryCompany** (`models/commerce.py:244`) - code : String; name : String; website : String [0..1]; active :
  Boolean. **Representation** (assoc. class User-DeliveryCompany, `models/commerce.py:253`) - revokedAt [0..1];
  `{one active representation per user and company}`; `grantedBy` -> User [0..1] (administrator).
- **Order** (`models/commerce.py:48`) - reference : String; source : OrderSource; status : OrderStatus; total : Decimal;
  paymentMethod : String {cod for the Marché}; deliveryMode : String [0..1]; governorate : String [0..1]; expectedOn :
  Date [0..1]; buyerConfirmedAt : DateTime [0..1]; deliveredAt : DateTime [0..1]. Delivery address and phone are never
  attributes shown in diagrams ({encrypted}). ops: `place()` `services/market_orders/checkout.py:CheckoutService.place`;
  `confirm()` `services/market_orders/store.py:StoreOrderService.confirm`; `move(to)` `services/order_flow.py:move`;
  `markReceived()` `services/orders.py:OrderService.mark_received`.
- **OrderLine** (`models/commerce.py:132`) - name : String {copy at ordering time}; unitPrice : Decimal {copy};
  quantity : Integer; options : String [0..*]. Exists for **Marché** orders only; order-book orders keep their items as
  text.
- **OrderEvent** (`models/commerce.py:179`) - status : OrderStatus; note : String [0..1]; `{addOnly}`.
- **OrderContactView** (`models/commerce.py:170`) - field {phone, address, record}; at. Shown to the buyer.
- **Review** (`models/commerce.py:188`) - stars : Integer [0..1]; asDescribed : Boolean [0..1]; comment : String [0..1];
  status {pending, published, rejected}; storeReply : String [0..1]; proof : {order, receipt_photo}.
- **Product** (`models/catalogue.py:94`) - name; description; price : Decimal [0..1]; promoPrice [0..1]; currency;
  status : ProductStatus; hashtags : String [0..*]; category : Category (lookup class). ops: `create()`
  `services/catalogue/products.py:ProductService.create`; `publish()` `:publish`; `setVariants()` `:set_variants`.
- **ProductVariant** (`models/catalogue.py:170`) - options : String [0..*]; stock : Integer; price : Decimal [0..1].
  `Product 1 *-- 0..* ProductVariant` (variants disappear with the product; soft delete).
- **Conversation** (`models/messaging.py:27`) - kind : ConversationKind; lastMessageAt : DateTime [0..1]; closedAt :
  DateTime [0..1]. ops: `open()` `services/conversations/service.py:ConversationService.open`; `send()` `:send`.
- **Message** (`models/messaging.py:61`) - side : MessageSide; body : String [0..1]; masked : Boolean; payFirst :
  Boolean {warning flag, never blocks}; removedAt : DateTime [0..1]. ops: `guard()`
  `services/conversations/guards.py:guard_message`.
- **Community** (`models/community.py:59`) - slug; name; description; category [0..1]; archivedAt [0..1].
- **Animateur** (assoc. class User-Community, `models/community.py:100`) - removedAt [0..1]; `namedBy` -> User (staff).
- **Post** (`models/community.py:145`) - kind : PostKind; title; body; price : Decimal [0..1]; status : ContentStatus;
  hashtags are in the text (not stored apart). ops: `create()` `services/community/posts.py:PostService.create`.
- **Comment** (`models/community.py:219`) - body; status : ContentStatus; depth : Integer. ops: `create()`
  `services/community/comments.py:CommentService.create`.
- **Reaction** (`models/community.py:277`) - kind : ReactionKind; counted : Boolean. ops: `react()`
  `services/community/reactions.py:ReactionService.react`.
- **ContentReport** (`models/community.py:303`) - reason : ReportReason; note [0..1]; source {user, ai...}; status :
  ReportStatus. ops: `report()` `services/community/moderation.py:ContentModerationService.report`.
- **Ticket** (`models/messaging.py:118`) - number : String; subject : TicketSubject; reason : String (lookup per subject);
  body : String; status : TicketStatus. ops: `create()` `services/tickets/filing.py:TicketFiling.create`.
- **ProofPurchase** (`models/proofs.py:22`) - side : PurchaseSide; label [0..1]; purchasedOn : Date [0..1]; storeUrl
  [0..1]; note [0..1]. `{side = store requires an order}` (CHECK `store_side_order`). ops: `create()`
  `services/proofs/locker.py:ProofLockerService.create`.
- **ProofFile** (`models/proofs.py:49`) - removedAt [0..1]. `ProofPurchase 1 *-- 0..* ProofFile`; `ProofFile * -- 1 Evidence`.
- **CaptureSession** (`models/proofs.py:66`) - purpose : String {packing, unboxing}; startedAt; expiresAt; maxSeconds :
  Integer; completedAt [0..1]. ops: `open()` `services/proofs/recorder.py:RecorderService.open`; `complete()` `:complete`.
- **AiPrediction** (`models/ai.py:58`) - task : String; source : PredictionSource; model : String; confidence : Decimal
  [0..1]; output is hidden. ops: `run(task)` `services/ai/router.py:run_task`.
- **AiModel** (`models/ai.py:41`) - name; version : Integer; samples : Integer; active : Boolean. `AiModel * -- 0..1 User :
  trainedBy`. **No association to AiPrediction** (a prediction stores the model *name*, no key).
- **AiCache** (`models/ai.py:25`) - task; provider; model; hits : Integer. Stands alone by design (a cache keyed by the
  prompt hash). **AiFeedback** - signal : String; `User 0..1`; target as polymorphic rule. **AssistantMessage** - role :
  AssistantRole; content : String; `User 0..1`. **WatcherAlert** - kind : String; severity : AlertSeverity; resolvedAt
  [0..1]; `resolvedBy` -> User [0..1]. **DerjaTerm** - term : String; normalized : String; meaning [0..1]; category
  [0..1]; active : Boolean.

### 3.4 Canonical associations (draw exactly these; multiplicity at the end next to the class it counts)
`A "m1" -- "m2" B`: **m1 is the number of A per B, m2 the number of B per A** (UML: the multiplicity sits next to the
class it counts; the role name next to the multiplicity names that class's role).

| Association | Decision | Source checked |
|---|---|---|
| User - Identifier (`phone`) | `Identifier "1 phone" -- "0..1 holder" User`: a user has exactly one phone identifier; an identifier is the phone of 0 or 1 user (a reported number need not be a user). | `models/users.py:53` unique FK |
| Identifier - Cluster | `Identifier "1..*" -- "1 cluster" Cluster` **through the time-stamped IdentifierLink everywhere** (association class + `{one active link per identifier}`), in 2.4, 3.5 and 4.4 alike. | `models/identity.py:72-93` |
| Identifier - Identifier | association class **IdentifierEdge** (reason, status, weight); `*` to `*`; Suggested edges never merge. | `models/identity.py:95-130` |
| Cluster - Cluster | `mergedInto 0..1`. | `models/identity.py:69` |
| Store - Identifier | `Store "0..1" -- "1 pageIdentifier" Identifier` (type profile). | `models/identity.py:175` unique |
| User - Store | association class **OwnershipPeriod**, `User "0..*" -- "0..*" Store`, `{one active period per store}`; the owner at a given time is `owner 0..1`. The user is reached **directly** (not only through OwnershipChallenge) in 2.4 and 3.5; `OwnershipPeriod - OwnershipChallenge` is `1`. | `models/ownership.py:56-76` |
| OwnershipChallenge - User/Store | `* - 1 User : applicant`, `* - 1 Store`; `decidedBy 0..1 User` (moderator). | `models/ownership.py:40-52` |
| Claim - User | `claimant 1`, `reviewedBy 0..1`, `assignedTo 0..1`. | `models/claims.py:136,167-169` |
| Claim - Identifier | `Claim "*" -- "1 target" Identifier`. | `models/claims.py:137` |
| Claim - Cluster | **derived** `/targetCluster 1` = the active cluster of the target identifier (the column is a denormalised copy). | `models/claims.py:138` |
| Claim - User (respondent) | **derived** `/respondent 0..*`: holders of the target phone, owner of the target store at filing time, representatives of the target company. Draw a dotted line with the slash and a note. | `services/parties.py:72 respondent_user_ids` |
| Claim - ClaimType | `Claim "*" -- "0..1" ClaimType` (type optional, classified later). | `models/claims.py:133` |
| Claim - ClaimOutcome | `Claim "*" -- "0..1 outcome" ClaimOutcome`. | `models/claims.py:155` |
| ClaimResolution - ClaimOutcome | `ClaimResolution "*" -- "1 proposedOutcome" ClaimOutcome`; `ClaimResolution "*" -- "1" Claim`; `proposedBy 1` and `acceptedBy 0..1` -> User. | `models/claims.py:235-254` |
| Claim - Order | `Claim "*" -- "0..1" Order` (a claim may be filed from an order; `order_id` is **not** an attribute). | `models/claims.py:143` |
| Claim - DeliveryCompany | `Claim "*" -- "0..1" DeliveryCompany` (carrier reports). | `models/claims.py:144` |
| Claim - Claim | `relatedClaim 0..1`. | `models/claims.py:146` |
| Claim - ClaimEntry | `Claim "1" *-- "1..*" ClaimEntry` (composition, `{addOnly}`; the first entry is the opening). | `models/claims.py:187` |
| ClaimEntry - Evidence | **`ClaimEntry "0..1" -- "0..*" Evidence`** with constraint `{every entry whose role is not moderator has at least one Evidence}`: `ClaimsService.usable_evidence` raises `missing_evidence` on an empty list, while a moderator note (`ModerationService._note`) has none; Evidence may also exist without entry (locker, ticket, ownership screenshot). Never `1..*`. | `services/claims.py:400`, `moderation.py:574` |
| Claim - Evidence | **derived** `/evidence 0..*` "through its entries" (false for locker evidence, so never plain `1..*`). | - |
| Evidence - User | `uploader 1`. | `models/claims.py:209` |
| Appeal | `Appeal "*" -- "1 appellant" User`; `originalDecider 0..1` User; `decidedBy 0..1` User (a *different* moderator: `decide` refuses `appellant` and `original_decider`); targets by the polymorphic rule: `Appeal "*" -- "0..1" Claim : contests`, plus (when in the figure) OwnershipChallenge and UserSanction, `{xor}`. | `services/appeals.py:68-102,177-200` |
| TrustScore - Cluster | `Cluster "1" -- "0..3" TrustScore` (one per side: seller, buyer, delivery). | `models/credibility.py:83-84` |
| Order - Store | `Order "*" -- "1" Store`. | `models/commerce.py:66` |
| **Order - buyer** | **One rule, in every figure that shows an Order**: `Order "*" -- "1 buyerNumber" Identifier` **and** `Order "*" -- "0..1 buyer" User`, with the note "Marché orders always have a buyer account; an order-book order (recorded by the store from a phone number) has none until the buyer confirms it (`OrderService.confirm`); then `buyer.phone = buyerNumber`." `Order - seller` is derived (`/seller` = the store's owner) and not drawn. | `models/commerce.py:68,83`; `market_orders/checkout.py:176-177`; `orders.py:137` |
| Order - DeliveryCompany | `Order "*" -- "0..1" DeliveryCompany`. | `models/commerce.py:89` |
| Order - OrderLine | `Order "1" *-- "0..*" OrderLine` (Marché orders have >= 1; order-book orders 0). | `models/commerce.py:139` |
| OrderLine - Product / ProductVariant | `OrderLine "*" -- "1" Product`; `OrderLine "*" -- "0..1" ProductVariant` (variant kept to give the stock back, `order_flow.give_stock_back`); name and unit price are **copies**. | `models/commerce.py:140-141` |
| Order - OrderEvent / OrderContactView | `1 *-- 0..*`, `{addOnly}`; `actor 0..1` User; `viewer 1` User. | `models/commerce.py:174-185` |
| Review | `Review "*" -- "1 rater" User`, `"1" Store`, `"0..1" Order`. | `models/commerce.py:207-211` |
| Product - Store / ProductVariant | `Store "1" -- "*" Product`; `Product "1" *-- "0..*" ProductVariant`. | `models/catalogue.py:113,184` |
| Conversation | `Conversation "*" -- "1 buyer" User`; `"*" -- "1 store" Store` (the store's user is derived `/storeOwner`); `"*" -- "0..1" Product`; `"0..1" -- "0..1" Order` (**at most one conversation per order**: unique index `uq_conversations_order`); constraint **`{xor}`: a question is about a product, an order conversation about an order** (`ConversationService.open` refuses both or none; the CHECK `about` only requires one). | `models/messaging.py:30-53`; `conversations/service.py:98` |
| Conversation - Message | `Conversation "1" *-- "0..*" Message`; `Message "*" -- "1 author" User`. | `models/messaging.py:69-70` |
| Post - Community | **plain association** `Community "1" -- "0..*" Post` (not composition: a community is archived, never deleted; posts survive). Same in 2.5 and 5.14. | `models/community.py:182,70` |
| Post - User/Store | `author 1`; `onBehalfOf 0..1 Store` (store posts); `sharedClaim 0..1 Claim`; `sharedProduct 0..1 Product`. | `models/community.py:183-199` |
| Comment | `Comment "*" -- "1 author" User`; `"*" -- "1" Post`; `Comment "0..1 parent" -- "0..*" Comment`; `onBehalfOf 0..1 Store`. | `models/community.py:227-231` |
| Reaction, ContentReport | polymorphic rule: `0..1 Post`, `0..1 Comment` (+ product, product comment in the note), `{xor}`; `Reaction "*" -- "1 reactor" User`; `ContentReport "*" -- "0..1 reporter" User` (null when raised by the AI), `decidedBy 0..1` User. | `models/community.py:285-319` |
| Animateur | association class `User "0..*" -- "0..*" Community`. | `models/community.py:100` |
| Ticket | `author 1` User; **`assignedTo 0..1` User (staff)**; target by the polymorphic rule (Product, Store, User, Post, Comment, Review, Message, DeliveryCompany; none for `account` and `idea`); `Ticket "0..1" -- "0..1" ContentReport` (a ticket may come from a report). | `models/messaging.py:126-138` |
| ProofPurchase | `User 1 owner`; **`ProofPurchase "*" -- "0..1" Order`** (one of her orders; none for a purchase made off the platform; required for the store side); `0..1 Store`; `1 *-- 0..* ProofFile`. | `models/proofs.py:38-41` |
| CaptureSession | `User 1`; `0..1 Order`; `0..1 ProofPurchase`; `0..1 Evidence`. | `models/proofs.py:78-88` |
| AiPrediction | polymorphic rule: `0..1 Claim`, `0..1 Evidence` (others in the note: Post, Comment, Product, Store, AssistantMessage), `{xor}`. | `models/ai.py:69-70`; `grep target_type=` |
| DerjaTerm | `addedBy 0..1 User`: set only when a staff member creates a term; terms suggested by the AI start with `active = false` and `addedBy` empty; **staff confirm by `upsert_term` (activates), recorded in the audit log, not in a column**. | `services/ai/dashboard.py:394-411`, `ai/derja.py:213` |

### 3.5 What each class diagram shows
Global diagrams: classes with 3-6 key attributes, associations and multiplicities, **no** operations, no enumeration
boxes. Detailed diagrams: add attributes, enumerations (max 3) and operations, **never change an association** (copy
the line from 3.4).

| Figure | Classes |
|---|---|
| 2.4 Global trust | User, Identifier, Cluster, IdentifierLink, IdentifierEdge, Store, OwnershipPeriod, Claim, ClaimEntry, Evidence, TrustScore |
| 2.5 Global commerce | User, Store, Identifier, Product, ProductVariant, Order, OrderLine, Claim, Conversation, Message, Community, Post, Comment |
| 3.5 Accounts, identity, ownership | User, OtpChallenge, Session, Identifier, Cluster, IdentifierLink, IdentifierEdge, Store, OwnershipChallenge, OwnershipPeriod (+ EdgeReason) |
| 3.13 Claims and evidence | User, Identifier, Order, ClaimType, Claim, ClaimEntry, Evidence, Redaction, ClaimResolution, ClaimOutcome, Appeal (+ ClaimStatus, EntryType) |
| 4.4 Identity graph, trust levels | Identifier, IdentifierLink, Cluster, IdentifierEdge, Store, Claim, TrustScore, ReporterCredibility, User, Lookup (+ EdgeReason, TrustTier) |
| 4.14 AI module | AiPrediction, AiModel, AiCache, AiFeedback, AssistantMessage, WatcherAlert, DerjaTerm, Claim, Evidence, User |
| 5.4 Catalogue, orders, conversations | User, Store, Identifier, DeliveryCompany, Product, ProductVariant, Order, OrderLine, OrderEvent, OrderContactView, Review, Conversation, Message (+ OrderStatus) |
| 5.14 Communities, proofs, tickets | User, Community, Animateur, Post, Comment, Reaction, ContentReport, Ticket, ProofPurchase, ProofFile, CaptureSession, Evidence, Order |

---------------------------------------------------------------------------------------------------------------------
## 4. States

### 4.1 Claim life (Figure 3.14): status values, Title Case names
| Code (`claims.status`) | State name | Meaning |
|---|---|---|
| submitted (+ `visibility = private`) | **Submitted** (composite: In Review, Evidence Requested) | filed, private; "Evidence Requested" = `more_evidence_requested_at` set by `ModerationService.request_evidence`; the claimant's correction clears it (`ThreadService.add_entry`) |
| awaiting_response | **Awaiting Response** | public, response window running (`response_deadline`, `default_response_window_days = 10`) |
| disputed | **Disputed** | the other side answered |
| unanswered | **Unanswered** | window passed (`maintenance.close_unanswered`, cron every 15 min), outcome `unanswered` set by `system` |
| resolved_by_agreement | **Resolved By Agreement** | a proposal accepted by the other party (`OutcomeService.accept`) |
| closed_by_moderation | **Closed By Moderation** | moderator outcome `not_contradicted` / `contradicted`, only from Disputed |
| removed_by_moderation | **Removed By Moderation** | dismissed (`dismissed_*`) or pulled back ("Retirer"); `visibility = private` after a pull back |

Transitions (label, guard):
- `[*] -> Submitted : file(claim) [at least one photo or screenshot]` (`photo_required`, `claim_min_photos`).
- `Submitted -> Awaiting Response`: **two separate transitions** (the review T/MAJEUR): `moderator approves [reported number
  or store appears in the evidence]` (`ModerationService.approve`, sets `reviewed_by`) and `after automatic checks [required
  checks passed] / publish` (`FastTrack`; leads to the public states Non vérifié or Revue finale of Figure 4.5).
- `Awaiting Response -> Disputed : respondent answers(evidence)`; `Awaiting Response -> Unanswered : after response
  window [no open proposal]`; `Unanswered -> Disputed : late answer` (`ThreadService._reopen_late_reply`, reverses the
  score effect).
- `Awaiting Response | Disputed -> Resolved By Agreement : other party accepts proposal` (`propose`/`accept`).
- `Disputed -> Closed By Moderation : moderator sets outcome(reason) [outcome is contested]` (written reason required).
- `Submitted | Awaiting Response | Disputed | Unanswered -> Removed By Moderation : moderator dismisses(reason)` and
  `Awaiting Response | Disputed -> Removed By Moderation : moderator pulls back(reason) [published before review]`
  (`ModerationService.final_review`: status removed_by_moderation, visibility private, outcome empty, reason 10 characters
  at least, shown to both sides). **Evidence Requested has no timeout**: if the evidence never arrives the claim stays
  there until a moderator dismisses it (the admin pages count such claims, `services/admin.py:510`).
- **Appeals are transitions** (`AppealService.decide`, window `appeal_window_days = 7`, a different moderator,
  `_reopen_claim`): `Closed By Moderation -> Awaiting Response | Disputed` and `Removed By Moderation -> ...` with
  `appeal overturned [claim was public]` (answered -> Disputed, else Awaiting Response, new response window) and `appeal
  overturned [claim was private] -> Submitted`. Upheld = no transition. `Unanswered` cannot be appealed (the respondent
  answers with evidence instead).
- Finals: `Resolved By Agreement -> [*]`; `Closed By Moderation -> [*] : after appeal window [no appeal or appeal
  upheld]`; `Removed By Moderation -> [*]` same label.

**What "Retirer" really does** (to be said identically in 3.14, 4.5 and the text of p.78): it is the moderator's `pull_back`
decision on a claim published automatically and not yet reviewed. It takes the dispute **off the public pages** (the
public state falls back to **Private**), sets the claim status to `removed_by_moderation`, keeps the full history and
tells both sides with the written reason. It does **not** delete it. In Figure 3.14 it enters **Removed By Moderation**
(a status), in Figure 4.5 it enters **Private** (a visibility); both are the same fact. The text must say "makes it
private again and marks it removed by moderation".

### 4.2 Public states of a dispute (Figure 4.5)
Derived by `public_state(claim)` (`services/public_disputes.py:44`); not stored.
| State name (UI, fr.json:2625) | Rule | Counts in score |
|---|---|---|
| **Private** | `visibility = private` (just filed) **or** status `removed_by_moderation` | no |
| **Non vérifié** | public, no moderator review, `unverified_published_at` set | weight 0 |
| **Revue finale** | public, no moderator review, `fast_tracked_at` set | weight 0 |
| **Vérifié par un modérateur** | public with `reviewed_by` set (approval, or "Confirmer" of a final review) | yes |

Keep the French UI names for these four-state names (they are product vocabulary); Title Case is applied to the
English-named states. Transitions: `[*] -> Private : file(claim)`; `Private -> Non vérifié : automatic checks passed [not
fast-track eligible, publish_unverified on]`; `Private -> Revue finale : fast-track [conditions of 5(b)]`; `Private ->
Vérifié par un modérateur : moderator approves`; `Non vérifié | Revue finale -> Vérifié par un modérateur : moderator
confirms`; `Non vérifié | Revue finale -> Private : moderator pulls back(reason)` ("Retirer"); `Vérifié ... -> Private :
moderator dismisses(reason)`; **appeal**: `Private -> Vérifié par un modérateur : appeal overturned [dismissed after
publication]` (the dismissal kept `reviewed_by`; the public flag is unchanged) and `Private -> Private` is not drawn
(a pulled-back claim returns to Submitted, see 4.1). No path leads from Non vérifié to Revue finale (the checks run
once while the claim is Submitted; `FastTrack.analyze_claim` ignores other statuses). Final: `Private -> [*]` after the
appeal window [removed dispute]` and `Vérifié par un modérateur -> [*] : claim closed [outcome recorded]` (a closed dispute
stays public with its outcome; its state no longer changes). Both finals are drawn.

### 4.3 Marché order (Figure 5.5)
| Code | State name |
|---|---|
| pending_confirmation | Pending Confirmation |
| confirmed | Confirmed |
| shipped | Shipped |
| delivered | Delivered |
| declined | Declined |
| cancelled | Cancelled |
| refused | Refused |
| returned | Returned |
| not_picked_up | Not Picked Up |

Legal moves (`services/order_flow.py:TRANSITIONS`): Pending Confirmation -> Confirmed | Cancelled | Declined; Confirmed -> Shipped |
Cancelled | Delivered | Not Picked Up; Shipped -> Delivered | Refused | Returned; Delivered -> Returned. Labels:
- `[*] -> Pending Confirmation : buyer places order [consent and commitment given, stock available]` (stock is taken,
  `CheckoutService.place`; or the store confirms automatically if it asked: `auto_confirm_if_wanted`).
- `Pending Confirmation -> Confirmed : store confirms`; `-> Declined : store declines(reasonCode)`; `-> Cancelled : buyer
  cancels` and, **as a second transition**, `-> Cancelled : after 24 h without answer` (Marché orders only,
  `order_jobs.cancel_unconfirmed`, `order_confirm_hours`).
- `Confirmed -> Cancelled : store cancels(reasonCode)`; `-> Shipped : store hands to courier(trackingNumber)`; `->
  Delivered : own delivery or pick-up handed over` and `: buyer confirms receipt`; `-> Not Picked Up : after 3 days
  [pick-up order not collected]` (`release_pickups`, `pickup_hold_days`).
- `Shipped -> Delivered : parcel delivered`; `-> Refused : buyer refuses at the door`; `-> Returned : parcel comes back`.
- `Delivered -> Returned : returned after delivery`. `Delivered -> [*] : buyer confirms receipt or after 3 days`
  (`order_auto_received_days`; the order is then *finished*: `commerce_facts.finished_sql`). Declined, Cancelled, Refused,
  Returned, Not Picked Up each go to `[*]`.
- **Contest** (Figure 5.9 "Terminées" board) is not a status: a buyer contesting a Returned, Refused or Not Picked Up
  order adds an `OrderEvent` note and notifies the store (`market_orders/buyer.py:contest`, checked 28 October 2026; no
  claim is opened); draw a note, not a state.
  The shop board's "Terminées" tab = Delivered orders with the buyer's answer.

### 4.4 Other lifecycles used in text (no figure): ownership challenge (pending -> checking -> verified | pending_review ->
verified | rejected; expired after 48 h; max 10 checks), product (draft, review, scheduled, published, paused, refused,
removed), store (in_preparation, open, paused, closed).

---------------------------------------------------------------------------------------------------------------------
## 5. Facts for the text (each checked; file:line)

**(a) Public states vs public tiers.** Two levels of the same data, not synonyms. A *dispute* has one of the states
Private / Non vérifié / Revue finale / Vérifié par un modérateur (`public_disputes.py:44-52`; shown on the dispute page,
`frontend/messages/fr.json:2625-2627` and `3239-3250`). A *looked-up target* (number, store, company) has one *tier*
(`trust_score.py:171-185`, `lookup.py:134-160`; fr.json:210-232 and 483-510): **"En examen"** (`under_review`) = it has
published disputes that are all Non vérifié; **"En examen final"** (`under_final_review`) = at least one dispute in Revue
finale and none reviewed; the other tiers (Un signalement, Plusieurs signalements, Contesté, Corroborés, Résolu à
l'amiable, Aucun signalement) count only disputes Vérifié par un modérateur. A private claim (not yet public) counts in no
tier. **One vocabulary to use**: in figures and in the text about one dispute say Non vérifié / Revue finale / Vérifié par
un modérateur; in Table 4.4 and every text about a lookup result keep the tier names but add a column "dispute states
counted" and say "a tier names the evidence state of what was found, not a verdict". Never write "En examen" for a single
dispute. (`pending_public` is unused: `lookup.py:136` branch never fires.)

**(b) What decides the fast-track to Revue finale.** All must hold, in `FastTrack.decide` (`services/ai/fasttrack.py:255-281`)
and the final guard `ModerationService._auto_publish` (`moderation.py:398-432`): (1) the AI module is on (`ai_enabled`) and the
setting `ai_fast_track_enabled` is true; (2) the claim is still Submitted, not reviewed, not already auto-published, with
no outstanding "more evidence" request; (3) confidence >= `ai_fast_track_threshold` (0.9); (4) the five required checks
passed (`target_in_evidence`, `required_evidence`, `evidence_not_reused`, `reporter_in_good_standing`, `facts_only_wording`,
setting `ai_fast_track_required_checks`) and no blocking check failed (`amount_in_evidence`, `no_edit_signs`); (5) no image
is still being processed (the job waits up to `ai_evidence_wait_minutes` = 10, retrying every 30 s,
`ai/jobs.py:28-66`); (6) **the external model, when a key exists and it read the images, must also say fast-track**: it can
only veto (`fasttrack.py:224-252`; `router.run_task`, task `fast_track` is risk "high" so the teacher is asked); with an
instruction-like text in the evidence (`no_instruction_text` failed) it is not asked; (7) no moderator took the case in the
last `moderation_assignment_minutes` (30). **Role of AI**: the checks are deterministic rules (`ChecksEngine`, not an
LLM); the external model is optional and may only block the fast-track; nothing here blocks, hides or judges a claim and
the result has weight 0 until a moderator confirms. If (4) holds but not the rest, the claim is published Non vérifié
(`publish_unverified`, setting `claims_publish_unverified`); otherwise it stays Submitted for a moderator. With
`ai_enabled` off nothing is auto-published (`analyze_claim` returns `disabled`).

**(c) Masking before an external AI.** **No, the image is not masked.** `process_evidence` calls `read_with_ai(session, ev,
shown)` (`services/evidence_processing.py:63-64,285-319`) on the original image, **before** the OCR/face masks exist. What
leaves: one JPEG per image, re-encoded (`_jpeg_for_ai:249`: RGB, longest side <= `ai_evidence_read_max_side` 1600 px,
quality 85, so EXIF/GPS metadata is dropped) plus the prompt `evidence_read` with the evidence kind and `max_terms`.
Only if `provider.enabled()` (a key configured, `ai_enabled`) and `ai_evidence_read_enabled`. Text sent to the model
(claim type, accusation words) is cut to 4,000 characters and its phone numbers become `[phone]`
(`teacher.py:16,202,217`; `helpers.mask_phones`). No names, accounts or addresses are masked in text. The text of the report
must say this plainly; the provider is a replaceable interface and the platform works without a key.

**(d) Who sees original files.** Original (unblurred) file: its uploader; staff (every opening audited, with a reason,
`redaction.py:436-439`); **the reported party only after a moderator approved the claim**: `originals_open(claim) =
reviewed_by is not None and visibility == public` (`redaction.py:30,50-53,78-81`), the entry visible and the claim not
Submitted. The reporter sees the reported party's files as soon as the claim is not Submitted. While the dispute is
Non vérifié or Revue finale the reported party sees **no original**; he sees a **masked copy** only if a moderator
confirmed its masking (`file_public(ev)`, `redaction.py:83-86`). The public sees masked copies only, confirmed ones.

**(e) Reporting and checking a buyer.** *Report* (`seller_to_buyer`): `permissions.can_report_buyers` = staff or a Store owner
(`has_verified_store`: an active, unexpired OwnershipPeriod; `claims.py:185`); plus `_buyer_report_basis` (`claims.py:326-343`):
a recorded order with that number **or** the store verified for at least `buyer_report_min_ownership_days` (7), else
`403 buyer_report_needs_order`. *Check* (full number, `LookupService.phone`, `lookup.py:579-615`): `can_check_buyers` =
active period older than `buyer_check_min_ownership_days` (7) **and** no `buyer_checks_revoked` sanction
(`permissions.py:53-60`); signed-in account, 30 number lookups per user per day (`phone_lookups_per_user_per_day`), refused
if `lookups_suspended`. A check of one's own number shows one's own page, not a buyer report. The buyer report lists
**moderator-reviewed public claims only**: month, type, status, outcome, whether the buyer replied, count and number of
distinct reporting stores, plus her delivered-order history; never reporter identity, evidence or dismissed claims
(`lookup.py:820-900`); it carries a random watermark and the check is logged (`Lookup.purpose = buyer_check`); the buyer's own page lists
who looked (`services/profiles/record.py:168`). Order of operations in Figure 4.3: permission first, claims read after.

**(f) The box "La cible signalée apparaît dans les preuves".** Pre-ticked when the automatic check `target_in_evidence` passed
(`api/v1/moderation_claims.py:455-458`, `suggested_target_confirmed`); the front-end starts the box with that suggestion
(`frontend/src/features/mod-claims/components/CaseView.tsx:43`). It **can be unticked, and ticked when not suggested**
(`DecisionBar.tsx:60-85`); the Approve button stays disabled until the box is ticked (`DecisionDialog.tsx:131`) and the API
refuses `confirm_target` otherwise (`moderation.py:332-336`). The decision is logged: audit action `claim.approve` with
`target_confirmed: true` (`moderation.py:343-352`); the suggestion itself is stored in `claim.ai_checks`. The moderator's
tick, not the automation, is the decision.

**(g) Independence groups of the trust score.** `TrustScoreService._independence_groups` (`trust_score.py:712-743`) joins
reporters into one group (union-find, the best claim of a group counts once) on six signals: `same_identity_group` (phone
numbers in one cluster), `same_device` (device key hash), `same_file` (identical SHA-256 evidence), `similar_photo` (pHash
distance <= 6 bits **and** >= 90 % of the OCR words in common), `same_network` (same client IP within
`score_ip_window_days` = 30), `created_together` (two sign-ups from one IP within `score_created_together_hours` = 24). IP
signals (`_link_networks:776`) are used **only if at most `score_ip_max_accounts` (5) accounts** were seen on that IP in the
window. **Weakness**: the IP is the TCP peer (`request.client.host`, e.g. `api/v1/lookup.py:445`, through the Next.js proxy
the forwarded address), stored only as an HMAC; a mobile operator's shared address, a café, a family or a VPN gives
unrelated people one IP, and a dynamic IP gives one person several. That is why an IP link is weighted as the weakest
evidence, capped by the 5-account rule, and never alone creates a tier: the top tier "corroborated" needs >= 2 independent
groups (`corroboration_min_reporters`) and a score >= 40 (stays while >= 30), then a moderator confirms it.

**(h) Page routes.** 69 `page.tsx` files today under `frontend/src/app/[locale]` (count of files); the build statistics
(`frontend/.next/diagnostics/route-bundle-stats.json`, read by `scripts/bundle-budget.mjs`) list **70 routes** = 69 pages +
`/_not-found`. In `chapters/chapter2.tex:578,581`: "68 routes" = the count of that statistics file before the last pages were
added (the state before the page-weight fix); "70 routes" = the build of 20 October 2026. Write: "69 pages (70 routes in the
build statistics, counting the not-found page)" and keep the 0.79 to 1.29 MB figures only if the author re-runs
`pnpm build && pnpm budget` (not re-run here).

**(i) CI.** One file: `.github/workflows/ci.yml` (244 lines). Triggers: push, pull request, nightly cron `30 1 * * *`, manual.
Jobs: `backend-lint` (ruff check + format check), `backend-unit` (`pytest -q -n 4`), `backend-integration` (pgvector pg18, Redis 8,
SeaweedFS 4.47 containers, Chromium; `pytest -m integration`), `frontend` (`pnpm check`, `pnpm build`, `pnpm budget`), `mobile`
(`pnpm check`), and `e2e` (**only on the nightly schedule or manually**: migrations, demo seed, API, worker, production build,
Playwright). Whether it ever ran on GitHub is **not verified** (the report says it had not run on 20 October; `gh` is not
installed here).

**(j) Docker production files.** `backend/Dockerfile` (python 3.12-slim, uv, user `app`, `WITH_BROWSER` build arg for
Chromium, 2 workers), `frontend/Dockerfile` (3-stage node 24-alpine, standalone output, non-root), `docker-compose.yml`
profile `full` (`full-migrate`, `full-api`, `full-worker`, `full-web`; profile `app` is the development containers).
Validated only with `docker compose config` (chapter2.tex:542); **the images were never built**; the demo runs API, worker
and website directly on Windows. `APP_ENV=prod` makes the API refuse to start with demo settings (12 tests).

**(k) Browser vs server calls.** The website calls the API **from the browser**: the generated client uses base URL `""`
(same origin) when `window` exists (`frontend/src/lib/api/client.ts:19-21`), and `next.config.ts` **rewrites** `/api/v1/*` to
`API_ORIGIN` (proxy, `rewrites()`); the access token lives in memory, the refresh in a cookie. `serverApi()` exists
(`client.ts:184`) but no page uses it (only tests): there are no server-side API calls today. The Android app calls the API
directly (`EXPO_PUBLIC_API_ORIGIN`, `mobile/eas.json`). Draw Browser -> Next.js (proxy) -> API for the website.

**(l) Demo processes and Chromium.** `scripts/demo.ps1:203-205` starts four Windows processes: the API (`uvicorn app.main:app`,
port 8000), the **arq worker** (`app.workers.main.WorkerSettings`), the website (`pnpm build && pnpm start`, port 3000) and
the Expo server (8081); PostgreSQL, Redis and SeaweedFS run in WSL2 Docker. **Chromium (Playwright) runs in the worker**
(`ownership.check`, `profile.snapshot` jobs, via `store_check.py` / `browser.py`) **and in the API process** for the
moderator's "snapshot now" (`POST /moderation/profiles/snapshot`, `api/v1/stores.py:284-309`) and the store-page
prefill (`api/v1/store_details.py`). It is not an external service. The outbox dispatcher is a cron inside the worker.

**(m) Migrations.** 63 files in `backend/alembic/versions`: `0001` to `0057` (57 files) and `0060` to `0065` (6 files).
**`0058` and `0059` do not exist** (unused numbers, reserved by parallel lanes; `0065_merge_lane_heads` merges the heads).
Head = `0065`. Never write "65 migrations".

---------------------------------------------------------------------------------------------------------------------
## 6. Text corrections the authors owe (from the review)
- p.78 (4.5): "Retirer ... makes it private again" must also say "and marks it removed by moderation" (4.1 above).
- Table 4.4: add the column "dispute states counted" (fact a). Never "En examen" for one dispute.
- 4.3 text: permission check (step 3 of Table 4.3) before reading reports; add the daily limit (30), the watermark and
  self-check (E2).
- 4.12 text: the guard lists all conditions of fact (b), the 10-minute wait and the notifications / audit row.
- 2.5.2 (outbox -> dispatcher -> Redis -> worker) and every sequence with a worker: use the block of 1.3.
- 5.2: the "confirm" branch and the "24 h auto-cancel" are an `alt`, not an `opt`; exceptions `out_of_stock` (409
  `OutOfStockError` in `market_orders/basket.py`), `consent_required`, `first_order_pending` (new buyer), store open-order
  limit (`native_store_open_orders_max` = 5).
- 2.6 deployment: Chromium inside the Worker node; protocols on links (HTTPS, TCP 5432, S3); Worker writes business rows;
  production profile `full` drawn as defined, not built.
- 5.13 recorder: `recording_expired` after 900 s (`proof_session_ttl_seconds`), `recording_too_late` beyond 120 s + 20 s
  grace; `proof_packing_order_states` = confirmed, shipped (store side, packing).
