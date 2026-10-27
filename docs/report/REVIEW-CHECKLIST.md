# Review checklist (the ONLY changes allowed to the report)

Base: the report as it was at commit `15131e0` (restored). Sources: the rapporteur's evaluation (R, French, 6 pages,
`8054ae05-Rapport_evaluation_PFE_TrustLinkTN.pdf`), the diagram review in English (D, 19 pages,
`d345a2d7-Diagram_Review_TrustLinkTN.pdf`) and its French version (F, `cfb2e7ef-Revue_diagrammes_PFE_TrustLinkTN.pdf`,
text in the scratchpad `fr-review.txt`). Page numbers are those of the reviewed version (20 October, with a company logo
figure as Figure 1.1, so the review's Figure 1.3 is the Scrum cycle). Find places by content, not by number.

## Rules for every change

1. Change the report only to apply an item of this list. Every change must be traceable to an item ID. No other
   improvement, no extra content, no new idea, no rewording of untouched text.
2. Truth: facts come from the code (`D:\trustlinktn\backend`, `frontend`, `mobile`), the docs (`D:\trustlinktn\docs`)
   or the cited sources. `uml/CONVENTIONS.md` records code facts checked with file and line; use it as a fact source.
   Never invent a number, date, name, reason, measurement, feedback or result.
3. Data only the user has stays a red `\placeholder{...}`.
4. If an item asks for something false to the code, do not apply it; report it (item ID, why).
5. Diagrams: one figure per reviewed diagram, as before. New figures ONLY where an item asks: D-3.4-g (the referenced
   screenshot review), D-4.12-f (the referenced final review), D-2.6-e (production variant), R49/DC4 (physical schema
   appendix). Never split a diagram into several figures. If a diagram cannot print every font at 7.6 pt or more in
   portrait, put it alone on a landscape page (`\begin{sidewaysfigure} ... \end{sidewaysfigure}`, `width=\textwidth`
   inside it), never smaller fonts. Check with `tools/uml-size.py`.
6. When a diagram changes, its caption and the sentences that describe it are updated to match (part of the same item).
7. Keep the report's style (WRITING.md, STYLE.md), English, American spelling, no `%` comment lines.

## Rapporteur (R)

- R1 Template zones (R p.2): defence date, internship dates, supervisors' names (cover), signature page, dedication
  "[names]", acknowledgements "[Company name]", "he/she", "His/her", section 1.1 (company presentation, Table 1.1),
  Scrum roles. Host organization = AI4U research unit of ESPRIT School of Business, facts in the section "Host facts"
  below, only in the template's own fields. Unknown fields stay placeholders. The logo has no figure (the user's
  decision); the cover logo stays a placeholder box and must not overlap the title. "he/she", "His/her" -> they/their.
- R2 Cover (R p.2): "INTERNSHIP REPORT" checked against the school's model (a 2025/2026 ESB report): it uses the same
  title, so no change. Academic Year -> `\placeholder{2025/2026}` (to confirm).
- R3 Objectives (R p.2): list the three objectives of the validated proposal (`D:\trustlinktn\docs\proposal.md`)
  explicitly in the introduction or in section 1.5; answer them point by point in the conclusion.
- R4 Problem statement (R p.2): end section 1.4 with a clearly stated research question; answer it, and the "three
  technical questions" of the report (printed p.7), explicitly in the general conclusion.
- R5 AI assistant (R p.2): a section stating the tool used, the generated parts, the review and validation method, and
  the student's own share. Facts only (git log counts may be given; no dates).
- R6 (pp.18, 26 / 30) "63 Alembic migrations" versus "Migration 0064": make consistent and true to the code.
- R7 (p.31) "All 68 routes" then "the 70 routes" in one paragraph: make consistent and true.
- R8 (pp.18 / 30) portability "one Docker Compose command" although the production images were never built: state it
  accurately.
- R9 (pp.12, 18, 34 / 30) CI presented as in place although the workflow has not run on GitHub: state it accurately.
- R10 (pp.8, 83 / 88-90) "AI fast-track": the deterministic checks decide and the demo runs without an AI key: fix the
  wording everywhere.
