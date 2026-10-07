# Contract — section 9b: "Ma boutique" › Analyse, Audience, Marché, Veille, Stock (build map slice 9, end)

Gaps: DSH-4 (Analyse: the four answers), DSH-5 (Audience), DSH-6 (Marché: prices among close products, the demand),
DSH-7 (Veille), DSH-8 (Stock: reception, forecast; Sorties). Drawing: `dashboard-desktop`, tabs Analyse (sections
"Quatre réponses", "Audience"), Marché ("Les prix", "La demande", "Veille", "Hashtags"), Produits ("Catalogue",
"Stock", "Sorties"). Pages by the lead.

**Schema by the lead, done** (migration **0040**): `product_views` (product_id, store_profile_id, `viewer_key` = a keyed
hash of the account or the device, never who; place, governorate_code, opened, created_at) and `market_searches` (q
normalized, results, category_code, governorate_code, created_at; no account, no device). Product events
(`product_events`, kinds free text with `data`) and store follows (`store_follows`) already exist. Helpers never add a
migration or change a model: write what you need in the report.

Every `/me/store/*` route is behind `require_my_verified_store`. Hard rules that bite: numbers only, never who looked
or who searched; a cell under `audience_min_people` 5 people is shown as "moins de 5" (`under_five: true`, no number);
a store sees only its own data and the public facts of others (their public prices and products); never the trust
score; never a buyer's phone or address; Marché sorting stays neutral (nothing here changes anyone's ranking).

Tunables: each part adds a `settings.py` with `DEFAULTS` merged into `app.services.settings.DEFAULTS`.

## Part A — Analyse and Audience (helper A, lane `TEST_DB_NAME=trustlink_test_l2 TEST_REDIS_DB=9 TEST_BUCKET=trustlink-test-l2`, `-n 2`)
Code in `app/services/store_analysis/` (a package), routes `app/api/v1/store_analysis.py` (+ schemas), tests
`tests/db/test_store_analysis*.py`.
- **Views are recorded** by `POST /market/views {place, product_ids [≤ 60], opened_id?, governorate?}` (anyone, signed
  in or not; `place` from data: market_feed, market_search, store_page, community_post, product_window, saved, home;
  the viewer key = HMAC of the user id, else of the `X-Device-Key` header, else of IP + user agent; the same key +
  product + place counts once per `views_dedupe_minutes` 30; a store's own views are not counted) → `204`. Rate-limited.
- **DSH-4** `GET /me/store/analysis?days=7|30|90` (default 30) → `{days, losses {sent, returned, fees_lost, currency,
  by_governorate [{code, name{fr,ar,en}, sent, returned}], reasons [{code, n}], call_rule_on [governorate codes]},
  sells [{product_id, name, views, opens, saves, orders, rate (orders per 100 people who saw it) | null}], pictured
  {yes, no, products [{product_id, name, yes, no}]}, carriers [{code, name, parcels, returned, days_median | null}],
  per_day [{day, orders, previous}], hours [{hour 0-23, orders}]}`: the store's own figures for the period, the
  `previous` series = the period before. Returns come from returned / refused orders (reasons from the order events
  when known). `fees_lost` = the delivery fees of the returned parcels.
- **DSH-5** `GET /me/store/audience?days=7|30|90` → `{days, people, views, interactions, followers, deltas {people,
  views, interactions, followers} (against the period before, in %, followers in units), places [{place, people |
  null, views, opens, under_five}], governorates [{code, name, people | null, under_five}], hours [{hour, views}],
  actions [{kind "save" | "follow" | "question" | "share", n}], posts [{post_id, title, views, reactions, comments}]}`
  (the store's community posts of the period, numbers only).
- **Seed** "Step 34": views of Chic Store's products over 30 days from several places, governorates and hours (fixed
  random seed), a few searches; cheat lines.

## Part B — Marché, Veille, Stock and Sorties (helper B, lane `TEST_DB_NAME=trustlink_test_l3 TEST_REDIS_DB=13 TEST_BUCKET=trustlink-test-l3`, `-n 2`)
Code in `app/services/store_market/` (a package), routes `app/api/v1/store_market.py` (+ schemas), tests
`tests/db/test_store_market*.py`.
- **Searches are logged**: the Marché search (`GET /market/search` or its service) writes one `market_searches` row
  per search (normalized words, results, category, the buyer's governorate if given); a phone-looking query is never
  logged.
- **Close products**: other verified, open stores' published products of the same category whose normalized names are
  similar (`close_products_min_similarity` 0.5, words in common / difflib), at most `close_products_max` 8 per product.
- **DSH-6** `GET /me/store/market` → `{prices [{product_id, name, price, close [{product_id, name, store {name, slug},
  price}], median | null, position "below" | "around" | "above" | null, n}], demand {searches [{q, n}], empty [{q, n}]
  (searches that found nothing, last 30 days, ≥ `demand_min_searches` 3), sold_out [{product_id, name, options,
  waiting}], saves [{category {code, name}, n}]}, tags [{tag, mine (my products with it), market (all products with
  it), trend (searches with it, last 7 days vs the 7 before)}]}`. **Alert**: when a close product's price goes under
  one of mine (a price event), the owner is told once per pair and day (`market.close_cheaper {product_id,
  close_product_id, price}`, store group `stock` in `data/notification_groups.json`).
- **DSH-7** `GET /me/store/watch` → `{stores [{profile_id, name, slug, since}] (the stores the owner follows, the
  existing follow), events [{store {name, slug}, product {id, name}, kind "added" | "price_changed" | "back_in_stock" |
  "sold_out", from | null, to | null, at, close_to [my product ids it is close to]}] (last 30 days, newest first)}`.
- **DSH-8** `GET /me/store/stock` → `{products [{product_id, name, total, cells [{options, stock, sold_14d,
  days_left | null, waiting}], forecast_14d (units sold in 14 days at the last 14 days' pace)}]}`; `POST
  /me/store/products/{product_id}/reception {cells [{options, quantity > 0}]}` adds the quantities (several cells at
  once), writes a product event `stock_received` with the cells, and tells the waiting list as the restock alert
  already does (CAT-9) → the product's stock row; `422 invalid_options`. `GET /me/store/releases` → `{upcoming
  [{product_id, name, publish_at}], recent [{product_id, name, published_at, views_7d, orders_7d, saves_7d}]}`
  (published in the last 30 days).
- **Seed** "Step 35": a few close products at other demo stores (one cheaper than Chic's), searches including some
  that find nothing, a waiting list on a sold-out size; cheat lines.

## Both
- OpenAPI: unique operation ids, no schema name clashes (`test_community_api::test_openapi_names_summaries_and_errors`).
- Tests on every service (your lane only; never the full suite; never Redis 7 or 11). A test that changes a lookup row
  or a setting puts it back (try/finally). A job run in a test runs after the dispatch committed. Re-read a shared file
  (`app/main.py`, `app/services/settings.py`, `app/workers/main.py`, `app/demo/seed.py`, `tests/db/test_demo_seed.py`,
  `data/notification_groups.json`) right before a small edit: the other helper edits it too.
- Report at the end: routes with shapes, error codes, kinds, settings, jobs, seed lines, files touched outside your
  package, what the lead must do, and the choices you made.
