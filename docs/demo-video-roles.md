# Demo film by roles: storyboard

A new demo film of TrustLinkTN, recorded fresh from the running product with the framework of
`frontend/scripts/demo-video/` (`lib.mjs`: visible cursor, gliding mouse, key-by-key typing, `recordScene`, cards,
ffmpeg). It is watched alone, without a voice-over, by the student's supervisor: every scene carries an English
label that says what happens and why it matters. Three parts, one per role: BUYER, STORE, MODERATOR (short).
Target 6:55 (6 to 8 minutes allowed).

Written 2026-10-21 against the stack of that day (website build on :3100, API on :8001 with the database
`trustlink_e2e`, the phone app's web build on :8081, seeded with `--guide-seen`). Every page, selector and
seeded entity below was checked that day in the e2e specs (`frontend/e2e/*.spec.ts`, `mobile/e2e-web/*.spec.ts`),
in the API and, for the parts the specs do not cover, by opening the page in Playwright (section 8).

## 1. Structure and timing

| # | Part | Target | Share |
|---|---|---|---|
| 0 | Opening card | 10 s | |
| 1 | BUYER: role card 4 s + 7 scenes | 184 s | 44 % |
| 2 | STORE: role card 4 s + 6 scenes | 164 s | 40 % |
| 3 | MODERATOR: role card 4 s + 2 scenes | 49 s | 12 % |
| 4 | Closing card | 8 s | |
| | **Total** | **415 s (6:55)** | |

**Opening card (10 s).** Title TrustLinkTN. Two sentences: *Evidence-backed reporting for Tunisian online commerce:
buyers report stores, stores report buyers, each claim a dispute thread with a right of reply.* *Facts only, never
labels: an AI proposes, a moderator decides.* Then the three roles side by side: BUYER · STORE · MODERATOR.

**Role cards (4 s each, one at the start of each part).**
- *You are the BUYER:* you check a store before paying, keep your proof, and get a right of reply.
- *You are the STORE:* you prove the page is yours, sell with payment at delivery, and answer with proof.
- *You are the MODERATOR:* the AI proposes, you decide; the reported target must appear in the evidence.

**Closing card (8 s).** *TrustLinkTN: facts, evidence, a right of reply.* *Buyers check and report. Stores prove
and answer. Moderators decide.* Small line: *Demo data: invented stores and people (ColisExpress is fictional).*

## 2. Conventions for the recorder

- **Role badge.** A small fixed chip, top right, injected by `context.addInitScript` (like the cursor in
  `lib.mjs`): `BUYER`, `STORE` or `MODERATOR`, flag red text on white, Space Grotesk, hidden on cards. It stays on
  every page of the part, website and phone app.
- **Labels.** A lower-third overlay injected in the page (not a full-screen card): a title of at most 6 words and a
  line of at most 16 words, English, with the product's French page names (Vérifier, Mes litiges, Revue finale,
  Ma boutique, Marché...). It fades in at the moment given below, stays about 3 s while the action continues, fades
  out. Add `stage.label(title, line)` to `lib.mjs`; the existing `stage.card` keeps serving the mid-scene persona
  switches (2.2 s).
