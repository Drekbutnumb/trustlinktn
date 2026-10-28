R10 | applied: chapter 3 never says the AI decides; the state paragraph names the public states of an automatically published claim (Non vérifié, Revue finale) as weight 0 states, and the review paragraph says the check is automatic
R11 | applied: chapter3.tex "Life of a Claim" paragraph, public states named and distinguished from the claim statuses (Title Case)
R12 | not in chapter 3 (Table 1.2)
R13 | applied: chapter3.tex review paragraph, Review td postcondition and state paragraph: the reported party sees the originals only after a moderator approved the claim (Table 3.7 unchanged, already true)
R14 | not in chapter 3
R15 | not in chapter 3
R16 | applied: chapter3.tex Sprint 2 use case paragraph: report = order or 7 days (reason: story 2.10), check = 7 days only
R17 | applied: story 1.9 -> administrator, 2.13 -> moderator (same as Chapter 2), 2.4 -> buyer (one actor)
R20 | applied: chapter3.tex review td step 5 and the review paragraph (pre-ticked only when target_in_evidence passed; moderator can untick or tick; button disabled until ticked; logged; tick is the decision)
R23 | applied: tab:c3-tasks1, tab:c3-tasks2 (tasks per story), subsections sec:c3-review1 and sec:c3-review2 (increment, stories done, decisions of docs/decisions.md with dates); no feedback invented
R25 | applied: no malformed story in chapter 3 (5.8, 5.12 and Table 2.2 are elsewhere); 2.4 rewritten with one actor
R27 | applied: two runin headings and two captions "Class diagram"
R42 | applied: all French labels of chapter 3 are in \ui{}; glossary list given to the lead (see final answer)
R43 | applied: all "(a setting)" asides removed from chapter 3 (list in the final answer)
R45 | applied: error codes, file names, tokens, key details moved to chapters/appx-impl-c3.tex (sec:appx-impl-c3)
R46 | applied: phone application -> mobile application (6), store born on -> created on (3), "born here" -> "created here" (3)
R47 | applied: her -> their (2.8 story, identifier paragraph)
D-3.1 | applied (staff parts b/d deferred): c3-usecase-sprint1.puml, plain lines, extension points and conditions, note, reset password, link identifiers, recycled number, Verify store ownership on Buyer, title without double dash, no crossing; sidewaysfigure
D-3.2 | applied: c3-seq-signup.puml, gateway -> visitor SMS, alt 2a and 6a, one return rule (stated in the text), SmsGateway <<external>>
D-3.3 | deferred (not touched)
D-3.4 | applied: c3-seq-ownership.puml (Dispatcher, Redis, ObjectStorage, message in success branch, 48 h, 10 checks, TikTok page source, identity link, stereotypes) and new c3-seq-ownership-screenshot.puml with Figure fig:c3-seq-screenshot; owner notification shown only where true (moderator decision), automatic path sends none (outbox row store.verified has no handler): text step 6 corrected
D-3.5 | applied: c3-class-identity.puml, 3 enumerations, notes, User 0..1 holder end, {one active period per store}, phoneSince note, Store (one class), IdentifierLink and IdentifierEdge association classes
D-3.10 | applied: c3-usecase-sprint2.puml, no Reported Party, note with the condition, report of a delivery company, representative, masking by the reporter, gateway linked to replies/outcomes/appeals, no label with the generalization
D-3.11 | applied: c3-seq-file-claim.puml (worker out of the loop after "... asynchronous ...", exceptions in alt, masking and preview and consent, Redis)
D-3.12 | applied: c3-seq-review-claim.puml (originals opening split, pre-tick, WhatsApp -> SMS, case-number condition, Redis); text says other decisions are not shown
D-3.13 | applied: c3-class-claims.puml (Appeal with appellant and decidedBy + constraint, claim target xor note, Order association, ClaimResolution - ClaimOutcome, ReporterCredibility, UserSanction)
D-3.14 | applied: c3-state-claim.puml (finals, event [guard] / action, appeals as transitions, two transitions Submitted -> Awaiting Response, Retirer in text, no time limit for Evidence Requested stated in text, outcome from Unanswered stated in text)
DC2 | applied in chapter 3 figures (Reported Party removed)
DC3 | applied (no include of authentication in chapter 3 diagrams)
DC5 | applied: one version of User-Identifier, ClaimEntry-Evidence, Identifier-Cluster (through IdentifierLink)
DC6 | applied: outbox -> dispatcher -> Redis -> worker in the three sequences with a worker; exclusive guards; exceptions as alt
DC7 | applied: final states, event [guard] / action, Retirer in text
DC8 | applied: see R27
F1 | applied: no frame title inside the pictures other than the sd frame; English only inside diagrams (French labels only in quotes)
F3 | applied: <<external>> used, <<secondary>> removed
