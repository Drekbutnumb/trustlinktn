# Open questions for the user

Collected during the build (user, 2026-10-05: "if you have questions, collect them for later").
Each has the choice taken for now, so nothing waits. Answer any time; one line is enough.

## Section 2 — public disputes
1. **Turns per side:** 3 reply turns each, then a moderator decides (setting `thread_max_rounds_per_side`).
   Keep 3?
2. **An open settlement proposal does not block writing.** The drawing greys out the composer while a
   proposal is open; the backend lets both sides keep writing. Keep it open, or block until accepted /
   refused?
3. **"Non vérifié" even when the AI disagrees on the type or did not read an image:** only the fast-track
   ("Revue finale") stops. The rule "the AI never gates publishing" says so. Confirm?
4. **Proofs added from the reply box get the evidence kind "other"** (labelled "Preuve"). Should the writer
   pick a kind (conversation, receipt, photo…) like in the claim window?

## Section 3 — home
5. **"Pour vous" tab of the public disputes:** it has no backend sort yet, so the feed opens on "Récents".
   What should "Pour vous" mean: the stores you follow first? your platforms? (never a ranking, never paid)
6. **The Marché view** of the home is hidden until the catalogue exists (CAT-6). OK?
7. **Demo communities have English names** ("Fashion", "Ask before you buy") while the drawing shows French
   ("#Avant d'acheter", "#Livraison"). Rename them in the demo seed to French?
8. **"Litiges partagés" tab and sharing a dispute in a post** come with COM-3 (section 5). OK to wait?

9. **Subjects of the week** show as chips with counts; they do not filter the feed yet (the feed API has no
   subject filter). Add one?
10. **"Mes litiges" in the right column** shows only "à vous" until the four numbers exist (CLM-5, section 5);
    the store owner's "Ma boutique" box (facts, orders, trust card) waits for the dashboard. OK?
11. **A community a member proposes** needs an admin decision with a written reason; the admin screen is a
    moderator screen (not drawn yet). Until then, decisions are made through the API. OK?

## Section 5 — claims
12. **Claim drafts are kept on the account** (not only on this device), so a draft started on the phone opens on
    the computer. The build map marked this "ask". Keep it on the account?

14. **Mes litiges "Suivis" tab** (disputes you follow without being a party) is not on the page yet; the API
    exists (`GET /me/followed-disputes`). Add it with the saved page (SAV) or now?
15. **Mes litiges rows show the type and the case number, not the store's name** (the list API has no target
    yet). Add the store name to `GET /me/claims` items?
16. **The post page's "Les règles, en 4 lignes"** are the platform's four rules for every community (the API has
    no per-community rules). Should each community write its own (an admin / animateur field)?
17. **Drawing a mask zone by hand** on a screenshot (the drawing's "draw a zone") is not built: the zones the
    automatic check proposes are applied in one click, and a moderator checks before anything is public. OK?

## Section 6 — catalogue and Marché
18. **The Marché's right column** shows only "Acheter ici, c'est": "Votre commande" waits for orders (section 7);
    "Vos questions aux boutiques", "Enregistrés", "Vus récemment" and "Recherches enregistrées" need list endpoints
    (saved products, my questions) and saved searches (SAV). Build them with the saved page (slice 8)?
19. **The product window's delivery toggles** ("Livraison offerte", "Je livre moi-même", "Échange possible",
    "Retrait en boutique", "Délai de préparation" per product) are not in the API: a product follows the store's
    delivery, plus its parcel size and the governorates it excludes. Add them per product, or keep store-wide?
20. **"Suivies"** (products of the stores you follow) is not among the Marché's sorts yet; and a feed card has no
    description lines (the card API gives no description). Add both?
21. **Search by photo** works in the API (`POST /market/search/photo`) but the page has no "Photo" button yet.
    Add it now or with the final touches?

## Section 7a — orders on the Marché
22. **Reviews as drawn (REV-1)**: stars + "comme annoncé" + text + photos, one store answer, useful votes. Today a
    finished order keeps the four-criteria rating (`POST /ratings`) and "how it went". Replace the criteria with
    the drawn review, or keep both?
