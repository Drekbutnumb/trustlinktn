# Backend to do (what the drawings need and the backend does not have yet)

One list, so nothing is lost between the drawings and the build. Each block names the section of
`docs/decisions.md` that explains it. Nothing here is built. Update this file when a drawing adds a need
or when an item is done (move it to "Done" at the bottom with the commit).

Order = the order to build. Vertical slices as always: schema → models → endpoint → tests.

## 0. Rules to rewrite first (CLAUDE.md "Hard rules")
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
(nothing yet)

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

