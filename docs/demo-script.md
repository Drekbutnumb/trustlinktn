# Demo script (jury)

## Before the demo (10 min)
1. **Edit `.env` first** (backend and worker read it once at start: after any change, restart both):
   - `ACCESS_TOKEN_TTL_MINUTES=120`: a sign-in lasts the whole demo.
   - `PUBLIC_BASE_URL=http://<laptop LAN IP>:3000` so a **phone** can open the QR codes (receipt, trust
     card) and the WhatsApp order link. `127.0.0.1` on a phone is the phone itself.
     LAN IP: `ipconfig` → Wi-Fi adapter → "IPv4 Address" (e.g. `192.168.1.23`). Phone and laptop on the
     same Wi-Fi (or the laptop's hotspot). Run the web app with `pnpm dev -H 0.0.0.0`, and allow Node/Python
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
uv run python -m app.demo.seed --yes-wipe --admin-phone "YOUR NUMBER"
#   more staff: --moderator-phone "20 111 222" (repeatable), --admin-phone (repeatable)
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
  The real OTP path still works: `POST /api/v1/auth/otp/request`, code in terminal 1 (`[DEV SMS]`).
- **Messages the app sent** (OTP codes, "a claim about you was published"): `GET /api/v1/dev/inbox`
  (`?persona=buyer_problem` for one account). Shows the SMS/WhatsApp text even without a real phone.
- **Skip the 14-day reply window**: `POST /api/v1/dev/claims/{id}/expire-deadline` → the claim is
  "not answered" now; `{"when": "soon"}` → the "your deadline is close" reminder instead.
- **In-app notifications** (the bell) of the signed-in account: `GET /api/v1/me/notifications`.

## Accounts (all demo numbers, from `backend/app/demo/personas.py`)
| Account | Number | Plays |
|---|---|---|
| moderator / moderator2 | 20 400 100 / 20 400 200 | moderators (moderator2 decides appeals) |
| chic_owner | 98 100 200 | honest store `@chic.store.demo` (Instagram) |
| mode_owner | 97 300 400 | store `@mode.sfax.demo` (Facebook) |
| newshop_owner | 95 222 333 | store waiting for verification (its screenshot is with a moderator) |
| atelier_owner | 96 410 220 | store `@atelier.lin.demo` (Instagram) that has not placed its code yet |
| jasmin_owner | 93 520 330 | store `jasmin.deco.demo` (Facebook), verified, 2 of its 4 set-up steps done |
| promo_owner | 94 800 900 | verified store `promo.nabeul.demo` (Facebook) that reposts Chic's registered photo |
| buyer_amira … buyer_mehdi | 22/23/24/25/26/27 510 10x | buyers |
| buyer_problem | 29 510 107 | buyer with 2 refused parcels |
| colisexpress_rep | 20 700 900 | ColisExpress's representative |
| (no account) | 53 700 301 / 50 610 201 / 52 610 202 | ColisExpress delivery agent / BestDeals' chat and parcel-label numbers |

**Adding people later** (e.g. a new moderator): one line in `backend/app/demo/personas.py`, re-run the seed;
it gets an account and shows in `/dev/personas`. Or, without touching code: `--moderator-phone` on the
seed, or `POST /api/v1/admin/users/{id}/role` as admin. A new story = one `scene_...` method in
`backend/app/demo/seed.py`, added to `SCENES`.

## Scenarios (each ~1-2 min)

1. **"Is this store safe to buy from?"** (no sign-in) → `POST /lookup/store` with `tiktok.com/@bestdeals.tn.demo`
   - tier **corroborated** (3 independent buyers, not answered), **4/4 photos also on other stores**.
   - Same result with the old handle `@bestdeals.demo`: renaming doesn't erase history.
   - Compare `instagram.com/chic.store.demo`: tier **resolved** (refunded), 6 originals registered, 7 confirmed orders, ratings.
2. **Identity graph**: signed in as a buyer, `POST /lookup/phone` with `52 610 202` (the number on the parcel label) → same corroborated history: the chat number, the parcel number and the TikTok store are one cluster.
3. **"Check it's really them"**: Chic's trust card (cheat sheet "Step 3": web page `/c/<slug>`, API `GET /public/cards/<slug>`) → `POST /public/cards/<slug>/check` with `50 610 201` (BestDeals' chat number) → **no match**; with `98 100 200` → **match**. The QR (`/public/cards/<slug>/qr.png`) opens the card on a phone (needs `PUBLIC_BASE_URL` = LAN IP); `/public/cards/<slug>/story.png` is the same card as an Instagram story the store can post.
4. **Store checks a buyer before shipping**: as `chic_owner`, `POST /orders` for buyer `29 510 107` → the automatic buyer check shows **2 refused parcels from 2 different stores** (tier "multiple reports": each store has its own proof); the WhatsApp link opens the order message.
5. **File a claim → moderation → WhatsApp**:
   - As a buyer, upload each evidence file: `POST /evidence/uploads` → PUT the file to the returned `upload_url` → `POST /evidence/{id}/complete` (the worker then processes it: face boxes, fingerprint).
   - `POST /claims` with a title, free text (Derja is fine) and the evidence ids.
   - As `moderator`: `GET /moderation/claims` → open it → look at the evidence (`GET /moderation/evidence/{id}`) → approve with `{"target_confirmed": true}` (you checked the reported number/store appears in the evidence; without it: `confirm_target`).
   - The reported number gets the WhatsApp message (or SMS: `GET /dev/inbox`).
   - No time to upload live? The **Electro claim** (cheat sheet "Step 5") is already waiting in the queue.
   - Moderator tabs (`GET /moderation/claims?stage=...`): `submitted` also has a second Electro claim whose title uses a label word ("Arnaque") → `label_words_found` flags it (facts, not labels); `evidence_requested` has a claim where the moderator asked the buyer for the chat or receipt (`POST /moderation/claims/{id}/request-evidence`); `disputed` has a Mode Sfax claim the store answered, waiting for a moderator outcome (cheat sheet "Step 7: answered claim").
