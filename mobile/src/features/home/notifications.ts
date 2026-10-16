/**
 * How the bell words each notification: the website's rules (frontend/src/features/shell/
 * notifications.ts), copied by hand because the sync copies only a feature's own website files
 * (the bell is the website's shell). Payloads carry ids only, so the app writes one neutral
 * sentence per kind (messages `shell.notifications.<key>`) and links by the ids present. Unknown
 * kinds read "Mise à jour". Adding a kind = one entry.
 */
import type { IconName } from "@/components/ui";
import type { AppNotification } from "@/lib/api";
import { disputeHref, orderHref, postHref, productHref, ROUTES } from "@/lib/routes";

export type NotificationKey =
  | "claimApproved"
  | "claimApprovedFast"
  | "claimResponse"
  | "claimProposal"
  | "claimOutcome"
  | "claimReopened"
  | "claimDeadline"
  | "claimEvidence"
  | "claimPulledBack"
  | "claimTurnOverdue"
  | "disputeMoved"
  | "followedReply"
  | "mention"
  | "disputeShared"
  | "appealDecided"
  | "sanctionImposed"
  | "photoElsewhere"
  | "orderReceived"
  | "orderNotReceived"
  | "ratingNew"
  | "ratingReplied"
  | "ratingDecided"
  | "communityComment"
  | "communityReply"
  | "communityAccepted"
  | "contentHidden"
  | "contentRemoved"
  | "contentRestored"
  | "contentReportDecided"
  | "storeVerified"
  | "storeRefused"
  | "messageNew"
  | "ticketAnswered"
  | "ticketStatus"
  | "savedPriceDrop"
  | "savedSearchNew"
  | "orderPlaced"
  | "orderConfirmed"
  | "orderDeclined"
  | "orderShipped"
  | "orderDelivered"
  | "orderReturned"
  | "orderNotPickedUp"
  | "orderExpired"
  | "orderAutoReceived"
  | "orderOutcomeShown"
  | "orderCancelled"
  | "orderContested"
  | "productBackInStock"
  | "productApproved"
  | "productRefused"
  | "productRemoved"
  | "productComment"
  | "productReply"
  | "unknown";

interface KindLook {
  key: NotificationKey;
  icon: IconName;
}

export const NOTIFICATION_KINDS: Record<string, KindLook> = {
  "claim.approved": { key: "claimApproved", icon: "claims" },
  "claim.response": { key: "claimResponse", icon: "message" },
  "claim.proposal": { key: "claimProposal", icon: "check" },
  "claim.outcome": { key: "claimOutcome", icon: "check" },
  "claim.reopened": { key: "claimReopened", icon: "refresh" },
  "claim.deadline_soon": { key: "claimDeadline", icon: "clock" },
  "claim.evidence_requested": { key: "claimEvidence", icon: "image" },
  "claim.pulled_back": { key: "claimPulledBack", icon: "moderator" },
  "claim.turn_overdue": { key: "claimTurnOverdue", icon: "clock" },
  "dispute.moved": { key: "disputeMoved", icon: "claims" },
  "community.followed_reply": { key: "followedReply", icon: "message" },
  "community.mention": { key: "mention", icon: "message" },
  "community.dispute_shared": { key: "disputeShared", icon: "share" },
  "appeal.decided": { key: "appealDecided", icon: "moderator" },
  "sanction.imposed": { key: "sanctionImposed", icon: "alert" },
  photo_used_elsewhere: { key: "photoElsewhere", icon: "image" },
  "order.received": { key: "orderReceived", icon: "orders" },
  "order.not_received": { key: "orderNotReceived", icon: "orders" },
  "rating.new": { key: "ratingNew", icon: "message" },
  "rating.replied": { key: "ratingReplied", icon: "message" },
  "rating.decided": { key: "ratingDecided", icon: "moderator" },
  "community.comment": { key: "communityComment", icon: "users" },
  "community.reply": { key: "communityReply", icon: "users" },
  "community.answer_accepted": { key: "communityAccepted", icon: "check" },
  "content.hidden": { key: "contentHidden", icon: "eye" },
  "content.removed": { key: "contentRemoved", icon: "moderator" },
  "content.restored": { key: "contentRestored", icon: "check" },
  "content.report_decided": { key: "contentReportDecided", icon: "moderator" },
  "store.verified": { key: "storeVerified", icon: "verify" },
  "store.refused": { key: "storeRefused", icon: "moderator" },
  "message.new": { key: "messageNew", icon: "chat" },
  "ticket.answered": { key: "ticketAnswered", icon: "moderator" },
  "ticket.status": { key: "ticketStatus", icon: "moderator" },
  "saved.price_drop": { key: "savedPriceDrop", icon: "tag" },
  "saved.search_new": { key: "savedSearchNew", icon: "search" },
  "order.placed": { key: "orderPlaced", icon: "orders" },
  "order.confirmed": { key: "orderConfirmed", icon: "orders" },
  "order.declined": { key: "orderDeclined", icon: "orders" },
  "order.shipped": { key: "orderShipped", icon: "truck" },
  "order.delivered": { key: "orderDelivered", icon: "parcel" },
  "order.returned": { key: "orderReturned", icon: "returns" },
  "order.not_picked_up": { key: "orderNotPickedUp", icon: "returns" },
  "order.expired": { key: "orderExpired", icon: "clock" },
  "order.auto_received": { key: "orderAutoReceived", icon: "clock" },
  "order.outcome_shown": { key: "orderOutcomeShown", icon: "check" },
  "order.cancelled": { key: "orderCancelled", icon: "orders" },
  "order.contested": { key: "orderContested", icon: "message" },
  "product.back_in_stock": { key: "productBackInStock", icon: "bag" },
  "product.approved": { key: "productApproved", icon: "check" },
  "product.refused": { key: "productRefused", icon: "moderator" },
  "product.removed": { key: "productRemoved", icon: "moderator" },
  "product.comment": { key: "productComment", icon: "chat" },
  "product.reply": { key: "productReply", icon: "chat" },
};

