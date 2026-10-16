# Contract — section 8a: the store page and the buyer profile (build map slice 8, first part)

Gaps: SPG-1…6, ACC-1, ACC-2 (VER-5 is the lead's: the ticket window from Vérifier). Settings, tickets page and the
saved page are 8b / 8c. Drawings: `store-desktop` (public view, owner view, display panel; two kinds of verified
store), `profile-desktop` (the buyer's own view with the three eyes, a visitor's view, a store's view inside an
order). Decisions: `docs/decisions.md` "The store page" (both passes), "The buyer profile", "Two kinds of store…",
"New store, second pass". Pages by the lead.

**Schema by the lead, done** (migration **0035**): `users.bio` (120), `users.profile_tint_code` (a `store_tints` code;
opt-in switches go in `users.preferences["profile"]`: `show_finished_orders`, `show_governorate`);
`store_follows.notify_products`; `store_details.pinned_product_ids` (uuid[], 5 at most, in order) and
`store_details.showcase_blocks` (ordered block codes; empty = the default order). Helpers never add a migration or
change a model: write what you need in the report.

Hard rules that bite: the store page is **public, no sign-in**; its **facts record is kept by TrustLinkTN** (the
store can never edit, hide or curate it), built from facts (orders, disputes, answers, ratings), **never from the
trust score number** (no API returns it); public tiers describe the evidence state; disputes listed are the public
ones only (masked projection of section 2); a **buyer's record is private** (her, and a store only inside a confirmed
order with her, watermarked and logged; she sees who looked); **people are never listed, browsed, suggested or
ranked** (a profile is reached by its nickname only; no directory, no search of people); a normal user's phone is
never shown; facts only, never labels.

## Part A — the store page (helper A, lane `TEST_DB_NAME=trustlink_test_l2 TEST_REDIS_DB=9 TEST_BUCKET=trustlink-test-l2`, `-n 2`)
Code in `app/services/store_page/` (a package), routes `app/api/v1/store_page.py` (+ schemas), tests
`tests/db/test_store_page*.py`.
- **SPG-1** `GET /public/stores/{slug}` (no sign-in; a token makes `viewer` richer) → `{profile_id, slug, name,
  tagline, description, type {code, name}, verification {kind "social" | "native", verified_at, accounts
  [{platform, handle, url}]}, logo {url, thumb_url} | null, cover | null, tint_code, layout_code, hashtags,
  categories [{code, name}], shop {address, governorate, hours, maps_url, open_now} | null, returns {code, name,
  text} | null, faq [{q, a}], delivery {modes [code], governorates [{code, fee, delay_days}]}, counts {followers,
  products, posts, reviews, disputes}, facts (SPG-2), showcase {blocks [code], pinned [product card], new [product
  card], most_ordered [product card], latest_posts [post card]}, viewer {signed_in, follows, notify_products,
  is_owner, you_and_store (SPG-4) | null}}`. Only a verified, open store (paused: shown with its state; closed or
  unverified: 404). Every verified store of the demo seed must have a slug (fill missing ones in the seed, and make
  the store-details service give one on verification if it does not already). Product cards = the Marché's card
  shape (reuse its presenter). `GET /public/stores/by-profile/{profile_id}` → `{slug}` (for links that only know
  the profile id).
- **SPG-2 the facts record** (one function, `facts(session, profile_id)`, also used later by Vérifier and the
  dashboard): `{record_number ("TL-" + a stable short code), evidence_state (the public tier code of section 2/4),
  orders {finished_total, by_month [{month "2026-09", n}] (12 months)}, as_pictured {yes, answered}, reply_hours
  (conversations' `reply_hours`), ratings {average, count, spread {1..5}}, last_active_at, delivery_days_median,
  photos_elsewhere (registered originals seen on other stores), disputes {public, answered, resolved}, since
  (first verification)}`. Never the trust score; nothing the store can write.
  The page also carries `reply_week` (holes 2026-10-16, "Quand elle répond" in Infos): `[{day mon…sun, hours |
  null, answers}]` from the same waits as `reply_hours`, each wait on the day the buyer wrote (Tunis time); null
  under `reply_time_min_samples`. A cover or a logo set with `PATCH /me/store/page` is checked like a product photo
  (`422 media_flagged` while a phone number is visible).
- **SPG-3** `PUT /stores/{profile_id}/follow` keeps its route and gains `{notify_products?: bool}`; followers count
  is public in `counts`. When a store publishes a product, followers with `notify_products` get `store.new_product
  {profile_id, product_id}` (through the outbox, once per product).
- **SPG-4** "Vous et cette boutique" (`viewer.you_and_store`, signed-in, private): my orders with it (`{id,
  reference, status, status_name, created_at}`, 5 latest + count) and my disputes about it (`{id, title, state,
  created_at}`, 5 latest + count). Nothing about other people.