23. **The order's "La boutique" card** shows the store's name only; the drawing's facts (confirmed orders, answers
    in, "comme sur la photo" 9 sur 10) come from the store's facts record. Build them with the store page?
24. **"Je ne serai pas là"** (the buyer asks for another day) is not in the API. A message to the store (7b), or a
    real order action that moves the expected day?
25. **A confirmed order cannot be cancelled by the store** (only declined before confirming; returned / not picked
    up after shipping). Add "the store cancels" with a reason code?
26. **"Refusée à la livraison"** exists as a state, but the store's buttons are "Colis revenu" and "Non retiré":
    nothing sets "refused". Merge it into "returned", or add a "Refusé par l'acheteur" button?
27. **The tracking number** is typed once at "Remis au livreur"; it cannot be corrected later. Add an edit
    (logged)?
28. **Two tabs**: the ordering page opens in its own tab; a basket change in one tab shows in the other after a
    reload only. OK for the demo?

## Section 7b — messages and tickets
29. **The order page links to its conversation** in Messages ("Messages avec …") instead of showing the thread inside
    the order page as drawn (one place for conversations). OK, or show the last messages there too?
30. **"Traduire"** needs an AI key; the demo has none, so it says the translation is not available. Show the
    internal Derja normaliser's plain reading as a fallback for the demo?
31. **A suspended account can still file a ticket** (to contest a decision). OK?
32. **An AI draft reply** in a conversation (the drawing has no button for it): add one for stores?
33. **"Dernier message" and unread on the order cards** (Mes commandes): add them to `GET /me/orders`?
34. **The FAQ proposal** (a question asked often becomes a line of the product's FAQ): build with the dashboard?
35. **A ticket about a delivery company** points at it through an id made from its code (no column for a code):
    add a `target_code` column with the moderator screens?

## Section 8a — the store page and the buyer profile
36. **Review authors:** the store page shows the reviewer's nickname (the older public ratings list showed nobody).
    Keep, or show "Acheteur vérifié" only?
37. **"Ouvert par ce compte"** (disputes she opened) is left out of her record: a store could link her to the
    anonymous "Acheteur" of a dispute about it. OK?
38. **"Comment ça s'est passé : un problème"** (a store's "no") counts in the record other stores see inside a
    confirmed order. Keep it, or show only the buyer's own facts?
39. **The store page's composer** ("Publier depuis votre page") and "Ajouter un produit" are not on the page yet
    (posts come from Communautés, products from Ma boutique). Add them?
40. **Buyer photos on reviews** (drawn) are left out: a parcel photo may show an address. Add them after a moderator
    checked the masking?
41. **A store in preparation** has no page, even for its owner: add an owner preview before opening?
42. **The facts' definitions** (finished = the buyer said "reçu"; rating = the mean of the four criteria; delivery
    days = order taken → delivered, over a year): confirm, or change one?

## Section 8b — the settings page
43. **The second number for the delivery person** is per address (the drawing also shows one account-level row). Keep
    it per address?
44. **Quiet hours also hold the alert of a new sign-in** (WhatsApp). Should that alert pass through at night?
45. **The pending e-mail change lives in Redis** (24 hours) instead of the e-mail token table. OK, or a migration?
46. **Changing the e-mail does not tell the old address.** Add a notice to the old one?

## Section 8c — the saved page
47. **One list per saved thing** (the schema keeps one list): is that enough, or should a thing sit in several lists?
48. **A saved dispute is its follow**, so saving also sends "the dispute moved" notices. OK, or keep a silent save?
49. **No route to remove everything no longer for sale at once** (the page would loop over them). Add a bulk route?
50. **"Prix à suivre": the nearest own product is the same category with the closest price** (a jacket can face a
    bag inside "Mode"). Use the close-products search of DSH-6 when it exists?
51. **A saved search never goes into a list** (lists are for products, posts, disputes, stores). OK?

## Section 8b-2 — hidden accounts, data, deletion, a store's settings
52. **A deleted account's number cannot sign up again** (`409 phone_account_deleted`) until a moderator frees it (the
    identity core keeps the number). OK, or let it sign up as a brand-new account at once?
53. **"Mes données" holds JSON only**: her evidence files are listed (kind, date), not copied into the zip. Add her
    own files?
