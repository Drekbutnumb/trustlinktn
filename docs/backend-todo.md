# Backend to do (what the drawings need and the backend does not have yet)

> **Since 2026-10-02 the working list is `docs/build-map.md`** (every item below, deduplicated, with an id,
> its size, what it needs and the screens it unlocks, checked against the live API). This file stays as the
> history: why each item exists, in the order the drawings asked for it.

One list, so nothing is lost between the drawings and the build. Each block names the section of
`docs/decisions.md` that explains it. Nothing here is built. Update this file when a drawing adds a need
or when an item is done (move it to "Done" at the bottom with the commit).

Order = the order to build. Vertical slices as always: schema → models → endpoint → tests.

## 0. Rules to rewrite first (CLAUDE.md "Hard rules") — DONE 2026-10-02
- **Evidence + lookup-only** rules: disputes against stores and delivery companies become public threads
  (masked). People, buyers, agents, numbers and seller→buyer claims stay private.
- **"A normal user's phone is never shown"**: add the exception for an order (see 7): phone and address
  go to the store of that order only, with the buyer's consent, logged.
- **"Demo data never names a real company"**: the user allows real names for the demo (2026-10-01, "it
  will never be deployed"). Real delivery company names are used in the delivery connection. The seeded
  disputes keep invented stores unless the user says otherwise.
- **"Established reporters"**: gone. Everyone can file; the automatic proof checks guard it.

## 1. Public disputes (the biggest job) — "Dispute thread: drawing ↔ backend contract"
- Public masked version of a claim and of each entry: masked text, masked copies of the files; originals
  stay private.
- Public endpoints: the feed (tabs, platform filter, state filter, day groups) and the thread.
- Three public states: non vérifié (automatic proof checks passed, nothing sensitive, weight 0), revue
  finale (AI fast-track, weight 0), vérifié par un modérateur (counts).
- Replies go public like claims (at once when nothing sensitive is found, else after masking).
- Readers: signed-in people who are not a party, and guests (read-only).
- Public case number, claim type and amount on the public card.

## 2. Dispute thread — same section
- Turns: the two parties write in turns (today: only a cap of entries per side).
- 2 entries per turn: the first passes the turn; one "ajout" stays usable during the other side's turn.
- A deadline per turn, also for the buyer (today `response_deadline` is only for the reported side).
- Settings: 10 days to answer (today 14), 7 days to appeal (today 30). Never hard-coded in the page.
- Settlement as its own block: propose, Accepter / Refuser (maps to `open_resolution`).
- Still open with the user: how many turns per side (`thread_max_rounds_per_side` = 3 today).

## 3. Claims — "Claim window", "Mes litiges"
- Another claim on the same target for another incident must be allowed (today `POST /claims` answers
  409 `duplicate_claim`); the reporter is only told an open dispute exists.
- Drafts (on the device for the demo, or on the account: open).
- Masking by the reporter (today only moderators add redaction boxes).
- The helper's "missing facts" shown to the reporter.
- Mes litiges: the four counters (à vous, en cours, terminés, brouillons), "moved since your last visit",
  mark as seen, follow / unfollow a dispute.

## 4. Home, Litiges view — "Home, Litiges view v3 … v6"
- Follow a dispute (not only a store); "not interested"; the reason "why this dispute".
- "À vous": the things to do with their deadline; news separated from things to do.
- The next 7 days of deadlines (the calendar on the right).
- Weekly platform counters (filed, answered in time, resolved); changes at followed stores.
- Scan box: a light "known store" lookup for the in-place answer (public tier + 2 or 3 facts). A number
  never answers in place.

## 5. Communities — "Communautés page + who runs a community", "Communautés merged into the home"
- A member proposes a community; an admin decides with a reason (today only admins create).
- The animateur role (named by an admin): pin a post or a reply, hide one until a moderator decides.
- A post kind that references a public claim (the shared dispute, its card stays live); one per dispute
  per community; a party who shares their own dispute posts under their own pseudo.
- The store's reply on a shared dispute, pinned.
- Per-community counts (posts per day, answered rate), "new since last visit", post subjects (from the AI
  classification), the "for you" counters.

## 6. Post page — "Post page"
- Replies one level deep; the answer accepted by the author of a question; follow a post.
- Translate a reply on demand (Derja / Arabizi → French), shown under the original.
- The AI reply draft (brackets to fill).
- Attachments on replies (photos, one PDF) with the same automatic check as posts (numbers, faces);
  a flagged photo must be masked or removed before sending.
- Mentions ("@" a member or a store).

## 7. Marché, the shop — "Marché (shop)"
Decided by the user 2026-10-01. No money ever goes through the site.
- **Catalogue**: products of a verified store (title, price, variants, stock, category, photos registered
  as originals). Listing endpoints for the feed and the grid; neutral sorts only (newest, price up, price
  down, followed stores); filters (category, price, verified owner). Never "recommended", nothing paid.
- **Product page**; save a product; report a product (moderation queue); share a product in a community
  (a post kind that references a product).
- **Order**: "Commander" creates an order in the existing order book. Payment at delivery only.
- **Phone and address**: given to the store of that order only, with the buyer's consent, logged.
- **Messages**: only two kinds of thread: a question on a product before ordering, and the thread of an
  order. Same guard as communities. A message from a store asking for money in advance is not blocked:
  the buyer sees a warning under it.
- **Buyer credibility**: the seller sees the buyer report once the order is in an advanced state (the
  state is to be fixed when the order screen is drawn; the report itself already exists).
- **Delivery and tracking** are the store's: the store connects its delivery company account (its API
  key, stored encrypted with key rotation like the other secrets). One connector interface, one adapter
  per company. Fallback when the company has no API: the store types the tracking number and the steps,
  the buyer confirms reception (exists).
