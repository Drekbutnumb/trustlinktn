# Build map — drawings ↔ backend (2026-10-02)

The one working list for the build. For each screen: what it shows, where each part gets its data (an
**existing endpoint** or a **gap**), then every backend gap once, then the shared frontend pieces, then the
order of work. Replaces `docs/backend-todo.md` as the list to work from (that file stays as the history of
why each item exists; the ids below say which of its blocks they come from).

**How it was made:** the endpoints come from the live API (229 operations, identical to
`docs/design/openapi.json`); the screen parts come from script outlines of the drawings
(`docs/design/*.dc.html`); every endpoint written here was checked by script against the API.
Paths are relative to `/api/v1`.

**Legend:** ✅ exists · 🟡 exists, needs a change · ❌ missing (gap id) · size S ≈ a few hours, M ≈ 1–2
days, L ≈ 3+ days (for one model, backend + tests). **ASK** = a product choice to confirm with the user first.

---

## 1. Screens at a glance

| Screen (drawing) | Proposed URL | Frontend | Backend today | Blocked by |
|---|---|---|---|---|
| Landing | `/` | ✅ coded | ✅ | — |
| Sign-in | `/sign-in` | ✅ coded | ✅ | — |
| Sign-up (`signup`) | `/sign-up` | ✅ coded (two kinds of store, real screenshot upload; section 1) | ✅ | — |
| **App frame** (every signed-in page) | — | ✅ section 0 (2026-10-03) | ✅ | — |
| **Vérifier** (`verify`) | `/check` | ✅ section 4 (2026-10-05) | ✅ ~80 % | VER-1…5 |
| Home · Litiges (`home`) | `/home` | ✅ section 3 (2026-10-05) | ❌ | PUB, HOME |
| Home · Communautés (`home`) | `/home?feed=community` | ✅ section 3 (2026-10-05) | ✅ ~75 % | COM-1…5 |
| Home · Marché (`home`) + product window | `/market` (`?p=<id>` window), `/products/{id}` | ✅ section 6 (2026-10-05) | ✅ | CAT, DLV, ORD-1 |
| Dispute thread (`dispute`) | `/disputes/{id}` | ✅ section 2 (2026-10-05) | 🟡 parties only | PUB, THR |
| Claim window (`claim`) | `/disputes/new` | ✅ section 5 (2026-10-05) | 🟡 | CLM-1…4 |
| Mes litiges (`disputes`) | `/disputes` | ✅ section 5 (2026-10-05) | 🟡 | CLM-5 |
| Post page (`post`) | `/posts/{id}` | ✅ section 5 (2026-10-05) | ✅ ~80 % | COM-3, COM-6 |
| Ordering steps (`order`) | `/checkout?store=<profile id>` (own tab) | ✅ section 7a (2026-10-05) | ✅ | — |
| Mes commandes (`orders`) | `/orders`, `/orders/{id}` (`?as=store` for the store) | ✅ section 7a (2026-10-05); messages of an order: 7b | ✅ | MSG (7b) |
| Messages (`messages`) | `/messages` (`?c=<id>`) | ✅ section 7b (2026-10-05) | ✅ | — |
| Ma boutique (`dashboard`) | `/dashboard/{tab}` | ✅ sections 6, 7a, 9a, 9b (2026-10-06): one frame, all nine tabs of the drawing (Aujourd'hui, Commandes, Produits with Catalogue / Stock / Sorties, Messages, Analyse with Audience, Marché with Les prix / La demande / Veille / Hashtags, Livraison, Réputation, Réglages) | ✅ | — |
| Store page (`store`) | `/stores/{slug}` | ✅ section 8a (2026-10-05) | ✅ | — |
| Buyer profile (`profile`) | `/profile/{nickname}` | ✅ section 8a (2026-10-05) | ✅ | — |
| Settings + tickets (`settings`) | `/settings/{section}` | ✅ sections 8b + 8b-2 (2026-10-06): per audience (a store gets Boutique and Vente et livraison), Confidentialité with hidden accounts, Mes données and the sensitive zone; the Boutique section's "L'enseigne et le magasin" block is still only in `/setup` | 🟡 | — |
| Enregistrés (`saved`) | `/saved` | ✅ section 8c (2026-10-05) | ✅ | — |
| New store (`start`) | `/setup` | ✅ coded (section 1: lock, verification window, Mise en route, open screen) | ✅ | CAT-2 (the first product: skipped until products exist) |
| Moderator screens | `/mod/...` | ❌ not drawn | 🟡 | MOD (draw first, ASK) |

**URLs decided 2026-10-03** (user: "change some as professionally and go"; `src/lib/routes.ts`): `/home`
(`?feed=communities`), `/check` (Vérifier; `/check?q=` store permalink — not `/verify`, which would clash
with store verification), `/disputes`, `/disputes/{id}`, `/disputes/new` (claim window), `/posts/{id}`,
`/market`, `/products/{id}`, `/checkout` (ordering steps), `/orders`, `/orders/{id}`, `/messages`,
`/notifications`, `/saved`, `/settings/{section}`, `/dashboard/{tab}`, `/setup` (new store),
`/stores/{slug}`, `/profile/{nickname}`, `/moderation/...`; share links `/d/{code}` (dispute) and
`/s/{code}` (scan report) next to the backend's `/c/` `/r/` `/o/`. The "Proposed URL" column above is
the first proposal.

---

## 2. Each screen, part by part

### 2.1 App frame (shared by every signed-in page)
| Part | Source |
|---|---|
| Account, role, nickname, verified store or not | ✅ `GET /me`, ✅ `GET /stores/mine` |
| Left menu (8 items, same everywhere) + counters (disputes to answer, orders, unread messages, store to-dos) | ✅ `GET /me/counters` (NTF-1; messages: null until MSG) |
| Notifications popover, read one / all | ✅ `GET /me/notifications`, `POST /me/notifications/read-all`, `POST /me/notifications/{notification_id}/read` |
| Language, theme | ✅ `PATCH /me` (language); theme on the device |
| Account menu → Paramètres / Contacter un modérateur (ticket window) / Se déconnecter | ✅ `POST /auth/logout`; ✅ TKT-1 for the ticket window |
| Guest rail (no account: Accueil, Vérifier, Communautés + sign in / sign up) | front only |

### 2.2 Vérifier
| Part | Source |
|---|---|
| Search box (store link or number; words are not checked here), scan steps | ✅ `POST /lookup/store`, `POST /lookup/phone`, `POST /lookup/carrier` |
| Link that can't be matched → ask for the page address | ✅ `link_unresolved` in the lookup answer |
| En bref + level badge + tier bar + "pourquoi ce niveau" | ✅ lookup `claims_by_buyers.tier` and counts |
| Chronologie | 🟡 first_seen, verified_since, previous_handles exist → ✅ VER-2 (events list) |
| Signalements as rows (type, state, outcome, month, "Voir le litige ›") | ✅ VER-1 (rows) + PUB-10 (links to public threads) |
| Identity + answers (owner verified, business number, answered / settled) | ✅ lookup `store` fact sheet |
| Photos (indexed, also elsewhere, originals, side-by-side) | ✅ lookup `photos` |
| Commandes et notes (confirmed orders, ratings by criterion) | ✅ lookup `commerce`, ✅ `GET /public/stores/ratings` |
| Buyer report (a verified store checking a number) | ✅ lookup `buyer_report` |
| Suivre / save / share | ✅ `PUT /stores/{profile_id}/follow`; ✅ save = the follow (SAV-1); ✅ VER-4 (share link) |
| Récentes / Suivies + "depuis votre dernière vérification" | ✅ VER-3 |
| Sticky actions: Déposer une réclamation / Ajouter une preuve d'achat | links to the claim window; ✅ `POST /ratings` (receipt proof) |
| Signaler une erreur dans ce rapport | ✅ TKT-1 |

### 2.3 Home (one drawing, three views + the right column)
| Part | Source |
|---|---|
| Hub / scan box: a known store answers in place, a number never | ✅ `POST /lookup/store` (light use) → 🟡 HOME-5 |
| **Litiges feed** (tabs, filters, day groups, cards with steps and state) | ✅ PUB-5, PUB-1, PUB-2 |
| Card menu: pas intéressé, pourquoi, suivre, save, share | ✅ HOME-6, THR-5, SAV-1 |
| "À vous" (things to do with deadlines + news) | ✅ HOME-1 |
| Start a claim from the feed (pick who) | links to the claim window |
| Right · Litiges: next 7 days, Mes litiges counts, lire un litige, followed stores' changes, this week on TrustLinkTN | ✅ HOME-2, CLM-5, HOME-4, HOME-3; ✅ `GET /me/following/stores`, `GET /suggestions/stores` |
| **Communautés feed** (tabs, filters, explain, not interested) | ✅ `GET /feed`, `GET /feed/explain/{post_id}`, `POST /feed/not-interested` |
| Composer (guard, similar questions, store publication) | ✅ `POST /posts`, `POST /community/composer-hints`, `POST /content-check`, `POST /media/uploads` |
| Shared dispute / shared product in a post | ✅ COM-3, COM-4 |
| Hidden by reports, animateur | 🟡 reports ✅ `POST /content-reports`; ✅ COM-2 |
| Right · Communautés: pour vous ici, vos communautés (pulse), propose a community, sujets de la semaine | ✅ `GET /me/communities`, `GET /suggestions/communities`; ✅ COM-1, COM-5 |
| **Marché** feed / grid, filters, recently arrived | ✅ CAT-6 |
| Marché search (understood words, hashtags, stores with that hashtag, saved searches, by photo) | ✅ CAT-7; saved searches ✅ `POST /me/saved/searches` (SAV-3) |
| Compare (up to three) | front only (data from CAT-6) |
| **Product window** (gallery, announced vs received, colour/size, delivery to my town, order in two clicks, description, comments thread, store) | ✅ CAT-8, DLV-2, ORD-1, ORD-2 |
| Right · Marché: my order on its way, saved searches, "acheter ici, c'est" | ❌ ORD-7, SAV-1 |
| Basket drawer (grouped by store) | ✅ ORD-1 |

### 2.4 Dispute thread
| Part | Source |
|---|---|
| Thread for the two parties (entries, proofs, outcome) | ✅ `GET /claims/{claim_id}` |
| Thread for the public and guests (masked) + "who sees what" tag + Originaux / Vue publique switch | ✅ PUB-6, PUB-3, PUB-4 |
| Band: state, type, five steps, clock, follow / save / share | 🟡 state ✅; follow / save ✅ `PUT /public/disputes/{case_number}/follow` (one row: a saved dispute is its follow, section 8c); ✅ THR-2 (clock per turn) |
| Composer: proof required, guard, numbers masked, label words stop, public preview | ✅ `POST /claims/{claim_id}/entries`, ✅ `POST /evidence/uploads`, `POST /evidence/{evidence_id}/complete`; ✅ THR-1 (turns), PUB-3 (masking preview) |
| "Aidez-moi à rédiger", Traduire | ✅ `POST /ai/draft-reply`, `POST /ai/translate` |
| Proposer un accord / Accepter / Refuser | ✅ `POST /claims/{claim_id}/resolutions`, `.../accept`, `.../decline` |
| Ending block + Faire appel (7 days) | ✅ `POST /appeals`; 🟡 THR-3 (7 days instead of 30) |
| Proof viewer (compare) | ✅ `GET /evidence/{evidence_id}/view` (parties); ✅ PUB-4 (masked copies for the public) |
| Les autres litiges de cette boutique | ✅ PUB-10 |
| Signaler une info personnelle visible / une erreur | ✅ TKT-1 |

### 2.5 Claim window
| Part | Source |
|---|---|
| 1 · who (store link, number, delivery company; a store: buyers and companies) | ✅ `POST /lookup/store`, `GET /lookup/carriers`, `GET /reference` |
| An open dispute with the same store: said, never blocked | 🟡 today `POST /claims` answers 409 → ✅ CLM-1 |
| 2 · what happened + helper (format, missing facts, your original text) | ✅ `POST /ai/claim-helper` → 🟡 CLM-4 |
| 3 · proofs (upload, refused file reason) | ✅ `POST /evidence/uploads`, `POST /evidence/{evidence_id}/complete` |
| Masking one screenshot (zones proposed, draw a zone) | ✅ CLM-3 |
| 4 · who will see what, what happens next, live preview card | front (rules) + ✅ PUB-2 states |
| Send | ✅ `POST /claims` |
| Draft kept when closing | ✅ CLM-2 (ASK: on the device or the account) |

### 2.6 Mes litiges
| Part | Source |
|---|---|
| My disputes (filed / about me) | ✅ `GET /me/claims`, `GET /me/claims-against` |
| Four numbers, "moved since last visit", tout marquer comme vu, follow / unfollow, drafts | ✅ CLM-5, THR-5, CLM-2 |
| Details under a row (last events, what's missing, accept / refuse a proposal) | ✅ `GET /claims/{claim_id}`, resolutions endpoints |

### 2.7 Post page
| Part | Source |
|---|---|
| Post, comments tree, reply, react, accepted answer, edit / delete | ✅ `GET /posts/{post_id}`, `GET /posts/{post_id}/comments`, `POST /posts/{post_id}/comments`, `PUT /posts/{post_id}/reactions/{kind}`, `PUT /posts/{post_id}/accepted-answer` |
| Translation under a Derja reply | ✅ `POST /ai/translate` |
| Shared dispute card + the store's reply joined to it | ✅ COM-3 |
| Follow the discussion, attachments on replies, mentions | ✅ COM-6 |
| Hidden by the animateur | ✅ COM-2 |
| Right: same community, community card | ✅ `GET /communities/{slug}`, `GET /feed` |

### 2.8 Ordering steps (own tab)
| Part | Source |
|---|---|
| The basket group to order | ✅ `GET /me/basket` (groups, modes, fees), `PUT/PATCH/DELETE /me/basket/lines` (ORD-1) |
| Product step (options to choose), delivery step (mode, governorate, for whom, note, fee, day) | ✅ `PATCH /me/basket/lines/{line_id}`, `POST /me/orders/market` (ORD-2) |
| What the store will see / never see; consent | ✅ consent + commitment in `POST /me/orders/market` |
| Missed-delivery warning + required tick | ✅ `409 first_order_pending` (`reason` first_order / missed_deliveries) |
| Order slip, done, waiting (first order still open) | ✅ the reply of `POST /me/orders/market` |

### 2.9 Mes commandes
| Part | Source |
|---|---|
| My orders (orders recorded by stores + Marché orders) | ✅ `GET /me/orders`, `GET /me/orders/summary`, `GET /me/orders/{order_id}` |
| Parcel-label cards: tracking, last message, expected day, sums | ✅ ORD-7 (typed tracking); last message ❌ MSG-2 (7b) |
| One order: steps, what to do now (per side), tracking | ✅ `GET /me/orders/{order_id}`, `GET /me/store/orders/{order_id}` + the moves (ORD-3, ORD-5) |
| "Comme sur la photo ?" at reception; received / not received | ✅ `POST /me/orders/{order_id}/as-pictured`, `/received`, `/not-received` (ORD-4) |
| Buyer reliability for the store (once confirmed on both sides) | ✅ `buyer_record` in `GET /me/store/orders/{order_id}` (logged view); the full record page ACC-2 |
| A problem: proofs already joined → claim | ✅ claim draft from `as-pictured` no / `went-well` no; order record PDF attached (CLM-6) |
| Messages of this order | ✅ "Messages avec …" opens the order's conversation in Messages (`POST /me/conversations {order_id}`) |
| How it went (both sides) | ✅ REV-2 (the buyer's « comme sur la photo », `POST /me/store/orders/{order_id}/went-well`, the 7-day timer) |

### 2.10 Messages
| Part | Source |
|---|---|
| Everything (list, conversation, order events inside, guards, upload, translate, report, ready replies, context column, closing) | ✅ `GET /me/conversations`, `POST /me/conversations`, `GET /me/conversations/{conversation_id}`, `POST /me/conversations/{conversation_id}/messages`, `POST /me/conversations/{conversation_id}/read`, `GET /me/store/ready-replies` (MSG-1…6); ✅ reuse `POST /ai/translate`, `POST /content-check` |
| Buyer phone / address reveal on the order slip | ✅ `POST /me/store/orders/{order_id}/contact` (ORD-6) |

### 2.11 Ma boutique (dashboard, nine tabs)
| Tab | Source |
|---|---|
| Aujourd'hui (queue of the day, time ruler) | ✅ `GET /me/store/today`, `GET /me/store/today/glance` (hero, since yesterday, tiles, seven days), `GET /me/store/tab-counts` (the store chip, the numbers on the tabs) |
| Commandes (order book + Marché orders, one list) | ✅ `GET /me/store/orders`, `POST /me/store/orders/confirm`, moves, contact (section 7a); order book endpoints unchanged |
| Préparation (packing list, pickup, labels, photo before shipping) | 🟡 `GET /me/store/orders/packing`; labels + photo before shipping later |
| Produits + the product window (category forms, variants, stock, promo, schedule, preview) | ✅ section 6 (`/dashboard/products`); Stock and Sorties sections with DSH-8 (9b) |
| Messages (threads of 4 kinds) | ✅ the tab opens the Messages page (one place for every conversation) |
| Analyse (four answers + Audience) | ✅ `GET /me/store/analysis`, `GET /me/store/audience`, `POST /market/views` |
| Marché (price position, close products, watch) | ✅ `GET /me/store/market`, `GET /me/store/watch` |
| Livraison (24-governorate map, fees, parcel sizes, carrier money) | ✅ `GET /me/store/delivery`, `GET /me/store/delivery/board`, `POST /me/store/orders/{order_id}/remitted`, `POST /me/store/orders/{order_id}/came-back`; the zones are edited in `/setup` |
| Réputation (state by month, facts shown, reviews, trust card) | ✅ `GET /me/store/reputation`, `POST /ratings/{rating_id}/reply` |
| Réglages (shop, delays, returns, pages and number, opening, automatic rules, WhatsApp, Monday summary, FAQ) | ✅ `GET /me/store/rules`, `PUT /me/store/rules`, `GET /me/store/details`, `PATCH /me/store/details`, `GET /me/store/ready-replies`, `POST /me/store/ready-replies`, `DELETE /me/store/ready-replies/{reply_id}`; hours, type, hashtags and FAQ still in `/setup` |
| Command bar search | ✅ `GET /me/store/search` |

### 2.12 Store page (public + owner views)
| Part | Source |
|---|---|
| Header: cover, logo, name, verified tag (two kinds), type, bio, shop hashtags, chips, follow, counts | ✅ `GET /public/stores/{slug}`, `PUT /stores/{profile_id}/follow` (+ `notify_products`) |
| Facts record (kept by TrustLinkTN) | ✅ `facts` in `GET /public/stores/{slug}` (SPG-2) |
| Tabs: Produits (grid / timeline / list / lookbook, search inside) | ✅ `GET /public/stores/{slug}/products` (grid, month groups, search, categories); the lookbook layout later |
| Publications | ✅ `GET /stores/{profile_id}/posts` |
| Acheteurs (reviews, how it went) | ✅ `GET /public/stores/{slug}/reviews` (REV-1 as drawn waits) |
| Litiges | ✅ `GET /public/stores/{slug}/disputes` |
| Infos (about, delivery zones, Le magasin, returns, FAQ) | ✅ in `GET /public/stores/{slug}` |
| Side: vous et cette boutique, delivery ticket (quote per governorate), active today, returns stamp, hashtags, Le magasin | ✅ `viewer.you_and_store`, `delivery`, `shop`, `returns`, `facts.last_active_at` |
| Owner: edit (cover, bio, layout, tint, pins), add a product (product window), publish | 🟡 `PATCH /me/store/page` (tint, pins, blocks; cover / logo in the API); the page's "Ajouter un produit" and composer later |

### 2.13 Buyer profile
| Part | Source |
|---|---|
| Public strip (nickname, bio, colour, member since, confirmed facts, posts, reviews, communities) | ✅ `GET /public/profiles/{nickname}` (+ `/posts`, `/reviews`, `/communities`) |
| Fiche de fiabilité (private), three eyes (me / public / a store), watermark, who looked | ✅ `GET /me/record`, `GET /me/record/views`, the store's view `GET /public/profiles/{nickname}` with `order_id` |
| Edit (bio, colour, switches) | ✅ `GET /me/profile`, `PATCH /me/profile` |

### 2.14 Settings + tickets
| Section | Source |
|---|---|
| Compte (name, e-mail, phone, password, language, look, motion) | ✅ `GET /me/settings`, `PATCH /me/settings`, `POST /me/email/change`, `POST /me/email/confirm`, `POST /me/phone/change/start`, `POST /me/phone/change/verify`, `POST /me/password` |
| Confidentialité (who sees what, who looked, hidden accounts, data, delete) | ✅ `GET /me/hidden-accounts`, `POST /me/hidden-accounts`, `DELETE /me/hidden-accounts/{nickname}`, `GET /me/data-export`, `POST /me/data-export`, `POST /me/deletion`; a store: `PATCH /me/store/settings`, `POST /me/store/close/start`, `POST /me/store/close`, `POST /me/store/reopen` |
| Notifications (event × channel, quiet hours) | ✅ `GET /me/notification-settings`, `PUT /me/notification-settings` |
| Livraison (buyer: addresses, second phone, note) | ✅ `GET /me/addresses`, `POST /me/addresses`, `POST /me/addresses/{address_id}/default`, `PUT /me/delivery-note` |
| Sécurité (sessions, alert on new sign-in) | ✅ `GET /me/sessions`, `POST /me/sessions/revoke-others`, `PUT /me/security` |
| Boutique (store: verification, business number, L'enseigne et le magasin, pause / close) | ✅ `GET /me/store/settings`, `POST /me/store/pause`, `POST /me/store/resume`, `POST /stores/{profile_id}/business-phone/start`, `POST /stores/{profile_id}/business-phone/verify`; 🟡 "L'enseigne et le magasin" only in `/setup` (STO-5 routes exist) |
| Vente (store) | ✅ `PATCH /me/store/settings` (pick-up, own delivery); delay, rules, ready replies in "Ma boutique › Réglages" (slice 9) |
| Mes tickets + the ticket window | ✅ window (7b) and page: `GET /me/tickets`, `GET /me/tickets/{ticket_id}`, `POST /me/tickets/{ticket_id}/messages` |
| Aide | ✅ `GET /ai/help/topics`, `POST /ai/assistant` |

### 2.15 Enregistrés
| Part | Source |
|---|---|
| Saved posts | ✅ `GET /me/saved/items` (the old `GET /me/saved` kept for the communities) |
| Saved products, disputes, searches, stores (follows); lists, notes, alerts, "depuis votre dernière visite" | ✅ `GET /me/saved/items`, `PUT /me/saved/items/{type}/{ident}`, `DELETE /me/saved/items/{type}/{ident}`, `POST /me/saved/seen`, `GET /me/saved/lists`, `POST /me/saved/lists`, `PATCH /me/saved/lists/{list_id}`, `DELETE /me/saved/lists/{list_id}`, `GET /me/saved/searches`, `POST /me/saved/searches`, `PATCH /me/saved/searches/{search_id}`, `DELETE /me/saved/searches/{search_id}` |
| Store: Prix à suivre, "chez vous" | ✅ `GET /me/saved/watch`, `GET /me/store/saves-week` |

### 2.16 New store (start) and the sign-up's store part
| Part | Source |
|---|---|
| Sign-up: "une page ailleurs ?" + store born here (name, e-mail required) | ✅ `POST /auth/signup` (`store_kind`, `store_name`; STO-2, STO-3) |
| Verification window, code ticket, scanner, not found | ✅ `POST /stores/ownership`, `GET /stores/ownership/{challenge_id}`, `POST /stores/ownership/{challenge_id}/check` |
| Screenshot import → moderator | ✅ `POST /evidence/uploads` (`profile_screenshot`) + `POST /stores/ownership/{challenge_id}/screenshot` (STO-7); the moderator's decision reaches the bell (`store.verified` / `store.refused`) |
| Store born here: e-mail code boxes | ✅ `POST /auth/email/verify-code`, `POST /auth/email/verify`, `POST /auth/email/resend` (grants the native ownership, STO-2) |
| Refused (page verified by someone else) | ✅ conflict `store_already_verified` |
| Locked tiles until verified, "what you can already do" | ✅ `GET /me/store` `locked_actions` / `available_actions` (STO-4) |
| Mise en route: enseigne (type, hashtags, real shop, logo), livraison, retours, premier produit; shutter; page building itself | ✅ `GET`/`PATCH /me/store/details`, `GET`/`PUT /me/store/delivery`, `GET /reference/stores`, `POST /me/store/skip-first-product` (STO-5, DLV-1, DLV-2, STO-6 set-up part); ❌ CAT-2 (the product window) |
| Open screen (share code, first order guide) | ✅ `POST /me/store/open`, `GET /me/store/qr.png` (STO-6 set-up part) |

---

## 3. Backend gaps (each once)

`Needs` = gaps to build first. `Screens` uses the drawing names. Origin = the section of
`docs/decisions.md` (D: …) or `docs/backend-todo.md` (T: …) that explains it.

### A · Public disputes (PUB) — D: "Dispute thread: drawing ↔ backend contract", "Hard rules rewritten"
| Id | What | Size | Needs | Screens |
|---|---|---|---|---|
| PUB-1 | ✅ (2026-10-05) Public projection of a claim and its entries, built by a service: allowed only for disputes against stores and delivery companies (never seller→buyer, never a phone number or an agent); buyer shown as "Acheteur" | L | — | dispute, home, store, verify |
| PUB-2 | ✅ (2026-10-05) Three public states (lookup): Non vérifié (automatic checks passed, weight 0) / Revue finale (fast-track, weight 0) / Vérifié par un modérateur; remove the "established reporter" gate in `services/claims.py` | M | PUB-1 | all dispute screens |
| PUB-3 | ✅ (2026-10-05) Masked text: names, numbers, addresses masked automatically in claim and entry text (reuse the filters + OCR/AI labels); label words stop publication; preview for the author | M | PUB-1 | dispute, claim |
| PUB-4 | ✅ (2026-10-05) Masked file copies public only after a moderator confirmed the masking; a public view of masked copies | M | PUB-1 | dispute |
| PUB-5 | ✅ (2026-10-05) Public feed endpoint: tabs, platform and state filters, day groups, cursor; readable signed out | M | PUB-1, PUB-2 | home |
| PUB-6 | ✅ (2026-10-05) Public thread endpoint for non-parties and guests, with the reader's role (reporter / store / public / guest) | M | PUB-1 | dispute |
| PUB-7 | ✅ (2026-10-05) Public case number, type and amount on the card | S | PUB-1 | home, dispute |
| PUB-8 | ✅ (2026-10-05) Replies go public through the same masking path | S | PUB-3 | dispute |
| PUB-9 | ✅ (2026-10-05) Guarantee tests: no public endpoint returns an original, a buyer's identity, an agent, a seller→buyer claim or a phone target | M | PUB-1…8 | — |
| PUB-10 | ✅ (2026-10-05) A store's (or company's) public disputes as a list | S | PUB-1 | store, verify, dispute |

### B · Thread rules (THR) — D: "Dispute thread contract"
| Id | What | Size | Needs | Screens |
|---|---|---|---|---|
| THR-1 | ✅ (2026-10-05) Turns: a reply passes the turn; one "ajout" per turn usable during the other side's turn | M | — | dispute |
| THR-2 | ✅ (2026-10-05) A deadline per turn for both sides; a moderator steps in when it runs out (job) | M | THR-1 | dispute, home, disputes |
| THR-3 | ✅ (2026-10-05) Settings: answer in 10 days (14 today), appeal in 7 days (30 today); turns per side **ASK** (3 today) | S | — | dispute |
| THR-4 | ✅ (2026-10-05) Settlement as its own block: check the thread output gives `open_resolution.can_answer` | S | — | dispute |
| THR-5 | ✅ (2026-10-05) Follow a dispute (not a party) + notifications when it moves | S | — | dispute, home, disputes |

### C · Claims and Mes litiges (CLM) — D: "Claim window", "Mes litiges"
| Id | What | Size | Needs | Screens |
|---|---|---|---|---|
| CLM-1 | ✅ (2026-10-05) Allow a new claim on the same target for another incident (today 409 `duplicate_claim`); say an open dispute exists | S | — | claim |
| CLM-2 | ✅ (2026-10-05) Drafts (**ASK**: device or account) | S | — | claim, disputes |
| CLM-3 | ✅ (2026-10-05) Masking by the reporter on their own screenshots before sending | M | PUB-3 | claim |
| CLM-4 | ✅ (2026-10-05) The helper returns the missing facts per field | S | — | claim |
| CLM-5 | ✅ (2026-10-05) Counters (à vous, en cours, terminés, brouillons), "moved since last visit", mark as seen | S | — | disputes, home |
| CLM-6 | ✅ (2026-10-07, section 9c) the order's conversation is attached too (`conversation_record` PDF, private) — (2026-10-05) the order record (PDF, `order_record` evidence) is attached; the conversation with MSG-1 (section 7b) — A claim opened from an order attaches the order, its conversation and its tracking as evidence | M | ORD-2, MSG-1 | orders, messages |

### D · Home (HOME) — D: "Home, Litiges view v3 … v6"
| Id | What | Size | Needs | Screens |
|---|---|---|---|---|
| HOME-1 | ✅ (2026-10-05) "À vous": things to do with deadlines + news, across disputes, orders, messages and store items | M | THR-2 | home |
| HOME-2 | ✅ (2026-10-05) The next 7 days of deadlines | S | HOME-1 | home |
| HOME-3 | ✅ (2026-10-05) Platform week counters (filed, answered in time, resolved) | S | — | home |
| HOME-4 | ✅ (2026-10-05) What changed at followed stores (disputes, products) | S | PUB-10, CAT-5 | home |
| HOME-5 | ✅ (2026-10-05) Light store answer for the scan box (tier + 2–3 facts); a number never answers in place | S | — | home |
| HOME-6 | ✅ (2026-10-05) Dispute feed extras: not interested, why this dispute | S | PUB-5 | home |
| HOME-7 | ✅ (2026-10-05) "Tour seen" per account | S | — | home |

### E · Communities extras (COM) — D: "Communautés page…", "Communautés merged into the home", "Post page", "Sharing a product…"
| Id | What | Size | Needs | Screens |
|---|---|---|---|---|
| COM-1 | ✅ (2026-10-05) A member proposes a community; an admin decides with a reason | S | — | home |
| COM-2 | ✅ (2026-10-05) Animateur role (named by an admin): pin a post or reply, hide one until a moderator decides | M | — | home, post |
| COM-3 | ✅ (2026-10-05) Post kind "shared dispute": live card, once per dispute per community, a party posts under own pseudo; the store's reply pinned | M | PUB-1 | home, post |
| COM-4 | ✅ (2026-10-05) Post kind "shared product": big / mini card, writer's photos or one short video, verified purchase, live price and stock; store product posts only in category communities, once a day (setting); community kind (category / help) | M | CAT-2 | home, post, store |
| COM-5 | ✅ (2026-10-05) Per-community week numbers, new since last visit, subjects of the week (AI classification), "pour vous" counts | M | — | home |
| COM-6 | ✅ (2026-10-05) Follow a post; attachments on replies (photos, one PDF) with the same automatic check; mentions (@member, @store) | M | UPL-1 | post |

### F · Stores: two kinds, the gate, details, set-up (STO) — D: "Two kinds of store…", "New store, second pass", "Upload wording…"
| Id | What | Size | Needs | Screens |
|---|---|---|---|---|
| STO-1 | ✅ (2026-10-03) Verification kind `social` / `native` (lookup) on the ownership period; every store answer returns it (tag "Vérifiée" / "Vérifiée sur TrustLinkTN") | M | — | every store name |
| STO-2 | ✅ (2026-10-03) Store born here: internal platform "trustlinktn" profile (slug); sign-up fields `store_kind`, `store_name`, `store_url` optional; the e-mail confirmation grants the native ownership | M | STO-1 | signup, start |
| STO-3 | ✅ (2026-10-03) Guards for stores born here: name not like a verified store, one per phone number, 5 open orders until 3 finished (settings) | S | STO-2 | signup, order |
| STO-4 | ✅ (2026-10-03) One gate `has_verified_store` in front of every store action; the API says what is locked | S | STO-1 | start, all store screens |
| STO-5 | ✅ (2026-10-03) (pins come with CAT) One store-details resource: type (`store_types`), shop hashtags (≤ 5), real shop (address, governorate, hours per day, Maps link, history), bio, description, logo, cover, layout, tint, pinned products / post, FAQ, structured return policy | M | UPL-1 | start, settings, store, home (Marché strip) |
| STO-6 | ✅ (2026-10-06: pause / close with an SMS code / reopen done in section 8b-2) (2026-10-03) set-up state, open done; first product (step 4) done 2026-10-05; pause / close / SMS for sensitive actions later — Set-up state (identity, delivery, returns, first product) and store state (in preparation / open / paused / closed, 30 days to reopen); sensitive actions need an SMS code | M | STO-5, DLV-2, CAT-2 | start, settings, store |
| STO-7 | ✅ (2026-10-03) Ownership screenshot by real upload; coded sign-up copy "Importez…" (fr / ar / en) with the upload in place | S | UPL-1 | signup, start |
| STO-8 | ✅ (2026-10-07) `GET /me/store/prefill` (the line, categories, hashtags with where each was read and the reading's date; a reading older than `store_prefill_max_age_days` or none asks a new one through the outbox, "en cours" never blocks) + `POST /me/store/prefill/logo` (the page's picture while there is no logo); the button in /setup and Paramètres › Boutique only proposes ("Enregistrer" / "Annuler"), never for a store born here; demo: Jasmin Déco's Facebook page — "Remplir depuis ma page": prefill from the page snapshot | S | — | start |
| STO-9 | ✅ (2026-10-03) A store born here adds a page later and becomes `social` (reuse the ownership challenge) | S | STO-1 | settings |

### G · Catalogue and Marché search (CAT) — D: "Marché (shop)" v1–v4, "Store dashboard v2", "Products of any kind…", "Hashtags are search keys"
| Id | What | Size | Needs | Screens |
|---|---|---|---|---|
| CAT-1 | ✅ (2026-10-05) Categories as data: categories (own form, sensitive, forbidden, parcel size, warranty), types, option axes and values, fixed fields, ready fields | L | — | dashboard, home |
| CAT-2 | ✅ (2026-10-05) Products: variants (colours, sizes, stock per colour × size), condition, warranty, parcel size, free option, extra lines, description, fact sheet values as rows, size guide, delivery exceptions, promotion with end date (job), scheduled release (job), draft autosave, completeness | L | CAT-1, STO-4 | dashboard, store, start, home |
| CAT-3 | ✅ (2026-10-05) Product photos through the image registry (originals; the reverse-image check flags, never blocks) | S | CAT-2 | dashboard |
| CAT-4 | ✅ (2026-10-05) Product hashtags (≤ 8, one normaliser with shop hashtags, Derja / Arabic spellings to one key, numbers and label words blocked) | S | CAT-2 | dashboard, home |
| CAT-5 | ✅ (2026-10-05) Price history and product events (added, back in stock, price changed, sold out) | S | CAT-2 | store, home, saved, dashboard |
| CAT-6 | ✅ (2026-10-05; the 'delivers to my governorate' filter and per-category value filters later: the card says `delivered: false`) Marché listing: feed / grid, neutral sorts, filters (category, per-category values, condition, price, in stock, delivers to my governorate, store type), recently arrived | M | CAT-2, DLV-2 | home, store |
| CAT-7 | ✅ (2026-10-05) Marché search: words → filters (price cap, size, Derja / Arabizi), the hashtag rule ("lin" never finds "Maison Lina"), stores with that shop hashtag, instant answers, search by photo (reverse index) | M | CAT-6 | home |
| CAT-8 | ✅ (2026-10-05; 'comme sur la photo' and the 'ordered it' fact wait for orders, ORD-4) Product window data: comments / questions / store answers in one thread with the "ordered it" fact, useful, report; "comme sur la photo" n of m (hidden under 3) + buyers' photos; "pay first" detector | M | CAT-2, ORD-4 | home, dashboard |
| CAT-9 | ✅ (2026-10-05) Restock alert; waiting list per size | S | CAT-2 | home, store, dashboard |
| CAT-10 | ✅ (2026-10-05) Sensitive category → moderator before publication; forbidden category refused | S | CAT-1 | dashboard |

### H · Delivery (DLV) — D: "Products of any kind + the 24 governorates", "Marché (shop)"
| Id | What | Size | Needs | Screens |
|---|---|---|---|---|
| DLV-1 | ✅ (2026-10-03) (the buyer's default governorate comes with ORD) The 24 governorates (region, names fr / ar / en, map position); the buyer's default governorate | S | — | many |
| DLV-2 | ✅ (2026-10-03) (parcel-size supplements come with DLV-4) Store delivery zones (served, fee, delay), parcel-size supplements, own delivery and pickup; a delivery quote (store × governorate) | M | DLV-1 | start, dashboard, store, home, order |
| DLV-3 | 🟡 (2026-10-05) typed tracking done; carrier connectors dropped by the user (decisions 2026-09-29) — The store's carrier account (encrypted key, test), one connector interface + adapters; typed tracking as the fallback; tracking events pulled by a job (**ASK**: a demo adapter for ColisExpress?) | L | ORD-3 | orders, dashboard |
| DLV-4 | ✅ (2026-10-06) the money with each carrier ("payé" per parcel), returns "le colis est revenu"; nothing passes through TrustLinkTN — Carrier money (paid back per parcel), returns "came back" (stock restored) | M | ORD-3 | dashboard |

### I · Basket, ordering, Mes commandes (ORD) — D: "The ordering steps", "The basket…", "Missing the delivery…", "Orders…"
| Id | What | Size | Needs | Screens |
|---|---|---|---|---|
| ORD-1 | ✅ (2026-10-05) Server basket: lines (option may be empty), grouped by store, each group's fee and "delivers there" | M | CAT-2, DLV-2 | home, order |
| ORD-2 | ✅ (2026-10-05) `source` book / market, order lines, stock taken at ordering, delivery choice encrypted, consent + commitment, first-order and missed-delivery rules, native-store limit — Marché order: extend `orders` with a source (`book` / `market`) — **ASK** — order lines, stock reserved, delivery choice (mode, governorate, address, recipient, second phone, note), fee and day, consent record (14-day access), commitment tick; first-order rule; native-store limit | L | ORD-1, STO-3 | order, orders, dashboard |
| ORD-3 | ✅ (2026-10-05) states as the `order_statuses` lookup (+ declined, not picked up), events, timers in `order_jobs.py` — Order states as a lookup (placed … done, problem, cancelled, refused, returned, not picked up), append-only events, timers as jobs (auto-cancel, auto-received, access end), missed-delivery rule (**ASK** the four rules) | M | ORD-2 | order, orders, dashboard |
| ORD-4 | ✅ (2026-10-05) Buyer actions: cancel before confirmation, "comme sur la photo" yes / no + photo, contest returned / not picked up | S | ORD-3 | orders |
| ORD-5 | ✅ (2026-10-07, section 9c) store cancel with a reason, "Refusé par l'acheteur", the parcel photo before shipping, labels without phone or address, tracking correction — (2026-10-05) confirm / decline with a reason code, typed tracking, delivered, returned, not picked up, private note, packing list, bulk confirm done; labels and the photo before shipping later — Store actions: confirm / refuse in time, ship (carrier or typed tracking), private note, photo before shipping (private evidence), packing list, labels, bulk confirm | M | ORD-3 | dashboard, orders |
| ORD-6 | ✅ (2026-10-05) Buyer contact inside a confirmed order: decrypted for that store, each display logged and shown to the buyer | S | ORD-2 | messages, orders, dashboard |
| ORD-7 | ✅ (2026-10-07, section 9c) last message + unread on order lists, the Commandes board — (2026-10-05) lists, groups, counts, expected day, last event, search done; last message + unread with MSG-2 (section 7b) — Order lists (buyer and store): grouped by waiting / on the way / closed, last tracking event, last message + unread, expected day, sums, search | S | ORD-3, MSG-2 | orders, home, dashboard |

### J · Conversations (MSG) — D: "The Messages page…"
| Id | What | Size | Needs | Screens |
|---|---|---|---|---|
| MSG-1 | ✅ (2026-10-05) Conversations (question / order) and messages (text, one photo, seen); opened only by a product question or an order | M | CAT-2 or ORD-2, UPL-1 | messages, orders, home |
| MSG-2 | ✅ (2026-10-05) My conversations: filters, search, unread; the rail counter | S | MSG-1 | messages, frame |
| MSG-3 | ✅ (2026-10-05) Server guards: label words refused, numbers masked, "pay first" flag | S | MSG-1 | messages |
| MSG-4 | ✅ (2026-10-05) The order's events merged into its conversation | S | MSG-1, ORD-3 | messages |
| MSG-5 | ✅ (2026-10-07, section 9c) FAQ proposals from questions asked 3 times, translate falls back to the plain Derja reading; AI draft still later — (2026-10-05) translate, report → ticket, closing after 7 days, ready replies done; AI draft in a conversation and the FAQ proposal later — Translate, report → ticket, closing N days after the order (setting 7), ready replies with variables, AI draft, repeated question → FAQ proposal | M | MSG-1, TKT-1 | messages, dashboard |
| MSG-6 | ✅ (2026-10-05) `reply_hours` in the conversation's store facts; the store page uses it with slice 8 — The store's reply-time fact from conversations | S | MSG-1 | store, verify |

### K · Reviews and "how it went" (REV)
| Id | What | Size | Needs | Screens |
|---|---|---|---|---|
| REV-1 | ✅ (2026-10-07, section 9c) reviews as drawn (stars, comme annoncé, text, photos a moderator checks, utile, filters); the older four-criteria ratings stay — Reviews as drawn: stars + "comme annoncé" + text + photos after a finished order, one store answer, useful votes, no deletion (today: 4 criteria via `POST /ratings`) — **ASK** keep the criteria? | M | ORD-3 | store, dashboard, orders |
| REV-2 | ✅ (2026-10-05) How it went on both sides: hidden until both answered or 7 days, automatic "went well" by job, a problem opens the report flow | S | ORD-3 | orders, store, profile |

### L · Store page and facts record (SPG) — D: "The store page" (both passes)
| Id | What | Size | Needs | Screens |
|---|---|---|---|---|
| SPG-1 | ✅ (2026-10-05) `GET /public/stores/{slug}` (+ `/by-profile/{profile_id}`) — Public store endpoint by slug (no sign-in): details, facts, counts, products, posts, reviews, disputes, delivery zones; owner variant | M | STO-5, CAT-6, PUB-10 | store |
| SPG-2 | ✅ (2026-10-05) `facts()` in `services/store_page/facts.py`, reused by the page; Vérifier and the dashboard can read it — Facts record kept by TrustLinkTN: finished orders per month, ratings spread, reply time, last active, delivery time, photo match, evidence state, record number | M | ORD-3, MSG-6 | store, dashboard, verify |
| SPG-3 | ✅ (2026-10-05) Public followers count; "notify me of new products" | S | — | store |
| SPG-4 | ✅ (2026-10-05) "Vous et cette boutique" (my own orders and disputes with it, private) | S | ORD-2 | store |
| SPG-5 | ✅ (2026-10-05) Product timeline by period; search inside a store | S | CAT-5 | store |
| SPG-6 | ✅ (2026-10-07, section 9c) the owner's "Publier depuis votre page" and "Ajouter un produit", products shared in posts as big / mini cards — (2026-10-05) owner's numbers per post and `GET /me/store/post-targets` done; the composer on the page later (posts are written in Communautés) — Store posts from its page (category communities only), per-post numbers for the owner | S | COM-4 | store |

### M · Account (ACC) — D: "The buyer profile", "Account menu, tickets…, settings", "Settings, second pass"
| Id | What | Size | Needs | Screens |
|---|---|---|---|---|
| ACC-1 | ✅ (2026-10-05) Public buyer profile: nickname, bio (120), colour, member since, confirmed facts, posts, reviews, communities, useful received, opt-in switches | M | — | profile |
| ACC-2 | ✅ (2026-10-05) views from an order, a conversation or the profile are not told apart yet (one log) — Buyer record (private: her, and a store inside a confirmed order, watermarked, logged) + "who looked" log | M | ORD-2 | profile, orders, messages, settings |
| ACC-3 | ✅ (2026-10-05) e-mail change confirmed by a link or a 6-digit code (pending in Redis), phone change by SMS to the new number with a notice to the old one — Change e-mail (code), phone (SMS + notice to the old), password while signed in; nickname once every 30 days | M | — | settings |
| ACC-4 | ✅ (2026-10-05) groups as data, `notify_user` and the WhatsApp / e-mail senders honour them, quiet hours hold WhatsApp / e-mail — Notification preferences (event × channel, quiet hours; disputes always in-app); seller events; morning summary | M | — | settings |
| ACC-5 | ✅ (2026-10-05) a second phone per address; the ordering page's prefill from the default address later — Saved addresses, second phone, default note and governorate | S | DLV-1 | settings, order |
| ACC-6 | ✅ (2026-10-05) Sessions: list, revoke one, revoke others; alert on a new sign-in | S | — | settings |
| ACC-7 | ✅ (2026-10-06) hides change only what she reads (feed, comments, search, product questions, the bell); the export is one zip of JSON built by a job, a link for 72 h; deletion after 14 days, a sign-in cancels it, disputes stay without her name; a deleted account's number cannot sign up again (409, a moderator frees it later) — Hidden accounts, data export (job + file), account deletion (14 days, disputes kept without the name) | M | — | settings |
| ACC-8 | ✅ (2026-10-06) the settings page's part: pause / resume, close with an SMS code and the typed name, reopen within 30 days, the number without a click, public questions, pick-up and own delivery (delivery modes), the morning summary at 8 h; the preparation delay, automatic rules and ready replies stay in "Ma boutique › Réglages" (slice 9, existing routes) — Store settings: pause / close, preparation delay, automatic rules, WhatsApp alerts, weekly summary | M | STO-6 | settings, dashboard |

### N · Tickets (TKT)
| Id | What | Size | Needs | Screens |
|---|---|---|---|---|
| TKT-1 | ✅ (2026-10-05) Tickets: subject kind and reason (lookups), target of any type or a link, text, proof required for store / buyer / company, private attachments, states, messages; the reported side never sees the author; own moderator queue | M | UPL-1 | settings, frame, every "Signaler" |
| TKT-2 | ✅ (2026-10-05) the page "Mes tickets" in Paramètres — "Mes tickets": list and thread for the author | S | TKT-1 | settings |

### O · Saved (SAV) — D: "The saved page"
| Id | What | Size | Needs | Screens |
|---|---|---|---|---|
| SAV-1 | ✅ (2026-10-05) a saved thing stays where it lives (a product or a post = a save reaction, a dispute = its follow, a store = its follow, a search = `saved_searches`); `saved_details` adds the list, the note, the price at save — Saved items of any kind (product, post, dispute, search; a store = a follow), price at save, private note, lists | M | — | saved, home, verify, store, dispute |
| SAV-2 | ✅ (2026-10-05) facts since the last look per kind, the counter `saved_unseen` on the menu — What changed since saved + "since your last visit" | M | SAV-1, CAT-5 | saved |
| SAV-3 | ✅ (2026-10-05) kinds `saved.price_drop`, `saved.search_new`, a daily job at 09:15 and a check on each price event; the Marché's "Enregistrer la recherche" — Alerts: price drop, back in stock, new results of a saved search | S | SAV-1 | saved, home |
| SAV-4 | ✅ (2026-10-05) the nearest own product = same category, closest price (DSH-6 not needed for it) — Store extras: "Prix à suivre" with price history and the nearest own product; weekly saves count | S | SAV-1, DSH-6 | saved |

### P · Dashboard numbers (DSH) — D: "Store dashboard v2", "Dashboard → Analyse → Audience"
| Id | What | Size | Needs | Screens |
|---|---|---|---|---|
| DSH-1 | ✅ (2026-10-06) eight kinds of task on a time ruler (before tonight / tomorrow night / when you can), Tunis time; no "plus tard" yet — Queue of the day: everything that waits, sorted by deadline, each with its action | M | ORD-3, MSG-2, REV-1 | dashboard |
| DSH-2 | ✅ (2026-10-06) an order by its reference, a product by name or hashtag; a number searches nothing — Command-bar search (orders, products) | S | CAT-2, ORD-2 | dashboard |
| DSH-3 | ✅ (2026-10-07, section 9c part J) one inbox in Ma boutique › Messages (/dashboard/inbox): order messages, questions, comments, reviews, filters, answers through their own services, a proposed answer from the store's FAQ / ready replies / delivery fees (AI only with a key) — Messages tab data (order messages, questions, comments, reviews) | S | MSG, CAT-8, REV-1 | dashboard |
| DSH-4 | ✅ (2026-10-06) the four answers, orders per day against the period before, the hours — Analysis: orders per day / hour, refused and returned by city and reason, views → orders, "comme sur la photo" per product, carrier figures, previous period | M | ORD-3, DSH-5 | dashboard |
| DSH-5 | ✅ (2026-10-06) who-less views (a keyed hash, counted once per person and place), cells under 5 people shown as "moins de 5"; no daily aggregate job (live counts) — Audience: view events (place, governorate, hour), daily aggregates by job, per-post numbers, interactions; a cell under 5 people hidden | M | CAT-2 | dashboard |
| DSH-6 | ✅ (2026-10-06) close products = other open stores, same category, similar names (no embeddings); searches logged without account or device — Market: close products (pgvector name + photo), price position from N stores, searches without result, sold-out sizes, saves per category; alert when a close product goes under my price | M | CAT-6 | dashboard, saved |
| DSH-7 | ✅ (2026-10-06) the follows of the owner, product events of the last 30 days, "proche d'un de vos produits" — Watch: follow a store's product events, "close to mine", alert settings | S | CAT-5 | dashboard |
| DSH-8 | ✅ (2026-10-06) reception of several cells at once (the waiting list is told), sales of 14 days, days left, releases — Stock reception (several quantities, waiting list told), 14-day forecast | S | CAT-9 | dashboard |
| DSH-9 | ✅ (2026-10-06) six months of facts, the same facts record as the public page, never a score — Reputation tab: state month by month, facts shown | S | SPG-2 | dashboard |

### Q · Vérifier extras (VER) — D: "Signed-in screens design" (Vérifier page)
| Id | What | Size | Needs | Screens |
|---|---|---|---|---|
| VER-1 | ✅ (2026-10-05) Report rows for a store / company: type, state, outcome, month, link; under review greyed, dismissed never; a number gets counts only | S | — (links: PUB-10) | verify |
| VER-2 | ✅ (2026-10-05) Timeline events for the report (first seen, owner verified, name changes, first report, resolutions) | S | — | verify |
| VER-3 | ✅ (2026-10-05) My recent checks (private) and followed checks with "what changed since your last check" (last result kept per user; the `lookups` table already logs checks) | M | — | verify |
| VER-4 | ✅ (2026-10-05) Share link of a check result (permalink on a hash, neutral preview) | S | — | verify |
| VER-5 | ✅ (2026-10-05) "Signaler une erreur dans ce rapport" opens the ticket window (subject "Un bug ou une idée") — "Signaler une erreur dans ce rapport" → ticket | S | TKT-1 | verify |

### R · Uploads (UPL)
| Id | What | Size | Needs | Screens |
|---|---|---|---|---|
| UPL-1 | 🟡 (2026-10-03) store logo / cover (`POST /media/uploads`) and ownership screenshot (`POST /evidence/uploads`) done; the other kinds with their slices — One presigned upload flow for every new file kind: store logo / cover, product photos and short video, conversation photo, ticket attachment, review photo, reply attachment, ownership screenshot (today: `POST /evidence/uploads` and `POST /media/uploads`) | S | — | many |

### S · Counters and notifications (NTF)
| Id | What | Size | Needs | Screens |
|---|---|---|---|---|
| NTF-1 | ✅ (2026-10-03) `GET /me/counters` — one call for the rail counters (disputes to answer, orders, store to-dos; unread messages null until MSG) | S | grows with each slice | frame |
| NTF-2 | ✅ (2026-10-07, section 9c) every sent kind declared (a test reads every notify_user call) — Notification kinds for every new event (orders, messages, saved alerts, tickets, follows, product events) | S each | — | frame |

### T · Moderation of the new things (MOD) — screens not drawn (**ASK**: draw first)
| Id | What | Needs |
|---|---|---|
| MOD-1 | ✅ (2026-10-07, slice 10: `/moderation`) Masking check of public dispute files (🟡 exists: `GET /moderation/evidence/to-review`, `POST /moderation/evidence/{evidence_id}/redactions`, `POST /moderation/evidence/{evidence_id}/publish`) | PUB-4 |
| MOD-2 | ✅ (2026-10-07, slice 10: `/moderation`) Ticket queue | TKT-1 |
| MOD-3 | ✅ (2026-10-07, slice 10: `/moderation`) Product moderation (reports, sensitive categories, copied photos) | CAT-10 |
| MOD-4 | ✅ (2026-10-07, slice 10: `/moderation`) Community proposals and animateurs | COM-1, COM-2 |
| MOD-5 | ✅ (2026-10-07, slice 10: `/moderation`) Reported messages | MSG-5 |
| MOD-6 | ✅ (2026-10-07, slice 10: `/moderation`) Native store name conflicts and ownership disputes (🟡 exists: `GET /moderation/ownership`) | STO-2 |

### Older open items (not ids; see `docs/HANDOFF.md` 3d)
- Refresh grace window: a reload during the start-up `POST /auth/refresh` loses the rotated cookie (the `fixme` in `e2e/landing.spec.ts`).
- AI: the full LLM reasoning brief; redaction labels on OCR words.

### U · Demo (SEED)
| Id | What |
|---|---|
| SEED-1 | The demo seed for every new part: public disputes in the three states, stores of both kinds, products in several categories, zones, baskets, orders in each state, conversations, reviews, tickets, saved items |
| SEED-2 | `docs/demo-script.md` scenarios for the new screens; a Playwright flow per screen on the seed |

---

## 4. Frontend: what is new

**Build once, use everywhere** (one folder each under `src/components` or a feature, per
`docs/frontend-architecture.md`):
- **AppFrame:** left menu (8 items, counters), top bar (language, theme, notifications), account menu,
  right-column slot, guest rail; the signed-in route guard.
- **DisputeCard** (home, store, verify, communities, post), **StepsRail** (the five steps),
  **StateBadge** + **TierBar** (three public states), **MaskedText**.
- **ProductCard** (feed, grid, mini, big), **ProductViewer** (the Marché product window, own URL),
  **ProductEditor** (the dashboard's product window; also opened over the store page and the start page).
- **PhotoViewer** = the proof viewer (one component: Vérifier photos, dispute proofs, compare).
- **TicketWindow** (opened from the account menu and every "Signaler").
- **UploadControl** (real picker, shows the file back, "Retirer").
- **Composer** with the live guard (communities, thread, messages, comments; calls `POST /content-check`).
- Paper objects: **Seal**, **Stamp**, **TicketShape** (notches, perforation), **PriceTag**,
  **StationLine**, **ShopFront** (shutter), **DotMap24**, **CountdownRing**, **Watermark**,
  **StoreTag** (two verified kinds).
- **OrderSlip**, **EmptyState**, skeletons in the shape of what comes.

**Pages to update:** `/sign-up` (two kinds of store, upload, copy), the landing's links to the new routes.
**Words:** every string from the drawings (French) into `messages/fr.json`; Arabic and English to write and
review (`docs/translations-review.md` shows how); right-to-left check on every screen.
**API client:** after each backend slice, save the API's `/openapi.json` to `docs/design/openapi.json`,
then `pnpm gen:api`.

---

## 5. The order of work

Each slice = its backend gaps + its screens + tests + seed, done fully before the next (CLAUDE.md
"vertical slices"). Two lanes share almost nothing, so they can run one after the other or in parallel.

| Slice | Backend gaps | Screens | Why here |
|---|---|---|---|
| **0 · Frame** | NTF-1 (first counters) | AppFrame, routes, guard | every page sits in it |
| **1 · Store verification** (B1) | UPL-1, STO-1…5, STO-7, STO-9, DLV-1, DLV-2, the set-up part of STO-6 | Sign-up (extended), New store (verification window, lock, Mise en route steps 1–3; step 4 can be skipped) | **the user's first choice**: the first thing a store meets after sign-up |
| **2 · Public disputes** (A1) | PUB-1…10, THR-1…5 | Dispute thread | the home's Litiges feed is made of them |
| **3 · Home** (A2) | HOME-1…7, COM-1, COM-2, COM-5 | Home: Litiges + Communautés views, right column | **the user's second choice** |
| **4 · Vérifier** | VER-1…4 | Vérifier | ~80 % of its backend exists; after slice 2 its rows link to public threads at once |
| **5 · Claims** (A3) | CLM-1…5, COM-3, COM-6 | Claim window, Mes litiges, Post page | completes the dispute loop |
| **6 · Catalogue** (B2) | CAT-1…10, COM-4, rest of STO-6 | Dashboard › Produits + product window, Home › Marché, product window; Mise en route step 4 | a store can open once it has a product |
| **7 · Orders** (B3) | ORD-1…7, MSG-1…6, REV-1, REV-2, DLV-3, DLV-4, CLM-6, TKT-1 | Ordering steps, Mes commandes, Messages, Dashboard › Commandes / Préparation / Messages | needs products |
| **8 · Pages** (B4) | SPG-1…6, ACC-1…8, TKT-2, SAV-1…4, VER-5, STO-8 | Store page, Buyer profile, Settings (incl. › Boutique: the shop details after opening), Enregistrés | they read what the slices before write |
| **9 · Dashboard** (B5) | DSH-1…9 | Dashboard › Aujourd'hui, Analyse, Marché, Livraison, Réputation, Réglages | numbers need real data |
| **10 · Moderation** | MOD-1…6 | moderator screens (draw first) | queues of everything above |
| **11 · Demo** | SEED-1, SEED-2 | phone versions, full demo run | last, on everything |

**Order decided by the user (2026-10-02):** the store verification after sign-up first, then the home pages.
**Step 4 of "Mise en route" (user, 2026-10-02):** "Passer pour l'instant" lets the store open after steps 1–3;
slice 6 adds "Créer mon premier produit" (the product window) to the same step.
**Paramètres › Boutique (user, 2026-10-02):** built later, with the whole settings page (slice 8); the shop
details endpoint of slice 1 serves it then.

**Keeping it streamlined**
- Work from this file only; open `docs/decisions.md` at the section named in a gap's lane.
- One slice at a time: migration with a downgrade → models → service + tests → thin route → regenerate the
  client → screen → Playwright flow → seed. Then tick the gap ids here and move on.
- Check a drawing by its outline first (`docs/design/generators/outline.py` writes one per drawing in a
  few seconds), and open the full drawing only for the block being built.
- After each slice, rerun `docs/design/generators/map_check.py`: it confirms every endpoint named here
  exists in the live API.