6. **Stolen photos**: as `moderator`, `GET /moderation/evidence/{id}/similar` with the BestDeals listing screenshot (cheat sheet "Step 6") → matches Chic's registered original (AI similarity score); Chic's owner has a "photo used elsewhere" notification (`GET /me/notifications` as `chic_owner`).
7. **Fairness**: Mode Sfax answered with a delivery slip (cheat sheet "Step 7") → moderator outcome "answered with contradicting evidence" → tier **disputed**; the buyer's appeal is waiting for a *different* moderator (`GET /moderation/appeals` as `moderator2`).
   - Evidence privacy: as `chic_owner` (the reported store), open the buyer's D17 receipt from the "Couleur différente" claim (cheat sheet "Step 7: buyer's receipt") with `GET /evidence/{id}/view` → the original; any other buyer gets 404: only the two parties and staff ever see evidence.
   - "Not answered" is not final: as `buyer_problem`, reply with evidence to a refused-parcel claim (cheat sheet "Step 11") → it reopens as **disputed** and the store is notified.
8. **Order → receipt → rating**: as `chic_owner`, the order in transit to `buyer_salma` (cheat sheet "Step 8") → `POST /orders/{id}/status` `delivered` → `POST /orders/{id}/receipt` (PDF with QR) → `GET /public/receipts/{number}` shows it's authentic. As `buyer_salma`: her orders (`GET /me/orders`) → `POST /me/orders/{id}/received` → `POST /ratings` with that `order_id` → as `chic_owner`, `POST /ratings/{id}/reply`. Public list with the store's replies: `GET /public/stores/ratings?url=instagram.com/chic.store.demo`. Already seeded: buyer_amira's order has a receipt, a rating and the store's reply.
9. **Admin** (your number): `/admin/stats` dashboard, `/admin/settings` (change a threshold live, then `POST /admin/scores/recompute-all` so every store is re-scored now instead of at night), `/admin/audit` (every moderator action logged).
10. **Store ownership**: as `moderator`, `GET /moderation/ownership` → `newshop_owner`'s screenshot shows the code in the bio → approve. Live with TikTok (if you have an account): `POST /stores/ownership` with your TikTok link, put the code in your bio, `POST .../check` → verified automatically by browser automation.