export interface NotificationView {
  id: string;
  key: NotificationKey;
  icon: IconName;
  /** Where a tap goes, or `null` when the payload names nothing we can open. */
  href: string | null;
  read: boolean;
  createdAt: Date;
}

function text(payload: Record<string, unknown>, field: string): string | null {
  const value = payload[field];
  return typeof value === "string" && value !== "" ? value : null;
}

/** The page a notification opens, from the ids its payload carries (the website's order). */
export function notificationHref(payload: Record<string, unknown>): string | null {
  if (text(payload, "profile_id")) return ROUTES.setup;
  const conversation = text(payload, "conversation_id");
  if (conversation) return `${ROUTES.messages}?c=${encodeURIComponent(conversation)}`;
  if (text(payload, "search_id")) return ROUTES.saved;
  const claim = text(payload, "claim_id");
  if (claim) return disputeHref(claim);
  const post = text(payload, "post_id");
  if (post) return postHref(post);
  const publicCase = text(payload, "case_number");
  if (publicCase) return disputeHref(publicCase);
  const order = text(payload, "order_id");
  if (order) return orderHref(order);
  const product = text(payload, "product_id");
  if (product) return productHref(product);
  return null;
}

export function viewOf(n: AppNotification): NotificationView {
  const look = NOTIFICATION_KINDS[n.kind] ?? { key: "unknown", icon: "bell" };
  const fast = n.kind === "claim.approved" && n.payload["fast_tracked"] === true;
  return {
    id: n.id,
    key: fast ? "claimApprovedFast" : look.key,
    icon: look.icon,
    href: notificationHref(n.payload),
    read: n.read,
    createdAt: new Date(n.created_at),
  };
}

export type DayGroup = "today" | "yesterday" | "earlier";

const tunisDay = (d: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tunis" }).format(d); // YYYY-MM-DD

/** "AUJOURD'HUI" / "HIER" / "PLUS TÔT", in the Tunisian day (the app's time zone). */
export function dayGroup(at: Date, now: Date): DayGroup {
  const key = tunisDay(at);
  if (key === tunisDay(now)) return "today";
  if (key === tunisDay(new Date(now.getTime() - 24 * 60 * 60 * 1000))) return "yesterday";
  return "earlier";
}

/** One row of the phone's list: a day header, or a notification. */
export type NotificationRow =
  | { type: "group"; key: string; group: DayGroup }
  | { type: "item"; key: string; item: NotificationView };

/**
 * The list's rows, newest first: each day group's header before its first notification (the
 * website's popover groups, kept in the order the API sends them).
 */
export function notificationRows(items: readonly NotificationView[], now: Date): NotificationRow[] {
  const rows: NotificationRow[] = [];
  let last: DayGroup | null = null;
  for (const item of items) {
    const group = dayGroup(item.createdAt, now);
    if (group !== last) {
      rows.push({ type: "group", key: `g-${group}-${item.id}`, group });
      last = group;
    }
    rows.push({ type: "item", key: item.id, item });
  }
  return rows;
}

/** Mark ids as read in a list (after "Tout marquer comme lu" or one tap). */
export function markRead(
  items: readonly NotificationView[],
  ids: "all" | readonly string[],
): NotificationView[] {
  return items.map((n) => (ids === "all" || ids.includes(n.id) ? { ...n, read: true } : n));
}
