# Contract — section 6: catalogue and Marché (build map slice 6)

Gaps: CAT-1…10, COM-4, the rest of STO-6 (the first product). Drawings: `dashboard-desktop` (Produits tab +
the product window `-product`, `-product-electronics`, `-product-furniture`, `-product-beauty`), `home-desktop`
(Marché view: feed / grid, search, Arrivés récemment, product window), `start-desktop` (Mise en route step 4).
Decisions: `docs/decisions.md` "Marché (shop)" v1-v4, "Products of any kind + the 24 governorates", "Sharing a
product…", "Hashtags are search keys, not pages". Pages by the lead.

**Schema by the lead, done:** migration **0031** (down_revision 0030) and `app/models/catalogue.py` (lookups:
`product_types`, `product_conditions`, `parcel_sizes`, `product_statuses`, `product_option_axes`,
`product_option_values`, `product_fields`; `products` with a generated `search` tsvector and `hashtags` keys;
`product_variants` (one live row per options); `product_events`; `product_alerts`; `product_comments`) plus:
`categories.form / sensitive / forbidden / default_parcel_size_code / default_warranty_months` (new general and
forbidden categories seeded), `media.product_id / product_comment_id`, `posts.shared_product_id / product_card`
(post kind `shared_product`), `communities.product_category_code`, `store_delivery.parcel_supplements`, and the
shared `reactions` / `content_reports` accept target types `product` and `pcomment`. Helpers never add a
migration or change a model (stop and report if one is needed).

**Shared, done by the lead:** `tests/db/catalogue_factory.py` `make_product(session, profile_id, owner_user_id,
…)` (rows written directly: use it in every test that needs a product), `app/services/catalogue/hashtags.py`
`hashtag_key(raw)` (the ONE key function for stored hashtags and searched words; word list in
`app/services/catalogue/data/hashtag_terms.json`, you may add words), `tests/db/test_catalogue_schema.py`.
Put new services under `app/services/catalogue/` (A: `products.py`, `photos.py`, `review.py`, `reference.py`;
B: `market.py`, `search.py`, `product_page.py`, `comments.py`, `alerts.py`, and COM-4 in
`app/services/community/`). Schema names: prefix with `Product…` (A) / `Market…` (B) so OpenAPI names never
clash; reuse `Labels` from `my_store_schemas.py`.

Hard rules that bite: no money on the site (price + delivery fee = what is given to the delivery person); sorts
neutral only (newest, price), nothing paid or "recommended", never endless (cursor pages); only verified stores
publish; a store's level is never computed from the Marché; the text guard of communities (no phone numbers, no
label words) applies to product names, descriptions, hashtags and comments; a message asking to pay first is
flagged with a warning, never blocked; buyers are never listed or ranked (alerts and "ordered it" facts are
counts for the store, never names); photos: the reverse-image check flags, never blocks; AI never gates
publishing.

## Part A — the store's catalogue (helper A, lane l2 / Redis 12 / bucket trustlink-test-l2)
- **CAT-1** `GET /reference/catalogue` (public): categories (code, name `Labels`, form, sensitive, default
  parcel size, default warranty; forbidden ones in their own list `forbidden` with names), types per category,
  conditions, parcel sizes, statuses, option axes (kind, category_codes) with their values (name, hex), ready
  fields (kind, unit, category_codes, required_forms), and `limits` (the settings below). Cached like
  `/reference/stores`.