- R11 (pp.76 / 78) two vocabularies (Non vérifié / Revue finale versus En examen / En examen final, Table 4.4): make the
  text and Table 4.4 consistent with the code (fact (a) of CONVENTIONS: say clearly what each term is).
- R12 (pp.6 / 78) Table 1.2 ticks "counted only after human review" although claims are published before any review
  (weight 0 but visible and naming the store): correct the table.
- R13 (pp.88 / 60) "the reported party receives the evidence from publication" versus Table 3.7: write the true rule
  (fact (d)) the same way everywhere.
- R14 (pp.84 / 130) Chapter 4 says data is masked before any external call; the conclusion recommends masking the files
  sent to the external model: make both true (fact (c)).
- R15 (pp.76 / 130-131) independence groups and rate limits rely on the IP address, which the conclusion says the
  client can spoof: do not present the anti-sybil defense as robust; state the weakness.
- R16 (pp.8, 16 / 16, 72) report a buyer = 7 days of verification OR an order; check a buyer = 7 days only: harmonize
  or justify. Code cannot change; justify only with a reason documented in the docs or backlog (for example story
  2.10 "so that no new store takes revenge"); otherwise state both rules precisely.
- R17 (pp.21-24 / 36, 51, 70, 101) story actors differ between tables: 1.9 (administrator / moderator or
  administrator), 2.13 (moderator / buyer), 3.14 (product owner / moderator), 5.12 (developer / buyer and store
  owner): one actor per story, the same in Chapter 2 and in the sprint tables.
- R18 (pp.13 / 24) the Definition of Done appears twice with different contents: keep one (in Chapter 1, label
  `sec:c1-dod`, merging both contents); Chapter 2 refers to it.
- R19 (p.31) Table 2.5 announces measures "at 50x the data" but the text cites a demo-size figure; the small gain of
  the community feed (390 -> 365 ms) is not commented: make the scale consistent and comment the gain (facts only).
- R20 (p.57) the box "La cible signalée apparaît dans les preuves" is pre-ticked by the automation (automation bias):
  justify (facts (f): when it is pre-ticked, what the moderator must still do, that it is logged) or remove; the code
  is not changed, so justify.
- R21 (R p.3) Scrum roles: Product Owner = the company supervisor (AI4U, placeholder name); Scrum Master = the
  academic supervisor (placeholder name); Developers = the student. The student is not Product Owner.
- R22 (R p.3) sprints of 4, 4, 3, 3, 4, 4 weeks versus Scrum's fixed length; sprints 3 and 4, the heaviest, are the
  shortest: acknowledge the deviation and justify only with a documented reason; rework the Gantt (D-2.3).
- R23 (R p.3) no story points, velocity, burndown, Sprint Review report; sprint backlogs not split into tasks: state
  that story points, velocity and burndown were not recorded; add a short Sprint Review report for each sprint (the
  increment shown, the stories done, the decisions recorded in `docs/decisions.md` for that sprint's features; no
  invented feedback); split each sprint backlog into tasks (true to the code).
- R24 (R p.3) Table 1.3: "Waterfall" -> "traditional / predictive approach", and cite the V-model (a real reference).
- R25 (R p.3) malformed stories: "As a buyer and as a store, we want..." (5.8, 5.12) and "As a developer..." (5.12,
  Table 2.2): rewrite with one user actor each.
- R26 (R p.4) use cases: "Authenticate" as include, "Analyze the evidence" as a use case, the worker as an actor
  (p.90, Table 4.8), Figure 2.2 unreadable: fix (with the D items).
- R27 (R p.4) "Object class diagram" (6 times) -> "Class diagram".
- R28 (R p.4) Figures 2.4 and 2.5 are physical schemas: redo them as conceptual class diagrams (D-2.4, D-2.5).
- R29 (R p.4) replace the twelve logo figures (2.8 to 2.19) by one table tool / version / role / justification; name
  the tool used for the mockups (the report says "drawings" without saying how they were made).
- R30 (R p.4) context figures: share of cash on delivery, number of social media users in Tunisia, volume of informal
  commerce, each with a reliable source; if no reliable figure exists for one, say so.
- R31 (R p.4) no survey or interview with buyers or sellers; the needs come only from the validated proposal: state it
  (it cannot be fabricated).