- **Proof for free**: the order, its messages and its tracking attach to a dispute opened from that order.
- **Neutrality**: a store's level is computed the same way whether it sells here or not; outside stores
  stay checkable by anyone.
- Moderation of listings (fakes, forbidden goods): reuse the content queue and the reverse image search.
- **From the Marché v2 drawing:**
  - product fields: description, a sheet of key / value facts, colours, sizes with stock, photos with
    their real width / height, delivery days and fee per town;
  - **"reçu comme sur la photo"**: one yes / no asked when the buyer confirms reception, plus an optional
    photo; the product shows "n sur m" (hidden under 3 answers) and the buyers' photos;
  - **price history** (each change with its date), shown as a fact;
  - search: instant results (products + stores), tokens parsed into filters (price cap, size), Derja /
    Arabizi normalisation reused, search by image (reuse the reverse image index: same product here +
    other places that photo appears);
  - public questions on a product (question, the store's answer); detection of "pay first" in a store's
    message → a warning for the buyer, never a block;
  - order from the product window: recap, consent to share phone + address with that store, confirm;
  - the newest products (for the "Arrivés récemment" strip), by date;
  - **comments on a product**: one thread for comments, questions and the store's answers, with the fact
    "ordered this product" on the author when a confirmed order exists; photos on a buyer's comment;
    same guard as communities; never counted in a store's level;
  - saved products with the price at the time of saving (to show a drop), recently seen products;
  - **saved searches** with an alert when a matching product is published;
  - a community post kind that references a product (its card in the post).
  - "useful" on a product comment, replies one level deep, report a comment;
  - "tell me when it is back" on a sold-out product; report a product;
  - the store's orders by state for its "À vous" (to confirm, to prepare, on the way, waiting for the
    buyer), the buyer's reliability shown only once the order is confirmed on both sides.
- **Pages still to draw, then to build:** the order window and the order's page (tracking, messages),
  "Mes commandes" for buyers, the store's dashboard (analysis, order book, products, questions, delivery
  account, reviews), the public store page.

## Done
- 0. Hard rules rewritten in `CLAUDE.md` + `project-context.md` section 2 (2026-10-02, decisions "Hard rules rewritten after the drawings").

## 8. Orders on the Marché (drawing `orders-desktop.dc.html`)
- `orders` table: buyer, store, product + chosen option, price, delivery fee, state, timestamps per
  state; states in a lookup table (placed, confirmed, shipped, arrived, received, done, problem,
  cancelled, refused), never an enum. Every change of state is an append-only event (who, when).