11. **Delivery problems** (the Tunisian pain point): `POST /lookup/carrier` `{"carrier": "colisexpress"}` → public reports (COD not paid back, one settled "cash paid back" by ColisExpress's representative) + stats from real orders (delivery rate, average days). Then, as `moderator`, `GET /moderation/claims/{id}` with the refused-parcel claim (cheat sheet "Step 11"): the **linked claim** shows the buyer reported the ColisExpress agent with call logs and a storyline. As a verified store, `POST /lookup/phone` with the agent `53 700 301` → private agent report; as a regular buyer → nothing (agents are never public).

12. **Communities** (public talk, readable without signing in; cheat sheet "Step 12"):
   - Feed: `GET /feed?tab=hot`, then `tab=latest`, `tab=top&period=week`, `tab=most_discussed`, `tab=unanswered` (the Tayara question) → different orders from the same posts. Filters: `?community=delivery`, `?language=ar`, `?kind=store_post&verified_only=true&min_price=60&max_price=100`, `?has_media=true`. Signed in as `buyer_amira`: `tab=for_you` (learned from her follows, reactions and reads), `GET /feed/explain/{post_id}` ("You follow…"), `tab=following`, `GET /me/saved`.
   - Question with an **accepted answer** (pinned first, "helpful" votes, replies nested) + the fact card of the mentioned Chic store: `GET /posts/{id}` then `GET /posts/{id}/comments`. The sizes thread shows replies 3 levels deep; the COD payback thread is in Delivery.
   - **Store posts**: Chic's post (price + photo, author = the verified store). Promo Nabeul's post reuses Chic's **registered** photo → public fact on the photo ("registered original of instagram chic.store.demo") and Chic's owner got a "photo used elsewhere" notification.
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
   - Live version (worker running): as a buyer, file a claim as in step 5 with a clear chat screenshot that shows the reported number or `@handle` → the worker runs the same checks; all required checks pass and confidence ≥ 0.9 → published at once.
   - Compare: as `moderator`, `POST /moderation/claims/{id}/ai-checks` on the Electro label-word claim (cheat sheet "Step 5") → the word "Arnaque" fails facts-only wording, so it would never be fast-tracked (re-checks never fast-track).
   - The seed has no AI key: the deterministic checks + the moderator's final review decide. With a key, Gemini also reads the screenshots and must agree. **The AI never blocks, dismisses, judges or sets outcomes.**

15. **The AI learns (dashboard)**, as admin (your number):
   - `GET /ai/admin/overview` (providers, models, predictions today, fast-track numbers: 1 claim waiting for final review).
   - `GET /ai/admin/models/claim_type/versions` → already **2 versions** (seeded): v1 (2 weeks ago) learned only from the example files; v2 (last night's retrain) also learned from real labels: the types moderators approved on the demo claims + 5 examples a moderator taught (`GET /ai/admin/models/claim_type/examples`: Derja, Arabizi, French). Compare `samples_real`, accuracy and macro-F1 per version, and the note (why v2 was activated or kept inactive).
   - Teach it more: `POST /ai/admin/models/claim_type/examples` `{"text": "...", "label": "..."}` (a Derja/Arabizi sentence) → `POST /ai/admin/models/claim_type/retrain` → a **new version**, activated only if it doesn't do worse (else kept inactive, with the reason). Rollback: `POST .../versions/{v}/activate`.
   - Try it: `POST /ai/admin/models/claim_type/predict` → label, confidence and the words that drove it.
   - `GET /ai/admin/router` → per task who answered (local model / external teacher / rules), the share handled locally and the agreement with the teacher. `GET /ai/admin/predictions` → every AI output with model and version.

16. **Assistant** (signed out, then as `buyer_problem`): `POST /ai/assistant` `{"message": "kifech na3mel réclamation?"}` → answer + buttons to the right pages + `engine` (internal / external / rules). Signed in: "where do I stand?" → only their own state (open claims, deadlines, notifications). `POST /ai/assistant/feedback` `{"message_id": "...", "helpful": true}` feeds the learning.

17. **Watcher** (admin): `GET /ai/admin/watcher` → one open alert, seeded on purpose (cheat sheet "Step 17"): a **claim spike** on Electro Bizerte: 3 different buyers filed claims about it in the last 24 h, and none in the 14 days before. The seed gives every claim a realistic filing date, so this is the only alert. `POST /ai/admin/watcher/run` → it checks again and finds the same thing (no new alert). It also looks for vote rings (their votes stop counting), new-account filings on one target, stuck jobs and backlogs. `GET /ai/admin/briefing` → a short summary; `POST /ai/admin/watcher/{id}/resolve` with a note. Staff only, never public. Seed shortly before the demo: the spike is counted over the last 24 h.

18. **A new store: verify, prepare, open** (web app `/setup`, cheat sheet "Step 18"):
   - As `atelier_owner`: the page is locked ("Prouvez que … est à vous", the code to place, six locked actions, what a buyer can already do). "Vérifier ma boutique" opens the window with the code, where to put it and "Vérifier maintenant".
   - As `newshop_owner`: the same page says a moderator is looking at the screenshot. As `moderator`, approve it (scenario 10): `newshop_owner` gets "Votre boutique est vérifiée." in the bell and the page unlocks.
   - As `jasmin_owner`: "Mise en route", two steps done; fill "Les retours", "Passer pour l'instant" on the product → the shutter rises with each step, the live copy of the page on the right builds itself → "Lever le rideau : ouvrir la boutique" → the open screen with the link and its QR code.
   - Live, a store born here: sign up as a store, "Non, elle commence ici", a name and an e-mail → the confirmation e-mail carries a link and a 6-digit code (in the backend log with `EMAIL_PROVIDER=console`) → the tag "Vérifiée sur TrustLinkTN"; a name close to a verified store's (e.g. "Chic Stor") is refused.
19. **Public disputes** (web app `/disputes/<case number>`, cheat sheet "Step 19": the seed prints every
    case number, they change with each seed):
   - Signed out, open the *Vérifié, issue du modérateur* case (Mode Sfax): the band (state, five steps,
     clock), the claim, then VÉRIFICATION and TOUR 1, masked numbers and names as dark bars, proofs P1… (a
     proof without a confirmed masked copy says "en attente de masquage"), the moderator's decision with its
     written reason, the store's other disputes. Nothing names the buyer: "Acheteur".
   - Open the *Non vérifié* (Promo Nabeul) and *Revue finale* (Montres Sousse) cases: same page, other state
     badge; neither counts in the store's level yet.
   - As `mode_owner`, open the same Mode Sfax link: "Réclamations sur votre boutique", the originals,
     "Originaux / Vue publique", and "Faire appel" (7 days, once). As the reporter of an open dispute whose
     turn it is: the composer (proof required, "Aperçu public" before publishing, label words refused).

20. **The home** (web app `/home`):
   - Signed out: the public disputes grouped by day, the three states, masked names and numbers, "Voir plus"
     (the thread in short) and "Ouvrir"; the platform chips ("Sociétés de livraison" shows ColisExpress);
     the hub: a store link answers in one line, a number only opens Vérifier (its report is private).
   - As `buyer_amira`: the first-visit card ("Compris" hides it for good), "Pour info", the agenda, the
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
    follow live; close and come back: the draft waits in Mes litiges ("Reprendre"). Send → the new dispute.
24. **A post** (web app `/posts/<id>`, open one from the home's Communautés view): readable signed out; as
    `buyer_amira` on her question about Chic Store: "Votre publication", the accepted answer, follow, reply;
    "Traduire" on a Derja comment (the AI keys are empty: it says the translation is not available).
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
    cette commande"). On a delivered order, "Oui, je l'ai reçu" from the list, then "Comme sur la photo ?".
30. **The store's side** (as `chic_owner`, `/dashboard/orders`): tabs with counts, "à encaisser"; open Amira's new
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
    "Contacter un modérateur" → "Un bug ou une idée" skips "Lequel". As `moderator`, `GET /api/v1/admin/tickets`
    shows the queue (screens come with slice 10). The seed's cheat sheet (Steps 22-23) lists the conversations and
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
    promo store's owner: its "NIKE AIR 42" post is not in her feed, it is in a signed-out feed), "Mes données"
    (Préparer une copie: needs the worker; the link lasts 72 h), "Supprimer mon compte" (type the nickname: the
    button stays off for any other word; never run it on a demo persona — on a fresh account, sign in again and the
    welcome says "Votre compte est revenu").
39. **A store's settings** (`/settings/shop`, as `chic_owner`): the business number and its SMS change, the name
    locked by the verification, "Mettre la boutique en pause" (the Marché window then says nobody can order, the
    basket shows it; turn it off again), Confidentialité ("sans clic" puts the number on the store page; public
    questions off sends questions to "Écrire à la boutique"), Vente et livraison (pick-up, own delivery), the morning
    summary in Notifications. Close the store only with a reopen right after (30 days, an SMS code).

40. **Ma boutique › Aujourd'hui** (`/dashboard`, as `chic_owner`): the four tiles, the queue on its time ruler (an
    order that cancels itself tonight, Karim's order to Gabès with its "Appeler" reminder, "tout s'est bien passé ?",
    Mehdi's dispute to answer, a question, reviews, low stock); Ctrl K and type "robe" or an order's reference.
41. **Livraison** (`/dashboard/delivery`): L'argent (the cash ColisExpress holds, one parcel delivered 10 days ago
    shown apart; "Payé" on it), Retours ("Le colis est revenu"), En route, the zones.
42. **Réputation and Réglages**: the public tier and six months of facts, answer a review in place; Réglages › Règles:
    turn "Confirmer toute seule si le produit est en stock" on, order as a buyer: the order arrives confirmed (turn it
    off again after).

43. **Analyse** (`/dashboard/analysis`, as `chic_owner`): 30 days of orders against the period before, the hours;
    "Où est-ce que je perds de l'argent ?" (Gabès: 1 parcel of 3 came back, the "appeler avant" rule on), "Qu'est-ce
    qui se vend ?"; Audience: people, places, governorates with "moins de 5", what people do. Never who.
44. **Marché** (`/dashboard/market`): Les prix (the dress 7 % above the median, Mode Sfax's 82 DT dress just went
    under: the alert is in the bell), La demande (what finds nothing), Veille (Mode Sfax and Promo Nabeul's news),
    Hashtags.
45. **Produits › Stock** (`/dashboard/stock`): type a quantity for the beige XL (4 people wait) and "Enregistrer la
    réception": they are told. Sorties: the product scheduled in 3 days.

46. **Visite guidée** (`/dashboard`, as `chic_owner`, "Visite guidée" next to the store's chip): nine steps, one per
    tab; "Suivant" opens each tab with its step at the bottom.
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

- **P1 The five tabs**: Accueil (both feeds), Vérifier, the red "+" (a claim), Communautés, Profil; the counters
  on the tabs are the website's (`/me/counters`). Switch the phone to Arabic: the whole app turns right-to-left.
- **P2 Check before paying** (Vérifier, signed out then as `buyer_amira`): paste a store link → the store's facts;
  type `52 610 202` → the corroborated history (signed in only); share the result with the phone's own sheet.
- **P3 A claim from the camera** (the "+", as `buyer_amira`): "Une boutique", take a photo of the screen with the
  camera (a claim needs a photo), the story, send → its case number; it shows in Mes litiges at once.
- **P4 A shared link opens the same page**: share a public dispute from the website, open the link on the phone
  (`/disputes/<case number>`): the same thread, masked copies only.
- **P5 Order and follow it** (Marché › a product › "Commander", as `buyer_amira`): the basket per store, the order
  slip, then Mes commandes › the order's steps; the conversation of the order in Messages.
- **P6 The store on the phone** (`chic_owner`, Profil › Ma boutique): Aujourd'hui, the Commandes board, answer a
  buyer in Messages with a ready reply; the facts record of `/stores/chic-store` stays the one TrustLinkTN keeps.
- **P7 Same rules everywhere**: write a phone number or a label word in a community post on the phone → the same
  refusal and the same "file a claim" path as the website.

## Moderator scenes
The moderators' morning (`backend/app/demo/moderation.py`): every queue of `/moderation/<section>` holds a few
items. Sign in as `moderator` (20 400 100) unless a line says `admin` (20 400 300) or `moderator2`. The seed's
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