- **CAT-2** a verified store's products (gate `has_verified_store`; which store: as the other `/me/store/*`
  endpoints do):
  - `GET /me/store/products?status=&category=&q=&cursor=` → rows `{id, name, status, category_code, price,
    promo_price, stock_total, sold_out, variants, photo (thumb url), completeness, updated_at, published_at,
    release_at}`;
  - `POST /me/store/products {category_code, name?, …}` → `ProductOut` (a draft); `GET …/{id}`; `PATCH …/{id}`
    (any subset: the window autosaves; validation per field, `422 <field>_invalid`); `DELETE …/{id}` (soft:
    `removed_at`, status `removed`, event);
  - `PUT …/{id}/variants [{options, stock, price?}]` replaces the grid (options must use the product's axes and
    known values, or the free option's values; removed cells are soft-deleted; a cell crossing 0 logs
    `sold_out` / `back_in_stock` and the latter adds an outbox job `product.back_in_stock {product_id, options}`
    — Part B handles it);
  - `POST …/{id}/publish {release_at?}` → `published`, `scheduled` (release_at in the future) or `review`
    (sensitive category); `422 product_incomplete {missing: [codes]}` (name, price, category, photo (at least
    one), stock, the form's required fields such as `brand` for electronics, size axis for fashion clothes is NOT
    required); `422 category_forbidden`; `POST …/{id}/pause`, `…/resume`;
  - `completeness` 0-100 and `missing[]` on every `ProductOut` (owner view also has `review_note`, `events`);
  - promotion = `promo_price` + `promo_ends_at` in PATCH (`promo_started` event); the periodic maintenance job
    (`services/maintenance.py`) ends promotions (`promo_ended`) and releases scheduled products (`published`);
  - price change of a published product logs `price_changed {old, new}`.
- **CAT-3** photos: `POST /me/store/products/{id}/photos {media_id}` (the owner's media uploaded with the existing
  `POST /media/uploads` + `/complete`, ready, unattached) → attached (`media.product_id`, position), indexed
  like store-post photos (`MediaService.index_store_photos`: the photo fact when another store showed or
  registered it; never blocks); `DELETE …/photos/{media_id}`; `PUT …/photos/order [ids]`; max setting.
- **CAT-4** hashtags in PATCH: ≤ `product_hashtags_max` (8), stored as `hashtag_key()` keys (only the keys are
  kept and returned); numbers and label words refused (`422 hashtag_invalid`) through the community filters.
- **CAT-5** `GET /me/store/products/{id}/events` (newest first). Events: added, published, price_changed,
  promo_started, promo_ended, sold_out, back_in_stock, paused, resumed, removed, approved, refused.
- **CAT-10** sensitive category → `review` on publish; `GET /admin/products/review` (moderator: queue, oldest
  first, with photos and sheet), `POST /admin/products/{id}/decision {decision: approve|refuse, reason}` (reason
  required to refuse; approve → published or scheduled), `POST /admin/products/{id}/remove {reason}`; the store
  gets a notification (`product.approved`, `product.refused`, `product.removed`, payload `product_id`).
- **STO-6 (rest)** the set-up step `first_product` is done when the store has a product in `published`,
  `scheduled` or `review` (skipping stays possible).
- **Delivery:** `parcel_supplements` in the store's delivery (`GET/PUT /me/store/delivery`), and
  `StoreDeliveryService.quote(profile_id, governorate, parcel_size=None)` adds the supplement (Part B calls it).
- Settings: `product_photos_max` 8, `product_hashtags_max` 8, `product_name_max` 120,
  `product_description_max` 4000, `product_facts_max` 20, `product_variants_max` 60, `product_low_stock` 2.

## Part B — the Marché (helper B, lane l3 / Redis 13 / bucket trustlink-test-l3)
- **CAT-6** `GET /market/products?category=&type=&condition=&price_min=&price_max=&size=&colour=&in_stock=
  &governorate=&store_type=&store=<profile_id>&hashtag=&sort=newest|price_asc|price_desc&cursor=&limit=` → page
  of `MarketCardOut {id, name, price, promo_price, currency, photos[≤4]{id,url,thumb_url,width,height},
  store {profile_id, name, slug, verification_kind, tier}, category_code, condition_code, colours[{code, hex}],
  sizes[{axis, code, in_stock}], sold_out, delivery {governorate, delivered, fee, total, delay_days} | null,
  comments, price_drop {from, to, at} | null, published_at, viewer {saved, alert, is_owner}}`. Only `published`
  products of verified stores whose store status is `open`, not removed. `GET /market/recent` (Arrivés
  récemment: the newest, setting). The buyer's governorate: the query, else `PUT /me/market/governorate {code}`
  (kept in `users.preferences`), else null (no totals).
