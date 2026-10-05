# Contract — section 7b: messages and tickets (build map slice 7, second half)

Gaps: MSG-1…6, TKT-1 (with the author's list and thread in the API; the "Mes tickets" page itself comes with
Paramètres, slice 8). DLV-4 stays out (carrier connectors dropped by the user). Drawings: `messages-desktop` (the
Messages page), `settings-desktop` (the ticket window, the tickets as paper tickets), `orders-desktop` ("Messages
avec …" inside an order). Decisions: `docs/decisions.md` "The Messages page, and one left menu everywhere",
"Account menu, tickets to the moderators, settings page", "Settings page, second pass". Pages by the lead.

**Schema by the lead, done** (migration **0034**, `app/models/messaging.py`):
- `conversation_kinds` (lookup: `question`, `order`); `conversations` (`kind_code`, `buyer_user_id`,
  `store_profile_id`, `store_user_id` = the store's account that answers, `product_id` | `order_id`,
  `last_message_at`, `buyer_read_at`, `store_read_at`, `closes_at`, `closed_at`; one per order, one per buyer +
  product for a question); `conversation_messages` (`side` buyer | store, `body`, `media_id` (one photo, unique),
  `masked`, `pay_first`, `removed_at`, `removed_by`; append-only); `ready_replies` (a store's, soft-deleted).
- `ticket_subjects` (lookup with `target_type` and `proof_required`: product, store (proof), buyer (proof, target
  `user`), post (target `content` = post, comment or product comment), review (target `rating`), message,
  delivery (proof, target `delivery_company`), account, idea), `ticket_reasons` (lookup, `subject_code`),
  `ticket_statuses` (received, in_progress, handled; `open`); `tickets` (`number` "T-…", `author_user_id`,
  `subject_code`, `reason_code`, `target_type` / `target_id` / `target_url`, `body`, `status_code`, `assigned_to`,
  `handled_at`, `content_report_id`); `ticket_attachments` (`ticket_id`, `evidence_id`: private evidence rows,
  uploaded with the existing `POST /evidence/uploads` flow); `ticket_messages` (`from_staff`, `body`).
- Helpers never add a migration or change a model: write what you need in your report and the lead adds it.

Hard rules that bite: **conversations only around a product or an order** (no free chat, no conversation between
two buyers or with a person who is not the store of that product / order); nobody else reads a conversation,
except staff through a ticket about one of its messages, or the order record of a dispute opened from that
order; **label words** are refused (422, the community's `ContentBlockedError` envelope), **phone numbers are
masked** before saving (`masked = true`; the conversations never carry the buyer's phone or address: those stay
on the order, 7a), a **store asking to be paid first** is saved with `pay_first = true` (`detect_pay_first` +
setting `pay_first_phrases`) and the buyer sees a warning — never blocked; a question stays **anonymous** for
the store until an order exists (no nickname); a ticket's **author is never shown to the reported side** (no
endpoint returns tickets about me); a ticket is not a dispute; facts only, never labels; no AI verdicts.

## Part A — conversations (helper A, lane: `TEST_DB_NAME=trustlink_test_l2 TEST_REDIS_DB=9 TEST_BUCKET=trustlink-test-l2`, `-n 2`)
Code in `app/services/conversations/` (a package), routes `app/api/v1/conversations.py` (+ schemas file), tests
`tests/db/test_conversations*.py`.
- **MSG-1 open / write.** `POST /me/conversations {product_id? | order_id?, body?, media_id?}` → 201 (new) or
  200 (existing) `ConversationOut` (the detail below). With `product_id`: a question; a signed-in account, the
  product published, the store verified, not the store's own account (`403 own_product`); one per buyer +
  product. With `order_id`: the order's conversation; only its buyer or its store (`404` otherwise); Marché
  orders, and order-book orders whose buyer has an account. With `body` / `media_id` it also sends the first
  message. `POST /me/conversations/{id}/messages {body?, media_id?}` → the new stream item. Guards (MSG-3) in one
  function `guard_message(session, text, side) -> (text, masked, pay_first)`: label words → 422; numbers masked
  (`find_phone_numbers` / `mask_phones`); pay-first flag on the store side only. Body 1…2000 chars (setting
  `message_max_chars`), photo: a `media` row uploaded by the author, `ready`, attached nowhere else (extend the
  media upload with a `purpose: "message"` if it needs one; the photo URL is given only to the two sides and
  staff). Closed → `409 conversation_closed`. Rate limit (setting `messages_per_minute` 10, `429`). The sender's
  read time moves to now; `last_message_at` updates; the other side is told `message.new {conversation_id}` only
  when it had nothing unread before (no flood).
- **MSG-2 my conversations.** `GET /me/conversations?filter=all|orders|questions|unread|todo&q=&cursor=&limit=`
  → `{items, next_cursor, counts {all, orders, questions, unread, todo}}`; newest activity first. A verified store
  sees both its store conversations and the ones where it is a buyer. Row: `{id, kind, side ("buyer" | "store":
  my side), other {kind ("store" | "buyer"), name (store name; buyer: nickname on an order, null on a question),
  profile_id?, slug?, verification_kind?}, about {product {id, name, photo, price} | null, order {id, reference,
  status, status_name {fr, ar, en}, lines_summary {first_name, count, photo}} | null}, last {text (≤ 120 chars,
  masked), at, side, photo (bool)} | null, unread (the other side's messages after my read), to_answer (store
  side: the last message is the buyer's), closed, closes_at}`. `todo` = store side and `to_answer`. `q` matches
  the product name, the order reference, the other side's name. `GET /me/counters` fills `messages_unread`
  (conversations with something unread for me, both sides).
- **MSG-4 the stream.** `GET /me/conversations/{id}?before=&limit=` → `{conversation: ConversationOut, items,
  next_before}`, oldest first inside a page. Items: `{type: "message", id, side, mine, body, photo {url,
  thumb_url} | null, at, masked, pay_first, seen (mine only: the other side read after it), removed (body
  null)}` or `{type: "event", status, status_name {fr, ar, en}, at}` (the order's events merged by time). Opening
  does not mark read: `POST /me/conversations/{id}/read` → 204. `ConversationOut`: `{id, kind, side, other,
  about, can_write, closed, closes_at, order {id, reference, status, status_name, steps [{status, at}], lines
  [{name, options, quantity, unit_price}], subtotal, fee, total, expected_on, delivery {mode, governorate,
  city}} | null, product {id, name, price, photo, in_stock, published} | null, store_facts {verification_kind,
  reply_hours, orders_finished} | null (buyer side), buyer_record | null (store side, an order conversation only,
  once the order is confirmed: reuse 7a's buyer record and log the view as `record`), ready_replies (store side)}`.
- **MSG-5.** Closing: an order conversation closes `conversation_close_days` (7) after the order is finished
  (`order.closed_at`, or received / auto-received); fill `closes_at` / `closed_at` from the existing order timer
  job (`order_jobs.py`, add one step) and refuse writes after; still readable. A question conversation does not
  close. Ready replies: `GET /me/store/ready-replies`, `POST {title, body}`, `PATCH /{id}`, `DELETE /{id}` (soft);
  a store with none gets the defaults of `data/ready_replies.json` (fr / ar / en, ~4 replies) in the list;
  variables `{pseudo}`, `{commande}`, `{jour}` stay raw (the page fills them). Translate and AI draft reuse
  `POST /ai/translate` and `POST /ai/draft-reply` (no new route; if draft-reply needs a conversation id to read
  the context, add that parameter there). Reporting a message is part B (a ticket, subject `message`). The FAQ
  proposal (repeated question) is not in this section.
- **MSG-6 reply time.** `reply_hours(session, store_profile_id) -> float | None`: the median time between a
  buyer's message and the store's next message over the last 90 days, at least 3 samples (setting
  `reply_time_min_samples`), else None. In `store_facts`; the lead wires it into the store page later.
- **CLM-6, the rest:** the order record PDF of 7a (evidence kind `order_record`) adds the order conversation's
  messages (time, side, masked text; photos named, not embedded).
- **Seed** (`app/demo/conversations.py`, called by the seed after the orders): Amira ↔ Chic Store on her shipped
  order (4–5 messages around the order's events, as the drawing); Amira's question on a Tech Monastir product
  (a store answer); a Mode Sfax message asking to be paid first in a conversation with Youssef (flagged); a Derja
  / Arabizi message to translate; a closed conversation (finished order + 8 days); chic_owner's "à répondre".
  Cheat-sheet lines "Step 22: …".

## Part B — tickets (helper B, lane: `TEST_DB_NAME=trustlink_test_l3 TEST_REDIS_DB=13 TEST_BUCKET=trustlink-test-l3`, `-n 2`)
Code in `app/services/tickets/`, routes `app/api/v1/tickets.py` and the staff routes next to the other admin
routes, tests `tests/db/test_tickets*.py`.
- **Reference.** `GET /reference/tickets` → `{subjects: [{code, name {fr, ar, en}, target_type, proof_required,
  reasons: [{code, name {fr, ar, en}}]}], statuses: [{code, name, open}]}` (active rows, by `sort`).
- **"Lequel, exactement ?"** `GET /me/tickets/targets?subject=` → `{items: [{type, id, name, sub, at}]}`, at most
  5, things the account met recently: product (products of my orders, my basket, products I commented on),
  store (stores of my orders, followed stores, stores I checked), buyer (a verified store: buyers of its orders,
  nickname only; anyone: accounts that commented under my posts), post (posts I commented on or follow, and
  comments under my posts), review (reviews on my store, my own reviews), message (my order conversations: the
  order reference and the last message time), delivery (delivery companies of my orders). Empty for account /
  idea. A pasted link stays possible (`target_url`).
- **TKT-1 sending.** `POST /me/tickets {subject, reason, target_type?, target_id?, target_url?, body,
  evidence_ids?}` → 201 `{id, number, subject, reason, status, target_label, created_at}`. The reason must
  belong to the subject (`422 reason_mismatch`); a subject with a `target_type` needs `target_id` (of a matching
  type, which must exist) or a `target_url` (`422 target_required`); body ≥ 20 chars, label words refused (the
  community check; phone numbers allowed: only staff reads a ticket); `proof_required` → at least one evidence
  id (`422 proof_required`); evidence rows must be the author's, uploaded, attached to nothing else. A ticket
  about a post / comment / product comment also files a content report (reuse the existing report service so
  the community queues and rules keep working) and keeps its id. A ticket about a message: the author must be a
  side of that conversation. `number` "T-" + 4–6 digits, unique. Rate limit (setting `tickets_per_day` 10).
- **The author's side (API of TKT-2).** `GET /me/tickets` (newest first: `{id, number, subject, reason, status,
  status_name, target_label, created_at, last_answer_at, unread_answer}`), `GET /me/tickets/{id}` (+ `body`,
  `proofs [{id, kind, name}]` (names only), `messages [{from_staff, body, at}]`, `history [{status, at}]`),
  `POST /me/tickets/{id}/messages {body}` (`409 ticket_handled` once handled), `POST /me/tickets/{id}/read`.
- **Staff.** `GET /admin/tickets?status=&subject=&cursor=` (open first, oldest first, `due_at` = created +
  `ticket_answer_hours` 48), `GET /admin/tickets/{id}` (author, the target resolved with a link, the proofs
  (originals, presigned, staff only), the linked content report, and for a message ticket that conversation's
  stream — the only way staff reads a conversation), `POST /admin/tickets/{id}/messages {body}` (tells the
  author `ticket.answered {ticket_id}`), `POST /admin/tickets/{id}/status {status, note?}` (`ticket.status
  {ticket_id, status}`; handled sets `handled_at`), `POST /admin/tickets/{id}/assign`. `POST
  /admin/conversations/messages/{id}/remove {reason}` (soft remove, reason required, audit log; the message reads
  "retiré par un modérateur" for both sides). Roles: the existing moderator / admin guard.
- **Seed** (`app/demo/tickets.py`): for buyer_amira the drawing's three (T-2041 a comment giving a phone number,
  handled; T-2038 Mode Sfax asking to be paid first, in progress; T-1990 change of number, handled) and for
  chic_owner three (T-2040 copied photos, in progress; T-2011 insults, handled; T-1975 change of number,
  handled), each with the staff answer of the drawing. Cheat-sheet lines "Step 23: …".

## Both helpers
- Settings through the existing defaults mechanism (as `app/services/market_orders/settings.py` does), each one
  documented; notification kinds added to the list at the top of `app/services/inbox.py` (`message.new`,
  `ticket.answered`, `ticket.status`).
- Thin routes, logic in services, every service tested; `uv run ruff check` and `ruff format`; run only your own
  tests on your lane (never the full suite: the lead runs it at the join). Never touch `frontend/`, the dev
  database, `.env`, or the other helper's files.
- Report at the end: every endpoint with its exact request / response shape and error codes, settings,
  notification kinds, seed cheat lines, test count, anything left out and why.