54. **The store's business number shows only with "sans clic" on**: there is no "Afficher le numéro" click route on
    the public page yet. Add one (logged, rate-limited)?
55. **"L'enseigne et le magasin"** (type, hashtags, address, hours, Maps) is edited only in `/setup`, not in
    Paramètres › Boutique as drawn. Add the editor there?
56. **Closing a store removes its products from every basket** (instead of showing them as "plus en vente"). OK?
57. **Reopening goes back to "open"**, never to "paused", and the last delivery mode may be switched off (the store
    then takes no order). OK?
58. **The morning summary counts Marché orders only** (not order-book orders) and goes through the store's "orders"
    group (its outside-the-app sentence says "an order needs your attention"). A sentence of its own?
59. **A hidden account's store posts** leave her feed too (the hide is on the account, not on the store). OK?

## Section 9a — "Ma boutique": Aujourd'hui, Livraison, Réputation, Réglages
60. **"Bien passées" in Réputation = finished orders minus the "pas comme sur la photo" answers.** Use the store's and
    the buyer's "tout s'est bien passé" answers instead?
61. **The tile "Litiges à répondre" also counts the reviews to answer.** Split them?
62. **Cash waiting counts carrier deliveries only** (pick-up and own delivery are paid to the store directly), and
    refused parcels count as returns. OK?
63. **"Payé" and "revenu" are bookkeeping**: they write the audit log, not the order's steps. Show them in the order's
    steps?
64. **Low stock** = less than 3 days of stock at the last 14 days' pace (or ≤ 2 left with no sale). OK?
65. **The zones, hours, type, hashtags and FAQ** are still edited only in `/setup`; Livraison and Réglages link there.
    Add the editors in "Ma boutique"?
66. **No "plus tard" on a task, no counts on the tabs, no right column on Aujourd'hui** yet. Wanted for the demo?
67. **"Confirmer toute seule" is off in the demo seed** (the end-to-end order flow confirms by hand). OK to turn it on
    live during the demo?

68. **The buyer's "fiabilité" line in the queue of the day** (drawn) is left out: the rules show a buyer's record to a
    store only inside a confirmed order, logged. Show it only on confirmed orders' tasks?
69. **"+ Commande hors Marché"** (an order-book order typed by the store) and **"Visite guidée"** have no screen yet.
    Wanted for the demo?
70. **The tile "Vous répondez en"** shows the store's own reply time; the drawn "médiane du Marché" needs every store's
    time. Add it?

