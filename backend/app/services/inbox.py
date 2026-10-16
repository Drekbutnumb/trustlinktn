"""In-app notifications (the bell): one helper so every feature writes them the same way.

Payloads carry ids and codes only; the app words the message (neutral wording, no labels).
"""

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.images import Notification
from app.services.account_data.hides import hid_account
from app.services.paging import cut, decode_cursor, older_than
from app.services.preferences.delivery import enqueue_external, plan_for, sentence_numbers
from app.services.push.links import notification_path

# Kinds in use (the frontend words each one):
#   claim.approved         a claim you filed / a claim about you is now open for replies
#                          (payload claim_id; fast_tracked=true when the automatic
#                          evidence checks published it and a moderator's final review
#                          is still to come)
#   claim.pulled_back      a moderator's final review took a fast-tracked claim back
#                          (payload claim_id; the reason is the claim's outcome_reason,
#                          visible to the parties). Not a dismissal.
#   claim.response         the other party replied
#   claim.proposal         the other party proposed a settlement
#   claim.outcome          the claim got an outcome
#   claim.reopened         the claim was reopened (late reply, appeal)
#   claim.deadline_soon    your reply deadline is close
#   claim.turn_overdue     (moderators only) a turn of an answered dispute ran out of time
#                          (payload claim_id, side = whose turn it was, turn, deadline,
#                          turn_key; once per turn)
#   claim.evidence_requested  a moderator asked you for more evidence
#   dispute.moved          a public dispute you follow (not a party) moved (payload case_number,
#                          move: response | rebuttal | correction | outcome | verified; at most
#                          one per dispute per `dispute_moved_notice_hours`; no text, the app
#                          words it and links to /disputes/<case_number>)
#   appeal.decided         your appeal was decided
#   photo_used_elsewhere   your registered photo appears on another store (image index)
#   order.received         the buyer said they received the order (payload order_id)
#   order.not_received     the buyer said they did not receive it (payload order_id)
#   order.placed           (to the store) a buyer placed an order on the Marché: 24 hours to
#                          confirm it or decline (payload order_id)
#   order.cancelled        (to the store) the buyer cancelled before it was confirmed (order_id)
#   order.contested        (to the store) the buyer contests a returned / refused / not picked
#                          up order: the reason is on the order (payload order_id)
#   rating.new             a rating of your store was published (payload rating_id)
#   rating.replied         the store replied to your rating (payload rating_id, order_id when the
#                          review has an order: the notice opens it)
#   rating.decided         your rating was published or refused (payload rating_id, order_id as
#                          above, status)
#   review.photo_hidden    a moderator hid a photo of your review (payload rating_id, media_id,
#                          order_id as above; the reason is on GET /me/orders/{order_id}/review)
#   sanction.imposed       a restriction on your account (payload sanction_id, kind):
#                          GET /me/sanctions, appeal it with POST /appeals
#   store.verified         your store is verified: a moderator approved the screenshot, or
#                          the e-mail of a store born here was confirmed (payload profile_id,
#                          challenge_id when a moderator decided)
#   store.refused          a moderator refused the screenshot (payload profile_id,
#                          challenge_id; the reason: GET /me/store refused_reason)
# Communities (payload ids + codes; the app words them neutrally):
#   community.comment      someone commented on your post (payload post_id, comment_id)
#   community.reply        someone replied to your comment (payload post_id, comment_id)
#   community.answer_accepted  your answer was accepted (payload post_id, comment_id)
#   community.followed_reply  a new reply on a post you follow (payload post_id, comment_id; one
#                          unread per post, more replies wait behind it)
#   community.mention      a reply named you with @nickname (payload post_id, comment_id)
#   community.dispute_shared  the other party shared your public dispute in a community
#                          (payload post_id, case_number, community = the slug)
#   content.removed        a moderator removed your post/comment
#                          (payload target_type, target_id, post_id, reason_code)
#   content.hidden         your post/comment is hidden until a moderator decides
#                          (payload target_type, target_id, post_id, reason_code, auto:
#                          true = hidden by several reports, not by a moderator)
#   content.restored       your post/comment is visible again
#                          (payload target_type, target_id, post_id)
#   content.report_decided a report you sent was decided
#                          (payload target_type, target_id, post_id,
#                          outcome: actioned | dismissed)
#   (content.hidden also carries by: "animateur" when the community's animateur hid it, auto
#   true: it waits for a moderator)
#   community.proposal_decided  an admin decided on the community you proposed (payload
#                          proposal_id, decision: accepted | refused, community_id + slug when
#                          accepted; the reason: GET /me/community-proposals)
#   community.animateur_named    an admin named you animateur of a community (community_id, slug)
#   community.animateur_removed  an admin took the role back (community_id, slug)
# The store's catalogue (payload product_id; the app words them, a moderator's words are in
# GET /me/store/products/{id} review_note):
#   product.approved       a moderator approved your product of a sensitive category (it is
#                          online, or scheduled for the day you chose)
#   product.refused        a moderator refused it (edit it and send it again)
#   product.removed        a moderator took your product down
# The Marché (payload product_id; ids and codes only):
#   product.back_in_stock  a product (or the size / colour) you waited for is back (payload
#                          product_id, options: the option that came back; told once)
#   store.new_product      a store you follow, and asked to hear of its new products, put a new
#                          product online (payload profile_id, product_id; told once per product)
#   product.comment        someone commented or asked under your product (payload product_id,
#                          comment_id, kind: comment | question)
#   product.reply          someone replied to your comment or question under a product (payload
#                          product_id, comment_id)
#   (content.removed / content.hidden / content.restored / content.report_decided also cover a
#   comment under a product: target_type "pcomment" or "product", target_id, product_id)
# The saved page's alerts (8c, SAV-3; ids and numbers only, the app words them, facts only):
#   saved.price_drop       a product you saved, and asked a price alert for, costs less than when
#                          you saved it (payload product_id, price_now, price_at_save: three-decimal
#                          text; once per drop of the price, never twice for the same one)
#   saved.search_new       a saved search has new results (payload search_id, new_results: the
#                          products published since your last look at it or the last alert; at most
#                          one per `saved_search_alert_hours`, only with the search's alert on)
# Marché orders, the store's moves (to the buyer; payload order_id, plus the codes named):
#   order.confirmed        the store took your order (payload auto: true when its rule
#                          `auto_confirm_in_stock` took it at once)
#   order.declined         the store declined it (payload reason: a code of `order_decline_reasons`)
#   order.shipped          handed to the courier, or on its way (payload carrier_code when known)
#   order.delivered        the store says it was delivered: answer "reçue ?"
#   order.returned         the store says the parcel came back (you may contest it)
#   order.not_picked_up    the store closed a pickup order nobody came for (you may contest it)
#   order.cancelled_by_store  the store cancelled a confirmed order before shipping it (payload
#                          reason: a code of `order_store_cancel_reasons`; stock is back on sale)
#   order.refused          the store says you refused the parcel at the door (you may contest it)
#   order.another_day      (to the store) the buyer will not be there: she gave another day (payload
#                          order_id, day: YYYY-MM-DD; her words are in the order's conversation; the
#                          expected day changes only by the store's own move; group `orders`)
#   order.expected_changed the store set the expected delivery day (to the buyer; payload order_id,
#                          expected_on: YYYY-MM-DD, previous_expected_on when there was one; it
#                          answers her "Je ne serai pas là"; group `orders`, its own sentence)
# Marché orders, the timers (to the buyer and to the store; payload order_id):
#   order.expired          not confirmed in time, cancelled (payload reason: not_confirmed_in_time)
#   order.auto_received    no answer after `order_auto_received_days`: counts as received
#   order.not_picked_up    (also auto: true) a pickup order closed after `pickup_hold_days`
#   order.outcome_shown    both "how it went" answers show (payload auto: true when the timer filled
#                          an unanswered side; sent to the buyer when the store's answer completed
#                          the pair)
# Conversations (a product question or an order; payload ids only, the app words them):
#   message.new            the other side wrote in a conversation (payload conversation_id); sent
#                          only when you had nothing unread there before (no flood: the next
#                          messages wait behind it); read with the conversation
# Tickets to the moderators (payload ticket_id; the app words them):
#   ticket.answered        the platform answered your ticket (payload ticket_id)
#   ticket.status          the status of your ticket moved: received / in_progress / handled
#                          (payload ticket_id, status; a first answer moves received to
#                          in_progress without this notice: ticket.answered tells it)
# A store's settings (8b-2, ACC-8):
#   store.daily_summary    (to the store's owner) the morning summary: what waits today (payload
#                          profile_id, date, orders_to_confirm, parcels_to_hand_over,
#                          questions_unanswered, low_stock: numbers only, order-book orders
#                          counted with the Marché's; sent at `store_daily_summary_hour`, only when
#                          one of the four is above 0, once per store and day; in the group
#                          `orders`, with its own sentence outside the app: the two order numbers)
#   store.weekly_summary   (to the store's owner) the Monday summary of the week that ended (payload
#                          profile_id, week_start: the Monday, YYYY-MM-DD, orders, orders_before,
#                          returned, returned_top_governorate: a code or null, best_product_id: or
#                          null, answer_hours_avg: or null, cash_waiting: three-decimal text;
#                          sent Mondays at `store_weekly_summary_hour`, once per store and week,
#                          only when orders, orders_before, returned or cash_waiting is above 0;
#                          in the group `orders`)
# A store's market tab (9b, DSH-6):
#   market.close_cheaper   (to the store's owner) a close product of another open store went under
#                          one of yours (payload product_id: yours, close_product_id, price: its
#                          price now, three-decimal text; once per pair and Tunis day; in the group
#                          `stock`)
# Account security (8b):
#   account.new_sign_in    a sign-in from a device never seen (payload device: platform, browser,
#                          system; no address); only when `preferences.security.alert_new_sign_in`
#                          is on. A "fixed" kind of the groups file: bell + WhatsApp, no group.
#   account.data_export_ready  her copy of "Mes données" is ready to download (payload export_id,
#                          expires_at: ISO time; `GET /me/data-export` gives the link). A "fixed"
#                          kind of the groups file: bell + e-mail, no group.
# A store's stock, cash and verification (services/store_notices; ids and numbers only):
#   product.low_stock      (to the store's owner) a cell of a published product went down into the
#                          few-left band (`product_low_stock`, the morning summary's rule), not to
#                          0 (payload product_id, options, left: how many are left); once per
#                          crossing; in the group `stock`, its own sentence outside the app (left)
#   store.cash_waiting     (to the store's owner) the cash of delivered parcels waits for its
#                          carrier longer than `cash_waiting_days` (payload profile_id, parcels,
#                          days, amount: three-decimal text); once per parcel, at most once per
#                          store and Tunis day; in the group `cash`, its own sentence outside the
#                          app (parcels, days)
#   store.verification_ending  (to the owner) the verification by a page elsewhere ends within
#                          `ownership_ending_notice_days` (payload profile_id, valid_until: ISO
#                          time, days_left); once per ownership period and end. A "fixed" kind.
#   store.verification_lapsed  (to the owner) that verification ended (payload profile_id,
#                          valid_until); once per ownership period and end. A "fixed" kind.
#
# Which kinds each notification group covers (what she can switch in Settings > Notifications, and
# the neutral sentence sent outside the app) is data: services/preferences/data/
# notification_groups.json. Every kind sent here is in a group, a "fixed" kind or "bell_only" there
# (the staff's own queue): a test reads the code and fails for a kind that is in none.