- R32 (R p.4) existing solutions: add number-reputation apps (Truecaller type) and the internal blacklists of delivery
  companies.
- R33 (R p.4) Table 1.2: add criteria where the existing solutions are better: user base, network effect, adoption
  cost.
- R34 (R p.4) academic state of the art: reputation systems (Jøsang, EigenTrust...) and resistance to sybil attacks.
- R35 (R p.4) "90 references, almost all web documentation, all accessed on 17 October 2026": answered by R34; no other
  change.
- R36 (R p.4) legal framework as a constraint stated in Chapters 1 and 2: declaration or authorization with the INPDP
  (Organic Law 2004-63); transfer of data to foreign providers (Gemini, Groq, OpenRouter); consent for IP hashing and
  device fingerprints; defamation risk of publishing unreviewed disputes, notably under Decree-law 2022-54.
- R37 (R pp.4-5) business: a business model, an estimate of operating costs (hosting, SMS, moderation), KPIs, an
  adoption strategy. Estimates must say what they rest on; no invented assumption presented as data.
- R38 (R p.5) validation: synthetic benchmark, fast-track precision 33%, 18 forged claims published publicly: discuss
  it as an ethical risk, not only as "weight 0".
- R39 (R p.5) the "load test" (1,500 users) -> present it as a volume test.
- R40 (R p.5) run the SUS test with at least five users before the defence: an action for the student, not a text
  change.
- R41 (R p.5) list of acronyms (API, OCR, HMAC, OTP, CI, COD, pHash, TF-IDF, CLIP, E.164...).
- R42 (R p.5) FR -> EN glossary of the French interface labels; put those labels in italics systematically (`\ui{}`).
- R43 (R p.5) "(a setting)" (23 times): group the parameters in a table in an appendix; remove the asides from the
  text.
- R44 (R p.5) test counts given three times (pp.18, 127, 130): give them once (Table of non-functional requirements in
  Chapter 2, label `tab:c2-nfr`); the other places refer to it.
- R45 (R p.5) long sentences full of implementation details (file names, error codes, sizes in bytes), mostly in
  Chapters 3 to 5: lighten the text and move these details to an appendix.
- R46 (R p.5) wording: "words" -> translation strings; "drawings" -> mockups; "store born on TrustLinkTN" -> "store
  created on TrustLinkTN"; "a cell ran out of stock" (p.102) -> "a product variant ran out of stock"; "phone
  application" -> mobile application.
- R47 (R p.5) gendered pronouns -> "they" everywhere.
- R48 (R p.5) placement of the Abstract and Résumé, Arabic summary: checked against the school's model (Abstract on
  the last page, no Arabic summary): no change.
- R49 (R p.5) appendices: full backlog of the 71 stories, SUS protocol, detailed benchmark results, table of
  parameters.

## Diagram review (D), one block per figure (review figure number -> file)

- D-1.3 `c1-scrum-process`: a) name the Daily Scrum and say it is replaced by a written note (single developer);
  b) show the roles (Product Owner, Scrum Master, developer) in the events; c) the Sprint Review presents the increment
  to the stakeholders (supervisors); d) state the sprint length (4 or 3 weeks); e) the Review feeds the Product Backlog,
  the Retrospective improves the process and feeds the next Sprint Planning.
- D-2.1 `c2-usecase-trust`: a) remove the <<include>> Authenticate (precondition, in the textual descriptions);
  b) remove "Analyze the evidence" and its link to the AI providers; c) association lines reach the actor icons;
  d) add Sign up; e) remove the redundant link Delivery company representative - Answer a claim; f) the representative
  inheriting from Buyer: keep only if true to the code and justify, otherwise change; g) add "Report a buyer" as a
  specialization of File a claim; h) straighten the generalizations.
- D-2.2 `c2-usecase-commerce`: a) same authentication rule as 2.1 (and fix the text "left out to keep it readable");
  b) split "Run the store", "Manage accounts and identities", "Configure the platform and the AI" into use cases;
  c) add the messaging gateway and the delivery company representative; d) clarify the AI providers - Moderate claims
  link (the AI does not decide); e) no crossing lines around Moderator; the Manage accounts line reaches the icon.