## Section 9b — Analyse, Audience, Marché, Veille, Stock
71. **"Vous et votre catégorie"** (my reply time, delay and "comme sur la photo" against the category's median) is
    drawn but not built: it needs every store's numbers by category. Add it?
72. **The preparation delay** (24 / 48 / 72 h in Réglages) has no field yet. Add one (and show it to buyers)?
73. **Product views grow one row per view** (no daily totals, no purge). Add a nightly job (keep totals, drop rows older
    than 90 days)?
74. **Return reasons**: done on 2026-10-06: a shipped order shows "Livré" and "Le colis est revenu" with a reason (the six codes of the setting), written in the move's note as "reason: <code>". The order book (orders typed by the store) has no such screen yet.
75. **Close products use names and categories** (no photo or text embeddings, the AI keys are empty on purpose). OK
    for the demo?
76. **"Comme sur la photo" is empty for Chic Store in the demo** (no finished Marché order with an answer). Seed one?
77. **Only the Marché records views** (feed, search, product window); the store page and community posts do not yet.

## Section 9c — answered by building what is drawn (2026-10-07; choices taken, change any of them)
- **5** "Pour vous" = disputes about stores I follow, ordered from or saved, then stores of my communities' categories,
  newest first inside each group. **9** subjects of the week filter the feed. **14** "Suivis" built in Mes litiges.
  **15** Mes litiges rows say the store or company; a person is never named in a list.
- **18** the Marché's right column: my questions to stores, seen lately, links to saved things and saved searches.
  **19 / 72** delivery terms per product (preparation delay, free delivery, exchange, own delivery, pick-up; null = as
  the store). **20** "Suivies" sort + card excerpt. **21** photo search button.
- **23** the order's "La boutique" card shows three facts (finished orders, reply time, as pictured). **24** "Je ne
  serai pas là": an order event + a message to the store; the expected day changes only by the store. **25** the store
  can cancel a confirmed order with a reason code. **26** "Refusé par l'acheteur" button sets the refused state.
  **27** the tracking number can be corrected (logged). **33** last message + unread on order cards.
- **34** FAQ proposals from questions asked 3 times in 30 days. **39** owner's "Ajouter un produit" and "Publier
  depuis votre page". **41** an owner preview of a store in preparation. **44** a new sign-in alert passes quiet hours.
  **46** the old e-mail is told. **49** "Retirer tout ce qui n'est plus en vente". **53** her own evidence files in
  her data export (capped at 200 MB). **54** "Afficher le numéro" (logged, rate-limited).
- **66** no right column on Aujourd'hui: the drawing's right side is only the language / theme / bell controls.
  **69** "+ Commande hors Marché" and "Visite guidée" built. **70 / 71** "Vous et votre catégorie" built (under 5
  stores: no median). **73** views folded after 180 days. **76** Chic Store has two finished orders with an answer in
  the demo. **77** the store page and community posts record views too.
- **22** reviews as drawn are built (stars, "comme annoncé", text, photos a moderator checks, "utile"); the older
  four-criteria ratings stay readable as they are (both shapes live together: say if the old ones should go).
  **72** also a store-wide default delay in Réglages (the drawn chips): a new product starts with it.
- **New 9c choices to confirm:** (a) 15 notices that stayed in the app (ticket answered / status, content
  removed / hidden / restored / report decided, community proposal / animateur, product approved / refused / removed,
  store verified / refused, data export ready) now also reach people outside it (WhatsApp / e-mail, by their groups);
  one line in `notification_groups.json` (`bell_only`) puts any of them back in the bell only. (b) A number a moderator
  frees after an account deletion signs up as a new account, and the reports about that number stay with the number.
  (c) A video's suggested faces are a record for moderators (a video is never public and cannot be masked); its
  publish does not wait for them.
- **55 / 65** the set-up's editors now open in place: "L'enseigne et le magasin" in Paramètres › Boutique, the zones and
  fees in Ma boutique › Livraison › Zones (same fields and saving as `/setup`).
- Still open: 68 (no buyer line on the board), the moderator screens (draw first).

## Slice 10 — the moderator pages (2026-10-07; choices taken, change any of them)
- No moderator drawing: built in the look of "Ma boutique" (frame, colour groups, density). A drawing can still come.
- Desktop first; the phone version later.
- Done the same day (2026-10-07): the AI checks, the brief (summary, timeline, plain reading with the glossary's
  words), a model version's note and the AI admin texts come with a code + values, worded in fr / ar / en; the lookup
  lists (claim types, outcomes, evidence kinds) have their words in three languages in the database (migration 0044,
  edited in Système › Listes); the prediction log no longer masks dates as numbers; an author's own deletion is its
  own fact; the ticket audit stores codes; a review photo has its "waiting since" date; GET /admin/staff lists the team;
  the demo has a deleted account, a ticket about a reported message, a screenshot with an AI name box.
- Still English from the API: the fast-track and router reasons, the parts the external AI writes (it is asked in
  English), POST /ai/summarize-claim, the AI notes on community reports. The community filter still reads an ISO date or an 8-digit
  amount as a phone number (services/community/filters.find_phone_numbers).
- Words picked for the lookups (check them): evidence kind "other" = "Autre preuve".
- 2026-10-08, migration 0045: the other lookup lists have their words in fr / ar / en too (report reasons, post and
  reaction kinds, payment methods, platforms: a name; roles, store states, identifier types, edge reasons,
  verification kinds: a name and a description), in `GET /reference` `names` / `descriptions` and on the rows of
  `GET /reference` and `GET /community/reference`. Choice taken: these lists have no admin route, so they are not
  in Système › Listes (a migration words a new row; a row added without words shows its English label). The names
  copy the app's own words where a page already had them (report reasons "Offre à vérifier" for scam_ad, store
  tags "Vérifiée" / "Vérifiée sur TrustLinkTN", role admin = "Administrateur" / "مشرف عام"); brand names stay
  Latin in French and English, in Arabic script for the platforms (فيسبوك، إنستغرام، تيك توك، تيّارة) but not
  for TrustLinkTN and Flouci.

