# Contract — section 9c: what the drawings show and the build left out (no new drawing)

Open questions 18, 19, 20, 27, 33, 70, 71, 72, 73, 76 (`docs/open-questions.md`): each is drawn in an approved drawing,
so it is built as drawn; the lead records the choice. Drawings: `dashboard-desktop` (product window "Livraison",
Commandes "Commande hors Marché" and the parcel photo, Marché › Prix "Vous et votre catégorie"), `home-desktop`
(Marché right column, "Suivies"). Pages by the lead.

**Schema by the lead, done** (migration **0041**, applied on the e2e copy; the test databases build from the models):
- lookup `preparation_delays` (code, hours | null, labels): `h24` 24, `h48` 48, `h72` 72, `made_to_order` null;
- `products`: `preparation_code` (FK, default `h24`), `free_delivery` bool, `exchange` bool, `own_delivery` bool | null,
  `shop_pickup` bool | null (null = as the store's delivery modes; false = not for this product);
- `product_view_days` (product_id, store_profile_id, day, place, governorate_code | null, views, people, opened; one row
  per product + day + place + governorate, nulls not distinct);
- `orders.parcel_photo_evidence_id` (FK evidence, the store's private photo of the packed parcel).
Helpers never add a migration or change a model: write what you need in the report.

Hard rules that bite: facts only; evidence originals are private (the parcel photo is seen by the store and staff only,
by the buyer only once a dispute about the order is approved, like any evidence); never a buyer's phone or address
outside her order; never who looked (views are who-less: `viewer_key`); the trust score never leaves the server; Marché
sorting stays neutral ("Suivies" is a filter of the stores I follow, newest first, never "recommended"); a number
computed from fewer than `audience_min_people` / the bench minimum is not shown (`under_five: true`, no number).

Tunables: each part adds its keys to an existing package `settings.py` (`DEFAULTS` merged into
`app.services.settings.DEFAULTS`). Every route: summary, documented errors (the OpenAPI guard
`tests/db/test_community_api.py::test_openapi_names_summaries_and_errors` must stay green). Business logic in
`services/`, thin routes, tests for every service.

**Tests: run only your own files and the files you touched** (`-n 2`, your lane), plus `ruff check` and `ruff format
--check` on what you changed. The lead runs the full suite once at the end: do not run it.

## Part A — commerce (helper A, lane `TEST_DB_NAME=trustlink_test_l2 TEST_REDIS_DB=9 TEST_BUCKET=trustlink-test-l2`)
Tests in `tests/db/test_section_9c_commerce*.py`.
- **A1 · A product's delivery terms** (OQ 19, 72). The store's product write routes (create / update, the dashboard's
  product window) accept and return `preparation_code` (a code of the lookup, 422 otherwise), `free_delivery`,
  `exchange`, `own_delivery`, `shop_pickup` (true only when the store has that delivery mode on, else `409
  delivery_mode_off`; null = as the store). The lookup is listed where the catalogue reference is
  (`app/api/v1/catalogue_reference.py`: add `preparation_delays [{code, hours, name{fr,ar,en}}]`). The Marché product
  (`GET /market/products/{id}`) and every product card schema return `terms {preparation {code, hours | null, name},
  free_delivery, exchange, exchange_days (setting `product_exchange_days` 7), own_delivery, shop_pickup}` where the two
  modes are resolved (null → the store's mode). The checkout: an order whose every line is `free_delivery` has a
  delivery fee of 0 (the store pays; written on the order's slip as now); a delivery mode is offered only when the store
  has it and no line says false for it. Demo seed: give Chic Store's products a mix (one made to order, one free
  delivery, exchange on the fashion ones).
- **A2 · The parcel photo** (drawn in Commandes, the rule `photo_before_ship`). `PUT
  /me/store/orders/{order_id}/parcel-photo {evidence_id}`: an evidence the store's owner uploaded (`POST
  /evidence/uploads`, an image), the order confirmed or shipped → sets the column, writes an order event
  `parcel_photo` (no file name, no url), `200` the store's order detail; `409` otherwise. The store's order detail and
  packing list say `parcel_photo {evidence_id, taken_at} | null` (the packing list's `photo_asked` stays). The buyer's
  view never shows it. When a claim is opened from this order (the existing order → claim path, CLM-6), the parcel
  photo is attached as the store's evidence on its reply side **only if** that path already attaches store evidence;
  otherwise write it in the report (no new evidence links).
- **A3 · Last message and unread on order lists** (OQ 33, ORD-7). `GET /me/orders` (buyer) and the store's order list
  rows get `last_message {preview (≤ 80 chars, masked like the conversation list), at, mine} | null` and `unread`
  (messages of the other side after my read marker) from the order's conversation (the existing messaging models).
- **A4 · Correct the tracking number** (OQ 27). `PATCH /me/store/orders/{order_id}/tracking {tracking}` while shipped
  → order event `tracking_changed` with the old and new values, `200`; `409` in any other state.
- **A5 · "Suivies" on the Marché** (OQ 20). The Marché list (`GET /market/products`) accepts `sort=followed`: products
  of the stores I follow, newest first (signed in; anonymous → `401`). Cards get `excerpt` (the description's first
  `market_card_excerpt_chars` 120 characters, cut at a word, `""` when none).
- **A6 · The Marché's right column** (OQ 18). `GET /me/market/side` → `{questions [{product {id, name, store {name,
  slug}}, asked_at, answered}] (my last 5 product questions), recent [{product card}] (the last 8 distinct products I
  opened, newest first, from `product_views` with my viewer key and `opened = true`; published only)}`. Signed in.

## Part B — numbers (helper B, lane `TEST_DB_NAME=trustlink_test_l3 TEST_REDIS_DB=13 TEST_BUCKET=trustlink-test-l3`)
Tests in `tests/db/test_section_9c_numbers*.py`.
- **B1 · "Vous et votre catégorie"** (OQ 70, 71; drawn under Marché › Prix). `GET /me/store/market/bench` → `{category
  {code, name}, stores (how many stores of the category have data), rows [{key "reply_time" | "delivery_days" |
  "as_pictured", mine | null, median | null, low | null, high | null, unit "minutes" | "days" | "percent", better bool
  | null, under_five bool}]}`. The category = the store's main category (most of its published products). Per store
  (verified, open, ≥ 1 finished Marché order in the last 90 days): reply time = the median of its first replies in its
  conversations (the store page's existing reply-time fact: reuse its function); delivery days = median of placed →
  delivered; as pictured = the % of "comme sur la photo: oui" answers. `median`, `low` (10th percentile) and `high`
  (90th) across the category's stores; `better`: faster / shorter / higher than the median. Fewer than
  `bench_min_stores` 5 stores → `median/low/high` null, `under_five: true` (mine still shown). Never another store's
  name or number. Cache 10 min (Redis) per category.
- **B2 · Fold old product views** (OQ 73). A nightly arq job (03:30 Tunis, like the other nightly jobs in
  `app/workers/main.py`): `product_views` rows older than `product_views_keep_days` 180 are folded into
  `product_view_days` (views, people = distinct viewer keys that day, opened) with an upsert that adds, then deleted, in
  batches of `product_views_fold_batch` 5000, idempotent. Analyse and Audience read periods up to 90 days compared with
  the 90 before, so 180 keeps them exact; say so in a comment. Test: fold twice, totals unchanged.
- **B3 · The demo** (OQ 76, and B1 must show numbers in the demo). Seed step "Step 36": at least 5 invented stores of
  Chic Store's category with finished Marché orders over the last 60 days (reply times, delivered days, "comme sur la
  photo" answers, a mix), and Chic Store gets two finished orders with an answer (one "oui", one "non"); fixed random
  seed; cheat lines in the seed's summary. `tests/db/test_demo_seed.py` gets a check that the bench has numbers for Chic
  Store.

## Report (both)
Routes added (method, path, summary), schemas, settings keys, files, tests passed (count, lane, exit code), and
anything you could not do with the reason. Do not touch `frontend/`, `docs/` (except your report), migrations or
models.

## Part C — small gaps with a choice taken (helper C, lane `TEST_DB_NAME=trustlink_test_l1 TEST_REDIS_DB=11 TEST_BUCKET=trustlink-test-l1`)
Tests in `tests/db/test_section_9c_small*.py`. Open questions 41, 44, 46, 49, 53, 54 and the build map's CLM-6.
- **C1 · An owner preview of a store in preparation** (OQ 41). `GET /public/stores/{slug}` and the store's product
  list answer its signed-in owner even while the store is `in_preparation` (others still `404`), with
  `viewer.preview: true`; nothing else changes (no follow, no order, no views recorded for a preview).
- **C2 · The conversation goes with a claim opened from an order** (CLM-6). Where the order record PDF is attached
  today (`order_record` evidence), also attach the order's conversation as one PDF evidence (kind
  `conversation_record`, a new code in the evidence kinds lookup only if kinds are a lookup; else reuse the closest
  kind and say so): the messages with their times and sides (buyer / store), masked like the conversation view, the
  tracking number and the order's events. Private evidence, like the order record.
- **C3 · The old e-mail is told** (OQ 46). When the e-mail change is confirmed, the old address gets a short notice
  ("your e-mail was changed on …; if it was not you, contact a moderator"), through the existing mail sender; no
  link that undoes it.
- **C4 · Quiet hours let a new sign-in alert through** (OQ 44): the new-device sign-in alert is sent even during quiet
  hours (it is a security alert); every other notice still waits.
- **C5 · "Retirer tout ce qui n'est plus en vente"** (OQ 49). `DELETE /me/saved/gone` removes (soft: `removed_at`)
  every saved product that is no longer for sale (removed, paused, sold out for good, store closed) → `{removed: n}`.
- **C6 · "Mes données" with her own files** (OQ 53). The data export zip also holds the original files of the
  evidence she uploaded herself (never others' files, never masked copies of others), under `files/`, with the list
  in the JSON; a size cap `data_export_files_max_mb` 200 (above it: the list only, and the JSON says so).
- **C7 · "Afficher le numéro"** (OQ 54). `POST /public/stores/{slug}/business-phone` → `{phone}` the store's
  SMS-confirmed business number (only a store's business number, never a user's), logged (who if signed in, else a
  device key), rate-limited (`business_phone_views_per_hour` 10 per viewer); `404` when the store has none.

## Part D — more drawn gaps (helper D, lane `TEST_DB_NAME=trustlink_test_l3 TEST_REDIS_DB=13 TEST_BUCKET=trustlink-test-l3`)
Tests in `tests/db/test_section_9c_more*.py`. Open questions 5, 9, 15, 24, 25, 26, 34.
- **D1 · "Pour vous" on the public disputes** (OQ 5). The public disputes feed accepts `sort=for_you` (signed in;
  anonymous → the newest): first the disputes about stores I follow, ordered from, or saved, then those about stores of
  the categories of the communities I follow, then the rest; newest first inside each group. Never a ranking of
  people, nothing paid; disputes about people stay out as today.
- **D2 · Subjects of the week filter the community feed** (OQ 9). The community feed accepts `subject=<code>` (a code
  of the week's subjects the home already lists) and returns only the posts of that subject.
- **D3 · Mes litiges rows say who** (OQ 15). `GET /me/claims` (filed and about me) items get `target {kind "store" |
  "company" | "person", name | null}`: the store's or company's public name; `null` for a person (a reported person is
  never named in a list; the claimant sees the number she typed on the claim page only).
- **D4 · "Je ne serai pas là"** (OQ 24, drawn on the buyer's order). `POST /me/orders/{order_id}/another-day {day,
  note?}` (a date within `order_another_day_max_days` 7 days, the order confirmed or shipped) → an order event
  `another_day` with the day, a message in the order's conversation (opened if needed, from the buyer, saying the
  day), the store told (store group `orders`); `expected_on` is not changed by the buyer (the store confirms by its own
  move). `409` in other states.
- **D5 · The store cancels a confirmed order** (OQ 25). `POST /me/store/orders/{order_id}/cancel {reason}` (a code of a
  new setting list `order_store_cancel_reasons`: out_of_stock, buyer_asked, cannot_deliver, other) while confirmed
  (not yet shipped) → status cancelled, event with the reason, stock given back, the buyer told; counted as a fact
  (cancelled by the store) like a decline.
- **D6 · "Refusé par l'acheteur"** (OQ 26). `POST /me/store/orders/{order_id}/refused {note?}` while shipped → the
  existing `refused` state (event, stock back on "came back" like a return); Analyse counts it with the returns as
  today.
- **D7 · FAQ proposals** (OQ 34). A question asked about a store's products at least `faq_proposal_min_asks` 3 times in
  30 days (similar words, the same normalizer the Marché search uses) becomes a proposal: `GET /me/store/faq-proposals`
  → `[{key, question (the most common wording, masked), asks, product {id, name} | null}]`; `POST
  /me/store/faq-proposals/{key}/accept {answer}` adds a line to the store's FAQ (the existing store FAQ data);
  `POST .../dismiss` hides it for 90 days.

## Part E — reviews as drawn, REV-1 (helper E, lane `TEST_DB_NAME=trustlink_test_l2 TEST_REDIS_DB=9 TEST_BUCKET=trustlink-test-l2`)
Drawings: `store-desktop` (Avis tab), `orders-desktop` (after a finished order), `dashboard-desktop` (Réputation ›
Avis). Choice taken (open question 22): **both shapes live together**. The older four-criteria ratings stay as they are
(`POST /ratings` unchanged); a review written now has the drawn shape. **Schema by the lead, done** (migration
**0042**): `store_ratings.stars` (1-5), `as_described` (bool), `photos` JSONB `[{"media_id", "checked"}]`,
`useful_count`; the four criteria are nullable now (check `one_shape`: stars, or all four criteria); table
`store_rating_votes (rating_id, user_id)`. Tests in `tests/db/test_section_9c_reviews*.py`.
- **E1 · Write a review** after a finished Marché order (the buyer received it): `POST /me/orders/{order_id}/review
  {stars 1-5, as_described bool, text (≤ `review_text_max` 1000, the content guard used for comments: no phone numbers,
  no label words), photo_media_ids [≤ `review_photos_max` 3] (media she uploaded with `POST /media/uploads`)}` → the
  review (status `published` at once for the text and stars; each photo `checked: false` until a moderator checked its
  masking; one review per order: `409 already_reviewed`). Written within `review_window_days` 30 after receiving.
- **E2 · Read reviews**: everywhere ratings are listed today (the store page's reviews, Réputation › Avis, her profile's
  record if it shows ratings) each row says its shape: `{shape "review" | "criteria", stars | null, as_described |
  null, criteria {matches_photos, delivery_time, communication, packaging} | null, text, photos [{url}] (checked ones
  only), useful_count, viewer_useful bool, store_reply, replied_at, created_at, author nickname as today}`. The store's
  rating fact (facts record) = the mean of `stars` for reviews and of the four criteria's mean for older rows; "comme
  annoncé" yes / answered becomes a fact next to it. Every reader of the four criteria (`ratings.py`,
  `store_page/facts.py`, `profile_schemas.py`, `store_page_schemas.py`, `account_data/export_market.py`,
  `commerce.py`, the demo seed) must handle null criteria.
- **E3 · "Utile"**: `PUT /reviews/{rating_id}/useful` and `DELETE` (signed in, not the author, not the store's owner) →
  `{useful_count, viewer_useful}`; one vote per reader; never touches tiers, facts or ratings.
- **E4 · The store's one answer** stays the existing reply route; it works on both shapes.
- **E5 · Photo check by a moderator**: `GET /moderation/review-photos` (photos with `checked: false`, oldest first, with
  the automatic masking proposals the media check already makes) and `POST /moderation/review-photos/{rating_id}/
  {media_id} {decision "show" | "hide", reason?}` (hide needs a reason; a hidden photo never shows). Staff only.
- **E6 · Demo**: two reviews of the drawn shape on Chic Store (one with a checked photo, one "pas comme annoncé"), a
  few "utile" votes; the older criteria ratings stay.