- D-2.3 `c2-gantt`: a) calendar dates: the user's data (placeholder in the text); b) justify or equalize the lengths
  (R22); c) add the study phase, the mockup phase (the text places it after the first backend version), report
  writing and milestones (reviews, submission, defence), only where the report or docs place them in time;
  d) planned and actual side by side only if a baseline exists (otherwise say none was kept); e) labels in a column
  on the left. Note: since `style.iuml` has `hide circle`, the Gantt must not include it (own skinparams).
- D-2.4 `c2-class-trust`: a) business attributes instead of storage ones (email_encrypted, password_hash, value_hmac,
  hmac_key_version, redacted_key, filed_ip_hash) + a note "stored encrypted + HMAC"; b) merged_into_id -> reflexive
  association Cluster 0..1 "merged into" -- * Cluster; c) key operations; d) codes as UML enumerations; e) hashtags :
  String [0..*]; f) one type casing; g) role names instead of arrow labels; h) ClaimEntry - Evidence 0..* + constraint
  "every entry other than a moderator's note has at least one piece of evidence" (if the code says so);
  i) OwnershipPeriod as an association class User - Profile with {only one active period per store}; j) IdentifierEdge
  as an association class (reason, status) + the rule "a suggested edge never merges clusters" (if true); k) Identifier
  end 1..* towards Cluster and the link history (active, closed links); l) Cluster - TrustScore as a composition
  {one row per Side}; m) Claim - ClaimOutcome association; n) add ClaimType (required evidence, response window);
  o) the respondent: derived /respondent or a note; p) add the delivery company; q) rules visible: {readOnly} on
  ClaimEntry, Evidence and claimant/target/direction, note "score visible to staff only", 2-day grace on phone_since;
  r) consistency with 3.5 and 4.4 (User-Identifier 0..1, the owner link, Identifier-Cluster through IdentifierLink,
  StoreDetails attributes); s) layout: no overlapping multiplicities, no detour, hide circle, caption says lookup
  tables are left out.
- D-2.5 `c2-class-commerce`: a) enumerations, typed hashtags, operations, role names; b) the buyer modelled one way
  (Order - Identifier versus Conversation - User; the Order - User association for Marché orders); c) OrderLine -
  Product 0..1 and towards ProductVariant (apply only what the code allows: check `models/commerce.py`);
  d) Conversation - Order 0..1 at both ends; e) Conversation linked to the store too; f) a note on Order - OrderLine
  0..* (order-book orders have no lines); g) add ProductVariant, Message, Comment, Reaction, delivery fees per
  governorate, reviews, delivery company; h) Ticket target and assigned moderator; i) consistent with 5.4 and 5.14
  (buyer, OrderLine, Conversation-Order, Post-Community).
- D-2.6 `c2-deployment`: a) UML notation: nodes, <<executionEnvironment>> (Python, Node.js), artifacts; b) protocols on
  links (<<HTTPS>>, <<TCP 5432>>, <<RESP>>, <<S3>>); c) Chromium inside the worker; d) say whether the website calls
  the API from the browser or the server; the worker also writes business data; the API "in two processes";
  e) add a production variant (Docker full profile; defined, never built: say so); f) split the three external
  systems (AI, messaging, social platforms) inside the diagram; g) no crossing dashed lines.
- D-3.1 `c3-usecase-sprint1`: a) plain lines; b) extension points and conditions on the <<extend>> (when the e-mail is
  confirmed, the SMS step of sign-in for staff only); c) a note explaining that "Confirm the number by an SMS code" is
  included by Sign up and extends Sign in; d) add the administrator; e) add reset the password (1.2), link identifiers
  (1.4), recycled number (1.10); f) Verify store ownership on the same actor as 2.1; one name (Sign in) for
  authentication; g) layout: no crossing; title without double dash.
- D-3.2 `c3-seq-signup`: a) the SMS gateway -> visitor message; b) alternatives 2a (non-Tunisian number, too many
  requests) and 6a (expired token, nickname taken, e-mail used, weak password); c) one rule for return messages in all
  sequence diagrams; d) SMS gateway as an actor or <<external>>.
