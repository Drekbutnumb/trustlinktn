# The report: outline and sources

Title (the validated proposal's topic, word for word after the lead): **"Design and Development of TrustLinkTN – A
Cross-Platform Trust Verification System for Informal E-Commerce"**. Author: **Ghazi Slema**. Same school, programme and
degree as the reference (Private Higher School of Management of Tunis – Esprit School of Business; Bachelor's degree,
Business Information Systems Program). English throughout. The host company, its logo, the internship dates, the
defence date and the two supervisors are placeholders (`\placeholder{…}`), filled in later; so are the names in the
Dedication and the Acknowledgements. Style: `STYLE.md`. Length: about 100–120 pages.

Facts come only from the project itself: `docs/proposal.md` (validated, its wording is quoted where it is the topic),
`docs/project-context.md`, `docs/HANDOFF.md`, `docs/decisions.md`, `docs/build-plan.md`, `docs/demo-script.md`,
`README.md`, `mobile/README.md`, the code (`backend/app/models`, `backend/app/services`, `backend/app/api/v1`,
`frontend/src/features`, `mobile/src/features`) and the demo data (`backend/app/demo`). Nothing is invented: no
numbers, users, results or tests that the project does not have. Test figures come from the real suites (backend
3420, website 2411 unit + 422 end-to-end, phone app 911 unit + 28 flows, as of 2026-10-16).

The six sprints follow the real build order (HANDOFF and build plan), grouped two by two like the reference.

## Front matter
Cover · Signature page · Dedication · Acknowledgements · Contents · List of Figures · List of Tables.

## General Introduction (≈2 pages)
Tunisian informal e-commerce on Facebook, Instagram, TikTok and Tayara, cash on delivery, the trust gap on both sides
(buyers and sellers), accusations without evidence in groups, the aim of TrustLinkTN, and the plan of the report.

## Chapter 1 – General Framework of the Project (≈10 pages)
- Introduction
- 1.1 Host Organization: \placeholder{Company} – 1.1.1 presentation, 1.1.2 activities, 1.1.3 the team that hosted
  the internship (placeholders and a logo placeholder figure).
- 1.2 Project Context – informal social commerce, cash on delivery, both sides' risks, why evidence and a right of
  reply matter.
- 1.3 Study of the Existing System – 1.3.1 Analysis of existing practices and solutions (Facebook "warning" groups
  and pages, platform reporting on Tayara / Facebook, international review sites such as Trustpilot and ScamAdviser,
  delivery companies' own lists); 1.3.2 Critique (unverified accusations naming people, no evidence, no right of
  reply, no cross-platform identity, personal data exposed, nothing for sellers about buyers). Table: comparison of
  the existing solutions against the criteria TrustLinkTN meets.
- 1.4 Problem Statement
- 1.5 Proposed Solution – TrustLinkTN's principles (evidence mandatory, facts not labels, disputes as controlled
  threads, public versus private, AI assists never decides, two-sided), the main modules.
- 1.6 Work Methodology – 1.6.1 approaches, 1.6.2 comparison table (Agile vs Waterfall), 1.6.3 agile methods
  (Scrum, Kanban, XP), 1.6.4 chosen method: Scrum (figure of the Scrum process drawn as a diagram, roles in this
  project: product owner = the student with the academic supervisor, Scrum master, development team).
- Conclusion

## Chapter 2 – Requirements Analysis and Global Design (≈18 pages)
- Introduction
- 2.1 Requirements Specification – 2.1.1 actors (Visitor, Buyer, Store Owner (verified store), Moderator,
  Administrator, Delivery Company Representative; secondary: AI providers, WhatsApp / SMS gateway, social platforms
  read by the ownership check); 2.1.2 functional requirements (em-dash list, one per global use case); 2.1.3
  non-functional requirements (table: security and privacy, fairness and neutrality, reliability, performance,
  maintainability and evolvability, internationalisation, accessibility, portability).