- 2026-10-08, the last staff texts and the phone filter: the fast-track reasons, the router's reason and the AI notes
  on community reports come with a code + values (the AI note stays one English line in the database and is read back
  as code + values). The community filter no longer reads dates, times and amounts as phone numbers, but when in doubt
  it is a number: "2026.09.28" (a date with dots), an amount whose digits read as a number and do not end in "00", and
  7+ glued digits in a hashtag ("#soldes20260928") are still blocked. Phone words in Arabizi / Derja / Arabic were added
  to the filter's word list (in code, not a setting yet). POST /ai/summarize-claim is not used by the app and stays
  English.
- 2026-10-08, STO-8 "Remplir depuis ma page": the button only proposes; the proposal waits for "Enregistrer" or
  "Annuler" (the form saves itself otherwise; the drawing has no such buttons). The line replaces the current one,
  categories and hashtags are added to the store's own (up to the limits). Categories are matched through the setting
  `store_prefill_category_words`; a sentence with a label word is dropped whole; the ownership code and phone numbers
  are removed; a line shorter than `store_tagline_min_length` is not proposed. A reading older than
  `store_prefill_max_age_days` (30) asks a new one (the button asks again every 5 s for a minute). The page's picture
  becomes the logo only while the store has none. Demo: Jasmin Déco's page.