- DEFERRED (the user's decision of 27 October: the staff sign-in will change to e-mail + password with an optional
  e-mail code, in a dedicated staff console; these items are done after that code change): all of D-3.3, and in
  D-3.1 the staff part of b) and d). Do not touch the staff sign-in text, table or diagram now.
- D-3.3 `c3-seq-staff-signin`: a) step 3: read the account from the database, then a self-call "verify argon2id";
  b) alternative wrong password: failure counter, lock after 5 attempts in 15 minutes; c) the wrong-code alternative
  shows the remaining attempts and the lock; d) justify the 401 returned for a correct password (text); e) say that
  the administrator follows the same flow.
- D-3.4 `c3-seq-ownership`: a) Redis (dispatcher -> Redis queue -> worker); b) the snapshot goes to object storage
  (lifeline), not PostgreSQL; c) message "Votre boutique est vérifiée" inside the success branch; d) the owner
  notification, the phone link in the identity graph, the 48-hour expiry (3a), the 10-check limit, the TikTok case
  (page source); e) stereotypes for Worker (Playwright) and the store's page; f) ref in black; g) provide the
  referenced diagram "Send a page screenshot for review" (new figure).
- D-3.5 `c3-class-identity`: a) title "Class diagram"; b) <<enumeration>> classes; c) the "same HMAC" dependency ->
  a note; d) User end 0..1 towards Identifier; e) {only one active period per store}; f) note on the 2-day grace of
  phone_since; g) consistency with 2.4 and 4.4 (owner link, IdentifierLink, StoreDetails, url type, type casing).
- D-3.10 `c3-usecase-sprint2`: a) "Reported Party": replace with the real actors or declare it by generalization and
  justify; b) a note with the condition of Report a buyer (verified for 7 days or an order); c) add story 2.4 (report
  a delivery company or courier) and the delivery company representative; d) masking by the reporter during filing
  (step 4 of Table 3.5); e) the gateway also linked to replies, outcomes and appeals notifications; f) the
  generalization arrow off the "(verified store)" label.
- D-3.11 `c3-seq-file-claim`: a) the worker's asynchronous steps out of the user's loop with a `par` fragment;
  b) exceptions 3a, 7a, 7b, 7c, 7d of Table 3.5 in an `alt`; c) suggested masking zones, public preview, the box
  "J'ai compris qui verra quoi" (steps 4 to 6); d) Redis.
- D-3.12 `c3-seq-review-claim`: a) split step 10: opening the originals (audited access with a reason, API and storage
  calls), ticking the target box, clicking "Approuver"; b) the automatic pre-ticking of the box; c) say in the text
  that the other decisions (request evidence, dismiss) are not shown; d) the condition "public dispute against a store
  or a company" for the case number; e) the WhatsApp -> SMS fallback; f) Redis.
- D-3.13 `c3-class-claims`: a) Appeal targets: 0..1 to Claim or a generalization of appeal targets; b) appellant and
  deciding moderator as two associations with role names and a constraint (different people); c) order_id -> an
  association with Order; d) ClaimResolution - ClaimOutcome; e) reporter credibility and sanctions (strikes);
  f) title "Class diagram"; g) the "contests" arrow rendered as one association.
- D-3.14 `c3-state-claim`: a) a final pseudo-state (Closed by moderation, Resolved by agreement, Removed by moderation);
  b) labels "event [guard] / action"; c) appeals as transitions, not a note; d) approval and automatic publication as
  two transitions; e) Evidence requested: show or state what happens if the evidence never arrives (true to the code);
  f) an outcome from Unanswered only if the code allows it (otherwise state it); g) "pulled back" aligned with the text
  ("Retirer" makes the claim private again; fact in CONVENTIONS section 4); h) no crossing transitions.
- D-4.1 `c4-usecase-sprint3`: a) no include of Sign in, no sprint number in names; b) add stories 3.6, 3.9, 3.12, 3.14;
  c) a note with the 7-day condition of Check a buyer before shipping; d) add the administrator (threshold and tier
  settings); e) one name for authentication.
- D-4.2 `c4-seq-store-check`: a) exceptions E2 (hourly limit, waiting time) and E3 (unknown store or private claims
  only: same answer as no reports); b) step 9 shows the "public only" rule; c) rename the lifeline
  "LookupService /lookup/store" (no URL).
