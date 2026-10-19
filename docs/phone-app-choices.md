# Phone app: the choices taken while building (2026-10-16)

Taken by the helpers without the user (rule: never stop to ask). Each one can be changed. Generated from their reports; the newest decisions are in `docs/decisions.md`.

## assistant

**Routes:** /assistant (src/app/assistant.tsx). It takes ?from=<the screen it was opened from>, which is reduced to a bare route for page.route.

- No shared.json. None of the website's assistant files can be synced as they are: types.ts, api.ts and hooks/useAssistantChat.ts import the assistant calls and types from @/lib/api, and the phone's lib/api has no assistant module. data.ts needs ./types. So the pure logic is ported almost word for word into types.ts, api.ts and chat.ts (chatReducer, replyFromAnswer, messageFromStored, errorKind) with the same behaviour. See kit_or_package_needs for the change that would allow syncing.
- The action route table is the phone's own (data.ts ACTION_ROUTES), because the website's points to website pages. /check and /check?tab=phone go to the Vérifier tab /check (the website sends them to its landing scanner). /me goes to the Profil tab /profile (the website sends it to /home). /me/claims and /me/claims-against go to /disputes (Mes litiges). /notifications goes to /notifications. The website hides these last three; the phone has the screens, so it shows them.
- /stores/verify goes to /setup and /store/orders to /dashboard/orders. Each is shown only while that screen exists in the sitemap. /setup appeared during this run and its button showed by itself; /dashboard/orders is still hidden.
- /check?tab=delivery, /help, /me/stores, /me/appeals, /store/photos and /store/card stay hidden, as on the website: there is no page for them.
- Which screens exist is read live from Expo Router's useSitemap(). On the website this is a static BUILT_ROUTES list.
- Help topic chips and rows send the topic title as a question (like the website's suggestion chips), so the answer arrives in the thread with actions, sources and thumbs. I did not show the topic's stored answer directly.
- The words are the website's assistant namespace. The help heading is settings.sections.help.title/sub and Back is dispute.screen.back. Only 4 words are new, in app.assistant: topicsAll, copied, copyHint, onWebsite.
- page.route is the ?from= screen path (query and hash stripped), or /assistant when the screen was opened directly.
- No pull to refresh: a chat log has nothing to refresh. Restore runs when the screen gets focus and again once the module answers.

**Not done:**

- No door is placed on Profil or Home: those files belong to other agents. The components are ready (see kit_or_package_needs). Until a door is placed, the screen is only reachable at /assistant.
- No pull to refresh on the chat (see choices_taken).
- No entity_id is sent with page.route. The website sends none either.
- Android keyboard behaviour follows the app's existing KeyboardAvoidingView pattern (padding on iOS, none on Android). It was not tried on a real device; only the web preview was checked.
- The visual check did not cover Arabic and light mode. The screen uses only theme tokens and start/end, but I did not look at them in the preview.

## checkout-orders

**Routes:** /checkout (no store): the basket, one group per store, /checkout?store=<profile id>: the four ordering steps for that store, /orders: Mes commandes, /orders/[id]: one order, the buyer's view; ?as=store gives the store's view

- Shared logic through shared.json: the feature folder is 'checkout-orders' but the website has two folders, so the entries are '../checkout/{api,data,rules}.ts' and '../orders/{api,data,rules}.ts'. The sync script then puts them in mobile/src/features/checkout-orders/checkout/ and .../orders/ (not under web/). They are the website's API calls, lists and rules, unchanged.
- /checkout without ?store shows the basket per store (the website's basket panel needs a page on the phone). With ?store it shows the steps. As on the website, a store with nothing left falls back to the first group.
- The checkout 'sub' line says 'en bas' instead of 'à droite' (the slip is under the steps on a phone): app word app.checkoutOrders.sub in fr/ar/en. All other words are the website's (checkout, orders, orders.board, market.basket, market, errors.codes, tiers, header, common.actions).
- The store's 'other day' offers chips for the next 14 days instead of the website's free date field (no date picker package).
- The governorate is remembered under the website's key tl_market_gov, so the basket, the checkout and (if the market agent uses it) the Marché share it.
- Timers: the store's 24 h to confirm reuses orders.board.card.confirmBy (from confirm_by), and the 3 days for the buyer's answer reuses orders.board.card.awaitBuyer. The website's order page does not show them; the drawing does ('il reste 14 h').
- Links follow the website's URLs: /messages?c=<conversation id> (handled by the messages route), /disputes/new?about=store|buyer, /products/<id>, /stores/<slug>, /setup, /market, /dashboard/orders (back from the store's view), /profile (back from Mes commandes).
- Buyer cancel, received and as-pictured act directly with no extra confirmation, as on the website.
- Store facts in bold sans; amounts in mono (as the website's font-mono / font-bold split).

**Not done:**

- The store's board 'Ma boutique › Commandes' (the board, packing mode, order book, bulk confirm): out of my scope, it belongs to the dashboard agent.
- Placing a real order and the store-side actions were not clicked in the preview, so the demo data stays as seeded. The bodies are the website's own API calls (shared api.ts) and are typechecked. The visual check covered the list, a buyer's order on its way, the basket, the blocked checkout and the product / delivery / governorate steps.
- The moving dashes between steps on the website's big route are replaced by a pulse on the current node (simpler on native, and off when motion is reduced).

## claim

**Routes:** src/app/(tabs)/claim.tsx (the Réclamer tab: <ClaimFlow inTab />, the placeholder is gone), src/app/disputes/new.tsx (/disputes/new: the same flow as a deep link, reads ?about= and ?draft= like the website)

- The website's pure logic is reused through shared.json: rules.ts (checklist, canSend, directionOf, numbersIn) and api.ts (every call) are synced into src/features/claim/web/.
- Words: the website's 'claim' namespace for everything it has, plus errors.codes, claimTypes, shell.guest.signIn and common. app.claim holds only the step words and items from the drawing the website lacks (Continuer/Retour, Appareil photo/Galerie, Coller, date sheet words, 'Avant d'envoyer', 'Ouvrir ce litige', 'SIGNALEMENT PRIVÉ · Pas de version publique', the masking explanation, 'Réclamation envoyée'), in fr/ar/en.
- Review step: a number or buyer claim shows the drawing's 'SIGNALEMENT PRIVÉ · Pas de version publique' card instead of the website's public preview, which the website shows for every claim. The hard rule says phone numbers and buyers are never public.
- Draft resume restores the chosen 'about' and the draft's files (MyClaimDraftOut.evidence), and confirms the saved target again. The website restores only the text fields, so its next autosave drops the files.
- Changing between store, number, company or buyer clears the chosen type when the direction changes; the website keeps it and could send a type of the wrong direction.
- Mask suggestions are polled up to 4 times while the file is still being processed (the website asks once after 2.5 s). Only x, y, w, h are sent back as boxes.
- Remove on a proof only takes it off this claim and the draft; the file stays the uploader's. The website has no remove.
- Files are checked against reference limits before upload (checkEvidenceFile), so the reader hears 'too large / not accepted' first. Upload errors show as a toast in the website's words.
- Close (X) goes to Mes litiges /disputes like the website's close link. On /disputes/new it goes back when there is a page to go back to.
- 'Today' is counted as the website does (UTC date, new Date().toISOString().slice(0,10)), and a picked day is formatted at noon UTC so Tunis shows the same day.
- Target box: the label holds the website's placeholder words; the box itself shows only the shape ('https://' or '+216 XX XXX XXX') because the long text was cut off at phone width.
- Tunisian number parsing is a small copy of the website's parseTunisianPhone in data.ts, because frontend/src/lib/scan is not synced to the phone and a feature's shared.json can only list its own feature's files.

**Not done:**

- PDF proofs from the phone: the website accepts them, but picking a document needs expo-document-picker, a new package. Photos, screenshots and videos work.
- Drawing extras the website also left out: 'Garder le brouillon ? Supprimer / Continuer' when closing, the daily-limit screen, 'QUI VERRA QUOI' and 'CE QUI SE PASSE ENSUITE' on the last step, and drawing your own mask zones. The website only proposes and accepts the automatic zones; the server's errors (rate_limited...) are still shown.
- Pull to refresh: not added. This is a form, not a list; the lists and the draft load when the screen opens.
- A thumbnail for a proof restored from a draft: the phone has no local picture for it and there is no 'view my evidence' URL wired in, so it shows a placeholder tile with P-number, status and remove.
- Uploading a real file in the browser preview: the web image picker opens the system file dialog, which the browser tools cannot drive. The upload code path is the shared uploadEvidence with type checks, not run end to end here.

## communities

**Routes:** /communities (src/app/(tabs)/communities.tsx, the placeholder is replaced). Incoming links: ?community=<slug>, ?subject=<key>, ?share=<product id> (opens the composer with that product, like the website's ?share=), /posts/[id] (src/app/posts/[id].tsx), the website's URL

- Feature name 'communities' differs from the website folders 'home' and 'post'. shared.json therefore lists '../home/{api,data,rules,types}.ts' and '../post/{api,rules}.ts'. The sync places them in mobile/src/features/communities/home/ and .../post/ (inside my folder, read-only SYNCED copies) instead of web/.
- Side-part order on one column: Pour vous ici, Vos communautés, À découvrir, community chips, open-community header, subjects, the feed. The proposal card sits at the end of the feed.
- Join and leave: added a Rejoindre/Membre toggle in the open-community header. The website only has join in 'À découvrir' and the toggle on the post page; both are kept as well.
- Pictures in a new post: the website's composer has none, but POST /posts takes media_ids and the task asked for photos. Same masking rule as replies, at most 4 (my own publishPost; the website's createPost type has no media_ids).
- Blocked text: the website's composer falls back to its generic 'La publication n'est pas partie' because errors.codes has no phone_number_not_allowed / accusation_not_allowed. The phone uses the website's own words for these codes (setup.steps.errors.*) plus the live check the website's Messages uses, and links an accusation to /disputes/new (ROUTES.newClaim, which exists in the app).
- Report = content report (POST /content-reports) with the website's 4 reasons, exactly as the website's post page does. The ticket window is not used for posts and comments.
- Archived communities are left out of the composer's picker (the server refuses posting there).
- On the feed card, the accepted / unanswered / pinned badges moved under the author row because the width is short.
- The feed card is not one big button: the head, title/preview and picture are each tappable (react-native-web renders a pressable as <button>, and buttons cannot nest). This fixed a DOM nesting error seen in the preview.
- The post page records the 'share' reaction after a real share; the feed card does not, like the website.
- Composer title 'Nouvelle publication', 'Choisir une photo', 'Prendre une photo', 'Retirer la photo' and the 'C'est publié.' toast are new app words (app.communities, fr/ar/en). Everything else uses the website's namespaces: home.community, home.composer, home.post, home.side.*, post.*, common.product, errors.codes, setup.steps.errors, shell.tabs, common.actions.

**Not done:**

- Not checked on a real phone: camera, the native share sheet and haptics were only seen in the web preview; photo upload was not exercised there.
- A 'Litiges partagés' tab and sharing a dispute into a post (kind shared_dispute) are not built: the website does not offer them yet (it says COM-3).
- Store/@mention fact cards inside posts, editing or deleting one's own post or comment, and posting as a store (store_profile_id) are not built: the website's community screens do not offer them either.
- The live text check spends the hourly content-check quota (debounced 700 ms). If the quota is hit, the check stays quiet and the server's refusal on sending is shown instead.

## dashboard-a

**Routes:** /dashboard (src/app/dashboard/index.tsx): Aujourd'hui, /dashboard/today (src/app/dashboard/today.tsx): the website's address for Aujourd'hui; redirects to /dashboard and keeps ?tour, /dashboard/orders (src/app/dashboard/orders.tsx): the board; ?view=list opens the whole book, ?new=1 opens Commande hors Marché, /dashboard/products (src/app/dashboard/products.tsx): the catalogue; ?product=new|<id> opens the product editor, /dashboard/stock (src/app/dashboard/stock.tsx), /dashboard/releases (src/app/dashboard/releases.tsx), src/app/dashboard/_layout.tsx: a Stack (no header, theme background, fade transition, none when reduced motion is on) used by all nine tab routes, including the other agent's

- Website pure code is synced through shared.json, not copied by hand: dashboard/api.ts and data.ts go to web/; shell/dashboard/data.ts, orders/{api,data,rules}.ts and catalogue/{api,data,rules}.ts land at features/dashboard/shell|orders|catalogue/ (the '../' path trick checkout-orders already uses)
- The website's CSS colour variables in its data arrays ('var(--red-text)') are turned into theme tokens by tokenOfVar(), so TASK_LOOK, GROUP_COLOR, TINT_VAR and BOARD_DOT are reused as they are
- The verified-store gate (has_verified_store) lives inside DashboardFrame, so the other dashboard agent only wraps its content in the frame
- Aujourd'hui lives at /dashboard; /dashboard/today redirects there so the website's links and the tour's ?tour= still work. I added this route file myself, beyond the list I was given
- Words: the website's namespaces (dashboard.*, shell.dashboard.*, orders.board / store / todo / decline / storeCancel / back, catalogue.*, errors.*) are used for everything they cover. App-only words in messages.json under app.dashboard: back, signIn, more, camera, gallery, uploading, pause, resume, datePh, dateTimePh, badDate, notPickedUp, selected, tourOn, and the date sheet's words pickDay, pickMoment, today, tomorrow, inWeek, prevMonth, nextMonth, hour, minute, done, changeDay, clearDate, typeDate, useCalendar, pickRelease (fr/ar/en)
- Order moves come from the board row's server actions list rather than a hard-coded copy of the rules. 'not_picked_up' had no website word, so I added app.dashboard.notPickedUp
- Printing labels became the share sheet (no print package); the label words and their 'Imprimer…' names are kept
- Release date/time and promotion end date open the kit's DateSheet (extended 2026-10-16 with min/max and an hour/minute step; no date-picker package): the promotion's last day from today on (quick picks today, tomorrow, in 7 days), the release from the next minute up to 365 days ahead (limits.release_max_days if the API ever sends it), minutes every 15, quick picks today and tomorrow. The same values are sent as on the website (promo `<day>T23:59:00Z`, release the phone's local time as an ISO instant). The typed fields (AAAA-MM-JJ / AAAA-MM-JJ HH:MM) stay behind a 'Écrire la date au clavier' link as a fallback. 'Programmer une sortie' without a moment ahead shows 'Choisissez un jour et une heure à venir pour la sortie.' (a typed date the wrong way keeps 'Écrivez la date comme ceci'); the website publishes immediately in that case
- 'Partager dans une communauté' (Produits) opens the Communautés tab with the product in the composer (/communities?share=<id>); the website goes to /home?feed=community&share=<id>, a feed the phone's Accueil does not read
- The product editor's keyboard avoidance uses 'padding' on Android too (a full-screen Modal is not resized by the Android keyboard)
- Pause / resume buttons in the Publication step use the website's catalogue api pause(): an addition, since the website's editor has no button for it
- Fixed a website bug in my own copy: the store chip's initials split on /s+/ (the letter s) instead of whitespace
- The search is a search button opening a sheet with the field focused (Ctrl K has no meaning on a phone)
- Board cards and book-list rows are a View holding separate pressables, because nested pressables render as nested <button> on web and raised dev warnings
- ESLint 10 crashes on eslint-plugin-react's 'detect' React version, so I linted with a temporary config in my scratchpad that adds settings.react.version '19.2.3' on top of mobile/eslint.config.js; mobile/ itself was not changed

**Not done:**

- Delete product: the website's api has removeProduct, but no website screen offers it, so it is left out to stay faithful
- The editor fields the website editor does not edit (extra_lines, size_guide, free_option) are not editable here either
- 'Tout le carnet' does not page past the first answer: the website list does not page either
- Visual check covered Aujourd'hui (Chic Store), the board and its ⋯ sheet, the catalogue and the new-product editor. Mid-check another agent switched the shared preview session to the Jasmin Déco persona (no products, no orders), so I did not see a filled catalogue, Stock, Sorties or Mode préparation with data. I did not publish, confirm or create anything in the demo data
- No Playwright/e2e for the phone (not asked); unit tests cover the pure logic and the synced frame data

## dashboard-b

**Routes:** /dashboard/inbox (src/app/dashboard/inbox.tsx), /dashboard/delivery?sub=carriers|zones|transit|returns|cash (src/app/dashboard/delivery.tsx), /dashboard/reputation?sub=public|disputes|reviews|card (src/app/dashboard/reputation.tsx), /dashboard/analysis?sub=answers|reach (src/app/dashboard/analysis.tsx), /dashboard/market?sub=price|demand|watch|tags (src/app/dashboard/market.tsx), /dashboard/settings?sub=shop|rules|alerts|replies (src/app/dashboard/settings.tsx)

- The website's pure files are shared through shared.json instead of copied by hand: dashboard api.ts and data.ts, the shell's dashboard data.ts, and the set-up chain (api, data, types, prefill, hooks/useStoreSetup, steps data/rules/types; the settings agent shares the same chain). They are synced into mobile/src/features/dashboard-b/{dashboard,shell,setup}/.
- The website's zones editor (setup's DeliveryStep and ZonesGrid) has Next.js and CSS parts, so it was rebuilt for the phone in ZonesEditor.tsx. It runs on the website's useStoreSetup and rules (withPlan, withMode, withZoneServed, withZoneFee, parseFeeInput), so it saves exactly like the website.
- Messages: the website opens the first thread automatically next to the list; on the phone nothing opens until a thread is tapped.
- Réputation › Avis: the website's sort dropdown became a two-option Segmented.
- Marché › Hashtags: tapping a tag runs /market?q=%23tag, as the website's note says ('un clic lance la recherche'); the website table itself has no link there.
- The 'getting started' link in Réglages › La boutique opens the app's own /setup (the "Mise en route" page), like the website's link and dashboard-a's denied screen. (Before 2026-10-16 it opened the website in the browser with an 'opens on the website' line; that line and the openWeb helper are gone.)
- The section in the address (?sub=) uses dashboard-a's useDashSub. Answers and reviews call refreshDashboardCounts() so the tab numbers follow.
- Tab colours come from the website's groups: Messages amber, Analyse and Marché blue, Livraison, Réputation and Réglages mint.
- A few new app-only words went into messages.json (fr, ar, en) under app.dashboardB: load failed, action failed, the toasts, Share and Copy the link, the month hint, the tag-search label and 'open the thread'. Everything else uses the website's own words.

**Not done:**

- The 'Ma boutique' search, the tabs strip, the store chip and the tour are dashboard-a's frame, not mine.
- Messages list: like the website, only the first page loads; the page cursor is not used.
- Visual check limits: one look in English and dark mode; Arabic and light mode were not opened in the preview. Light-mode colours come from the tokens.
- Not pressed in the visual check, to leave the shared demo data alone: send an answer, Payé, Le colis est revenu, the rule switches, and the zone fees. They call the same endpoints as the website.

## dispute

**Routes:** src/app/disputes/[id].tsx: /disputes/<claim uuid> (the parties' thread, with originals) or /disputes/<case number TL-…> (the public, masked thread, readable signed out)

- Shared the website's pure files through shared.json instead of copying them: types.ts, data.ts, rules.ts, adapters.ts, api.ts, useDispute.ts (now in features/dispute/web/). Same view model, rules, calls and loading as the website.
- All words come from the website's 'dispute' namespace. Only 5 app words were added (app.dispute: tapToOpen, camera, uploading, published, proposalSent) in fr / ar / en.
- The website's '@/lib/lookups' (useLookupWords) does not exist on the phone. words.ts reads GET /reference names the same way (database word → the dispute's own word → 'other').
- Writing happens in a sheet opened from a 'your turn' row at the end of the thread or from the footer button, instead of the inline composer. The sheet keeps the text and proofs while it is closed, until publishing.
- Kept the website's 2-step publish (Aperçu public, then Publier), its minimum of 10 characters plus 1 proof, the evidence kind 'other' for entry files, and the 20-character minimum for an appeal.
- Phone proofs are images only (camera or gallery), like the website's image types. The website's PDF option is not offered, since the picker does not give documents.
- The thread's ⋯ menu does nothing on the website (it only closes). On the phone: 'personal info visible' goes to /settings/tickets (the website's 'Signaler une erreur' target), 'Comment on vérifie' opens the website's /#verif, and 'Rapport de la boutique' was added there (the website hides that link on narrow screens).
- 'Déposer ma réclamation' goes to /disputes/new, the claim window route another agent built.
- Sign-in needed goes to /sign-in?next=/disputes/<id>, which the phone's sign-in page supports.
- The band is not sticky (the website's is). Its tall content would cover the thread on a phone, so the sticky part is the footer action.
- Accept / Refuse on a proposal is one tap with the warning shown right there, as on the website (no extra confirm).
- 'Aidez-moi à rédiger' is shown as on the website, and hidden after a 404 (module off).
- Masked spans are inline Text with the mask token as both background and text colour, read by screen readers as 'Numéro masqué' etc.

**Not done:**

- Translate an entry: not built. The website passes translate: null, so it never offers it either.
- Store's public level in the outside card: not shown. The website also passes level: null (no endpoint gives it to the page).
- Swipe and pinch-zoom in the proof viewer: not built (would need gesture code). Prev / next buttons and compare cover the same actions.
- Website issue seen on the phone, not fixed here (it is in the shared web/rules.ts): on a claim filed by a store (reporter_role 'store', e.g. Chic store against ColisExpress, TL-2026-0234), deadlineOf treats the reporter as the 'buyer' side. So the band says 'À vous de répliquer avant …' while it is the delivery company's turn, and the footer correctly says 'En attente'. The fix belongs in frontend/src/features/dispute/rules.ts (map the reader's side the way adapters' sideOfRole does), then pnpm sync.

## home

**Routes:** src/app/(tabs)/home.tsx (the placeholder is replaced; renders HomeScreen), src/app/notifications.tsx (new; renders NotificationsScreen)

- A number typed in the hub never goes to Vérifier in a URL (hard rule, and the website does the same). It shows the private note and 'Ouvrir Vérifier' opens /check without the number. Only a store link travels, as /check?q=<link>. This differs from the task's 'opens the check tab with it' for numbers.
- A known store's link answers in place with the website's one-line brief; tapping it opens Vérifier with the report, rather than jumping straight to Vérifier.
- Claim links use the website's href /disputes/new?about=store|number|company|buyer, which the claim agent built and which reads ?about=.
- Order of the single column: first visit, hub, À vous, échéances, Mes litiges, boutiques, then the feed. 'Cette semaine' and the footer links sit at the end of the list (after the feed).
- The Litiges/Communautés/Marché switch is kept: Communautés goes to the communities tab and Marché to /market.
- The website's '/' keyboard shortcut for the hub is dropped (no keyboard on a phone).
- The search results for communities and posts are not links, exactly as on the website.
- Guest title row shows only 'Se connecter' (two buttons do not fit next to the title at 375 px); the sign-in page leads on to sign-up.
- Notification times use format.relativeTime and fall back to the feed's 'il y a…' words if the phone lacks Intl.RelativeTimeFormat.
- The day-group keys include the group index: 'Pour vous' is not sorted by time, so the same day can appear twice (this also fixed React's duplicate-key error). Pages from infinite scroll skip disputes already in the list.
- Only two app-only words were added (app.home.back and app.home.notificationsGuest, in fr/ar/en). Every other word is from the website's home, shell.bell, shell.notifications, shell.guest, tiers, claimTypes, outcomes and evidenceKinds namespaces.
- The website's types.ts, data.ts, rules.ts, adapters.ts and api.ts are shared through shared.json into features/home/web/.

**Not done:**

- The communities view of the website's home: it belongs to the communities tab, another agent's feature.
- The '/' keyboard shortcut and hover states: they have no meaning on a phone.
- Following state is not loaded from the API (the website also starts every card as 'Suivre la boutique', passing an empty set). I matched it.
- I did not check the visual look in light mode or Arabic; only dark mode in English was looked at. Tokens and start/end were used throughout.

## market

**Routes:** mobile/src/app/market/index.tsx -> /market (?q= runs a search: a tapped hashtag lands here), mobile/src/app/products/[id].tsx -> /products/<id> (?focus=thread opens at the questions)

- Shared from the website via shared.json: api.ts, rules.ts, components/labels.ts (in market/web/). My api.ts re-exports them and adds searchByPhotoAsset and getMyGovernorate.
- frontend/src/features/catalogue is the store's own product editor ('Ma boutique > Produits'), not the product window. It is not part of this phone part; the product window is market/components/ProductWindow.tsx.
- Basket lines can only be removed ('Retirer'), as on the website. The drawing's +/- quantity buttons and PATCH /me/basket/lines were not added.
- The website's product window has no tier or store numbers. The task asked for a store card with its tier, so I used the API's store.tier (TierChip) and numbers.orders_confirmed with the existing words console.report.shareFacts.orders.
- On the website, 'Commander' opens checkout in a new tab; on the phone it pushes /checkout?store=<profile_id> as the next screen. Same for 'Commander chez' in the basket sheet.
- A hashtag tap pushes /market?q=<tag>. The Marché picks up a new ?q while it stays mounted.
- Feed / grid uses a small fixed toggle in the title row. The sorts get the full row so 'Suivies' is never cut off; Filtres sits next to 'Livré à'.
- Added an error state on the Marché with Réessayer. The website keeps old cards or shows the empty state when a load fails.
- Website words used everywhere except 5 app words in market/messages.json (app.market): back, share, loadFailed, photoFrom.camera, photoFrom.library, in fr / ar / en.
- The product's size_guide and the drawing-only parts (follow the store, report the product, previous / next product, 'as pictured' buyer photos, share into a community) are not built, because the website does not build them either.

**Not done:**

- Entry points into the Marché outside my screens: the Home tab's view switch (Litiges / Communautés / Marché) should push /market (owned by the home agent), and the Profil account menu could list 'Marché' (shell's menuFor, which I may not edit). The website reaches the Marché from the home's view switch.
- The routes I link to belong to other agents, and stay broken until those exist: /checkout?store=<profile_id> (checkout), /messages?c=<conversation id> (messages), /stores/<slug> (store page), /saved and /saved?kind=search (saved), /sign-in, /home, /communities.
- I did not pick a governorate or add to the basket in the preview. The browser session is shared with the other agents (signed in as the Chic store), and those calls write to that demo account. The governorate sheet was checked open with its 7 regions.
- Basket +/- quantity from the drawing: not built, the website only has Retirer.

## messages

**Routes:** src/app/messages/index.tsx (/messages: the list; the website's /messages?c=<id> redirects to the conversation), src/app/messages/[id].tsx (/messages/<id>: one conversation)

- Shared the website's pure files through shared.json (api.ts, data.ts, rules.ts → src/features/messages/web/). The phone-only logic (row time, tints, composer guards, stream rows and merge, report rules) is in logic.ts with tests.
- One conversation is its own route, /messages/<id> (the website's ?c=<id> query on /messages redirects there), so a notification or link opens it directly.
- isStore = me.verified_store, as on the website (the 'À répondre' filter and the todo chip only for a store).
- Report a message: the website's ticket window lives in its shell (which I may not touch), so I rebuilt its 'message' path inside my feature. Subject 'message', target_type 'message', target_id, from reason to details, MIN 20 characters, proof only if the subject requires it. Words come from the website's shell.tickets namespace, unchanged. It offers screenshot and photo proofs (no PDF/'Autre fichier' button: pickFiles is photos or videos only).
- The website's head notches were dropped. Half-circles at the screen edges overflowed in the web preview, so the head keeps only its dashed tear line. The slip's perforation notches are kept inside the context sheet.
- Product and store gradients are approximated without a gradient package: a deep tint base lit by a base-tint circle from the top corner (same tintOf seed as the website, so the same colour per store).
- Links follow the website's URLs: ROUTES.newClaim?about=buyer|store, orderHref(id)(?as=store), productHref, /market?p=, dashboardHref('products')?product=, storeHref. They work once those features' routes exist.
- Ready replies: the website's first 3, as chips that wrap.
- Only 6 new app words (app.messages: camera, library, actions, copy, copied, call), in fr/ar/en. Everything else uses the website's namespaces (messages, shell.tickets, errors.codes, common.actions, app.profileTab.signIn).
- The phone's text box grows by itself (native multiline). The browser preview sizes it from a line count (onContentSizeChange made the web textarea grow forever).

**Not done:**

- The pay-first warning was not seen live. The demo personas in the shared preview session kept changing (another agent switched accounts mid-check), and the conversations I opened had no pay_first message. It is rendered under !mine && m.pay_first && side === 'buyer', exactly as the website does.
- No ticket was sent and no message was sent during the visual check (that would create real data). Both flows were checked up to the send button: the ticket reasons loaded from the API, and the composer hints and ready replies worked.
- The website's Ctrl+Enter shortcut was not ported: it has no use on a phone keyboard.
- The full ticket window (subjects 1-2: other subjects, 'Lequel' with recent targets or a pasted link) is not built. It belongs to the shell, as said above.

## my-disputes

**Routes:** /disputes (mobile/src/app/disputes/index.tsx)

- Website words are reused (myDisputes.*, claimTypes, dispute.screen.back, errors.codes.unauthorized, shell.guest.signIn, common.actions.close). Only three app words are new, under app.myDisputes: unfollow, unfollowFailed, emptyFilter.
- Shared through shared.json: the website's api.ts (now web/api.ts). The website keeps its grouping and filter rules inside the component, so data.ts rebuilds them as pure, tested functions (buildRows, groupRows, statusKey, timeLeft, turnSpan, sideCounts, buildItems...).
- Taken from the drawing, beyond the website: tiles work as filters; Terminés is folded by default; one row unfolds at a time; the first À vous row starts unfolded; 'Ne plus suivre' on followed rows; tab counts.
- A tap on the row unfolds it (as drawn) instead of opening the dispute (website). The dispute opens from the unfolded row's Répliquer or Ouvrir le litige button. Settlement Accepter/Refuser stays on the dispute page, as on the website.
- Unfolding does not call POST /claims/{id}/seen (the website's list does not either). After 'Tout marquer comme vu', the moved dots are cleared on screen too (as drawn).
- Drafts appear under every claim tab and ignore the search, as on the website. Deleting a draft has no confirmation, as on the website.
- A claim type name is looked up the way the website's useLookupWords does it (GET /reference words, then the claimTypes words). The website's lib/lookups.ts uses next-intl, so it can't be synced; a small useTypeWord hook in the feature does the same job.
- If reading a claim's details fails, the row shows only 'Ouvrir le litige' instead of a skeleton that never ends (the website's behaviour).

**Not done:**

- No render tests for the screen and its components: blocked by the use-intl ESM / jest transform issue above. The logic is covered by 18 unit tests.
- Light mode and Arabic were not checked in the preview. The theme and language are stored per origin and shared with the other agents' preview tabs, so I didn't toggle them. Only tokens and start/end are used.
- I didn't press 'Tout marquer comme vu' or 'Ne plus suivre' in the preview: they write to the shared demo database other agents are looking at. The rendering of both was checked.
- Tapping a row opens /disputes/[id] and drafts open /disputes/new?draft=. Those screens belong to other agents and work only once their routes exist.

## profile

**Routes:** /profile/[nickname] (src/app/profile/[nickname].tsx; reads ?order=<id> for a store inside a confirmed order, same URL as the website)

- Shared the website's api.ts, data.ts and rules.ts through shared.json (web/), so the API calls, lists and rules are the website's own code. phone.ts holds only what the website computes inline in its components.
- No messages.json: every word comes from the website's 'profile', 'common.product', 'tiers' and 'errors.codes' namespaces. No new words were needed.
- On the phone the side sections come before the tabs (website narrow layout: after the list). This keeps her privacy controls and the 'who looked' log reachable.
- The record number is shown in the seal cell. The website hides it under 700 px, but the drawing shows it.
- The governorate name uses the reader's language, with French as fallback. The website always shows the French name.
- Basket shortcut opens /market, as on the website.
- Shared products open /products/<id> (the app's product route, productHref). The website uses /market?p=<id>.
- The watermark is printed over the record cells (pointerEvents none, 7% opacity), not under them, so it shows on screenshots. Lines are clipped, not ellipsized.
- Post cards are not one big button: the head, text and comments button open the post, and the shared product opens itself. This avoids a button inside a button.
- Store view actions live only in the footer; the inline cards keep the texts. Owner edit lives in the footer; share is in the top bar for everyone.
- The 'who looked' list stops at 6 entries, like the website (there is no pagination UI there either).

**Not done:**

- Did not check the store-inside-an-order view (?order=<id> as the verified store persona) in the browser. Switching persona changes the shared session in the preview that the other agents use at the same time. Its logic is the website's: record and watermark from the API, plus the footer actions. The 'A store' eye (same record card with a watermark) was checked.
- Who-looked has no 'see more'; like the website, it shows the last 6.
- The shared product has no generated placeholder picture when a product has no photo (the website's ProductPhoto); it shows an icon tile.

## saved

**Routes:** /saved (mobile/src/app/saved.tsx -> SavedScreen), opened from Profil's account menu (shell MENU href /saved)

- The phone opens on rows ("list"), while the website opens on the grid. The reader's choice is then remembered under the same key as the website (tl_saved_layout). Grid is two columns on the phone; on a phone-width browser the website shows one column of cards.
- Search is shown on the phone. The website hides it below 700 px, but the phone should not have less control.
- Bug fixed on the phone, website left as is: the "no longer for sale" count also includes products taken off sale (changes.off_sale), not only sold out. The "Retirer…" endpoint only removes off-sale products, so the website shows the button for sold-out items that it then cannot remove. The phone counts both, and the toast says how many went: 0 explains that a sold-out product can come back in stock. The website's SavedScreen gone count probably deserves the same fix.
- "Tout marquer comme vu" moved from the strip to the sticky footer. "Retirer ce qui n'est plus en vente" stays in the strip.
- Card actions ("+ liste", "+ note", remove ribbon) moved into the item sheet. The price alert toggle and the note stay visible on the card, as on the website. The ribbon is decoration only, to avoid removing a thing by mistake.
- Creating a list from an item's sheet also puts that item in the new list. The website's list picker only offers existing lists.
- In row view, the kicker has no icon for non-product kinds, because the tile beside it already shows the kind icon. Grid view keeps it, as on the website.
- A product link opens the phone's /products/<id> (the website card uses /market?p=<id>; both pages exist on the website). A search opens /market?q=<words>, like the website (words only).
- A thing no longer shown has no card, and the website then shows an empty title. The phone shows common.product.gone ("Ce produit n'est plus en vente.") for a product, or the app word "N'est plus affiché" otherwise.
- Words: the website's saved, common, errors and common.product namespaces are used throughout. App-only words are in features/saved/messages.json (app.saved: back, more, open, share, unavailable, priceAlert, addNote, editNote, removed, goneRemoved, signInText, signIn, clearSearch), with real Arabic.
- Shared logic: shared.json brings in the website's api.ts and data.ts (calls, KINDS, KIND_LOOK). KIND_LOOK's CSS variables become theme tokens through tokenOf(). The card logic, which is inline in the website component, was rewritten as pure functions in logic.ts and tested.
- The website's ProductPhoto tint and CATEGORY_ICONS (in components/brand, so not shareable through shared.json) are mirrored in logic.ts (tintOf, categoryIcon).

**Not done:**

- The drawing's store banner "CHEZ VOUS: N enregistrements de vos produits cette semaine" (GET /me/store/saves-week) is not built, because the website's saved page does not have it either.
- The drawing's undo toast after removal is not built: the website has none and the API has no restore call.
- Search alerts on/off (PATCH /me/saved/searches/{id} alert_new) and deleting or renaming lists are not built. The website's saved page offers neither, and the saved-items answer does not carry alert_new.
- Pagination (next_cursor) is not handled; the website reads only the first page too.
- The visual check was done in English only. Light mode and Arabic were not looked at in the preview, since the pane was shared with other agents and kept hiding; every colour is a token and every side is start/end.
- Tool clicks on the kind tabs did not switch them in the preview, while a DOM click did. This looks like a react-native-web plus touch-emulation quirk with Pressables inside a horizontal ScrollView, not a code issue, but it is not confirmed on a real phone.

## settings

**Routes:** /settings (src/app/settings/index.tsx): the account card, search across all sections, and the numbered list of sections with their hints, /settings/[section] (src/app/settings/[section].tsx): one section (account, shop, privacy, notifications, delivery, selling, security, tickets, help). Like the website, a section from the other audience falls back to its neighbour, an unknown key opens account, and ?email_token= on account confirms the e-mail link

- Language, dark mode and reduced motion are not repeated: the Account section links to Profil. The website's language picker also saves the account language (used for e-mails and SMS), so an 'account language' row shows it and sets it to the app's language when they differ. This needed 4 small app words
- The ticket window lives in the website's shell, which the app's shell does not have. I built it as a Sheet inside the settings feature and export it as TicketSheet from features/settings/index.ts so other features can reuse it. Its pure files are shared through shared.json ('../shell/tickets/*')
- The store identity editor comes from the website's setup feature. Its pure files and its useStoreSetup hook are shared through shared.json ('../setup/...'), which lands in features/settings/setup/. The UI is rebuilt in React Native in IdentityEditor.tsx
- The website shows a status line after account changes; the phone shows a toast instead
- 'Déconnecter partout ailleurs' stays in the Security section (not sticky) because it signs other devices out; it is disabled when no other device is signed in
- Locked notification switches show a padlock instead of a plain check, so it is visible that they cannot change
- Website parts written as inline JSX helpers (masks, MRZ, nameMatches, channel 'all' body, quiet steps, note choice, ticket filters) are rewritten word for word as pure functions in logic.ts with tests
- The lock ring is drawn as 4 svg arc paths (ringArc). react-native-svg's rotation/origin props give an 'Invalid DOM property transform-origin' error on web
- Help topics are shown as titles only, like the website (not tappable)
- 'Comment on vérifie' opens the website's landing #verif section, since the app has no such page
- A pull to refresh unmounts nothing: data stays on screen while it is read again

**Not done:**

- Hours and governorate of the store identity: only the website's ready hour choices (like the website's editor), no custom hours
- The website's identity editor 'live preview' of the store page is not part of the settings editor on the website either, so not built
- 'Who looked at my record' is a link to her profile (as on the website), not a list in settings
- Moderator ticket queue: staff pages stay on the website (mobile CLAUDE.md)
- No e2e flow test (the app has no Playwright/Detox setup); unit tests cover the logic only
- In the visual check I did not switch to French and did not try Arabic/RTL or light mode (other agents share the browser's locale/theme storage). I did not submit forms that would change the demo seed: I only toggled quiet hours on and back off, and switched demo personas

## setup

**Routes:** src/app/setup.tsx -> /setup (the website's URL; renders SetupScreen from @/features/setup)

- The phone sheet keeps only the middle column of the verification window (kicker, title, screen, hint, buttons). At phone width the website hides the steps column (<760 px) and the copy of the page (<1100 px), so this follows the website.
- The live copy of the page sits under the Mise en route card (the website puts it on the right). The shared sentence 'Votre page se construit à droite' is kept word for word from the website's namespace; a phone-only wording would need a new app word.
- 'Lever le rideau' moved from the bottom of the live copy to the screen's sticky footer, with the open error just above it.
- The 24 governorates ('vous expédiez depuis' and the shop's governorate) open in a sheet of pills instead of the website's inline pill list. The per-governorate fees open in a sheet instead of expanding inline.
- Shared through shared.json (pnpm sync) instead of copying: api.ts, types.ts, data.ts, prefill.ts, hooks/useStoreSetup.ts, steps/rules.ts, steps/data.ts, steps/types.ts, window/api.ts, window/data.ts, window/view.ts, window/useNow.ts. The screen uses the website's own hook useStoreSetup unchanged.
- The window's flow hook was rewritten for the phone (hooks/useVerifyFlow.ts, same logic as the website's useWindowFlow). The website's version uses URL.createObjectURL, File and navigator.clipboard; the phone version uses picked assets, toUploadSource, expo-clipboard and haptics.
- Three small website lists live again in logic.ts: STEP_ERROR_CODES / stepErrorKey and SHOWN_FIELDS. Their website file (steps/parts.tsx) uses next-intl and CSS classes, so it cannot be synced. The step summaries (summaries.ts) were rewritten as pure functions with injected words for the same reason.
- storePathOf parses the open page's /stores/<slug> with a regex instead of new URL().pathname, to be safe on the phone's URL implementation.
- Platform names: the reference's word in the reader's language, then its name, then the code capitalised (the website's lookups helper is not in the phone's lib).
- 'Publier un premier post' on the open screen goes to the Communautés tab (/communities), where a verified store posts, like the store page's 'Publier depuis votre page'. The synced OPEN_LINKS.firstPost (/dashboard/posts) is a route neither the app nor the website has, so it is not used.
- Links to screens other agents are building use the website paths through router.push: /dashboard, /dashboard/products?product=new, /settings/tickets, /settings/shop, /settings/notifications, /dashboard/settings, /market, /communities.
- The store's tint comes from theme tokens (tint<Code> / tint<Code>Deep). On the light theme, tint-coloured text is the deep tint mixed 80/20 with the text token (the website's color-mix), done with a small hex mix helper; no raw colours.
- Animated values are kept in useState(() => new Animated.Value()) instead of useRef().current. The project's react-hooks/refs lint rule refuses the ref form.

**Not done:**

- Not checked in the browser: the 'done' (seal) and 'open' (OpenView with QR) screens. The demo personas have no store that is verified-but-unopened with the window open, and opening a store would change shared demo data. Both type-check and lint clean; the seal uses react-native-svg TextPath.
- Not checked in the browser: the e-mail (store born here) flow. No seeded persona is a store born here and still unverified.
- The order-cap note uses the website's settings keys from GET /reference/stores; it does not show unless the reference gives native_open_orders_max / native_finished_orders_to_unlock.
- The links to /dashboard/*, /settings/* and /dashboard/products?product=new depend on other agents' routes existing in the app; until then Expo Router shows its not-found screen.

## signin

**Routes:** /sign-in (src/app/sign-in.tsx); `?next=<app path>` sends the user back to that path after sign-in

- Reused the website's own code through shared.json: sms/phone.ts, errors.ts, time.ts, types.ts, useCodeChallenge.ts, useDemoTarget.ts, forgot/password.ts and hooks/useSecondsLeft.ts, synced into features/signin/web/. So the phone uses the same code and rate-limit flow
- The website's card/logic.ts could not be synced because it imports @/lib/auth/guard and @/lib/scan, which do not exist in mobile. Its rules (identifierKind, isIdentifierReady, identifierForApi, nextPath / safeNextPath, plus parseTunisianPhone's rule) are copied into data.ts with the same names and behaviour, and unit-tested
- The demo box's pure rules (latestSms, splitAtCode, personaName, loginErrorKey) are copied into data.ts because they belong to the website's demo feature. The regex has no lookbehind so older Hermes versions can run it
- After sign-in: the next param when it is a safe app path (never /sign-in or /sign-up), else router.back() when there is a screen to go back to, else /(tabs)/home. The website's landing '/' is Accueil on the phone
- The phone keyboard does not report the caret with a change. The caret the website's editedPhone() needs is taken as the first place where the old and new formatted text differ, which is exact when a space is deleted
- Caps Lock warning dropped: phone keyboards show their own shift state
- The card's glass effects (gradient border, cursor spotlight, grain, drifting glow, the green welcome wash as a radial gradient) are flat token colours: no gradient package. The welcome uses a greenBg wash and a green border, and the strength bar turns green instead of the amber-to-mint gradient
- Words: all from the website's signin, demo and common.locales namespaces. The only new word is app.signin.language (Langue / اللغة / Language) for the language sheet's title
- In the browser preview only, the identifier field uses the default keyboard, because an HTML e-mail input removes the spaces of '22 123 456'. Phones get the e-mail keyboard
- The visual check used http://127.0.0.1:8081 (its own storage and session) so I did not sign out the other agents' shared localhost session. I signed in by SMS as chic_owner with the demo 'Remplir le code' button, then signed out only that session
- I did not submit step 3 of the reset in the preview: it would change the password of a shared demo account and sign out its other sessions. I checked that step 3 renders and its rules update

**Not done:**

- Step 3 of 'Mot de passe oublié' was not submitted in the preview, because it would change a shared demo account's password. The call and its error paths are the website's synced logic
- On a real phone: the SMS autofill, the haptics and the keyboard avoidance on Android edge-to-edge were not tried on a device, only in the browser preview
- The animations (pill slide, shake) could not be watched: the Browser pane became hidden or another agent's tab was in front, so animation frames were paused. I checked the logic through the DOM with reduced motion on: the pill moves to the selected tab
- The glass and gradient effects of the drawing are not reproduced (no gradient package): flat tokens instead

## signup

**Routes:** /sign-up (mobile/src/app/sign-up.tsx). Keeps the website's ?next=<path>. The sub-steps are screens inside the feature with one flow state, so nothing is lost between them., Links out to: /sign-in, /setup ('Plus tard' / 'Continuer vers ma boutique'), /home ('Mon espace'), /check ('Retour au scan')

- Profile split into 4 pages (type, identity, email, password) for 'one step per screen'. Same fields, rules and words as the website's single form; 'Créer mon compte' is on the last page.
- The meta keeps the website's 'étape n / 3'. The profile page name ('Votre e-mail · 3 / 4') is a new app word under the card title.
- The website's live monitor (desktop right column, hidden under lg on the website too) has no phone version.
- Business number: the website does not ask for it in sign-up. It is a 'later' link of /setup that points to Paramètres › boutique. Kept like the website: the store endings go to /setup.
- Consent texts: the website's sign-up has no consent checkbox or terms text. Kept as on the website: the privacy texts are the 'privé' / 'public' pills and the intro 'Votre numéro n'est jamais affiché'.
- 'Retour au scan' (no ?next=) goes to the Vérifier tab (/check), because the website's landing scanner is the Vérifier tab on the phone.
- Recap of the done steps is placed under the ending card, not above it as on the website, so the code card or e-mail card stays on the first screen.
- Account-type and store-kind choices are full-width rows in one column (the website shows two columns).
- On the store-link field, the detected platform chip sits under the input instead of inside it.
- Show/hide password switches between the eye and eyeOff icons (the website always shows the eye).
- Demo help is a foldable dashed card under the step instead of the website's draggable floating box. Its SMS polling runs only on the phone and code steps.
- rules.ts is a local line-for-line copy of the website's file. It cannot be synced because it imports @/lib/scan; the copy includes the scanner's link and phone detection rules.
- errorCodes.ts / errors.ts copy the website's PROFILE_ERROR_CODES list. The website file cannot be synced because it imports next-intl.
- Small website helpers are copied into data.ts with tests: editedPhone, maskEmail, safeNextPath, and the demo logic (latestSms, splitAtCode, personaName).
- Synced from the website through shared.json: api.ts, types.ts, hooks/useNow.ts, components/steps/data.ts, components/steps/errors.ts, components/profile/useEmailResend.ts.
- Visual check stopped before 'Créer mon compte'. Creating an account would store a new session in the preview's shared localStorage and broadcast it to the other agents' tabs.
- eslint needed a temporary config file (created and deleted at once) that fixes the React version. eslint 10 crashes while detecting it, on every file including the foundation's.

**Not done:**

- The three endings and 'Créer mon compte' were not checked in the browser: creating an account would switch the shared preview session for the other agents' tabs. They are checked by code and unit tests only.
- /setup (Mise en route) and /sign-in are other features. The endings and links route to them; until those routes exist on the phone, those links land on Expo's not-found screen.
- The business number belongs to /setup and Paramètres on the website, not to sign-up, so it is not here.
- Real SMS autofill on Android depends on the keyboard (Gboard suggestion through autoComplete=sms-otp). The SMS Retriever API would need a new package: not added.
- No component render test (React Native Testing Library): the tests cover the pure logic (rules, flow, pages, demo help) in 17 tests.

## store-page

**Routes:** src/app/stores/[slug].tsx -> /stores/<slug> (public, no sign-in; the same URL as the website)

- shared.json lists ['../store/api.ts', '../store/data.ts', '../store/rules.ts'] because my folder (store-page) is not named like the website's (store). sync-shared.mjs resolves that to frontend/src/features/store/* and writes the copies to mobile/src/features/store-page/store/ (not web/). It works with the script as it is; the paths just look odd.
- Layouts: the website never reads layout_code (no layout on its page, no picker in its Affichage). I followed the drawing and the API: header shape plus first tab and its name. Unlike the drawing, the Vitrine tab stays available in Journal and Catalogue, so nothing of the website's page is lost. I added the layout picker to the owner's Affichage sheet (PATCH layout_code; the backend accepts vitrine, journal, catalogue). The website should get the same, or the user may prefer to drop it.
- There is no 'Message' button. The hard rules allow conversations only around a product question or an order, and neither the website nor the drawing has one on the store page. The sticky actions are Suivre, the bell and Partager.
- 'Save' a store is the follow: the saved page lists a saved store as a store follow (saved contract). The phone has no separate save button, like the website.
- Owner Affichage blocks: the website's panel loses a hidden block for good (it rebuilds its order only from the shown blocks). The phone rebuilds order = shown blocks then hidden ones, so a hidden block can come back. The last shown block cannot be hidden, because an empty list would mean 'the default order'. Block codes the page does not draw (delivery, faq in the demo seed) are dropped on save, as on the website.
- Litiges tab: the API gives title and story as masked-text objects, which the website reads as plain strings and shows empty. The phone draws them with lib/masked-text (opaque bars, 'Numéro masqué' read aloud). The website reads the state through tiers.<state>.label, which has no 'unverified', so it shows no state. The phone shows the public state with the website's words dispute.band.state.*.
- Owner 'Publier depuis votre page' opens the Communautés tab (/communities). The website goes to /home?feed=community.
- The tint as text (hashtags, facts label) is the light tint on dark and the deep tint on light, as drawn ('--stx'), for contrast in light mode. The website uses the light tint in both themes.
- Words: the website's namespaces (store.*, tiers, dispute.band.state, dispute.mask, common.*, errors.*). New words are only in app.storePage: layout names and label, the share title, the bell's on/off toast, the search button label. Real Arabic is included.
- Product cards open /products/[id] (productHref), the phone route; the website uses /market?p=. Posts open /posts/[id], disputes /disputes/[id], orders /orders/[id], claim /disputes/new?about=store. All these phone routes exist now.
- 'copier le lien' is capitalised in the menu row; the word itself is the website's.
- Decorative Svg layers carry no accessibility props (react-native-web passes them to the DOM and logs errors). Decorative Views use aria-hidden.

**Not done:**

- Links to screens the phone does not have yet: owner 'Ajouter un produit' -> /dashboard/products?product=new, and the preview banner's 'Mise en route' -> /setup. They have no route under src/app yet, so they will show an unmatched route until the dashboard and setup features land.
- The drawing's extras that the website never built are not added: editing the bio, posting from the page, product hover alerts, price bands, the reach of posts. I kept to the website's features, plus layouts.
- Cover and logo upload (PATCH cover_media_id / logo_media_id) is not offered on the page. The website's Affichage does not offer it either.
- I did not try a save in the Affichage sheet in the browser (it would change the demo store's data). The sheet opens and draws correctly for the owner.

## verify

**Routes:** src/app/(tabs)/check.tsx: /check, the Vérifier tab. Takes a `q` param from home's scan box or a shared link. It runs q once and then removes it from the route, so a number never stays in a URL and the same link sent again runs again., src/app/check/s/[code].tsx: /check/s/<code>, the address that POST /lookup/store/share returns. It calls GET /public/checks/{code} and then replaces itself with /check?q=<store url>. If the link no longer works it shows a 'gone' message. The website has no page for this address yet.

- shared.json not used: the website's verify/data.ts imports @/lib/demo, and the classifier lives in frontend/src/lib/scan, which a feature's shared.json cannot reach. So detect.ts is an exact copy of frontend/src/lib/scan/detect.ts under a 4-line header, and a jest test fails if the two ever differ. The demo sample values are copied into data.ts with the same values as frontend/src/lib/demo.ts
- 'Déposer une réclamation' goes to /claim with {about: 'store'} when signed in (the claim tab always exists; /disputes/new could fall into disputes/[id]), else /sign-in?next=/check
- q is taken out of the route after it runs, for stores too (the website keeps a store's q). This keeps a number out of the URL and lets home send the same link again
- Clearing the box goes back to idle (the website keeps the last result); the reader's checks reload every time the screen is back at idle
- Idle shows 'Vos vérifications récentes' first, then the three 'how it works' cards (the website shows the cards first): on a phone the reader's own checks should not be below the fold
- 'Signaler une erreur' is a compact ticket sheet built in the feature (subject 'idea': reason, link already filled with the report's, text, proofs). The website opens the shell's full ticket window at its target step
- 'Pourquoi ce niveau' opens in place, as on the website, not in a sheet
- Phone numbers are formatted '+216 XX XXX XXX' while typed, using the website's formatPhoneInput (the website's hero box does this; its Vérifier box does not)
- The 'Vérifier' button in the box is the neutral secondary style (the website's .go style); the red primary is the sticky 'Déposer une réclamation'
- Added /check/s/[code] so a shared short-code link opens the report in the app
- New app words, only where the website has none (app.verify): clear, clipboardEmpty, shared.opening, shared.gone; written in fr, ar and en

**Not done:**

- The drawing's extras that the website did not build are left out: the WhatsApp / 'Copier le lien' share card (the native share sheet covers both), the 'Envoyer une capture' button on an unresolved link, the 'RÉPONSES DE LA BOUTIQUE' block, the per-type counts, and the photo-viewer note. Reason: the website's feature does not have them and their words are not in the website's messages
- The website's full ticket window (any subject, choosing what is reported) is not rebuilt here, only the 'idea' preset that this screen uses. It belongs in a shared shell sheet
- The error ticket was not sent during the visual check, because sending submits a real form. The sheet opens, loads the 4 reasons and fills the link; jest covers the send rules
- Screenshots are not blocked on the private number report: that needs expo-screen-capture and a development build (an open question already in docs/open-questions.md)

## proofs (Mes preuves, the in-app recorder; added 2026-10-16)

**Choices taken:**

- The recorder opens the phone's own camera for videos only (expo-image-picker, already installed), limited to the server's longest recording; `pickFiles({ camera: true, videos: true })` would let Android's camera take a photo
- No live recording clock: the phone's camera app films, so the sheet shows the limit (2:00) before starting
- It asks for the camera before opening a recording session, so a refusal wastes no session
- "Mes preuves" is reached from Mes commandes (a link under the title), the order's proofs block and the Vérifier receipt sheet; not from the Profil menu (the website's left menu has no entry either)
- Screenshots stay allowed on Mes preuves: they are the user's own files, as in the claim flow
- Phone-only words in `proofs/messages.json` (camera refused, cannot film, video cancelled, wrong video format, how to film, the keep sheet's source buttons and date labels): the website's camera words speak of the browser

**Not done:**

- An iPhone saves `.mov`, which the server's `proof_recording_mimes` setting does not take: the app says so and offers "Ajouter des fichiers" (Android, the first target, records MP4)
- No real recording was made in the preview (to keep the e2e database clean); tests cover the flow

## messages in an order (added 2026-10-16)

**Choices taken:**

- One composer hook (`messages/composer.ts`) for a conversation and for the box inside an order; it treats `accusation_not_allowed` as a label word and handles `conversation_closed`
- The order's thread refreshes every 15 s while the screen is in front; the first message opens the conversation; "Écrire un message" focuses the box (Messages when there is no box)

## directory, footer pages, listing link (added 2026-10-16)

**Choices taken:**

- `/stores` lists verified stores of both kinds side by side in a neutral order, as on the website; `/rules`, `/privacy`, `/help` share the website's words
- Vérifier shows the listing's seller when the public listing names one (Tayara); otherwise the website's "link not resolved" line

## offline copy and the shared order logic (added 2026-10-19)

- `src/lib/offline`: the last answer of Mes commandes (the "Tout" tab without a search, and its summary), each
  opened order (the buyer's view only, `/orders/[id]` without `?as=store`) with its store's public facts,
  Vérifier's Mes vérifications and the store reports opened there (never a phone lookup, never a report with a
  buyer or agent report), and the Mes litiges list with its counts. One JSON file per answer in the app's
  document folder (`expo-file-system`, already shipped with Expo: declared in package.json from the local
  store, no download); `localStorage` (prefix `tl_off_`) in the web preview.
- The band "Hors ligne · données du 19/10 à 14:02" (words `app.offline`, in the settings feature's
  messages.json) shows on every screen read from the copy; the screen's actions are off (the order's footer,
  "Écrire un message", "Ouvrir un litige", the quick buttons of the list, Vérifier's footer, "Déposer").
- Only on a dropped network (status 0, `network_error`): a 5xx, a 404 or a 401 still shows its own state.
- The copy has an owner (the account id, kept with the other small values): signing out, switching persona
  or turning off Paramètres › Confidentialité › "Copie hors ligne sur ce téléphone" deletes it. At most 30
  orders, 30 store facts and 20 store reports (`OFFLINE_LIMITS`).
- A cold start without network: the session's restore fails with a network error, the order screens, Mes
  litiges and Vérifier then open the copy; the restore is tried again when the app comes back to the front.
- checkout-orders also syncs the website's `checkout/flow.ts` and `orders/flow.ts` (the form reducer, the
  page's view, the order sent, one order's view and what each side may do now); `logic.ts` re-exports them.
  The screens are cut into parts (`components/checkout/*`, `components/order/*`, `OrderLabel.tsx`).