- Buyer: place an order (consent to share phone + address for this order), cancel before confirmation,
  answer "received: yes / no", answer "like the photo: yes / no" + optional photo.
- Store: confirm / refuse within the delay (setting), create the shipment through its connected delivery
  account or type a tracking number; tracking events pulled from the carrier account (job through the
  outbox), stored as events.
- Timers as settings + jobs: auto-cancel when the store does not confirm; auto "received" when the buyer
  does not answer; end of the store's access to the buyer's phone and address.
- Order messages: one thread per order, both sides only, same text guard; a detector for "pay before
  delivery" that adds a warning (never blocks).
- Buyer's phone and address: decrypted for the store only inside a confirmed order; every read logged.
- Buyer reliability for the store (orders received, parcels refused, disputes): only once the order is
  confirmed on both sides.
- "Open a dispute from an order": creates the claim with the order, the messages and the tracking
  attached as evidence.
- Lists: my orders (buyer), orders received (store), grouped by "waiting for me / on the way / closed".
- The list also needs, per order: the last tracking event, the last message + unread flag, the expected
  day; search by product, store or buyer nickname, order number; the sum still to pay at delivery (buyer)
  or still to be collected (store).
- Rate the store from a finished order (once, 1 to 5; uses the existing ratings); "order again" is only a
  link to the product.

## 9. Store dashboard (drawing `dashboard-desktop.dc.html`)
- **Queue of the day:** one endpoint that gathers what waits for the store, sorted by deadline (orders
  to confirm / to ship, questions and reviews without reply, disputes to answer, sold-out sizes with
  people waiting, carrier money late). Each item points to its action.
- **Search for the command bar:** orders (number, product, buyer nickname) and products of the store.
- **Order book:** Marché orders + orders from outside (existing order book + WhatsApp confirmation +
  receipt) in one list with a `source` (lookup table); bulk confirm, bulk shipment creation, labels
  (from the carrier account, or our own PDF).
- **Products:** CRUD, stock per size, publish / draft, price history (old price + date shown after a
  drop), waiting list count per size, per-product counters (views, saves, orders), photo check with
  the reverse image index (flag to the store and a moderator, never a block).
- **Inbox:** threads of 4 kinds (order message, question, comment, review) with unread and reply-time
  stats; saved quick replies per store; AI draft through the provider interface (never sent by itself).