- D-4.3 `c4-seq-buyer-check`: a) the authorization check before reading the claims; b) the watermark code; c) exceptions:
  daily limit, E2 self-check; d) the second trigger (recording an order in the order book); e) the "permissions"
  lifeline named after a class; no empty self-call in the [no] branch.
- D-4.4 `c4-class-sprint3`: a) remove phone_identifier_id (duplicated by the association); b) derived /targetCluster;
  c) one type casing; d) title "Class diagram"; e) an IndependenceGroup class instead of breakdown : JSON; f) the
  IdentifierLink also in 2.4 and 3.5; g) no crossing of claimant and target lines.
- D-4.5 `c4-state-public`: a) "Retirer" goes back to Private; b) vocabulary consistent with Table 4.4 (R11; follow the
  code: these are the dispute states, Table 4.4 lists store tiers; say so); c) a final pseudo-state; d) state
  compartments' descriptions moved to a note; e) guards in [ ] and exclusive (required checks passed and not
  fast-track); f) an appeal transition and the link to the outcomes of 3.14.
- D-4.11 `c4-usecase-sprint4`: a) remove "Run the evidence checks" and "Fast-track to Revue finale" (internal; kept in
  4.12); b) Buyer instead of Reporter; c) no sprint number in "File a claim"; d) add story 4.5 (propose a claim type);
  e) add the administrator's monitoring of AI providers and budgets (4.1); f) no long crossing lines to the AI provider.
- D-4.12 `c4-seq-fasttrack`: a) the dispatcher and Redis start the job (PostgreSQL sends nothing); b) two lifelines
  CheckService and AiRouter; c) exclusive guards ("[required passed and fast-track not met]"); d) the complete
  fast-track guard (agreement of the external model when it read every screenshot, no moderator action in the last 30
  minutes, the setting on); e) the wait for images (10 minutes at most), the notification of both parties, the audit
  row "written by the AI"; f) provide the referenced diagram "Final review by a moderator" (new figure).
- D-4.13 `c4-seq-assistant`: a) a nested alt ([nobody answered] inside [not confident]); b) "no label word" as a
  condition, and the replacement by rules when the AI produces a label word; c) the lifeline not named after a file;
  d) Visitor or Buyer instead of User; e) opt [key set] for the external provider; f) the user's own state read from
  the database; g) the cache for help answers and its exclusion for personal answers.
- D-4.14 `c4-class-sprint4`: a) associations instead of dependencies with multiplicities; b) the polymorphic targets
  handled; c) the derived Claim - Evidence marked "/" with the Claim end 0..1 (proof-locker evidence has no claim);
  d) type casing; title "Class diagram"; e) DerjaTerm "confirmed by"; f) AiCache justified (or linked); g) a
  CheckResult class instead of ai_checks : JSON.
- D-5.1 `c5-s5-usecase`: a) plain lines; b) split "Publish products, delivery and returns"; c) add 5.6 (the buyer
  confirms an order-book order through a WhatsApp link), 5.11 (saved items and price alerts), 5.8 (reviews with proof
  of purchase); d) secondary actors: the carrier and the messaging gateway.
- D-5.2 `c5-s5-seq-order`: a) an alt: store confirmation versus automatic cancellation after 24 hours; b) the worker
  runs order_flow in its own process (not the "Order API" lifeline); API and service separated; c) exceptions of Table
  5.2: out_of_stock, consent_required, the 5-open-order limit of stores created on TrustLinkTN, a governorate not
  served; d) automatic confirmation "if the product is in stock" and the store notification on creation.
- D-5.3 `c5-s5-seq-message`: a) the 404 for a stranger as an alt; b) the buyer notification after sending; c) the
  guard_message lifeline named after an object.
- D-5.4 `c5-s5-class-commerce`: a) OrderLine * -- 0..1 ProductVariant; b) Conversation linked to the buyer and the
  store; c) OrderContactView records who viewed; d) phone_identifier_id -> association; e) status as an enumeration;
  f) {addOnly} instead of "append-only"; g) a proper class name instead of "Profile (store)"; h) title "Class
  diagram"; i) delivery fees per governorate, reviews, receipts; j) consistent with 2.5.
