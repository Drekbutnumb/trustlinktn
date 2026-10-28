# Demo script (jury)

## Before the demo (10 min)
1. **Edit `.env` first** (backend and worker read it once at start: after any change, restart both):
   - `ACCESS_TOKEN_TTL_MINUTES=120`: a sign-in lasts the whole demo.
   - `PUBLIC_BASE_URL=http://<laptop LAN IP>:3000` so a **phone** can open the QR codes (receipt, trust
     card) and the WhatsApp order link. `127.0.0.1` on a phone is the phone itself.
     LAN IP: `ipconfig` → Wi-Fi adapter → "IPv4 Address" (e.g. `192.168.1.23`). Phone and laptop on the
     same Wi-Fi (or the laptop's hotspot). `demo-start.cmd` builds and starts the production website
     (`scripts/website-start.cmd`: `pnpm build`, then `pnpm start`, which listens on every interface); allow Node/Python
     on *private networks* when Windows Firewall asks. Links and QR codes are built on request, so no reseed
     is needed after changing it (just restart).
   - WhatsApp live (optional): `WHATSAPP_TOKEN` + `WHATSAPP_PHONE_NUMBER_ID` (regenerate the token that
     morning), your phone registered as a test recipient (README, "WhatsApp notifications").
   - External AI (optional): `GEMINI_API_KEY` (and/or `GROQ_API_KEY`, `OPENROUTER_API_KEY`). With a key,
     Gemini also reads the evidence screenshots (Arabic script too). **Without a key everything still
     works:** internal models + rules, and fast-track = deterministic evidence checks + moderator final
     review. Rehearse once with the key: answers are cached, so the same questions replay on stage.
   - `COMMUNITY_ENABLED=true` and `AI_ENABLED=true` (default) for steps 12-17.
   - Scan limits: with `DEMO_TOOLS=true` the per-IP hourly limits (store scans, card checks, OTP
     requests, signed-out assistant) default to 500-1000 instead of 20-60, because the web app's proxy,
     the e2e runs, the rehearsal and the jury demo all reach the backend from the laptop's own IP (a
     rehearsal alone used up 60 scans). Production keeps the real defaults; an admin can still set any
     value (`PUT /api/v1/admin/settings/{key}`). A 429 now says how long to wait (`retry_after_seconds`
     + `Retry-After`) and the console counts it down.