- 2026-10-08, the other lookup lists in Système › Listes (after 0045): `GET / PATCH /admin/lists/{list}` (not
  `/admin/lookups`: no GET route but the companies' may have "/lookup" in its path). Choices taken: only the words
  and "active" change, never a code (a new row comes with a migration); roles: the words only; store states, edge
  reasons, verification kinds have no "active" in their tables, so only their words; no list has an order column.
  Some codes stay on because the code relies on them (`ADMIN_LISTS` in services/lookup_words.py): payment method
  `cod`, platform `trustlinktn`, identifier types `phone` / `profile` / `carrier`, report reason `other`. A label
  word (setting `label_words`) or a phone number is refused in any word of any list, the claim lists too. Question:
  "guilty" / "coupable" are not in `label_words` (they are only in the AI brief's blocked words): add them to the
  setting? (It would also block them in community posts.) **Answered 2026-10-08: no, keep as is.** Migration 0046 removes the build note "(step 6)" from
  the English description of identifier type `image_hash`.

## Phone app (mobile/, started 2026-10-16; choices taken, change any of them)
- Expo SDK 57 (React Native 0.86), not 58: SDK 58 came out the day before and pnpm's 1-day safety rule refused it
  (the user chose 57). Upgrade to 58 later with `npx expo install expo@^58 --fix`.
- Android first; an iPhone can open the app through Expo Go for showing.
- Same repo, `mobile/`; everything shared with the website is copied by `pnpm sync` (words, tokens, icons, pure
  helpers) and checked for drift; the website is never changed for the app.
- The bottom bar is the website's phone drawing (Accueil, Vérifier, Réclamer, Communautés, Profil); the rest of the
  website's menu lives in the Profil tab with its counters; moderator pages stay on the website.
- The language follows the phone (Arabic / English) unless the reader picks one; French otherwise. Arabic lays out
  right to left without a restart.
- Push notifications, receiving shares from other apps and blocking screenshots on private screens need a
  development build of the app. **The packages were approved by the user 2026-10-16 and are built** (`expo-notifications`,
  `expo-document-picker`, `expo-screen-capture`, `expo-share-intent`, `expo-dev-client`; mobile/README "What needs a real build").
  Push still needs two steps of yours: the EAS project id and Firebase (README).
- **iPhone recordings**: an iPhone camera saves `.mov` (video/quicktime); the setting `proof_recording_mimes` takes webm
  and mp4 only, so the app refuses it with a clear line and offers "Ajouter des fichiers". Choice taken: keep it (Android
  is the first target). Add `video/quicktime` to the setting when iPhones matter.
- **For you (licence):** Java 17 and the Android command-line tools are unpacked (no installer, no admin). The
  next step installs SDK 36, build tools, NDK 27.1 and an emulator (5-7 GB) and needs you to accept Google's Android
  SDK licences: run `mobile\scripts\android-setup.cmd` once. Then the app can be built and run on the emulator (and
  tested with Maestro). The other way, a cloud build (EAS), needs a free Expo account you sign in to yourself.
- Every screen's own choices (taken by the helpers, one feature each) and what each left undone: `docs/phone-app-choices.md`.
- `mobile/eas.json` has three build profiles: development (dev client), preview (an APK that carries everything,
  for the jury phone, demo tools on), production.

## Holes found 2026-10-16 that need you (DECIDED 2026-10-16: docs/decisions.md "The holes' product decisions"; ffmpeg, real codes and the app packages approved by the user the same day and built)

The website (search over six angles, merged; packages in `docs/build-notes/2026-10-16-holes/`):

- **Identity graph: no way to confirm suggested links or split clusters, and evidence never proposes links** The proposal names graph-based identity resolution. Suggested edges (4 in the demo, from shared photos) can only be confirmed through the dev X-Internal-Key API (api/v1/internal_identity.py; 404 without INTERNAL_API_KEY). Numbers, handles and names read in evidence never become suggested links (edge reasons found_by_agent / name_similarity / same_listing unused; no proposed_links in the AI brief). This is staff tooling, which this hunt left out. Build moderator routes and a screen (open a cluster, confirm or reject suggestions, link or split with a reason, audited) plus evidence-based suggestions?
- **Leaked buyer reports cannot be traced; lookups are not compared with order volume** Every buyer report carries a watermark code (services/lookup.py:986), but nothing turns a code back into the store that looked it up, and there is no flag when a store's lookups far exceed its orders (project-context 8b, access_flags). Staff-only. Build 'trace a code' with a revoke action and a nightly flag in the moderator queue?
- **Evidence strength stays at level 1, so claim weight never reaches 0.8 or 1.0** Only the order record sets level 3 (market_orders/order_record.py:258); all 79 demo files are level 1 (trust_score.py:411-427 'level 2 comes with the AI step'). Setting level 2 when the checks agree and level 3 for verifiable files would change existing scores and maybe tiers. Go ahead and re-score?
- **Proof locker and in-app unboxing / packing recorder** project-context 14 lists them as agreed trust features (build step 4): save an order confirmation before any dispute, record in the browser with server time + hash, raise the evidence level. Nothing is built and nothing is drawn. Build them (and draw first?), or drop them?
- **Video on public content (product sheet, community posts, shared products, store cover)** The drawings show 30-second videos, but the 9c choice says 'a video is never public and cannot be masked', and the hard rule allows a public file only after a moderator confirmed its masking. Allow public videos (with which check), or keep photos only?
- **Message box inside the order page** The orders drawing writes messages inside the order. The build links to Messages and shows the newest messages read-only (decision 'One place for conversations'; open question 29 unanswered). Add the composer to the order page?
- **Opt-in directory of verified stores** GET /directory/stores exists (project-context 16) but no page is drawn or built. Draw it first, or build it without a drawing (neutral order, filters by community, platform, name)?
- **Footer pages 'Règles des litiges', 'Confidentialité', 'Aide'** The home, orders and post drawings have these footer links, but no pages exist and legal/compliance is parked (decisions.md 'Dropped, postponed, parked'). Write short fact pages (turns and deadlines, who sees what), point 'Aide' at /settings/help, or leave the links out?
- **Public pages without a drawing: /c, /r, /o, /delivery, /notifications** They are decided (HANDOFF 3c) and linked from e-mails, QR codes and the frame, but not drawn. The packages build them in the look of the existing pages, as was done for the moderator pages. OK, or draw first?
- **Recycled phone numbers** project-context plans identifier periods and an 'ownership changed' flow (identifier_periods table and Claim.identifier_period_id exist but are unused). The 9c choice (b) keeps the reports with a freed number. Keep that, or build periods so a new holder does not inherit old reports?
- **Marketplace listing link -> seller** This is on the final-touches list and marked 'ask'. Vérifier answers link_unresolved. Resolve the seller from the public listing view when it shows one?
- **Video metadata with ffprobe** Reading creation date, device, rotation and GPS needs ffmpeg installed (a new download). Install it?
- **Real delivery of sign-up codes** Only the console SMS sender exists (services/sms.py:64-72), so on demo day codes reach no phone. Add WhatsApp template codes or an Android SMS gateway behind SMS_PROVIDER?

The phone app needs one package each for: expo-notifications; expo-document-picker; expo-screen-capture; a share-intent config plugin (e.g. expo-share-intent) + development build (+ a development build).

## Words
13. Words written during the build that are not in the drawings are listed in `docs/decisions.md`
   ("Words written during the build, not in the drawings") for sections 1, 2 and 3: please read them once.
14. ~~"Carte de confiance" on public pages~~ **DECIDED by the user 2026-10-16: keep "Carte de confiance"**
   ("Trust card", "بطاقة الثقة") everywhere, public pages included. It is the product's name for the facts card,
   never a label: the label tests (website `e2e/fixtures.ts`, app `e2e-web/helpers.ts`) allow "carte(s) de
   confiance" only and still refuse any other "… de confiance" ("boutique de confiance").

## Known flaky tests
All fixed on 2026-10-19:
- `test_store_today_glance` (the hour after midnight): its two orders are now placed inside the right Tunis day.
- `test_ownership::test_unused_codes_expire` (the database clock in WSL runs a little ahead of Windows): the code
  expires a minute before it was created.
- `setup.spec.ts` "a store born here": it waits for the sign-up e-mail before asking for a new code, and ticks the
  hidden radios and checkboxes until they are checked.
- `communities.spec.ts` "the reader's menu": it waits for the menu to finish closing before opening it again.
- The assistant menu unit test and the guide's Arabic-arrow unit test wait for the page to settle.

## Measuring the AI (improvement 7, 2026-10-19)
- **A failed amount or edit-sign check now stops the fast-track** (`ai_fast_track_blocking_checks`, default
  `["amount_in_evidence", "no_edit_signs"]`). The benchmark (`docs/ai-benchmark.md`) showed that without it every
  wrong-amount and every EXIF-edited claim reached *Revue finale* (confidence 0.93 > 0.9). Choice taken: such a claim
  is not fast-tracked but is still published as *Non vérifié* when the five required checks pass (as before for a
  low confidence). Should a failed amount or edit sign also keep it private for a moderator? (Add the two codes to
  `publish_blockers`; claims without an amount would not be affected.)
- **Look-alike receipts are no longer "the same picture"**: two near-identical pictures count as reuse only if the
  numbers read on them agree (`ai_reuse_min_number_overlap` 0.6). The same rule is not applied to "two versions of
  the same picture" inside one claim (`no_edit_signs`): a reporter who sends two receipts of one app still gets that
  sign. Choice taken: left as is (the moderator reads the line); apply the same numbers rule there too?
- **Real anonymised cases for the benchmark**: the 72 cases are drawn. Add 20-30 real screenshots (anonymised) as
  more rows, then re-read the numbers.

## The sign "line compressed differently" (improvement 9, measured 2026-10-20)
- At today's `forensics_ela_factor` (2.5) the sign saw none of the 27 edits of the benchmark. On a receipt edited
  after a forward the repainted line stands out (a factor of about 1.95); at 1.8 the 9 such edits are all seen with no
  false alarm on the 45 cases without an edit (`docs/ai-benchmark.md`, last table). Choice taken: the default stays 2.5,
  because the set that measures the factor is drawn and cleaner than real screenshots. Lower it to 1.8 or 2.0 once real
  anonymised screenshots confirm there are no false alarms? (A sign only adds a line for the moderator; it does not stop
  the fast-track, it is not in `ai_fast_track_blocking_checks`.)
- **Should a found sign stop the fast-track?** Measured 2026-10-20: the seeded forged D17 receipt of scene E1 (2 signs)
  still reaches *Revue finale* at 0.931, because `screenshot_signs` only lowers the confidence (weight 1.0 of 15.5).
  Adding the whole check to `ai_fast_track_blocking_checks` was tried and reverted: the sign "not a screen ratio" also
  fires on a cropped chat, and genuine buyers crop screenshots (often to hide their own details), so genuine claims
  would lose the fast-track. Choice taken: unchanged. Option: block only on the clock and error-level signs (a list of
  blocking sign codes, a new setting), leaving the ratio sign as a confidence point.