- **Analysis (the store's own numbers):** orders per day, refused / returned parcels by city and
  reason, views → orders per product, "like the photo" per product with the reasons, carrier figures
  on the store's parcels (delay, refusals, paid back within 7 days).
- **Market:** similar products (pgvector on name + photo), price position (min / median / max) only
  when at least N stores (setting, 3), searches without result per category, sold-out sizes per
  category, saves per category; never per-store numbers of others.
- **Watch:** follow a store, feed of its public product events (new, price drop, sold out, back in
  stock), "close to mine" marks, alert settings (daily summary, instant for close products, WhatsApp).
- **Delivery:** carrier accounts (key encrypted, test call), fees and delays per city, returns with
  "came back" (stock restored), carrier money: per delivered parcel "paid back" tick + totals.
- **Reputation:** the public view of the store, disputes with deadlines, reviews + reply, trust card
  (exists), proven pages and business number (exist).
- **Settings:** profile, pause mode (no new orders), return policy, preparation delay, automatic rules
  (auto-confirm when in stock, message at shipment), WhatsApp alert preferences.
- **New store:** the four start steps and their state.

### Added by the dashboard v2 (2026-10-02)
- **Product variants:** colours (name + hex), sizes (size sets as lookup rows), one free option, stock
  per colour x size, product type inside a category (lookup), brand, fact sheet fields per category,
  size guide table, per-product delivery exceptions (cities not served, free delivery, preparation
  delay, exchange), promotion with an end date (job restores the price), scheduled release (job
  publishes + notifies followers), draft autosave, completeness percentage.
- **Hashtags:** `tags` table with canonical tag + aliases (Derja / Arabic spellings resolved through
  the normalization service), product_tags and post_tags, max 8 per product (setting), blocked content
  (numbers, label words, other stores' names), moderator merge / hide, follow a tag, search by tag,
  tag stats (searches, products, trend).
- **Orders:** private note per order (store only), photo before shipping (private evidence, attached
  to a dispute opened later), packing list for the day, pickup request to the carrier, labels.
- **Stock:** reception of several quantities in one save, with the notification of the waiting list;
  forecast from the sales of the last 14 days.
- **Inbox:** reply models with variables ({ville}, {frais}, {délai}), translation of a message (Derja /
  Arabizi → French), detection of a repeated question → proposed FAQ line per product (store approves).
- **Analysis:** previous-period comparison, orders per hour of the day, rules created from an answer
  (reminder to call before shipping to a city).
- **Market:** alert when a close product goes under the store's price.
- **Alerts:** weekly WhatsApp summary (Monday), low-stock alert.
- **Tour:** nothing on the backend (front only), except "tour seen" per account.

### Added by "products of any kind + the 24 governorates" (2026-10-02)
- **Categories as data:** `product_categories` (name fr/ar/en, `has_own_form`, `sensitive`, `forbidden`,
  default parcel size, default warranty), `category_types`, `category_options` (the two option axes and
  their allowed values, e.g. size sets, storage sizes, formats), `category_fields` (fixed fact-sheet
  fields per category), `ready_fields` (the shared list: name, kind = choices or text, choices, unit)
  and which ones each category proposes first. A product stores its values as rows, not columns.
- **Product:** condition (lookup: new / used / refurbished), warranty (months + given by), parcel size
  (lookup), free option (name + values), store's own extra lines; rule: used items need real photos.
- **Forbidden / sensitive:** refuse a product in a forbidden category; route a sensitive one to a
  moderator before publication.
- **Governorates:** `governorates` (24 rows, region, names fr/ar/en, map position); the store's origin
  governorate; `store_delivery_zones` (store, governorate, delivered yes/no, fee, delay); supplement
  per parcel size; own delivery and pickup flags; per-product excluded governorates.
- **Buyer:** default governorate on the account (changeable per order); the price shown on the Marché =
  price + fee to that governorate + size supplement; products not delivered there are marked and cannot
  be ordered; filter "delivers to my governorate"; address = governorate + free city + free address.
- **Marché filters:** by category, by condition, and per-category filters built from the option values
  and ready fields.

### Added by "sharing a product + how it went" (2026-10-02)
- **Product in a community post:** `post.product_id`, card shape (lookup: big / mini), the writer's own
  media (photos, one short video: upload, duration limit, muted autoplay is front only), the buyer's
  "received" photo for the compare view, `verified_purchase` computed from the orders; the card reads
  the product's live price and stock; limit of store product posts per community per day (setting);
  per-community switch "store posts allowed" (host); the text guard also points to "open a dispute".
  Per-post counters for the store (views → product opened → orders).
- **How it went, on both sides:** `order_feedback` (order, side, answer, created_at, auto flag); the
  store's answer is yes / problem (a problem opens the report flow, it stores no bad mark); both answers
  are hidden until both exist or until the delay (setting, 7 days) passes; a job adds the automatic
  "went well" for the missing side(s) when the order has no open problem; the buyer's summary
  ("n orders, all went well") is returned only inside an order confirmed on both sides, never listed.
- **Marché:** per-category filters from product attributes (brand, storage, material); a store's own
  categories for its catalogue filter.

### Added by Analyse → Audience (2026-10-02)
- **View events:** one row per product view with its place (lookup: market feed, community post,
  search, hashtag page, store page, outside link + referrer kind), the viewer's governorate, the hour;
  the chain view → sheet opened → order keeps the place of the first view. Append-only; aggregated by
  a job into daily tables (store x day x place, store x day x governorate, store x weekday x slot).
- **Per post:** people reached, video plays and plays to the end, interactions (useful, replies, saves,
  shares), sheets opened, orders; the card shape of the post.
- **Interactions per store:** saves, shares, questions, new followers; share of viewers who already
  ordered from the store (a ratio only).
- **Privacy:** only aggregates leave the API; a cell under 5 people is returned as "fewer than 5".
- **Community rule:** a community has a kind (category / help); a store's product post is accepted
  only in a category community, once per day per community (setting).

### Added by the ordering steps (2026-10-02)
- **Order with several lines:** `order_lines` (product, option values, quantity, unit price); one order
  = one store; stock checked and reserved per line when the order is placed (released if refused,
  cancelled or auto-cancelled).
- **Delivery choice on the order:** mode (lookup: carrier / store's own delivery / pickup), governorate,
  city, address, recipient name, optional second phone (encrypted like the first), delivery note (text
  guard), fee computed from the store's zone + parcel-size supplement, estimated day from the zone.
  Refuse a carrier order to a governorate the store does not serve; own delivery only inside the
  store's region; pickup always if the store offers it.
- **Consent record:** what was shared, when, for which order; access closes 14 days after delivery.
- **First-order rule:** an account whose first order is not finished cannot place another (setting);
  the API answers with the open order's id so the page can link to it. Finished = received by the buyer
  or auto-received; refused / cancelled orders do not count.
- **Draft basket:** kept on the client only; "discard" clears it. Nothing reaches the store before the
  order is confirmed.

### Added by the basket (2026-10-02)
- **Basket on the server** (replaces "draft basket kept on the client only"): `basket_lines` (account,
  product, option values or empty, quantity, added_at), one basket per account, the same on phone and
  web. Endpoints: list (grouped by store, with each group's fee for the buyer's governorate and whether
  the store delivers there), add, change quantity / options, remove.
- A line may have **no option yet**; the order endpoint refuses a line whose product needs an option
  that is missing (the page asks for it in step 1).
- **Placing an order from a basket group:** the order takes the chosen lines; they leave the basket in
  the same transaction; "discard" removes them without creating anything.
- Stock is **not** reserved by the basket, only when the order is placed; a line whose option or product
  ran out is flagged when the basket is listed.
- First-order rule applies per order, so a new account can order one group; the others stay in the
  basket.

### Added by the missed-delivery warning (2026-10-02)
- Order end states **returned** (carrier or own delivery; needs the return proof from the store) and
  **not picked up** (pickup, after the hold time): lookup rows, not enums; the buyer can contest one
  ("never came", "not as announced" → dispute with the order attached).
- **Buyer order counts** for a store inside a confirmed order: received / returned / not picked up
  (counts only).
- Settings: carrier retries shown (text), pickup hold (3 days), **missed orders before the account goes
  back to one order at a time (2)**, lifted by the next received order.
- The order stores the buyer's commitment (ticked, when).

### Added by the store page (2026-10-02)
- **Two verification kinds** on a store: `social` (existing ownership challenge on at least one linked
  account) and `native` (no linked account: business number confirmed by SMS + confirmed e-mail). Lookup
  table, not an enum; every API that returns a store returns the kind, so the tag is the same everywhere.
  A native store can later add an account and become `social`. Sign-up: the store link becomes optional.
- **Store profile:** slug, cover (image / video / slideshow of pinned products), logo, bio (160), long
  description, return policy, pickup place, FAQ; text guard on every field; cover and logo go through
  the image registry like product photos.
- **Display settings** (per store, all lookups): layout (vitrine / journal / catalogue), tint (six),
  product display, order and visibility of the Vitrine blocks, pinned products (max 3, a setting),
  pinned post.
- **Public store endpoint** (no sign-in): profile + facts (evidence state, finished orders, photo-match,
  reply time, delivery time, rating), counts (followers, products, posts), products (search, category,
  price band, in stock, sort), posts, reviews (filters, sort), dispute threads, delivery zones.
- **Follow a store:** follow / unfollow, "notify me of new products"; public count, no list of names.
- **Reviews:** stars + "comme annoncé" + text + photos, only after a finished order; one store answer
  per review; neither side can delete; "useful" votes. The rating never touches the evidence state.
- **Store posts from the page:** same post model as communities, restricted to the communities of the
  store's categories; per-post numbers (views, product clicks, orders) for the owner only.

### Added by the store page, second pass (2026-10-02)
- **Product events** (append-only): added, back in stock, price changed (old, new), sold out; the public
  store endpoint returns them for the timeline, grouped by period.
- **Search inside a store:** name, category and hashtags of its products; hashtag → that store's products.
- **Facts record:** orders finished per month, the spread of the ratings, average reply time, last time
  the store was active; a record number.
- **Delivery quote** for a store and a governorate: fee, delay, or "not delivered" + pickup place.
- **Restock alert:** a buyer asks to be told when a sold-out product is back (one notification).
- **The buyer's own orders with a store** (private to the buyer) on the store endpoint.
- Structured return policy: a short label + accepted / not accepted lines (besides the free text).

### Added by the buyer profile (2026-10-02)
- **Public profile endpoint:** nickname, bio (120, text guard), colour, member since, the facts "phone
  confirmed" / "e-mail confirmed", posts, reviews, communities, "useful" received; optional fields the
  buyer switched on (finished-orders count, governorate).
- **Buyer record** (never public): orders placed / confirmed / finished / in progress / cancelled before
  confirmation / returned, how each finished order went, average time to say "received", reviewed
  reports against the account, disputes opened by the account. Served to the buyer, and to a store only
  through an order confirmed on both sides (same access window as the phone and the address); each view
  is logged with the store, the order and the time, and is watermarked.
- **Access log for the buyer:** who looked at what (record, address, phone), when, for which order.
- **Profile settings:** nickname change (unique, once every 30 days, a setting), bio, colour, the two
  visibility switches.

### Hashtags (2026-10-02, corrected)
- No hashtag page, no "follow a hashtag". Hashtags are indexed with the product: the Marché search
  matches them (a plain word matches the hashtag of the same spelling; "#word" matches the hashtag only),
  with the Arabic / Derja writings mapped to one key. The search answer says which hashtag it used.

### Added by the account menu, the tickets and the settings (2026-10-02)
- **Tickets:** `tickets` (author, subject kind, target type + id or pasted link, reason, text, state
  received / in progress / done, timestamps) + `ticket_messages` (author or moderator, text) +
  attachments (same private storage as evidence). Subject kinds and reasons are lookup tables. Proof
  required for the kinds store / buyer / delivery company. The reported side never sees the author. A
  moderator queue for tickets, apart from the claims queue. Tickets never touch trust tiers or store
  facts by themselves; a moderator acts on the content (hide, warn, suspend) with a written reason.
- **Settings:** change e-mail (code to the new address), change phone (SMS code to the new number,
  notice to the old one), change password, language, theme, reduce motion; notification preferences
  (event × channel, quiet hours; disputes always in-app); saved addresses (name, recipient, address,
  governorate, default), second phone, default delivery note; sessions (list, revoke one, revoke all
  others), alert on new sign-in; hidden accounts; data export; account deletion (14 days of grace,
  disputes and evidence kept without the name).
- **Sign out** endpoint (revoke the current session).

### Added by the settings, second pass (2026-10-02)
- **Store account vs store:** the manager's sign-in phone and the store's business number are two
  fields, each changed with its own SMS code; adding a linked account starts the existing ownership
  challenge; a new store name starts a new verification.
- **Store states:** paused (visible, not orderable) and closed (products off sale, open orders must
  finish, facts / reviews / disputes stay; 30 days to reopen). Sensitive actions (business number,
  closing, removing a linked account) always need an SMS code.
- **Seller notification events** (lookup): new order, buyer message, product question, new review,
  dispute or report, low stock, returned parcel, carrier payout; plus a daily morning summary.
- **Settings search** is client-side; **undo** is a second write of the previous value (no server state).

### Added by the saved page (2026-10-02)
- **Saved items:** `saved_items` (account, target type: product / post / dispute / search / none for a
  store which is a follow, target id, saved_at, **price at save time**, private note) + user lists
  (`saved_lists`, many-to-many). Private to the owner; per product only a count is exposed to its store.
- **Changes since saved:** price now vs price at save, stock state, "no longer on sale", new comments on
  a post, new entries or outcome on a dispute, new results of a saved search; a "since last visit" summary.
- **Alerts:** price drop and back in stock per saved product, new results per saved search (one
  notification each, through the existing notification preferences).
- **Store extras:** saved products of other stores with their price history for the week and the store's
  nearest own product (same data any buyer sees); weekly count of saves of the store's own products.

### Added by the two kinds of store and the set-up (2026-10-02)
- **Sign-up:** `store_url` becomes optional; new fields `store_kind` (page / here, a lookup) and
  `store_name` for a store born here. A store born here gets a Profile on an internal platform
  ("trustlinktn", identifier = its slug) instead of an external page. Name check against verified stores
  (similarity), and one such store per phone number.
- **Verification of a store born here:** the e-mail confirmation (already coded, today optional) becomes
  the proof: confirming it grants the ownership period with kind "native". For a store with a page,
  nothing changes (challenge, automatic check, screenshot, moderator).
- **One gate "verified store"** in front of every store action (products, orders as seller, posts as a
  store, claims against buyers, buyer check, public store page). Until then the account has a buyer's
  rights only.
- **New-store limit** (settings): open orders allowed (5) until finished orders (3), for stores born here.
- **Set-up state** per store: identity, delivery, returns, first product (each done / not done); the
  store is "in preparation" (page hidden, not orderable) until the four are done, then "open".
- Optional: read name / bio / category from the store's own public page to pre-fill the set-up.

## Added by the second pass of the new-store page (2026-10-02)

- **Store type:** lookup table `store_types` (maker, reseller, brand, second-hand; editable), one per
  store, set in the set-up, editable later; returned with the public store; usable as a Marché filter.
- **Shop hashtags:** up to 5 per store (setting `store_hashtags_max`), normalised like product hashtags,
  phone numbers and label words blocked. The Marché search on a known hashtag also returns the stores
  that carry it.
- **Real shop (optional):** address, governorate, opening hours (per day), Google Maps link (validated
  as a Maps URL, stored as given). Public on the store page with the note "declared by the store";
  history kept on change.
- **Set-up state** now has "identity" done when the line, the type and one category exist.

## Added by "upload wording + shop details in sync" (2026-10-02)

- **Ownership screenshot = a real upload** (presigned upload, image only, size limit from settings), in the
  last sign-up step and in the verification window. The coded `/sign-up` says "Envoyez une capture" and
  links to another page: change the copy to "Importez…" (fr / ar / en) and put the upload there.
- **Store logo upload** (presigned, image only) in the set-up and in the store page's edit mode.
- **One store-details resource** read by the set-up, Paramètres > Boutique and the public store page:
  type, shop hashtags, real shop (address, governorate, hours, Maps link). One write endpoint, history kept.
- **Marché search:** when a word matches a shop hashtag, return the matching stores too (name, type, link).

## Added by the Messages page (2026-10-02)

- **Conversations:** a table per conversation (kind `question` or `order`, the product or the order, the two
  sides), messages (text, one photo by presigned upload, author, sent / seen times). A conversation is
  created by a question on a product or with an order; nothing else can open one.
- **Listing:** my conversations with the last message, unread count, kind, the order's step; filters
  (orders, questions, unread, "to answer" for a store); search by store / buyer, product, order number.
- **Guards on send:** label words refused (same list as communities); phone numbers masked in the stored
  public text; "pay first" detected in a store's message → a flag on the message (the buyer sees a
  warning), never a block.
- **Order events in the thread:** the conversation of an order returns the order's events in order with
  the messages.
- **Seen state** per side; unread counter for the left menu (with the notifications).
- **Translate a message** on demand (reuse the AI translation helper); the original is always kept.
- **Report a message** → a ticket with the message as target. A moderator reads a conversation only
  through a reported message or a dispute.
- **Closing:** read-only N days after the order is finished (setting, 7); still readable by both sides.
- **Dispute link:** a claim opened from an order attaches the conversation as proof (already listed in 7).
- **Buyer contact reveal:** the store's display of the buyer's phone / address inside an order is logged
  and shown to the buyer (same log as "Qui a regardé").
- **Ready replies** of a store (already in the dashboard to-do) are served to the composer.
- **Store answer time** (the fact on its page) is computed from these conversations.