- **Sign-in.** `stage.switchTo(persona)` (`POST /api/v1/dev/login-as`), as today. Fresh accounts are created on
  screen through `/sign-up`; their codes are read from `GET /api/v1/dev/inbox?limit=50` (an SMS: the 6 digits in
  `text` of the item whose `to` ends with the number; an e-mail: the 6-digit line of the item without a URL on it,
  as `e2e/setup.spec.ts` reads it). A fresh number is `2` + the last 7 digits of the clock (never a persona's);
  a fresh nickname is at most 20 characters.
- **The guide.** The seed closed it for the 40 demo accounts. A fresh account gets the welcome window on its
  first page: install `page.addLocatorHandler(getByTestId("guide-welcome"), click getByTestId("guide-dismiss"))`
  before the sign-up scenes, as `closeGuideWhenItOpens` does in `e2e/fixtures.ts`.
- **Ids read at run time, never pasted.** Case numbers, order references, evidence ids and queue rows are found
  through the API or by their title on the page (the seed changes them). The only fixed inputs are the seed's own:
  persona keys, store links, phone numbers, product names, the live-claim kit in `data/demo-live/`.
- **Look.** Website 1440x900, light theme, French; phone app 375x812 scaled and centred as today. The film keeps
  `assemble.mjs` (opening card, scenes in order, closing card, `chapters.txt`).

### Pacing rules

- Typing at 28 to 35 ms per key (`type(..., { delay: 30 })`); long texts are typed, never pasted, but kept short.
- Cursor travel capped at 450 ms per glide (`glide(..., { ms })`), no detours; a click follows a glide within 200 ms.
- No waiting on screen: wait on the exact element that proves the step (`waitFor` on a test id or text), never a
  fixed sleep for a page to load; `goto` with `settle` of 500 ms at most.
- A hold of about 2.5 s on every result the viewer must read (a report, a card, a slip, a decision); 1 s on
  intermediate states; nothing else is held.
- Scrolling in bursts of 300 to 400 px, one burst per thing to show.
- A label never stops the action: it overlays the next 3 s of movement.
- A scene that must wait for the worker (the OCR of a screenshot, the automatic checks) waits on the element
  that changes, with a 40 s ceiling, and goes on either way.

## 3. Data independence

The three parts use different seeded entities or fresh accounts, so they can be developed in parallel and re-taken
without touching each other. Nothing in one part relies on a change made by another part.

| Part | Signs in as | Seeded data it uses | Fresh data it makes |
|---|---|---|---|
| BUYER | a guest; a fresh buyer; `buyer_amira` | BestDeals `tiktok.com/@bestdeals.tn.demo`; the live-claim kit (`bijoux.hammamet.demo`, a store with no claim yet); Mode Sfax's decided dispute (`respondent.name` Mode Sfax, `status` closed_by_moderation); Safa Créations' product *Pochette brodée main, motif jasmin* (a store nobody else uses); `instagram.com/chic.store.demo` read-only on the phone | a buyer account; one claim; one order at Safa Créations; one community post |
| STORE | a fresh store; `chic_owner` | the number `29 510 107` (buyer_problem's two refused parcels); Chic Store's board: the Marché order in *À confirmer* (Youssef's shirt to Sfax, `ORD-6CKY8V` at seed time); Chic Store's open public dispute (`respondent.name` Chic Store, `turn_holder` respondent, `TL-2026-0723` at seed time) | a store account (born here), its set-up and opening, one product; one order confirmed and shipped, one phone display logged; one private claim about a buyer; one public reply |
| MODERATOR | `moderator` | the submitted claim *Casque payé, jamais reçu* (Electro Bizerte, two files, no failed check); the evidence file with exactly one AI-proposed zone *Nom* (the chat of *Chaussures reçues en 41 au lieu de 43*, `suggested_boxes.length === 1` in `GET /moderation/evidence/to-review`) | one claim approved; one masked copy published |

Why it holds: the buyer never orders from Chic Store and never touches Chic's disputes; the store answers a
dispute the moderator never opens (it is in the *Revue finale* queue, but scene M1 takes a *submitted* claim by
title); the buyer's new claim and the store's new buyer claim add rows to the moderator's queues, which is why M1
and M2 find their items by title and by id, never "the first row". The fresh accounts use new numbers at every
run, so the sign-up scenes can be re-taken on the same seed.

**Scenes that change data:** B2, B3, B5, B6, S1, S2, S3, S4, S5, S6, M1, M2. B1, B4, B7 only read. On one seed,
B2, B5, B6, S1, S2, S3 can be re-taken (new number, new order, new post, new store); B3, S4, S5, S6, M1, M2 need
a reseed first (the claim exists, the order is shipped, the reply and the masked copy are published, the claim is
approved). Record order inside a part: as numbered. Across parts: any order.

## 4. PART 1: BUYER (184 s)

### B1. Check a store before paying (25 s)

Persona: nobody (signed out). Pages: `/` then `/check`.

1. `/`. In *Lien de boutique ou numéro* type `tiktok.com/@bestdeals.tn.demo`, Enter. The console answers
   *Signalements corroborés*. Hold 2.5 s.
   Label: **Check before you pay** / *No account needed: the level describes the evidence, never the person.*
2. Tab *Réponses* (1 s), tab *Historique* (1.5 s: the former handle `@bestdeals.demo` gives the same report).
3. Link *Rapport complet* → `/check` report, *EN BREF*. Click *Pourquoi ce niveau* → the block *RÈGLE*. Hold 2.5 s.
   Label: **Why this level** / *Reviewed claims from independent buyers and the store's answers: the rule is written down.*
4. Escape. Scroll to the photos line (`photos-line`): the same photos seen on other stores. Hold 2.5 s.
   Label: **Photos seen elsewhere** / *The listing's photos also appear on other stores: a fact, not a verdict.*

### B2. Sign up (22 s)

Persona: a fresh buyer, created on screen. Page `/sign-up`.

1. *Numéro de téléphone* ← a fresh number; *Recevoir le code par SMS*. The recorder reads the SMS code in the dev
   inbox; type it in *Code reçu par SMS*. The region *Votre profil* opens.
2. *Nom complet* `Nadia Ben Salah`, *Pseudo* `nadia.<clock base36>` (the line *Disponible* appears), *E-mail*
   `<pseudo>@exemple.tn`, *Mot de passe* and *Confirmer* `jasmin-Mer-47`. Leave *Vous êtes* on *Acheteur*.
   Label (when *Disponible* shows): **An account in one minute** / *A Tunisian number, SMS-confirmed before the account exists; name and e-mail stay private.*
3. *Créer mon compte* → heading *Bienvenue, @nadia…* (the guide's welcome is dismissed by the handler). Hold 2.5 s.
4. Mid-scene card: *Now: Amira, a buyer with history* (2.2 s). `switchTo("buyer_amira")`.

### B3. Report a store with evidence (40 s)

Persona: `buyer_amira`. Page `/disputes/new` (the claim window, `claim-window`).

1. *Une boutique* is selected. *Lien de la boutique* ← `https://www.instagram.com/bijoux.hammamet.demo/`, Enter: the
   public card (`claim-preview`) shows the store.
2. *Racontez avec vos mots* ← `Commandit coffret bijoux argent 64 DT. Khallast 64 DT 3al D17. 6 ayyem w ma jani chay,
   ma3adech yjawbou.` *Titre* ← `Coffret bijoux payé par D17, rien reçu après 6 jours`. *Date de l'incident* ← six
   days before the seed, typed as DDMMYYYY. *Montant* ← `64` (the amount the files show: every automatic check
   passes). Type *Payé, rien reçu*.
   Label (when the preview shows): **A claim needs evidence** / *At least one screenshot or photo; the public card masks names and numbers by itself.*
3. In *Ce qui est demandé* (`claim-wanted`): *Ajouter : Conversation* ← `data/demo-live/1-conversation-bijoux-hammamet.jpg`;
   *Ajouter : Preuve de paiement* ← `data/demo-live/2-paiement-d17.jpg`. Wait until *Lecture de la capture…* is gone.
   Label: **The window says what helps** / *Each claim type lists the proofs that help: the conversation, the payment, the parcel.*
4. Hover the public card 2.5 s (the number and the name are already masked). Tick *J'ai compris qui verra quoi*.
   *Envoyer la réclamation* (`claim-send`) → *RÉCLAMATION ENVOYÉE* (`claim-sent`). Hold 2.5 s.
   Label: **Sent, nothing can be deleted** / *Claim entries are immutable: a claim is a dispute thread, not an accusation.*
5. *Voir le litige* → the dispute page with the title. (B4 continues on it.)

### B4. Follow the dispute (22 s)

Persona: `buyer_amira` (continues). Pages: the new dispute, `/disputes`, one decided public dispute.

1. The band: the state (*Revue finale* when the checks passed, otherwise *Non vérifié*), the steps, the store's
   deadline; the story; the proofs *en attente de masquage*. Hold 2.5 s.
   Label: **Public within seconds, weight zero** / *Non vérifié or Revue finale: visible now, counted only once a moderator has verified it.*
2. `/disputes` (Mes litiges): the four counts, the new row in its group. Hold 2 s.
   Label: **Mes litiges follows every claim** / *Numbers, deadlines, drafts: the buyer always sees where each claim stands.*
3. `/disputes/<case>` of Mode Sfax's decided dispute (found through `GET /public/disputes`: `respondent.name`
   Mode Sfax, `status` closed_by_moderation). Scroll to the store's reply with its proofs, then to
   *DÉCISION DU MODÉRATEUR* and *Raison écrite*. Hold 2.5 s.
   Label: **The store answered, a person decided** / *The reply sits next to the claim; the decision has a written reason, never "won".*

### B5. Order on the Marché (38 s)

Persona: `buyer_amira`. Pages: `/market`, the product window, `/checkout` (own tab), `/orders`.

1. `/market`. Sort *Prix ↑* (1 s), then *Nouveautés*. Hold 2 s.
   Label: **Marché: neutral, paid at delivery** / *Sorted by date or price, never "recommended"; no money passes through the site.*
2. Search `pochette` (`market-search`, Enter). *Ouvrir Pochette brodée main, motif jasmin* (`Ouvrir …` button).
   The window (`product-window`): the store Safa Créations with its facts line and *Son rapport complet*. Hold 2 s.
   Label: **The store's facts travel with it** / *Every product shows its store's record: reports, orders received, answers to buyers.*
3. *Couleur* ← `rouge` (the `free-option` control). *Commander* (`order-now`) → a new tab `/checkout?store=…`
   (`adopt` it, as scene 11 does today).
4. Delivery: the first mode radio; *Gouvernorat* `sfax`; *Ville* `Sakiet Ezzit`; *Adresse* `route de Tunis, km 4`;
   *Pour qui* `Amira B.`; *Suivant*. The step *Ce que la boutique verra*: hold 2.5 s, tick the consent
   (`checkout-consent`), *Suivant*.
   Label: **Consent before the store sees you** / *The store sees the phone and address for this order only; every display is logged.*
5. Tick the commitment (`checkout-commitment`), *Confirmer* → `checkout-done`, the slip with its stamp
   *Commande passée* and the reference. Hold 2.5 s.
   Label: **One order, one shared record** / *The slip is the record of both sides; the courier collects the total at the door.*
6. Back on the main tab, `/orders` (Mes commandes): the four facts, the new order under *En attente*. Hold 2 s.

### B6. Post in the communities (18 s)

Persona: `buyer_amira`. Page `/home?feed=community`.

1. The composer: *Titre* ← `Pochette brodée : délai de livraison vers Sfax ?`; *Détails* ←
   `Appelez-moi au 22 123 456 pour en parler`. The live check (`text-check`) says *Pas de numéro ni d'étiquette
   ici*, the button *Poser la question* stays off. Hold 2.5 s.
   Label: **No numbers, no labels** / *Communities talk about facts and questions; an accusation becomes a claim with evidence.*
2. Ctrl+A, retype `Quelqu'un a déjà commandé chez Safa Créations ? Livraison en combien de jours ?` The check
   disappears. *Poser la question* → the card (`post-card`) with the title appears. Hold 2 s.
   Label: **A question, not an accusation** / *Posts never name or rank people; reactions never touch a store's facts.*

### B7. The phone app (15 s)

Mode `phone` (375x812, `http://localhost:8081`), signed out. Screen `/check`.

1. `verify-input` ← `instagram.com/chic.store.demo`, `verify-run`. The report (`store-report`): the tier
   (`report-tier`), the brief ending *Vous décidez.* (`report-brief`). Hold 2.5 s.
   Label: **The same rules on the phone** / *One API, one record: the app checks a store with the same facts.*
2. `report-why` → *RÈGLE*. Hold 2 s. Scroll one burst to the report rows (`report-row`). Hold 1.5 s.

## 5. PART 2: STORE (164 s)

### S1. Sign up as a store and get verified (40 s)

Persona: a fresh store born on TrustLinkTN, created on screen. Pages `/sign-up`, then `/setup`.

1. `/sign-up`: number, SMS code, *Votre profil* (as B2, typed fast).
2. *Vous êtes* → *Boutique*. The question *Votre boutique a-t-elle déjà une page ailleurs ?* → *Non, elle commence
   ici*. *Nom de votre boutique* ← `Atelier Zitouna Sfax` (*Bon nom pour l'instant.*; a name close to a verified
   store's would be refused).
   Label: **Two kinds of store** / *A page elsewhere: a code in its bio. A store born here: its confirmed e-mail.*
3. *Nom complet* `Zitouna Ben Amor`, *Pseudo* `zitouna.<clock base36>`, *E-mail* `<pseudo>@exemple.tn` (its help
   says it is required for a store born here), password, *Créer mon compte*.
4. *Confirmez votre e-mail*: the name, the masked e-mail, the start limits (*5 commandes en cours au plus…*).
   Hold 2.5 s.
   Label: **Until verified, a buyer's rights** / *A store account can buy, not sell, until its ownership is proved.*
5. Link *Plus tard* → `/setup`: the hero *Confirmez votre e-mail : Atelier Zitouna Sfax sera vérifiée.*
   *Vérifier ma boutique* → the dialog *Vérifier votre boutique*. The recorder reads the 6-digit code of the
   sign-up e-mail in the dev inbox; type it in *Chiffre 1 sur 6*. The dialog says *Atelier Zitouna Sfax est
   vérifiée sur TrustLinkTN.* Hold 2.5 s.
   Label: **Vérifiée sur TrustLinkTN** / *Confirmed number plus confirmed e-mail: the tag says where the proof comes from.*
6. *Passer à la mise en route* → *DÉVERROUILLÉ*, *Encore 4 étapes avant d'ouvrir*.

### S2. Mise en route and the opening (25 s)

Persona: the same fresh store (continues on `/setup`).

1. Step *L'enseigne*: *Votre boutique en une phrase* ← `Robes et chemises en lin cousues à Sfax.`; radio
   *Je fabrique*; checkbox *Fashion*. The counter reads *Encore 3 étapes*.
   Label: **Mise en route: four steps** / *Tagline, delivery, returns, a first product; the shop front fills itself as you answer.*
2. Step *La livraison*: radio *Sfax*; checkbox *Un transporteur*; radio *… DT partout*. Step *Les retours*: radio
   *Échange à 7 jours*. Step *Un premier produit*: *Passer pour l'instant* (S3 makes the product in the full
   editor). The button reads *Lever le rideau : ouvrir la boutique*; the shop front's shutter is up.
3. *Lever le rideau* → *Atelier Zitouna Sfax est ouverte.*, *Voir ma page*, the QR code. Hold 2.5 s.
   Label: **The shutter goes up** / *The store page exists from day one, with a facts record kept by TrustLinkTN.*

### S3. Post a product (25 s)

Persona: the same fresh store. Page `/dashboard/products` (Ma boutique › Produits).

1. *+ Produit* (`new-product`) → the editor (`product-editor`). Step *Photos*: `photo-input` ←
   `backend/app/demo/photos/robe.jpg`.
   Label: **A product in eight steps** / *The draft saves itself; publishing needs a photo and a price.*
2. Step *L'essentiel*: `editor-name` ← `Robe en lin vert olive`; kind *Robe*. Step *Options et stock*: *Vert*, *M*,
   stock `3`. Step *Prix*: `editor-price` ← `75`.
3. Step *Publication*: *Publier* (`editor-publish`) → `editor-status` *En ligne*, the link *Voir sur le Marché*.
   Hold 2.5 s.
   Label: **On the Marché at once** / *No fee, no ranking: the product sits next to every other store's.*
4. Mid-scene card: *Now: Chic Store, a verified store with orders* (2.2 s). `switchTo("chic_owner")`.

### S4. Handle an order (25 s)

Persona: `chic_owner`. Pages `/dashboard/orders`, one order.

1. The board: five columns. Hold 2 s. In *À confirmer* (`board-col-to_confirm`), the Marché order whose row
   (`store-order-row`) names *Chemise en lin blanc* and Sfax (Youssef's; read its reference on the row).
   Label: **Ma boutique: the Commandes board** / *Five columns from À confirmer to Terminées; Marché and outside orders together.*
2. Open it (its link). *Confirmer* (`store-confirm`). `tracking-input` ← `AR99002`; *Remis au livreur*
   (`store-ship`). The steps show the tracking number. Hold 2 s.
   Label: **Confirm, then hand to the courier** / *The tracking number reaches the buyer; the order's steps are the shared record.*
3. *Voir le numéro* → the buyer's phone appears, with the line that the display is logged. Hold 2.5 s.
   Label: **The buyer's phone, on a click** / *Shown only inside a confirmed order, with consent; every display is logged for her.*

### S5. Check and report a buyer (25 s)

Persona: `chic_owner`. Pages `/check`, `/disputes/new?about=buyer`.

1. `/check`: *Lien de boutique ou numéro* ← `29 510 107`, *Vérifier*. The buyer report (`buyer-report`):
   *RAPPORT ACHETEUR*, *Plusieurs signalements*, two rows *Colis refusé ou acheteur injoignable · Sans réponse*,
   *2 boutiques différentes*, *Filigrane* with its code. Hold 2.5 s.
   Label: **A buyer report, private and watermarked** / *Reviewed claims only: count, stores, month, outcome; never the reporter or the evidence.*
2. Link *Signaler cet acheteur* → the claim window on *Un acheteur*. *Numéro de l'acheteur* ← `29 510 107`,
   *Valider*: the private card *SIGNALEMENT PRIVÉ · Pas de version publique*. Hold 2 s.
   Label: **Two-sided: stores report buyers** / *Private, seen by verified stores and by the buyer, who can answer.*
3. Story ← `Commande confirmée par WhatsApp, colis refusé à la porte le jour de la livraison, 7 DT de retour à ma charge.`
   *Titre* ← `Colis refusé à la livraison, retour à ma charge`; the date (any day of the last month); type
   *Colis refusé ou acheteur injoignable*; *Ajouter : Bon de livraison* ← `backend/app/demo/photos/colis.jpg`;
   tick *J'ai compris qui verra quoi*; *Envoyer la réclamation* → *RÉCLAMATION ENVOYÉE*. Hold 2 s.

### S6. Answer a claim with proof (20 s)

Persona: `chic_owner`. Page `/disputes/<case>` of Chic Store's open dispute (through `GET /public/disputes`:
`respondent.name` Chic Store, `public_state` unverified, not answered; `TL-2026-0723` at seed time, *Jupe commandée
en M, reçue en S*).

1. *Réclamations sur votre boutique*; the band with the state and the store's deadline; the buyer's story. Hold 2 s.
   Label: **Your right of reply** / *The store reads the claim, has 14 days, and answers inside the same thread.*
2. The composer (`dispute-composer`) ← `Colis préparé le 03/10 en taille M, comme la commande : l'étiquette est
   visible sur la photo d'envoi. Nous proposons l'échange sans frais.` *Ajouter une preuve* ←
   `backend/app/demo/photos/colis.jpg`. *Aperçu public*: the masked preview. Hold 2.5 s.
   Label: **Proof, then a public preview** / *A reply needs evidence too; names and numbers are masked before it goes public.*
3. *Publier la réponse* → the reply sits under the claim, with its proof. Hold 2 s.

## 6. PART 3: MODERATOR (49 s)

### M1. Review a claim (25 s)

Persona: `moderator`. Page `/moderation/claims?part=submitted`.

1. The queue (*À revoir*): the row *Casque payé, jamais reçu* (`mod-claims-row` by title). Open it. The case
   (`mod-claim-case`): the files strip P1 chat, P2 payment (`mod-claim-strip-file`), the story, *Ce que dit
   l'auteur*.
2. *Vérifications automatiques* (`mod-claim-ai`): *Elle ne décide pas ; vous décidez.* Hover two checks
   (`mod-claim-ai-check`): each cites its file. Hold 2.5 s.
   Label: **The AI proposes, a person decides** / *Checks cite the file and the words they read; no verdict, no label.*
3. The inline tick (`mod-claim-target-inline`) is on because the store was found in P1. *Approuver*
   (`decide-approve`) → the dialog *Approuver la réclamation*: the tick *La cible signalée apparaît dans les
   preuves* (`mod-claim-target-confirm`), one ready reason (`ready-…`). Hold 2.5 s. Confirm
   (`mod-claim-dialog-confirm`).
   Label: **Target seen in the evidence** / *A moderator approves only after confirming the reported store appears in the proofs.*

### M2. Masking before publication (20 s)

Persona: `moderator`. Page `/moderation/evidence/<id>?part=mask`, the id from
`GET /moderation/evidence/to-review`: the `chat_screenshot` whose `suggested_boxes` has exactly one entry (the chat
of *Chaussures reçues en 41 au lieu de 43*: a zone *Nom*, source IA, confidence 0.93).

1. The picture (`mask-image`) and the zone list: the row *Nom · IA · à décider* (`box-row`). Hold 2 s.
   Label: **Masking before anything goes public** / *The AI proposes a zone over a name; the moderator confirms it.*
2. Confirm the zone (its `aria-pressed` button). *Masquée* in `mask-view`: the name is a dark bar. Hold 2 s.
3. *Publier* (`evidence-publish`) → the dialog *Publier ce fichier ?* (*l'original reste privé*) → *Publier la
   copie masquée*. Hold 2.5 s.
   Label: **The original stays private** / *Only the masked copy a moderator confirmed reaches the public dispute.*

## 7. Scene list with target seconds

| # | Scene | Persona | Changes data | Target |
|---|---|---|---|---|
| 0 | Opening card | | | 10 s |
| | Role card BUYER | | | 4 s |
| B1 | Check a store before paying | guest | no | 25 s |
| B2 | Sign up | fresh buyer | yes | 22 s |
| B3 | Report a store with evidence | buyer_amira | yes | 40 s |
| B4 | Follow the dispute | buyer_amira | no | 22 s |
| B5 | Order on the Marché | buyer_amira | yes | 38 s |
| B6 | Post in the communities | buyer_amira | yes | 18 s |
| B7 | The phone app | guest, phone | no | 15 s |
| | Role card STORE | | | 4 s |
| S1 | Sign up as a store, get verified | fresh store | yes | 40 s |
| S2 | Mise en route and the opening | fresh store | yes | 25 s |
| S3 | Post a product | fresh store | yes | 25 s |
| S4 | Handle an order | chic_owner | yes | 25 s |
| S5 | Check and report a buyer | chic_owner | yes | 25 s |
| S6 | Answer a claim with proof | chic_owner | yes | 20 s |
| | Role card MODERATOR | | | 4 s |
| M1 | Review a claim | moderator | yes | 25 s |
| M2 | Masking before publication | moderator | yes | 20 s |
| 4 | Closing card | | | 8 s |
| | **Total** | | | **415 s (6:55)** |

## 8. What was checked on 2026-10-21, and the risks

- Pages and selectors: `landing`, `verify`, `signup`, `signin`, `claims`, `dispute`, `market`, `orders`,
  `communities`, `post`, `setup`, `catalogue`, `dashboard`, `moderation-claims`, `moderation-evidence` specs; the
  app's `check.spec.ts`; the scenes 01, 05, 06, 07, 10, 11, 13, 15 of the old film (same flows, same ids).
- Seeded data, read in the API that day: the public disputes list (Chic Store's `TL-2026-0723`, turn with the store,
  deadline 2026-10-31; Mode Sfax's `TL-2026-0710` decided with a written reason); Chic Store's board (`ORD-6CKY8V` in
  *À confirmer*, deadline the same night; `ORD-9AY23M` to Gabès in *À préparer*); Amira's claims (0715, 0721, 0709:
  none touched by the store or the moderator); the submitted queue (*Casque payé, jamais reçu*, no failed check,
  unassigned); the evidence queue (46 files, two with proposed zones: one with a single zone *Nom*); Safa Créations'
  clutch (orderable, one free option *Couleur* rouge / bleu nuit, store slug `safa-creations`, tag *Vérifiée sur
  TrustLinkTN* on its page).
- Opened in Playwright on the live site: the claim window on *Un acheteur* (its fields, the private card, *Ajouter :
  Bon de livraison / Conversation*), the buyer report as `chic_owner` (two rows, two stores, the watermark code), the
  product editor of a store born here (the eight steps), Safa's store page, the clutch's product window
  (`free-option`, `order-now` enabled).
- Risks to handle in the scene files: the state of the buyer's new claim is *Revue finale* only once the worker ran
  the checks with the amount 64 DT (otherwise *Non vérifié*); the label of B4 covers both. The `À confirmer` order
  cancels itself at its deadline: S4 reads the board at run time and takes any Marché order of the column. A fresh
  account's guide welcome is closed by the locator handler. The free option of the clutch is a `free-option` control,
  not an `axis-*` button: click *rouge* by its name.