- **CAT-7** `GET /market/search?q=` → `{understood: {price_max, price_min, size, colour, category, hashtags[],
  words[]}, products (a page like CAT-6, same filters allowed), stores [{profile_id, name, slug}] carrying that
  shop hashtag}`: "moins de 100", "<100", "taht 100" → price_max; sizes and colours from the option values (fr /
  ar / Derja names); every word goes through `hashtag_key()` and matches product hashtags exactly ("lin" never
  finds "Maison Lina"), plus the `search` tsvector on name and description. `POST /market/search/photo
  {media_id}` (the reader's uploaded media) → products whose photos match in the image index.
- **CAT-8** `GET /market/products/{id}` → `MarketProductOut` (public): photos with facts, the sheet, options with
  in-stock flags (`low_stock` under the setting), price history (events), promotion, delivery quote for the
  governorate, the store (name, slug, tier, verification kind, its numbers), `as_pictured {available: false}` until
  orders exist (section 7; hidden under 3 answers then), other products of the store (6), viewer.
  Thread: `GET /market/products/{id}/comments?filter=all|questions|buyers&sort=best|new&cursor=`,
  `POST /market/products/{id}/comments {body, kind: comment|question, parent_id?, media_ids?}` (the product's
  owner answers as the store; same text guard as communities; pay-first detector → `flags.pay_first` and a
  `warning` in the output, never blocked), `PATCH|DELETE /market/comments/{id}` (author), `PUT|DELETE
  /market/comments/{id}/reactions/upvote`, reports through `POST /content-reports` with `pcomment` / `product`
  (extend the moderation target loader), `PUT|DELETE /market/products/{id}/save` (reaction `save`). Each
  comment carries `ordered: null` until orders exist.
- **CAT-9** `PUT|DELETE /market/products/{id}/alert {options?}`; the worker handler of `product.back_in_stock`
  notifies live alerts that match (`product.back_in_stock`, payload `product_id`) and sets `notified_at`;
  `GET /me/store/products/{id}/alerts` (owner) → counts per options, never names.
- **COM-4** `POST /posts {kind: "shared_product", community, product_id, product_card: big|mini, body,
  media_ids?}`: anyone may share a published product; a store sharing its own product only in a community with
  `product_category_code` and at most `store_product_posts_per_day` (1) per community; post cards gain
  `shared_product {available, card: MarketCardOut | null, shape, verified_purchase: false}` (live price and
  stock). Set `product_category_code` on the demo category communities in the seed.
- **Demo seed:** 14-18 products across the demo stores (Chic Store fashion with colours × sizes, a cosmetics
  store, a furniture maker, a reconditioned phone; one sold out, one on promotion, one with a price drop, one
  sensitive in review), open stores, a few comments and one store answer, one pay-first message (flagged); no
  photos needed (the page shows tinted placeholders). Use the factory pattern or the services.
- Settings: `market_page_size` 24, `market_recent_count` 12, `store_product_posts_per_day` 1,
  `product_comment_max` 1000, `product_alerts_max` 50.

## Both
Thin routes, logic in services, tests for every service, `ruff check` + `ruff format`, run only your own tests
and the ones you touch (your lane, `-m integration -n 3`), never the full suite. Settings in the settings
modules with minimums in `services/admin.py`. Never touch migrations, models, `frontend/`,
`docs/design/openapi.json`, the dev database, `.env`, and never the other part's files (A owns
`services/store_delivery.py`, `services/store_setup.py`, `services/maintenance.py`; B owns
`app/demo/seed.py`, `services/community/*`, `workers/main.py`). Report endpoints and shapes, error codes,
settings, test commands and results, and the choices the contract was silent on.