- **SPG-5** `GET /public/stores/{slug}/products?q=&category=&sort=new|price_asc|price_desc|most_ordered&group=month&cursor=&limit=`
  → `{items [product card], next_cursor, groups [{month, count}] (when group=month: the timeline), categories
  [{code, name, count}]}`; search inside the store (name, hashtags, the hashtag key).
- `GET /public/stores/{slug}/reviews?cursor=` → `{summary {as_pictured {yes, answered}, how_it_went {good, problem},
  ratings {average, count}}, items [{id, stars | criteria, text, created_at, verified_purchase: true, store_reply |
  null, author {nickname}}], next_cursor}` (existing ratings + how-it-went facts; only verified purchases).
  `GET /public/stores/{slug}/disputes?cursor=` → the public disputes about this store (section 2's public card).
  Posts: the existing `GET /stores/{profile_id}/posts`.
- **SPG-6 the owner.** `PATCH /me/store/page {layout_code?, tint_code?, pinned_product_ids? (≤5, own published),
  showcase_blocks? (codes of a data list: pinned, new, most_ordered, latest_posts, shop, delivery, faq), cover_media_id?,
  logo_media_id?}` → the page; `GET /stores/{profile_id}/posts` gains per-post numbers for the owner only (views,
  reactions, comments); `GET /me/store/post-targets` → the category communities the store may post in from its
  page (COM-4 rule). Owner view = `GET /public/stores/{slug}` with `viewer.is_owner` (same data; the facts are the
  same as everyone sees).
- **Seed**: slugs for every verified store, Chic Store with 3 pinned products and a custom block order, one
  follower with `notify_products`. Cheat lines "Step 24: …".

## Part B — the buyer profile (helper B, lane `TEST_DB_NAME=trustlink_test_l3 TEST_REDIS_DB=13 TEST_BUCKET=trustlink-test-l3`, `-n 2`)
Code in `app/services/profiles/`, routes `app/api/v1/profiles.py` (+ schemas), tests `tests/db/test_profiles*.py`.
- **ACC-1 public profile.** `GET /public/profiles/{nickname}` (no sign-in) → `{nickname, bio, tint_code,
  member_since (month), kind "buyer" | "store" (a store's nickname answers `{kind: "store", slug}` only: its
  profile is its page), confirmed {phone: true, email: bool}, counts {posts, reviews, communities}, useful_received,
  shown {finished_orders: n | null, governorate: {code, name} | null} (only when the owner switched them on)}`;
  `GET /public/profiles/{nickname}/posts|reviews|communities?cursor=` (public posts; reviews written, each with
  "achat vérifié"; public communities joined). 404 for an unknown, banned or deleted account. No list, no search,
  no suggestion of people anywhere.
- `GET /me/profile` (the same + `switches {show_finished_orders, show_governorate}`) and `PATCH /me/profile {bio?,
  tint_code?, switches?}`: bio ≤ 120, the community text check (label words and phone numbers refused, 422 with the
  community envelope), a tint from `store_tints`.
- **ACC-2 the record.** `GET /me/record` → `{account_state {status, since}, orders {placed, finished, received,
  said_received_median_hours ("DIT « REÇU » EN"), returned_or_refused, not_picked_up, contested}, reports {reviewed
  (seller→buyer claims a moderator approved), stores (different stores), answered}, how_it_went {good, problem}}` —
  the same numbers a store sees inside a confirmed order (reuse 7a's buyer record and extend it there so both read one
  function). `GET /me/record/views?cursor=` ("Qui a regardé") → `{items [{store {name, slug}, at, why ("order" |
  "conversation" | "buyer_report"), order_reference | null}], next_cursor}` from the existing logs (order contact
  views `record`, conversation record views, buyer-report lookups by verified stores) — find each log and merge.
- **A store's view** (inside a confirmed order): `GET /public/profiles/{nickname}?order_id=` with a verified store's
  token: when that store has a confirmed order with this buyer, the response adds `record` (as above) and
  `order {id, reference, status}`, logs the view (`record`, as 7a does) and adds `watermark` ("VU PAR <store> ·
  <ref> · <date>"); otherwise the public profile only. Never for another store, never without a confirmed order.
- **Seed**: Amira with a bio, a tint and both switches on; a store viewed her record (so "Qui a regardé" has rows).
  Cheat lines "Step 25: …".

## Both helpers
- Settings through the existing defaults mechanism; notification kinds documented in `app/services/inbox.py`.
- Thin routes, logic in services, every service tested; `uv run ruff check` and `ruff format`; only your own tests on
  your lane (never the full suite). Never touch `frontend/`, the dev database, `.env`, or the other helper's files.
- Report: every endpoint with its exact request / response shape and error codes, settings, notification kinds, seed
  cheat lines, test count, anything left out and why.