- D-5.5 `c5-s5-state-order`: a) final state(s); b) "buyer cancels / no answer in 24 h" as two transitions;
  c) [reason code] and [tracking number] as event parameters; d) Title Case states; e) the buyer contesting a
  "refused" status (Table 5.3); f) the "Terminées" column of the board (Figure 5.9): model it only if it is a state in
  the code, otherwise say what it is; g) the rules in the Delivered compartment -> sub-states or a note.
- D-5.11 `c5-s6-usecase`: a) remove the "AI module" actor and the use cases it triggers (flagging is processing);
  b) remove "Check the text" (internal); c) the Chapter 2 actors instead of Member; d) add the store: store post with
  a price, packing video.
- D-5.12 `c5-s6-seq-post`: a) the live check in a loop; b) the dispatcher and Redis (PostgreSQL sends nothing);
  c) step 3 calls the "Text rules" lifeline; d) posting limits (429) and the photo check for phone numbers.
- D-5.13 `c5-s6-seq-recorder`: a) alternatives recording_expired (15 minutes) and "file already sent by another account"
  (no level 2); b) a step 1 label that also covers a purchase made outside the platform; c) say that on the phone the
  native camera app films.
- D-5.14 `c5-s6-class-community`: a) Comment - User author; b) Reaction and ContentReport targets as associations;
  c) ProofPurchase - Order; d) community moderators ("animateurs") and the device that decides whether a reaction
  counts; e) enumerations; title "Class diagram"; f) Community - Post consistent with 2.5; the Post - store link of 2.5.

## Common corrections (D p.19) and the French review's extras (F)

- DC1 One convention, stated in Chapter 2: plain actor - use case lines, types String / Integer / Boolean / DateTime,
  UML enumerations, Title Case state names, <<external>> for third-party systems, ref fragments in black.
- DC2 One stable list of actors (Chapter 2); remove Reported Party, Reporter, Member, User, AI module, or declare
  roles by generalization.
- DC3 Authentication as a precondition everywhere: no <<include>>, no sprint numbers in names.
- DC4 Conceptual class diagrams; the physical schema can go in an appendix (the two original global class diagrams of
  commit 15131e0, with only the multiplicities the review shows to be wrong corrected).
- DC5 One version of each association in every figure: User - Identifier, ClaimEntry - Evidence, Identifier - Cluster,
  the order's buyer, OrderLine, Conversation, Post - Community.
- DC6 Sequences: outbox -> dispatcher -> Redis -> worker; exclusive alt guards; the exceptions of the textual
  descriptions; every referenced diagram provided.
- DC7 State machines: final states, event [guard] / action syntax, "Retirer" aligned with the text.
- DC8 Rename the six "Object class diagram" figures "Class diagram".
- F1 (T13) one form of diagram frame title; French and English interface labels not mixed in one diagram.
- F2 (T4, T11) the "ref Authenticate" fragments of the Chapter 5 sequences: remove them (precondition).
- F3 (T1) the <<secondary>> stereotype used in some figures only: one convention.

## Host facts (for R1, verified 27 October 2026 from esb.tn and the unit's public LinkedIn page)

- Name: AI4U research unit (ESB page heading: research team "Intelligence Artificielle"); host institution: ESPRIT
  School of Business (ESB), ESPRIT group (ESPRIT since 2003).
- Research axes (ESB page): AI for personalized learning (adaptive learning environments); pedagogical innovation and
  the metaverse (immersive virtual environments); digitalization and university systems (ICT in higher education).
- Head of the unit (ESB team chart): Aymen Ben Brik. Address: Campus ESB, Lot No 46, Z.I. Chotrana II, 2088 Ariana,
  Tunisia. LinkedIn: type educational, 11-50 people. Web: https://www.esb.tn/rdi/equipes-de-recherche/ai4u-fr/ and
  https://www.linkedin.com/company/ai4u-research-unit/. Year of creation: unknown (placeholder). The supervisor at
  AI4U: unknown (placeholder).

## Not report changes (for the user)

R40 run the SUS test with at least five users; R2 confirm the academic year; R21 confirm the Scrum Master choice;
R1 names, dates, logo.