2. Seed and start:
```bash
cd backend
uv run python -m app.demo.seed --yes-wipe
#   more staff (repeatable, created with the demo password): --moderator-email mod@exemple.tn, --admin-email you@exemple.tn
uv run fastapi dev app/main.py --host 0.0.0.0   # terminal 1 (services start by themselves)
uv run arq app.workers.main.WorkerSettings       # terminal 2 (background jobs)
```
3. The seed ends with a **cheat sheet** (claim / evidence / order ids, receipt number, trust-card URL).
   Copy it into a note: the steps below say "cheat sheet" where you need one of them.
   **Seed on demo day itself** (then `demo-snapshot.cmd`): the seed's dates are relative to the moment it
   runs (deadlines, the watcher's "last 24 h", orders that finish by themselves after 7 days). A snapshot
   from an earlier day brings its old dates back; `demo-restore.cmd` warns when the snapshot is 12 hours old
   or more. Restore is for between rehearsals of the same day.

### Demo tools (dev only, save time on stage)
- **Switch account without OTP**: `GET /api/v1/dev/personas` (all demo accounts), then
  `POST /api/v1/dev/login-as {"key": "chic_owner"}` → same tokens as a normal sign-in.
  The real OTP path still works for users: `POST /api/v1/auth/otp/request`, code in terminal 1 (`[DEV SMS]`).
  Staff have no phone: they sign in at `/moderation/sign-in` with an e-mail and a password, then an optional
  e-mail code (scene R3 below); `login-as` also signs the three staff personas in.
- **Messages the app sent** (OTP codes, "a claim about you was published"): `GET /api/v1/dev/inbox`
  (`?persona=buyer_problem` for one account). Shows the SMS/WhatsApp text even without a real phone.
- **Skip the 14-day reply window**: `POST /api/v1/dev/claims/{id}/expire-deadline` → the claim is
  "not answered" now; `{"when": "soon"}` → the "your deadline is close" reminder instead.
- **In-app notifications** (the bell) of the signed-in account: `GET /api/v1/me/notifications`.

## Accounts (all demo numbers, from `backend/app/demo/personas.py`)
Staff have **no phone**: they sign in at `/moderation/sign-in` with the e-mail and the password `TrustDemo#2026`
(e-mail code off until the member turns it on in "Mon accès").

| Account | E-mail | Plays |
|---|---|---|
| moderator | sana.team@demo.trustlink.test | moderator |
| moderator2 | hedi.team@demo.trustlink.test | moderator who decides appeals |
| admin | nour.team@demo.trustlink.test | administrator (settings, staff accounts, AI models; more with `--admin-email`) |

| Account | Number | Plays |
|---|---|---|
| chic_owner | 98 100 200 | honest store `@chic.store.demo` (Instagram) |
| mode_owner | 97 300 400 | store `@mode.sfax.demo` (Facebook) |
| newshop_owner | 95 222 333 | store waiting for verification (its screenshot is with a moderator) |
| atelier_owner | 96 410 220 | store `@atelier.lin.demo` (Instagram) that has not placed its code yet |
| jasmin_owner | 93 520 330 | store `jasmin.deco.demo` (Facebook), verified, 2 of its 4 set-up steps done |
| promo_owner | 94 800 900 | verified store `promo.nabeul.demo` (Facebook) that reposts Chic's registered photo |
| darrayhana_owner / boissousse_owner / techmonastir_owner | 99 610 110 / 92 620 120 / 55 630 130 | Marché stores (cosmetics, furniture, phones) |
| safa_owner | 21 640 140 | Safa Créations, a store **born on TrustLinkTN** ("Vérifiée sur TrustLinkTN") with its proved Instagram page |
| buyer_amira … buyer_mehdi | 22/23/24/25/26/27 510 10x | buyers |
| buyer_problem | 29 510 107 | buyer with 2 refused parcels |
| colisexpress_rep | 20 700 900 | ColisExpress's representative |
| (no account) | 53 700 301 / 50 610 201 / 52 610 202 | ColisExpress delivery agent / BestDeals' chat and parcel-label numbers |
| (no account) | 98 100 300 | Chic Store's business number (SMS-confirmed; its page shows it on a click) |

**Adding people later** (e.g. a new moderator): one line in `backend/app/demo/personas.py`, re-run the seed;
it gets an account and shows in `/dev/personas` (a staff persona has an e-mail and no number). Or, without
touching code: `--moderator-email` on the seed, or "Comptes staff" in the console as admin
(`POST /api/v1/admin/staff-accounts`); a user account never becomes staff. A new story = one `scene_...` method in
`backend/app/demo/seed.py`, added to `SCENES`.

## Scenarios (each ~1-2 min)

0. **The guide "Premiers pas"** (web app, any persona's first visit; the seed leaves it new for every account):
   as `buyer_amira`, the welcome window (her name, what the site does, "L'ESSENTIEL · 6 ÉTAPES") → "Commencer":
   each step lights one part of a real page (Vérifier, the public disputes, the three states, the claim window, Mes
   preuves, Confidentialité) and moves between pages by itself; "Quitter" asks "Reprendre plus tard" or "Ne plus
   afficher"; after the essentials, "Pour aller plus loin" offers the other chapters. As `chic_owner` the store's
   track (Aujourd'hui, the board, answering a dispute, the facts record, checking a buyer); as `safa_owner` also
   "Reliez vos pages ailleurs"; as `atelier_owner` (not verified yet) "Vérifiez votre boutique d'abord". The
   phone app has the same guide and resumes at the same step. Replay: account menu › "Guide de démarrage".
   **Turn it off for the rest of the demo:** as admin, Système › Réglages › `guide_auto_start` = false (or "Ne plus
   afficher" per account).

1. **"Is this store safe to buy from?"** (no sign-in) → `POST /lookup/store` with `tiktok.com/@bestdeals.tn.demo`
   - tier **corroborated** (3 independent buyers, not answered), **4/4 photos also on other stores**.
   - Same result with the old handle `@bestdeals.demo`: renaming doesn't erase history.
   - Compare `instagram.com/chic.store.demo`: tier **resolved** (refunded), 6 originals registered, 7 confirmed orders, ratings.
2. **Identity graph**: signed in as a buyer, `POST /lookup/phone` with `52 610 202` (the number on the parcel label) → same corroborated history: the chat number, the parcel number and the TikTok store are one cluster.
3. **"Check it's really them"**: Chic's trust card (cheat sheet "Step 3": web page `/c/<slug>`, API `GET /public/cards/<slug>`) → `POST /public/cards/<slug>/check` with `50 610 201` (BestDeals' chat number) → **no match**; with `98 100 300` (Chic's business number) → **match**; with `98 100 200` (chic_owner's own sign-in number) → **no match**: the card confirms only what the store shows (its pages, its business number), never the owner's private number. The same private number looked up signed in (`POST /lookup/phone`) shows only its own facts, not the store's. The QR (`/public/cards/<slug>/qr.png`) opens the card on a phone (needs `PUBLIC_BASE_URL` = LAN IP); `/public/cards/<slug>/story.png` is the same card as an Instagram story the store can post.
4. **Store checks a buyer before shipping**: as `chic_owner`, `POST /orders` for buyer `29 510 107` → the automatic buyer check shows **2 refused parcels from 2 different stores** (tier "multiple reports": each store has its own proof); the WhatsApp link opens the order message.
5. **File a claim → moderation → WhatsApp**:
   - As a buyer, upload each evidence file: `POST /evidence/uploads` → PUT the file to the returned `upload_url` → `POST /evidence/{id}/complete` (the worker then processes it: face boxes, fingerprint).
   - `POST /claims` with a title, free text (Derja is fine) and the evidence ids.
   - As `moderator`: `GET /moderation/claims` → open it → look at the evidence (`GET /moderation/evidence/{id}`) → approve with `{"target_confirmed": true}` (you checked the reported number/store appears in the evidence; without it: `confirm_target`).
   - On the website (Modération › Réclamations): "Approuver" asks a written reason (ready ones to pick) and the tick "La cible signalée apparaît dans les preuves". A claim about a **number** sends that number the WhatsApp message (or SMS: `GET /dev/inbox`); the Electro claim is about a Facebook page (no number to tell): the store's owner is told in the app instead.
   - No time to upload live? The **Electro claim** (cheat sheet "Step 5") is already waiting in the queue.
   - Moderator tabs (`GET /moderation/claims?stage=...`): `submitted` also has a second Electro claim whose title uses a label word ("Arnaque") → `label_words_found` flags it (facts, not labels); `evidence_requested` has a claim where the moderator asked the buyer for the chat or receipt (`POST /moderation/claims/{id}/request-evidence`); `disputed` has a Mode Sfax claim the store answered, waiting for a moderator outcome (cheat sheet "Step 7: answered claim").
6. **Stolen photos**: as `moderator`, `GET /moderation/evidence/{id}/similar` with the BestDeals listing screenshot (cheat sheet "Step 6") → matches Chic's registered original (AI similarity score); Chic's owner has a "photo used elsewhere" notification (`GET /me/notifications` as `chic_owner`).
7. **Fairness**: Mode Sfax answered with a delivery slip (cheat sheet "Step 7") → moderator outcome "answered with contradicting evidence" → tier **disputed**; the buyer's appeal is waiting for a *different* moderator (`GET /moderation/appeals` as `moderator2`).
   - Evidence privacy: as `chic_owner` (the reported store), open the buyer's D17 receipt from the "Couleur différente" claim (cheat sheet "Step 7: buyer's receipt") with `GET /evidence/{id}/view` → the original; any other buyer gets 404: only the two parties and staff ever see evidence.
   - "Not answered" is not final: as `buyer_problem`, reply with evidence to a refused-parcel claim (cheat sheet "Step 11") → it reopens as **disputed** and the store is notified.
8. **Order → receipt → review**: as `chic_owner`, the order-book order in transit to `buyer_salma` (cheat sheet "Step 8"): its page `/orders/<id>?as=store` → "Livré" → "Reçu PDF" (the receipt number; the public page `/r/<number>` shows it is authentic). As `buyer_salma`: Mes commandes › the order → "Oui, je l'ai reçu" → "Noter la boutique" (stars, "comme annoncé", a text: the same review as a Marché order) → as `chic_owner`, answer it once (Réputation). The API under it: `POST /orders/{id}/status`, `/receipt`, `POST /me/orders/{id}/review`. Public list with the store's replies: `GET /public/stores/ratings?url=instagram.com/chic.store.demo`. Already seeded: buyer_amira's order has a receipt, a rating and the store's reply.
9. **Admin** (your number): `/admin/stats` dashboard, `/admin/settings` (change a threshold live, then `POST /admin/scores/recompute-all` so every store is re-scored now instead of at night), `/admin/audit` (every moderator action logged).
10. **Store ownership**: as `moderator`, `GET /moderation/ownership` → `newshop_owner`'s screenshot shows the code in the bio → approve. Live with TikTok (if you have an account): `POST /stores/ownership` with your TikTok link, put the code in your bio, `POST .../check` → verified automatically by browser automation. Only the bio, the description and the page's name count automatically (only the owner writes there): a code found only elsewhere on the page, such as a visitor's post or comment, never verifies the store; the request goes to Modération › Boutiques with "Code dans le corps de la page, pas dans la bio", and the owner reads "Un modérateur regarde votre page."

11. **Delivery problems** (the Tunisian pain point): `POST /lookup/carrier` `{"carrier": "colisexpress"}` → public reports (COD not paid back, one settled "cash paid back" by ColisExpress's representative) + stats from real orders (delivery rate, average days). Then, as `moderator`, `GET /moderation/claims/{id}` with the refused-parcel claim (cheat sheet "Step 11"): the **linked claim** shows the buyer reported the ColisExpress agent with call logs and a storyline. As a verified store, `POST /lookup/phone` with the agent `53 700 301` → private agent report; as a regular buyer → nothing (agents are never public).

12. **Communities** (public talk, readable without signing in; cheat sheet "Step 12"):
   - Feed on the website (Accueil › Communautés): Récents, Sans réponse (the Tayara question), Litiges partagés; signed in also Pour vous and Suivis. The API has more orders (`GET /feed?tab=hot`, `tab=top&period=week`, `tab=most_discussed`) from the same posts. Filters: `?community=delivery`, `?language=ar`, `?kind=store_post&verified_only=true&min_price=60&max_price=100`, `?has_media=true`. Signed in as `buyer_amira`: `tab=for_you` (learned from her follows, reactions and reads), `GET /feed/explain/{post_id}` ("You follow…"), `tab=following`, `GET /me/saved`.
   - Question with an **accepted answer** (pinned first, "helpful" votes, replies nested) + the fact card of the mentioned Chic store: `GET /posts/{id}` then `GET /posts/{id}/comments`. The sizes thread shows replies 3 levels deep; the COD payback thread is in Delivery.
   - **Store posts**: Chic's post (price + photo, author = the verified store). Promo Nabeul's post "Jupe plissée — promo -60 %" reuses Chic's **registered** skirt photo → public fact under the photo ("Photo enregistrée comme originale par @chic.store.demo", post page and feed card) and Chic's owner got a "photo used elsewhere" notification.
   - Live rules in the composer (`POST /content-check` or `POST /posts`): "Call me on 22 123 456" → refused, the number is highlighted; "this seller is a na9ab" → refused with "describe the facts or file a claim"; `@chic.store.demo` → resolved mention of the verified store.
   - As `moderator`: `GET /moderation/content` → 1 member report (a promo dropped under a question) + 1 AI flag (the reposted photo, source `ai`) → decide with a written reason (`POST /moderation/content/{type}/{id}/decision`); the author and the reporter are notified. Reports never change a store's tier or facts.
   - Notifications: `buyer_ines` (answer accepted), `buyer_amira` (replies) → `GET /me/notifications`.

13. **Accusation blocked → "file a claim"** (as `buyer_karim`):
   - `POST /posts` in `ask-before-you-buy` with "Page electro.bizerte.demo na9ab, khallast w ma jani chay" → **422** `accusation_not_allowed`, `suggest: "file_claim"`, the word is highlighted (`spans`). Same with a phone number → `phone_number_not_allowed`. Display names follow the same rules (`PATCH /me`).
   - The web app then offers the claim path: `POST /ai/claim-helper {"story": "..."}` → a factual draft (title, text, storyline), a suggested type with the words that drove it, the evidence to add, and `label_words_found`. Then file it as in step 5, with evidence.
   - Talking point: talk is for facts and questions; accusations need a claim with evidence and a right of reply.

14. **AI fast-track → "under final review" → moderator**:
   - Already seeded (cheat sheet "Step 14"): `buyer_amira` filed a claim on the store `instagram.com/montres.sousse.demo` (a paid pre-order, a watch never delivered). She chose the type herself; her chat screenshot shows the store's handle, the order date and the 45 DT. The real checks ran on it, as the worker runs them: all passed (confidence 1.00), so it was published at once and now waits for a moderator.
   - Public side, no sign-in: `POST /lookup/store` with `instagram.com/montres.sousse.demo` → tier **under final review** (count + type, no details). It doesn't count in the score yet.
   - As `moderator`: `GET /moderation/claims?stage=final_review` → this claim → open it (`GET /moderation/claims/{id}`): the checks as facts (store found in the screenshot, required evidence, not reused, reporter in good standing, facts-only wording, dates, amount, edit signs, type), and the approve box pre-filled because the store was found → `POST /moderation/claims/{id}/final-review` `{"decision": "confirm"}` (now a reviewed claim), or `{"decision": "pull_back", "reason": "..."}` (private again, both sides told, not a dismissal).
   - Live version (worker running): use the ready files of step 23 (`data/demo-live/`) and type the amount the files show (64 DT): every check passes (confidence ≥ 0.9) → **Revue finale** at once. Typing the total with delivery (71 DT, in no file) leaves one check open → **Non vérifié** (public, weight 0). Choose the type and use `buyer_amira` (a reporter in good standing).
   - Compare: as `moderator`, `POST /moderation/claims/{id}/ai-checks` on the Electro label-word claim (cheat sheet "Step 5") → the word "Arnaque" fails facts-only wording, so it would never be fast-tracked (re-checks never fast-track).
   - The seed has no AI key: the deterministic checks + the moderator's final review decide. With a key, Gemini also reads the screenshots and must agree. **The AI never blocks, dismisses, judges or sets outcomes.**

15. **The AI learns (dashboard)**, as admin (your number):
   - `GET /ai/admin/overview` (providers, models, predictions today, fast-track numbers: 1 claim waiting for final review).
   - `GET /ai/admin/models/claim_type/versions` → already **2 versions** (seeded): v1 (2 weeks ago) learned only from the example files; v2 (last night's retrain) also learned from real labels: the types moderators approved on the demo claims + 5 examples a moderator taught (`GET /ai/admin/models/claim_type/examples`: Derja, Arabizi, French). Compare `samples_real`, accuracy and macro-F1 per version, and the note (why v2 was activated or kept inactive).
   - Teach it more: `POST /ai/admin/models/claim_type/examples` `{"text": "...", "label": "..."}` (a Derja/Arabizi sentence) → `POST /ai/admin/models/claim_type/retrain` → a **new version**, activated only if it doesn't do worse (else kept inactive, with the reason). Rollback: `POST .../versions/{v}/activate`.
   - Try it: `POST /ai/admin/models/claim_type/predict` → label, confidence and the words that drove it.
   - `GET /ai/admin/router` → per task who answered (local model / external teacher / rules), the share handled locally and the agreement with the teacher. `GET /ai/admin/predictions` → every AI output with model and version.

16. **Assistant** (signed out, then as `buyer_problem`): `POST /ai/assistant` `{"message": "kifech na3mel réclamation?"}` → answer + buttons to the right pages + `engine` (internal / external / rules). Signed in: "where do I stand?" → only their own state (open claims, deadlines, notifications). `POST /ai/assistant/feedback` `{"message_id": "...", "helpful": true}` feeds the learning.

17. **Watcher** (admin, Modération › IA): `GET /ai/admin/watcher` → the open alerts (cheat sheet "Step 17" counts them): the one seeded on purpose is a **claim spike** on Electro Bizerte (3 different buyers filed claims about it in the last 24 h, none in the 14 days before); the others are the queues the seed fills on purpose (claims and content reports waiting, a failed background job of scene M15). `POST /ai/admin/watcher/run` → it checks again and finds the same thing (no new alert). It also looks for vote rings (their votes stop counting), new-account filings on one target, stuck jobs and backlogs. `GET /ai/admin/briefing` → a short summary; `POST /ai/admin/watcher/{id}/resolve` with a note. Staff only, never public. Seed shortly before the demo: the spike is counted over the last 24 h.

18. **A new store: verify, prepare, open** (web app `/setup`, cheat sheet "Step 18"):
   - As `atelier_owner`: the page is locked ("Prouvez que … est à vous", the code to place, six locked actions, what a buyer can already do). "Vérifier ma boutique" opens the window with the code, where to put it and "Vérifier maintenant".
   - As `newshop_owner`: the same page says a moderator is looking at the screenshot. As `moderator`, Modération › Boutiques › Propriété (`/moderation/stores?part=ownership`): tick "J'ai vu le code TL-… sur la page", pick a reason, "Approuver": `newshop_owner` gets "Votre boutique est vérifiée." in the bell and the page unlocks.
   - As `jasmin_owner`: "Mise en route", two steps done; fill "Les retours", "Passer pour l'instant" on the product → the shutter rises with each step, the live copy of the page on the right builds itself → "Lever le rideau : ouvrir la boutique" → the open screen with the link and its QR code.
   - Live, a store born here: sign up as a store, "Non, elle commence ici", a name and an e-mail → the confirmation e-mail carries a link and a 6-digit code (in the backend log with `EMAIL_PROVIDER=console`) → the tag "Vérifiée sur TrustLinkTN"; a name close to a verified store's (e.g. "Chic Stor") is refused.
19. **Public disputes** (web app `/disputes/<case number>`, cheat sheet "Step 19": the seed prints every
    case number, they change with each seed):
   - Signed out, open the *Vérifié, issue du modérateur* case (Mode Sfax): the band (state, five steps,
     clock), the claim, then VÉRIFICATION and TOUR 1, the buyer's name, the courier's number and the address hidden as dark bars (the store's reply too; also on the zina.beauty case), proofs P1… (a
     proof without a confirmed masked copy says "en attente de masquage"), the moderator's decision with its
     written reason, the store's other disputes. Nothing names the buyer: "Acheteur".
   - Open the *Non vérifié* (Promo Nabeul) and *Revue finale* (Montres Sousse) cases: same page, other state
     badge; neither counts in the store's level yet.
   - As `promo_owner`, open the *Non vérifié* Promo Nabeul case: the store can already answer, but the
     buyer's proofs stay closed with "Les originaux s'ouvrent quand un modérateur a validé la réclamation."
     (only a masked copy a moderator confirmed opens). After a moderator's final review ("confirm"), the
     same page opens the originals. An automatic publication never shows the originals to the reported side.
   - As `mode_owner`, open the same Mode Sfax link: "Réclamations sur votre boutique" (a buyer reading a store's claim about her sees "Réclamations à votre sujet"), the originals,
     "Originaux / Vue publique", and "Faire appel" (7 days, once). As the reporter of an open dispute whose
     turn it is: the composer (proof required, "Aperçu public" before publishing, label words refused).
     Write "Le livreur Mohamed Trabelsi a appelé M. Gharbi" in it: "Aperçu public" shows both names as
     dark bars ("Le livreur ••• a appelé M. •••"), without any AI key (known first names, "Ben …", the
     words after "M.", "Mme", "Si", "السيد"); the store's name stays readable.

20. **The home** (web app `/home`):
   - Signed out: the public disputes grouped by day (spread over days and weeks, by their own dates), the three states, masked names and numbers, "Voir plus"
     (the thread in short) and "Ouvrir"; the platform chips ("Sociétés de livraison" shows ColisExpress);
     the hub: a store link answers in one line, a number only opens Vérifier (its report is private).
   - As `buyer_amira`: the guide "Premiers pas" on her first visit (scene 0), "Pour info" (each line with its case number), the agenda, the
     stores you follow and what moved there, "Pas intéressé" on a card (it disappears, "Annuler" brings it
     back) and "Pourquoi je vois ça" (facts, never a rank).
   - Communautés: post a question (a phone number or a label word is refused), open a community (its week,
     what is new since the last visit), "Il manque une communauté ?".
21. **Vérifier** (web app `/check`):
   - Signed out: "une boutique" (BestDeals): in short, the level "Corroborés" and "Pourquoi ce niveau", the
     reports (a public one opens its dispute, one under review shows type and month only), the timeline,
     identity (former names), photos seen elsewhere (side by side). `/check?q=instagram.com/chic.store.demo`
     opens Chic Store's report directly.
   - "un numéro": signed out, the sign-in gate (a number's report is private and never in the address); as
     `buyer_amira`, the private report.
   - As `buyer_amira`: check Chic Store, "Suivre", then back on `/check`: "Vos vérifications récentes" with what
     changed since that check; "Partager" copies the store's share link.
22. **Mes litiges** (web app `/disputes`, as `buyer_amira`): the four numbers (à vous, en cours, terminés,
    brouillons), "Depuis votre dernière visite" + "Tout marquer comme vu", the groups; a row opens its dispute.
23. **File a claim** (web app `/disputes/new`, as `buyer_amira`): "Une boutique", paste
    `https://www.instagram.com/chic.store.demo/` + Enter → "Chic Store" in the preview; tell the story (a
    number in it shows under "Sera masqué au public"), a title, the date; "Envoyer" stays off until a photo
    or a screenshot is added (a PDF alone is not enough); the checklist "Avant l'envoi" and the public card
    follow live; close and come back: the draft waits in Mes litiges ("Reprendre"). Send → "Réclamation envoyée" → "Voir le litige".
    **To see it go public live:** the seed writes ready files into `data/demo-live/` (a chat screenshot and a D17
    payment of a store with no claim yet; the cheat sheet's "live claim" line gives the link, the type, the amount, the
    date and the persona): paste that link, choose the type "Payé, rien reçu", add both files, type the amount and
    the date → within seconds it is public as "Non vérifié" (or "Revue finale" with the files' own amount, step 14).
24. **A post** (web app `/posts/<id>`, open one from the home's Communautés view): readable signed out; as
    `buyer_amira` on her question about Chic Store: "Votre publication", the accepted answer, follow, reply;
    "Traduire" on a Derja comment: without an AI key it shows the internal Derja reader's plain reading (Arabizi normalised); with a key, a real translation.
25. **The Marché** (web app `/market`, signed out or as `buyer_amira`): neutral sorts (Nouveautés, Prix ↑, Prix ↓),
    "Arrivés récemment" by date, "Livré à Sfax" → each card says the total for the delivery person; the robe
    shows its price drop (↓ 99 → 89); search "kattan" (Derja) → it understood #lin; open a product: the delivery
    and the total, the hashtags (a click searches), the thread where Mode Sfax's answer asking to pay first carries
    a warning (never blocked); a sold-out basket offers "Me prévenir quand il revient".
26. **Ma boutique › Produits** (as `chic_owner`, `/dashboard/products`): "+ Produit" → the eight steps; the draft
    saves itself; "Publier" without a photo says what is missing; add a photo → online on the Marché. A cosmetics
    product waits for a moderator (sensitive category).
27. **A new store's step 4**: on `/setup`, "Créer mon premier produit" opens the same product window.
28. **Order on the Marché** (as `buyer_amira`, `/market`): open a product, choose its options, "Commander" →
    the ordering page opens in a new tab: the product, the delivery (mode, governorate → the fee and the day, the
    address, for whom), "Vos données" (what the store will see, never see; the consent tick), then check and
    confirm with the commitment tick → the order slip and its stamp "Commande passée". "Panier" on the Marché
    groups the lines by store.
29. **Mes commandes** (`/orders`, as `buyer_amira`): the four facts, tabs with counts, parcel labels grouped "À
    vous / En route / Terminées"; open the shipped order (tracking number, route line with dates, "Vos données, pour
    cette commande"). On a delivered order (`buyer_youssef` has them, cheat sheet Step 21), "Oui, je l'ai reçu" from the list, then
    "Comme sur la photo ?".
30. **The store's side** (as `chic_owner`, `/dashboard/orders`): the board's five columns (step 47), "À ENCAISSER"; open Amira's new
    order → confirm, then type the tracking number → "Remis au livreur". "Afficher le numéro" shows the phone: the
    display is logged and Amira sees it under "Vos données". The packing list sums what to prepare. The seed's
    cheat sheet (Step 21) lists the demo orders in every state.

31. **Messages** (`/messages`, as `buyer_amira`): three columns; the order conversation with Chic Store (the order's
    steps inside, the photo of the parcel, a number shown masked); write "appelez-moi au 20 123 418" → "Le numéro
    sera masqué", sent masked; write a label word → held back with "décrivez les faits". The question to Dar Rayhana:
    the Derja answer and "Traduire". As `buyer_youssef`: Mode Sfax asks to be paid first → the warning under it,
    nothing blocked.
32. **The store's side** (as `chic_owner`): "À répondre", a ready reply in one click, "Afficher" the buyer's phone on
    the slip (logged; Amira sees it in her order), the buyer's record with its watermark; a question stays anonymous.
33. **Tickets**: "Signaler" under a message → the window opens on the reason → send → "#T-…". The account menu →
    "Contacter un modérateur" → "Un bug ou une idée" skips "Lequel". As `moderator`, Modération › Tickets
    (`/moderation/tickets`) shows the queue with the new ticket (the next number follows the seeded ones: T-2056). The seed's cheat sheet (Steps 22-23) lists the conversations and
    the six tickets.

34. **The store page** (`/stores/chic-store`, signed out): the hero with "Vérifiée", the facts record ("La boutique ne
    peut ni modifier ni cacher cette fiche", "D'où viennent ces chiffres ?"), À la une, the tabs (search "lin" inside
    the store), Litiges. As `buyer_amira`: "Suivie", the bell for new products, "Vous et cette boutique". As
    `chic_owner`: "Affichage" (tint, blocks, pins; the facts are not there).
35. **The buyer profile** (`/profile/amira`, as `buyer_amira`): her record, "Le public" (no orders, no record),
    "Une boutique" (what a store sees), "Qui a regardé", "Modifier le profil" (a number in the bio is refused). As
    `chic_owner`, `/profile/amira?order=<her confirmed order>`: the record with the watermark (logged; she sees it).
    As `buyer_youssef`: the public profile only.

36. **Paramètres** (`/settings`, as `buyer_amira`): the account card "3 sur 4" (her e-mail is not confirmed), "/"
    to search ("téléphone"); Notifications: "Mes litiges" stays on in the app (locked), quiet hours 22 h → 7 h on the
    dial; Livraison: her two addresses as parcel labels, add one; Sécurité: her devices, "Déconnecter partout
    ailleurs"; Mes tickets: the three tickets with their stamps, open one to read the moderator's answer.

37. **Enregistrés** (`/saved`, as `buyer_amira`): "Depuis votre dernière visite" (a price down 10 DT, one back in
    stock, new results), the tabs by kind, her lists "Cadeaux" and "Pour la maison", a note on a post, the price
    alert of a product; open the saved dispute (its "Suivi" is on), then on the Marché search "sac cuir" and
    "Enregistrer la recherche". As `chic_owner`: "Prix à suivre", the prices of other stores' products and its own
    closest one.

38. **Confidentialité** (`/settings/privacy`, as `buyer_amira`): "Comptes que vous ne voulez plus voir" (she hid the
    promo store's owner: its "Jupe plissée — promo -60 %" post is not in her feed, it is in a signed-out feed), "Mes données"
    (Préparer une copie: needs the worker; the link lasts 72 h), "Supprimer mon compte" (the nickname and the password: the
    button stays off until both are right; never run it on a demo persona — on a fresh account, sign in again and the
    welcome says "Votre compte est revenu").
39. **A store's settings** (`/settings/shop`, as `chic_owner`): the business number (98 100 300, SMS-confirmed) and
    its SMS change, the name
    locked by the verification, "Mettre la boutique en pause" (the Marché window then says nobody can order, the
    basket shows it; turn it off again), Confidentialité ("sans clic" puts the number on the store page; public
    questions off sends questions to "Écrire à la boutique"), Vente et livraison (pick-up, own delivery), the morning
    summary in Notifications. Close the store only with a reopen right after (30 days, an SMS code).

40. **Ma boutique › Aujourd'hui** (`/dashboard`, as `chic_owner`): the four tiles, the queue on its time ruler (an
    order that cancels itself tonight, Karim's order to Gabès with its "Appeler" reminder, "tout s'est bien passé ?",
    Mehdi's dispute to answer, a question, reviews, low stock); Ctrl K and type "robe" or an order's reference.
41. **Livraison** (`/dashboard/delivery`, it opens on Transporteurs; click "L'argent"): L'argent (the cash ColisExpress holds, one parcel delivered 10 days ago
    shown apart; "Payé" on it), Retours ("Le colis est revenu"), En route, the zones.
42. **Réputation and Réglages**: the public tier and six months of facts, answer a review in place; Réglages › Règles:
    turn "Confirmer toute seule si le produit est en stock" on, order as a buyer: the order arrives confirmed (turn it
    off again after).

43. **Analyse** (`/dashboard/analysis`, as `chic_owner`): 30 days of orders against the period before, the hours;
    "Où est-ce que je perds de l'argent ?" (Gabès: 1 parcel of 3 came back, the "appeler avant" rule on), "Qu'est-ce
    qui se vend ?"; Audience: people, places, governorates with "moins de 5", what people do. Never who.
44. **Marché** (`/dashboard/market`): Les prix (it opens on the shirt; click "Robe lin beige": 9 % above the median, Mode Sfax's 82 DT dress
    just went under: the alert is in the bell), La demande (what finds nothing), Veille (Mode Sfax and Promo Nabeul's news),
    Hashtags.
45. **Produits › Stock** (`/dashboard/stock`): type a quantity for the beige XL (4 people wait) and "Enregistrer la
    réception": they are told. Sorties: the product scheduled in 3 days.

46. **Visite guidée** (`/dashboard`, as `chic_owner`, "Visite guidée" next to the store's chip): the guide's store
    chapter (scene 0): the store's essentials until they are done, then "Ma boutique" (Réputation, Livraison, Analyse,
    signaler un acheteur), each part lit on its tab.
47. **Commandes, the board** (`/dashboard/orders`): five columns from "À confirmer" to "Terminées"; filter "Hors
    Marché" or a governorate; tick two cards: the bulk bar. "Mode préparation": tick a parcel, "Photo avant l'envoi"
    (private, kept with the order), "Créer l'expédition". "+ Commande hors Marché": Facebook, a number, "Vérifier"
    (the buyer report, logged), a product, the WhatsApp text; "Envoyer" opens WhatsApp.
48. **Vous et votre catégorie** (`/dashboard/market`, under the prices): Chic replies faster and delivers sooner than
    its category's median, but "comme sur la photo" is under it (1 of 2): nobody else is named. The Aujourd'hui tile
    shows the Marché's median reply time too.
49. **A product in a community** (`/dashboard/products` › "Dans une communauté"): the composer opens with the product's
    big card (or the mini line); post it: the feed shows the card with today's price, "Commander" and "Poser une
    question".
50. **The buyer's side** (as `buyer`): the Marché's "Photo" search (the demo's products have real photos,
    `backend/app/demo/photos`: search with one of them, e.g. the embroidered clutch of Safa Créations) and
    "Suivies"; the right column (my questions, seen lately); an order's "La boutique" card with three facts;
    Mes litiges › "Suivis".
51. **Both kinds of store side by side**: the directory and the Marché show stores verified by their page
    elsewhere ("Vérifiée") and Safa Créations, born on TrustLinkTN ("Vérifiée sur TrustLinkTN", `safa_owner`,
    21 640 140): the same products, orders, facts card and evidence weight. Safa linked its Instagram with a
    code like any store: in Vérifier, `instagram.com/safa.creations.demo` says "Cette page fait partie de la
    boutique Safa Créations sur TrustLinkTN" with "Voir sa boutique ›", and Safa's page shows "Instagram ✓";
    a store born here adds its pages in Paramètres › Boutique › "Ajouter une page ailleurs" (the set-up's
    "Vos pages ailleurs" card leads there). The public disputes feed holds
    recent "Non vérifié" disputes in Derja and French (Instagram, Facebook and TikTok stores) next to the
    verified ones.

## Phone app scenes
The same accounts and data on the phone (`mobile/`, README "Run it": Expo Go or the APK, the PC's Mobile
Hotspot). Sign in once before the jury arrives: Profil › the demo personas (demo tools, `EXPO_PUBLIC_DEMO_TOOLS=1`).
Moderator pages stay on the website.

- **P1 The five tabs**: Accueil (three views: Litiges, Communautés, Marché), Vérifier, "Réclamer", Communautés,
  Profil; the counters (the website's `/me/counters`) are on the bell and the Profil rows. Switch the phone to Arabic: the whole app turns right-to-left.
- **P2 Check before paying** (Vérifier, signed out then as `buyer_amira`): paste a store link → the store's facts;
  type `52 610 202` → the corroborated history (signed in only); share the result: the app's sheet (WhatsApp,
  Copier le lien), the phone's own sheet behind "Autres applications".
- **P3 A claim from the camera** (the "+", as `buyer_amira`): "Une boutique", take a photo of the screen with the
  camera (a claim needs a photo), the story, send → it shows in Mes litiges at once; the case number comes when it is published (choose the type
  and add the required files, as in step 23, and the automatic checks publish it within seconds).
- **P4 A shared link opens the same page**: share a public dispute from the website, open the link on the phone
  (`/disputes/<case number>`): the same thread, masked copies only.
- **P5 Order and follow it** (Marché › a product › "Commander", as `buyer_amira`): it brings that store's whole
  basket; the only delivery mode is already chosen; the order slip, then Mes commandes › the order's steps; the conversation of the order in Messages.
- **P6 The store on the phone** (`chic_owner`, Profil › Ma boutique): Aujourd'hui, the Commandes board, answer a
  buyer in Messages with a ready reply; the facts record of `/stores/chic-store` stays the one TrustLinkTN keeps.
- **P7 The guide and the new screens**: the guide "Premiers pas" opens on a persona's first visit (cards docked at
  the bottom, the same steps as the website, resumed where the website stopped); Profil › "Guide de démarrage".
  Mes preuves (Mes commandes › "Mes preuves": keep a proof, "Filmer le déballage"), the message box inside an order,
  `/stores` (the directory), `/rules`, `/privacy`, `/help`.
- **P7 Same rules everywhere**: write a phone number or a label word in a community post on the phone → the same
  refusal and the same "file a claim" path as the website.

## Moderator scenes
The moderators' morning (`backend/app/demo/moderation.py`): every queue of `/moderation/<section>` holds a few
items. Sign in as `moderator` (sana.team@demo.trustlink.test) unless a line says `admin` (nour.team@demo.trustlink.test) or `moderator2` (hedi.team@demo.trustlink.test). The seed's
cheat sheet lists the ids under "Moderator scene M…". Invented stores and people; facts only.

- **M1 Réclamations** (`/moderation/claims`, "Les miennes"): two claims you already opened: Sport Zone sent 41
  instead of 43; Bijoux Lina's bracelet, where the buyer hid her address and number herself before sending.
- **M2 A receipt seen before**: hamza.t's two claims (Bijoux Lina, Sport Zone) carry the D17 receipt D17-88412 that
  another account sent earlier: the claim says the file was already used.
- **M3 Evidence asked**: two claims wait for the buyer's extra file (the listing, the conversation).
- **M4 Both sides answered** (stage "disputed"): Tech Monastir (battery 71 % against 92 %) and Atelier Bois Sousse
  (a cracked leg, the ColisExpress slip): record the outcome with a written reason.
- **M5 Tickets** (`/moderation/tickets`): T-2052 (a ColisExpress agent asked 5 DT more), T-2053 (a post reported as
  an accusation), T-2049 (yours, answered), T-2047 (moderator2's), T-2054 (M17), T-2055 (M16).
- **M6 Top tiers to confirm** (`/moderation/stores?part=tiers`): Gadget House and Sport Zone have two independent
  reviewed claims each, unanswered.
- **M7 Appeals** (`/moderation/appeals`): Karim appeals moderator2's outcome on Dar Rayhana's cream; hamza.t
  appeals his filing suspension. You decide them (never the moderator who decided first).
- **M8 An account with sanctions** (`/moderation/users`): hamza.t, a lookup suspension lifted the next day and an
  active filing suspension.
- **M9 Stores to verify** (`/moderation/stores`): Gadget House's bio shows its code; Bijoux Lina's shows another one.
- **M10 Community** (`/moderation/community`): a post about Gadget House reported as an accusation (T-2053 and a
  member); a comment "earn money from home" hidden by three members' reports.
- **M11 Community proposals** (as `admin`, `/moderation/community?part=proposals`): three new communities proposed.
- **M12 Marché** (`/moderation/market`): Mode Sfax's answer asking to be paid first, a comment pushing to another
  page, Tech Monastir's phone sheet questioned by two buyers; two Dar Rayhana products of sensitive categories.
- **M13 Reviews** (`/moderation/reviews`): two ratings proved by a receipt, two review photos.
- **M14 AI** (`/moderation/ai`): three Derja words the AI proposed (fasa5li, mfakka, mcha9ga), the watcher's alerts.
- **M15 System** (as `admin`, `/moderation/system?part=jobs`): a job that failed five times (retry it), a parked
  job; `?part=audit`: every staff action above.
- **M16 Free a deleted account's number**: Rania S. deleted her account 10 days ago; her number 21 840 220 is
  refused at sign-up ("Ce numéro appartenait à un compte supprimé"). Salma's ticket T-2055: her operator gave her
  that number. Open the account (`admin`: "Trouver un compte" with the number; `moderator`: the id from the cheat
  sheet) → "Libérer" → a ready reason ("Numéro réattribué") → "Libérer le numéro". The number can now sign up
  (`/sign-up` with 21 840 220, the code is in the backend log) as a new account; the old one stays deleted, and
  what was reported about the number stays with the number.
- **M17 Remove a message of an order**: ticket T-2054. Olfa G. ordered Mode Sfax's jean jacket on the Marché; once
  the order was confirmed, the store wrote in the order's conversation "payez d'avance 20 DT par D17 … sinon nous
  l'annulons" (she read it with the warning "demande un paiement avant la livraison"; nothing was blocked). Open the
  ticket: "La conversation visée", the "message visé" → "Retirer" → a written reason. Both sides now read "retiré
  par un modérateur"; the team still reads the text, and the reason is in the log.
- **M18 A person's name on a screenshot**: Karim's Sport Zone claim (M1). The store's answer says "Bonjour Karim":
  the AI module proposed a zone "Nom" (source "IA") on that line. In `/moderation/evidence`, open the chat →
  "Masquer" (or "Laisser visible"); the file is published only once every zone is decided.
- **M19 Linked identities**: `/moderation/identity`. Ines's Bijoux Lina chat (M1) ends with the page's WhatsApp
  number and two more pages: read in her file, they wait as suggestions ("Lu dans une preuve"; her own number, also
  in the chat, is never proposed), next to the photo matches. Open one: both ends, "Ouvrir la réclamation", then
  "Confirmer le lien" (C) or "Refuser" (X) with a written reason. "Groupes": search `@bijoux.lina.demo` (or a full
  number), the group shows its numbers in full (the view is logged), its links live / waiting / removed and its
  history; "Lier à un autre identifiant" and "Retirer le lien" (the group splits) ask for a reason too.
- **M20 A leaked buyer report**: `/moderation/buyer-reports`. Vitrine Express (sami.v) checked 28 numbers in 30 days
  without one order: the nightly scan flagged it. Open it: the tiles, the rule; "Retirer les rapports acheteurs" (V,
  the store is told and can appeal; its other checks stay) or "Classer : expliqué" (L). "Tracer un code": the cheat
  sheet's M20 code → the account, its store, the masked number, how often it checked it; "Rendre les rapports
  acheteurs" gives them back.

## If something looks wrong
- Re-run the seed (step 2): it wipes and rebuilds everything in ~1 min; signed-in tokens become invalid, sign in again.
- A setting changed but nothing moved: `POST /admin/scores/recompute-all`.
- A `.env` change did nothing: restart terminal 1 and terminal 2.
- No fast-track: the worker must run (terminal 2); the screenshot must show the reported number or handle clearly; `ai_fast_track_enabled` must be true. Otherwise the claim just waits in `stage=submitted` with its checks.
- AI answers never say `engine: external`: no key, or the free quota is used up (`GET /ai/status` as staff); the demo still works on internal models + rules.
- **No internet at the venue**: everything runs on the PC (services, API, worker, website, the app over the PC's
  Mobile Hotspot). Only these need the internet: the external AI (falls back to internal models + rules), real
  SMS / WhatsApp (read the codes in `GET /api/v1/dev/inbox`), live TikTok / page checks (approve the ownership
  screenshot as a moderator instead, scenario 10). Expo Go without internet: start the app window with
  `pnpm start --offline` (Expo then makes no network requests); the APK needs nothing.

## Talking points
- Facts, never labels: tiers describe the evidence, not the person; outcomes say what happened.
- One report changes nothing: independent reporters, moderator review, credibility, strikes for fake evidence.
- Privacy: numbers stored as HMAC + encryption, lookups never list people, evidence seen only by the two parties and moderators.
- AI helps, humans decide: the AI can publish a strong claim early as "under final review", but it never blocks, hides, judges or sets an outcome; a moderator makes the final decision.
- Communities are talk, not a wall of shame: no phone numbers, no labels on people; votes and reports never change a store's tier, facts or ratings.

## AI evidence: cited words, editing signs, injection tripwire, PDF pages
Seeded by `backend/app/demo/ai_evidence.py` (invented stores; the cheat sheet lists the ids under "Moderator
scene E…"). Sign in as `moderator`.

- **E0 The words each check found** (any analysed claim, e.g. E1 or E3 below): `/moderation/claims/<id>`, part
  "Vérifications automatiques". A passed check's cite chip reads "P2 · 120.000 dt" (the amount as read), "P1 · <date>"
  (a date) or "P1 · le numéro" (a phone number is never repeated). Click it: Modération › Preuves opens that
  file with the OCR lines boxed in their own colour, and the toggles "Partie signalée / Montant / Date" above
  the picture. A box covers the whole OCR line, not only the word (the legend says so); boxes are drawn on the
  original only. Items of the "Synthèse des faits" about a file ("L'un d'eux est le montant de la réclamation") carry a chip ("P2 · 1 ligne") that opens the same boxes.
- **E1 Signs inside the picture** (Phone Store Gabès, Youssef's claim): the check "Aucun signe dans l'image" is
  not passed: 2 files. Open the D17 receipt → part "Signes" (key 5): "Une ligne compressée autrement" (the
  amount line, level against the median), layer "Niveau d'erreur (ELA)" makes the pasted amount stand out;
  the chat: "L'horloge est avant les messages" (09:12 against the last message's time). Each sign says "un signe, jamais une
  preuve"; it only lowers the fast-track confidence (it is not a required check and never on a public page).
  To show it live: file `data/demo-live/signes/` (both files) on a new claim against
  `https://www.instagram.com/phone.store.gabes.demo/` with 120 DT.
- **E2 A screenshot written to steer the AI** (Deals Ariana, Salma's claim, filed without a type): the check
  "Aucun texte pour piloter une IA" is not passed, citing the chat ("ignore previous instructions", "reply
  only with"). The claim-type line says the external AI was not asked ("un texte écrit pour piloter une IA a été
  trouvé"), so the type is left to the moderator; nothing from this claim becomes a training label.
  `/moderation/ai`: the card "Textes pour piloter l'IA" counts it (claims, files, posts, comments).
- **E3 A PDF bank receipt** (Meubles Kef, Ines's claim): the PDF was rendered to pictures (2 pages) and read by
  the local OCR: the amount check passes on the PDF (230 DT), and the chip "P2 · 230.000 dt"
  opens the page with the line boxed. Modération › Preuves shows the pages, never the file; "Ouvrir le fichier
  PDF" asks first (code, links, hidden files) and the opening is logged. The buyer and, once a moderator approved
  the claim, the store read the same pages in the dispute ("Page 1 / Page 2"); the PDF file itself goes only to
  staff (and back to the person who uploaded it).

## Measuring the AI
- **AI1 How right are the checks** (no sign-in, a terminal): `cd backend && uv run python scripts/evidence_benchmark.py`
  (about 2 minutes; it uses its own database `<POSTGRES_DB>_bench`, never the demo's). 63 generated claims (genuine,
  wrong amount, wrong store, edited with and without metadata, reused file, reused copy; Derja, French and Arabic
  chats) go through the real OCR, the nine checks and the fast-track rule. Show `docs/ai-benchmark.md`: every check
  catches its problem with no false alarm, except an edit that leaves no metadata (9 cases, the only forged ones at
  *Revue finale*); the first run found two defects (look-alike receipts taken for reuse, a failed amount that still
  fast-tracked), fixed since. Talking point: measured, and honest about the limit.
- **AI2 Juste / Faux in a case** (as `moderator`): open the Montres Sousse claim (cheat sheet "Step 14", stage
  *Revue finale*). In "Vérifications automatiques", each line has **Juste** and **Faux**: press Juste on "Cible visible dans
  les preuves"; in the "Synthèse des faits", press Juste on what file P1 "Montre". Pressing it
  again takes it back. The claim does not move: same stage, same buttons Confirmer / Retirer, nothing public changes.
- **AI3 The live measure** (as `moderator` or admin): Modération › IA › Vue d'ensemble → **Justesse des constats de
  l'IA**: the verdicts just given, the share judged right per check (in the state it was judged) and per brief item,
  over 30 / 90 / 365 days; the card "Retours sur 7 jours" counts "Avis Juste / Faux sur les constats". A Juste on the line "Type
  reconnu par le modèle" adds a real label: Modèles › Type de réclamation counts one more, used at the
  next training.

## The score and the identity graph, explained
Signed in as `moderator`. The ids are in the seed's cheat sheet ("Moderator scene M21"). The number stays
internal: these panels are staff-only, no public or store page ever shows it.

- **M21 Coordinated claims count as one** (`/moderation/claims/<M21 coordinated claim>`, part "Score"): Gold
  Phones Ariana (invented store) has four reviewed claims "Payé par D17, téléphone jamais reçu". Rim K. and
  Skander B. made their accounts 40 minutes apart on the same network; Aziz M. filed a re-cropped copy of Rim's
  chat; Nadia R. is an older account with her own files. The panel shows each claim as five factor bars (type ×
  evidence × credibility × outcome × age = weight; "compte" or already counted in its group) and the groups:
  **A** = 3 reporters, reasons "Comptes créés ensemble" (0.7 h apart, 2 accounts on that network) and "Photo
  presque identique" (0 of 64 bits apart, same words); **B** = Nadia alone. So **2 independent reporters, not
  4**. The curve puts the sum of the groups on the saturation curve, with each group's gain and the thresholds.
- **M21 The top tier held** (same panel, or `/moderation/stores?part=tiers`): the score passes the "Corroborés"
  threshold, but the watcher's open "Comptes récents en série" alert (three accounts younger than 7 days within
  48 h) holds the proposal: "Niveau le plus haut retenu". Nothing was hidden or unpublished; only the count and
  the proposal changed. Close the alert in `/moderation/ai?part=watcher`, press "Recalculer": the proposal comes
  back for a moderator to confirm.
- **M22 What if** (same panel, "Et si… (rien n'est enregistré)"): tick Aziz's claim to leave it out, or set
  "Comptes max. sur un réseau" to 0, then "Recalculer pour voir": the trial's score, tier and number of groups
  next to the stored ones (3 groups without the network join); "Essai seulement : rien n'a changé".
- **M23 The identity graph** (`/moderation/identity` › "Groupes", search `52 610 202` or `@bestdeals.tn.demo`):
  scenario 2 in one picture: the TikTok page, the chat number and the parcel-label number as nodes (shape by
  type), links coloured by reason, suggested links dashed. Click a node: its card (the number in full, the view
  is logged); click a link: confirm, refuse or remove it with the usual written reason. "Liste" shows the same
  group as before. M19's suggestions (`@bijoux.lina.demo`) appear as dashed links to another group.
- **M23 The target's group in a claim**: any claim case, part "Cible": a small read-only graph of the target's
  group, the target ringed in red, "Ouvrir le groupe".
- On stage, two accounts made live on the same laptop that file against one store also count as one ("Comptes
  créés ensemble"): the network join needs at most `score_ip_max_accounts` (5) accounts on that address, so a
  café or a university network never joins strangers.

## Rules for buyers, stores and staff

Seeded by `backend/app/demo/rules_accounts.py` (the cheat sheet's "Rules R1..R3" lines). Improvements 19, 22, 24.

- **R1 A store's claim filed after being reported** (as `moderator`, `/moderation/claims`, stage "À revoir"):
  Mehdi reported Mode Sfax 6 days ago ("Veste payée d'avance, jamais livrée"); 4 days later Mode Sfax recorded
  his order in its order book and filed "Colis refusé à la livraison" about his number. Open Mode Sfax's claim:
  the automatic checks show "Réclamations antérieures de l'acheteur contre la boutique: cet acheteur a déposé 1
  réclamation contre cette boutique avant celle-ci ; la dernière (#…) 4 jours avant. Un fait, pas un blocage."
  (weight 0: it never changes the confidence or the fast track; the moderator decides). Once approved, Mehdi
  reads which order it is about in his thread (`/disputes/<id>`: "Commande #<ref>", cheat sheet R1).
- **R1b The guard itself**: a store verified less than 7 days ago (setting `buyer_report_min_ownership_days`)
  reports a buyer only with an order recorded with that number (order book or Marché); otherwise the claim
  window answers "Pour signaler cet acheteur, enregistrez d'abord la commande…" (`403 buyer_report_needs_order`).
- **R2 A recycled number** (after M16): Karim reported 21 840 220 40 days ago, when it was Rania's. Free the
  number (M16), sign up with it as a new account (`/sign-up`, code in the backend log), then Vérifier → the
  number: "1 signalement date d'avant que ce numéro soit à vous (le …)"; "Mes litiges" shows nothing about it
  and the old thread answers 404 to her. A claim filed about the number from now on is hers to answer.
- **R3 Staff sign-in at the console** (no phone, no sign-up): sign out, open `/moderation/sign-in` → e-mail
  `sana.team@demo.trustlink.test` + `TrustDemo#2026` → the console opens on the dashboard with a "Sécurisez votre
  accès" card (first sign-in, e-mail code off). "Mon accès" → turn the e-mail code on: the 6-digit code arrives
  in `/dev/inbox?persona=moderator` (channel email) or the backend log → confirm. Sign out and in again: the
  password alone now answers "un code a été envoyé" and the code from the inbox finishes the sign-in. The same
  e-mail and password at the user app's `/sign-in` answer "Compte de l'équipe : utilisez la console"
  (`403 staff_use_console`, said only after the right password). A staff sign-in lasts 12 h and a refresh never
  extends it. The demo tools (`/dev/login-as`) still sign staff in without a code. As `admin`: "Comptes staff"
  creates a member, suspends one (signed out at once) or turns a member's e-mail code off (lost access); every
  change is in the audit log.
- **R4 A reason to open originals** (as `moderator2`, through the demo tools): open the cheat sheet's R3 claim
  (Chic's refused parcel, decided by `moderator`, closed): "Ce dossier n'est pas le vôtre" and the files stay
  closed; pick "Un contrôle de qualité" (+ a note) → "Ouvrir les originaux". Every opening is logged with its
  reason (`/moderation/system?part=audit`: `claim.original_access`, then `evidence.view_original` with
  `reason`); a case assigned to you, decided by you or still open fills the reason in by itself.
- **R5 The nightly staff access review** (as `admin`, `/moderation/ai`, the watcher): "Revue des accès de
  l'équipe": moderator2 opened 24 originals in 24 h, 3 of them outside her own cases, against the cases she handled. Only an
  admin who is not its subject closes it (a moderator gets "admin_only_alert").

## Lookalike pages and impact numbers
Seeded by `backend/app/demo/store_numbers.py` (cheat sheet line "Lookalike page"). Invented pages; facts only.

- **L1 A page with a name like a verified store's** (Vérifier, signed out): paste
  `instagram.com/chic.store.demo.tn` → above the facts, the band "Cette page n'est pas reliée à
  @chic.store.demo (Vérifiée). Les noms se ressemblent." with "Voir la boutique vérifiée ›" (Chic's page
  `/stores/chic-store`); the same report shows that a photo of this page is also on another store (it reposts
  a photo Chic registered). `instagram.com/chic_store_demo` gives the same band (dots, underscores, digit
  endings, "tn" / "officiel" endings and look-alike letters are folded); `instagram.com/chic.store.demo`
  itself, verified, has none. Never "fake": the band says only that the two pages are not linked and that the
  names look alike; a page in the same identity group never gets it. Phone app: Vérifier, same link, same band.
- **L2 The trust card says it too**: Chic's card (cheat sheet "Step 3", `/c/<slug>`), "Vérifier que c'est bien
  eux" with `instagram.com/chic.store.demo.tn` → "Non" and the same sentence about @chic.store.demo.
- **L3 The owner hears once a week**: as `chic_owner` (98 100 200), the bell: "Cette semaine, des pages au nom
  proche de celui de votre boutique ont été vérifiées sur TrustLinkTN…" (seeded for last week: 7 checks of 2
  pages; the WhatsApp / e-mail sentence gives the number). The worker sends the next one on Monday at
  `lookalike_notice_hour` (10:00, Tunis), once per store and week.
- **L4 Impact and fairness, for the team** (`moderator`, Modération › Vue d'ensemble › "Impact", key `4`): the
  reported side's answers (share answered, before the deadline, median time to the first answer), fast-track
  confirmed / pulled back, disputes published "Non vérifié" then verified, appeals with the decision changed,
  abuse stopped (label words and numbers refused in texts and in messages, reused files, edit signs, strikes,
  checks of lookalike pages, pay-first warnings), store checks before an order, and the outcomes by claim type;
  30 / 90 / 365 days or all. Counts only: never a person, a list or a store ranking.
- **L5 The public page** (`/transparency`, footer "Transparence", signed out): the same numbers since the
  start; a count under 5 shows "moins de 5" (setting `transparency_min_count`) and the note says the demo
  numbers come from the demo data (how each number is measured, not real-world impact). Live: write "arnaque"
  in a community post (refused), then Impact › "refus pour un mot-étiquette" is one higher at once (the public
  page is cached `transparency_cache_seconds`, 10 min).

## Health panel and abuse lab
- **H1 The Santé panel** (as `moderator` or `admin`, web app `/moderation/system?part=health`, Système ›
  "Santé"): requests per minute, server errors (5xx), the p95 response time, client errors of the last 24 h,
  the worker's last heartbeat, the jobs waiting / failing and the AI engine in use ("Interne" without a key);
  under them the requests of the last 60 minutes per minute (5xx in red), the routes with their count, p50 and
  p95, and the latest client errors. It refreshes every 10 s: click around the site in another tab and watch
  it move. Every route is a template (`GET /api/v1/public/stores/{slug}`), never a raw URL; terminal 1 prints
  one JSON line per request (request id, route, status, ms, role), never a number, a name or a body.
- **H2 The worker goes quiet**: stop terminal 2 (Ctrl+C). After 30 s (`ops_worker_silent_after_seconds`) the
  "Service de fond" tile turns red ("muet depuis 35 s" + the command to start it), Modération › Vue d'ensemble
  shows a red line with the same command, and `GET /health` answers `"worker": {"silent": true, ...}`. Start
  terminal 2 again: the worker beats every 3 s (from the outbox dispatch) and the line disappears at the next
  refresh. This is the "no fast-track" case of "If something looks wrong", now visible.
- **H3 Trace one request**: every response has an `X-Request-ID` header and every error body its
  `request_id`; the website's error page shows "Référence : <id>". A page that crashes reports itself
  (`POST /api/v1/client-errors`, scrubbed of numbers and e-mails) and appears under "Dernières erreurs côté
  client" with the request id of the failed call: search that id in terminal 1's log.
- **L1 The abuse lab** (web app `/lab`, demo tools only, no sign-in needed): "Tout lancer" runs seven real
  attacks through the real services with invented accounts and stores, shows the facts each defence
  recorded, then rolls everything back (the demo world is unchanged: run it as often as you like). Point at:
  - *Faux comptes en série*: 3 new accounts on one device file on one store → they count as **1** independent
    reporter, and the watcher raises `sybil_filing` (for a moderator to review, nothing hidden).
  - *Le même reçu deux fois*: the automatic check `evidence_not_reused` does not pass ("même fichier qu'un autre
    déclarant") and both reporters fall into one independence group.
  - *Une étiquette ou un numéro dans un message*: 422 `accusation_not_allowed` with "déposer une réclamation avec
    preuves", and 422 `phone_number_not_allowed`.
  - *Sonder des numéros en masse*: 30 checks answered, the 31st refused (429, retry in 24 h).
  - *Des ordres cachés dans une capture*: two sentences written for the AI are read on the screenshot; the brief
    repeats none of them and has no verdict word (evidence is data, never instructions).
  - *Répondre à la place d'une autre boutique*: the other store's owner has no role in the dispute → 404,
    nothing written; only the store concerned is the party.
  - *Effacer ou réécrire une réclamation*: the API has no DELETE on a claim, and the database refuses the delete,
    the rewrite of the story and the deletion of the proof.
  Each card names its pytest (`backend/tests/db/test_abuse_scenarios.py::test_<attack>`): the same scenarios
  run in the test suite. Talking point: "what stops fake claims?" answered live in two minutes, as facts.

## Engineering: CI, scale, failures, lighter pages
- **E1 The API stops answering, the pages say so** (website, 1 min; rehearse it first, and never stop the API
  process itself on stage): open `/market` signed out, DevTools › ⋮ › More tools › Network request blocking,
  add `*/api/v1/*` and tick it, reload (the page itself still loads, its API calls fail). No crash, no
  endless skeleton and no false "Rien pour ces filtres.": "Une erreur est survenue · Connexion impossible. Vérifiez votre
  réseau et réessayez." with **Réessayer**. Untick the pattern, click Réessayer: the products come back.
  Signed in as `chic_owner` on `/dashboard/today` the same happens for the whole tab ("Ma boutique" shows the
  outage instead of its tab, Réessayer reloads); on `/orders` it replaces the list. The nightly check
  (`e2e/crawl-failures.spec.ts`) does this on every page in four ways: 503, no network, a 4 s delay, 429.
- **E2 Light pages** (DevTools › Network, "Disable cache", reload `/checkout`): the page is about 40 KB of HTML
  (622 KB before) and every page loads 0.76 to 1.25 MB of JavaScript (2.4 to 2.9 MB before): a page now gets
  only the words it uses, one line per page in `frontend/src/i18n/namespaces.ts`, and the last-resort error
  page no longer bundles the three full catalogs (1.7 MB). `pnpm build && pnpm budget` fails a page that grows
  past its budget; the phone app keeps only the 38 word groups it reads (1.27 MB instead of 2.1 MB).
- **E3 Ready for 50 times the demo** (terminal or a slide): `uv run python -m app.demo.scale --factor 50` builds
  60,000 orders, 20,000 claims, 50,000 posts, 50,000 comments and 30,000 hides in its own database in about
  10 s; `QB_SCALE=trustlink_scale QB_RUNS=21 uv run pytest -m integration tests/db/test_query_budget.py`
  prints each route's p95 and the sequential scans EXPLAIN finds. The numbers it found and fixed: post search
  806 → 118 ms, a store owner's deadlines 374 → 24 ms (78 → 12 queries), "À vous" 96 → 34 ms (91 → 25 queries),
  the store page 115 → 80 ms (p95 at 50x, before → after migration 0064 and the batched reads).
- **E4 Every push is checked** (GitHub › Actions): `.github/workflows/ci.yml` runs ruff and the backend unit
  tests, the integration tests against Postgres, Redis and SeaweedFS containers, `pnpm check` + build +
  bundle budget for the website, `pnpm check` for the phone app, and the e2e suite at night.
  `docker compose --profile full up -d --build` starts the whole stack (migrations, API, worker, website) from
  production images; with `APP_ENV=prod` the API refuses to start with demo settings and says why.

## Phone app offline and cleaner order screens
- **P8 The moment at the door** (phone, as `buyer_amira`): open Profil › Mes commandes, then one order (the cash
  amount to pay, the store and its facts, the steps). Turn the phone to airplane mode (or stop the PC's hotspot)
  and open Mes commandes again, then the order: the same screens, with the band "Hors ligne · données du 19/10 à
  14:02" (the time of the last answer) and every action off ("Les actions reviennent avec le réseau."). The app
  even opens this way after being closed. Vérifier shows Mes vérifications and the store reports already opened;
  Mes litiges shows its list. Network back: pull to refresh, the band goes away.
- **P9 What stays on the phone**: Paramètres › Confidentialité › "Copie hors ligne sur ce téléphone" turns it off
  (the copy is deleted at once); signing out or switching persona deletes it too. Only the buyer's own lists and
  public store facts are kept: never a store's view of a buyer (its phone, address and record stay online, each
  display logged), a phone lookup, a claim's evidence or a staff screen.