async def notify_user(
    s: AsyncSession,
    user_id: uuid.UUID | None,
    kind: str,
    payload: dict[str, Any],
    *,
    actor_id: uuid.UUID | None = None,
) -> None:
    """Tells a user in the caller's transaction (no commit). No-op without a user.

    The account's own choices decide where it goes (services/preferences, ACC-4): the bell row
    unless she switched the kind's group off in the app (a dispute is always shown), WhatsApp /
    e-mail / push to her phones as outbox jobs (held until the end of her quiet hours when they
    apply; the push carries the page the payload's ids name, services/push/links.py). A kind
    outside every group (and not a fixed one) is a bell row (`bell_only` in the groups file).

    `actor_id`: the member whose comment, reply or mention this tells about. A reader who hides
    that account (ACC-7) is not told: nothing is written, whatever the kind's group says. Only
    community and product-comment notices pass it; an order, a dispute or a ticket never does."""
    if user_id is None:
        return
    if actor_id is not None and await hid_account(s, user_id, actor_id):
        return
    plan = await plan_for(s, user_id, kind)
    if plan.app:
        s.add(Notification(user_id=user_id, kind=kind, payload=payload))
    enqueue_external(
        s,
        user_id,
        kind,
        plan,
        numbers=sentence_numbers(plan, kind, payload),
        url=notification_path(payload, kind) if "push" in plan.external else None,
    )


# ---------- reading (the bell) ----------


async def unread_count(s: AsyncSession, user_id: uuid.UUID) -> int:
    return (
        await s.scalar(
            select(func.count())
            .select_from(Notification)
            .where(Notification.user_id == user_id, Notification.read_at.is_(None))
        )
        or 0
    )


async def page_for(
    s: AsyncSession, user_id: uuid.UUID, cursor: str | None, limit: int
) -> tuple[list[Notification], str | None]:
    """A page of the user's notifications, newest first (keyset: services/paging.py)."""
    stmt = (
        select(Notification)
        .where(Notification.user_id == user_id)
        .order_by(Notification.created_at.desc(), Notification.id.desc())
        .limit(limit + 1)
    )
    after = decode_cursor(cursor)
    if after is not None:
        stmt = stmt.where(older_than(Notification.created_at, Notification.id, after))
    return cut(list(await s.scalars(stmt)), limit)


async def mark_all_read(s: AsyncSession, user_id: uuid.UUID) -> int:
    """Marks every unread notification of the user as read (no commit); how many."""
    result = await s.execute(
        update(Notification)
        .where(Notification.user_id == user_id, Notification.read_at.is_(None))
        .values(read_at=datetime.now(UTC))
    )
    return result.rowcount or 0