- 2.2 Global Use Case Diagram (PlantUML) + its reading.
- 2.3 Project Management with Scrum – 2.3.1 product backlog (long table grouped by area: ID, Functionality, User
  Story, Prio. with MoSCoW; areas = the six sprints); 2.3.2 sprint structure and planning (table: sprint, goal,
  weeks, main deliverables; a Gantt-like figure made with PlantUML's gantt).
- 2.4 Global Class Diagram (PlantUML, the real entities of `backend/app/models`, grouped: identity, ownership,
  claims, commerce, catalogue, messaging, community) + its reading.
- 2.5 Global Technical Architecture – 2.5.1 architecture study (monolithic, microservices, modular monolith,
  comparison table; the choice: an API-first modular monolith with a background worker); the chosen architecture
  (component / deployment diagram in PlantUML: web client Next.js, phone client Expo, FastAPI API `/api/v1`, arq
  worker with the outbox, PostgreSQL + pgvector, Redis, SeaweedFS (S3), AI providers, WhatsApp Cloud API / SMS
  gateway, social platforms); its tiers as an em-dash list; 2.5.2 technical environment and tools (each with its
  logo figure and a reference: Python, FastAPI, SQLAlchemy and Alembic, PostgreSQL and pgvector, Redis and arq,
  SeaweedFS, Docker and WSL 2, Next.js / React / TypeScript, Tailwind CSS, Expo / React Native, Playwright,
  pytest / Vitest / Jest, RapidOCR and OpenCV, the AI providers (Gemini, Groq, OpenRouter), Git and GitHub,
  PlantUML, Overleaf).
- Conclusion

## Chapter 3 – Identity, Verification and Evidence-Based Claims Implementation (Sprints 1–2, ≈25 pages)
- Introduction
- 3.1 Sprint 1 – Accounts, Identity and Store Verification
  - 3.1.1 Sprint Backlog (table)
  - 3.1.2 Sprint Design: detailed use case diagram; textual descriptions (Sign Up with an SMS Code; Verify Store
    Ownership); sequence diagrams (Sign up; Verify ownership by a code on the store's page with browser automation);
    object class diagrams (accounts and identity: User, Session, OtpChallenge, Identifier, Profile, Cluster,
    IdentifierLink; ownership: OwnershipChallenge, OwnershipPeriod, StoreDetails).
  - 3.1.3 Sprint Realization: screenshots (sign-up, sign-in, store verification window, "Mise en route", the
    moderator's ownership review) + the phone number protection (E.164, HMAC + encryption) explained.
- 3.2 Sprint 2 – Claims, Evidence and Moderation
  - 3.2.1 Sprint Backlog
  - 3.2.2 Sprint Design: detailed use case diagram; textual descriptions (File a Claim; Review a Claim;
    Answer a Claim); sequence diagrams (file a claim with presigned uploads and the evidence pipeline; moderator
    approval with target confirmation and notification); object class diagram (Claim, ClaimEntry, Evidence,
    ClaimResolution, Redaction, ClaimOutcome, ClaimType) and an activity / state diagram of a claim's states.
  - 3.2.3 Sprint Realization: screenshots (claim window, evidence masking, moderation queue and case view, dispute
    thread with turns, appeal).
- Conclusion

## Chapter 4 – Public Trust Reports and AI-Assisted Moderation Implementation (Sprints 3–4, ≈25 pages)
- Introduction
- 4.1 Sprint 3 – Public Disputes, Verification and Trust Levels
  - backlog; design: use case diagram; textual descriptions (Check a Store or a Number; Check a Buyer before
    Shipping); sequence diagrams (lookup with identity resolution; buyer report watermarked and logged); object class
    diagram (TrustScore, ReporterCredibility, Identifier graph, TrustCard, Carrier); state diagram of the public states
    (Non vérifié → Revue finale → Vérifié par un modérateur).
  - realization: public dispute page with masked copies, home feed, Vérifier report, buyer report, trust card,
    delivery company report.
- 4.2 Sprint 4 – AI Assistance and Moderation Support
  - backlog; design: use case diagram; textual descriptions (Fast-Track a Claim; Teach the Internal Model);
    sequence diagrams (evidence extraction pipeline: OCR, Derja normalisation, deterministic checks, the teacher /
    student router, fast-track to final review; the assistant); class diagram (AI models, predictions, glossary).
  - realization: AI checks in the moderator's case view, the AI dashboard (models, versions, router), the
    assistant, the watcher.
- Conclusion

## Chapter 5 – Commerce, Communities and Mobile Implementation (Sprints 5–6, ≈25 pages)
- Introduction
- 5.1 Sprint 5 – Marché, Orders and Messages
  - backlog; design: use case diagram; textual descriptions (Place an Order; Manage an Order as a Store);
    sequence diagrams (order with cash on delivery and the store's confirmation; a conversation with the pay-first
    warning); class diagram (Product, ProductVariant, Order, OrderLine, OrderEvent, StoreRating, Conversation,
    ConversationMessage, Ticket); order state diagram.
  - realization: Marché, product window, ordering page, Mes commandes, Ma boutique (Aujourd'hui, Commandes board),
    Messages, ticket window.
- 5.2 Sprint 6 – Communities, Phone Application and Onboarding
  - backlog; design: use case diagram; textual descriptions (Publish in a Community; Keep a Proof of Purchase);
    sequence diagrams (a post with the number / label filter; the in-app recorder with server time and fingerprint);
    class diagram (Community, Post, Comment, Media, Reaction, ContentReport, ProofPurchase, ProofFile,
    CaptureSession, UserGuide).
  - realization: communities, Mes preuves, the guide "Premiers pas", the phone application (several screens side by
    side), Arabic right to left.
- Conclusion

## General Conclusion (≈2 pages)
What was built against the proposal's objectives and expected outcomes, the tests and their numbers, what was
learned, limits (no deployment, AI keys, carrier tracking dropped), perspectives.

## References
Numbered, in the order cited: official documentation of every tool, Scrum guide, the Agile Manifesto, the
methodology and architecture sources, the Tunisian context sources (INS / official statistics only if cited from a
real page), privacy (Tunisian law 2004-63 on personal data).

## Abstract / Résumé
One paragraph each, keywords / mots-clés.

## Figures to make
- UML (PlantUML, `uml/*.puml` → PNG 300 dpi): global use case; global class; architecture (component / deployment);
  Scrum process; sprint gantt; per sprint: detailed use case, 2 sequence diagrams, 1–2 class diagrams, state /
  activity diagrams where listed.
- Screenshots (`figures/screens/*.png`): taken from the running demo (e2e copy, freshly seeded, the guide closed),
  website at 1440 × 900 in the light theme, phone app at 375 × 812; cropped to the part discussed.
- Logos (`figures/logos/*`): the tools of 2.5.2 (official / Wikimedia files) and the two cover logos (school: to
  provide; company: placeholder).
