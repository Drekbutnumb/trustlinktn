// SYNCED FROM frontend/src/features/shell/notifications.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * How the bell words each notification (api map 5.2): payloads carry ids only, so the app writes
 * one neutral sentence per kind (messages `shell.notifications.<key>`) and links by the kind and
 * the ids present. Unknown kinds read "Mise à jour". Adding a kind = one entry of `KINDS`; every
 * kind the backend sends (backend/app/services/preferences/data/notification_groups.json) has
 * one (`__tests__/notifications.test.ts` compares the two).
 */
import type { IconName } from "@/components/ui";
import type { AppNotification } from "@/lib/api";
import {
  dashboardHref,
  disputeHref,
  orderHref,
  postHref,
  productHref,
  ROUTES,
  settingsHref,
} from "@/lib/routes";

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
  | "accountNewSignIn"
  | "dataExportReady"
  | "animateurNamed"
  | "animateurRemoved"
  | "proposalDecided"
  | "closeCheaper"
  | "orderAnotherDay"
  | "orderCancelledByStore"
  | "orderExpectedChanged"
  | "orderRefused"
  | "reviewPhotoHidden"
  | "storeDailySummary"
  | "storeNewProduct"
  | "storeWeeklySummary"
  | "productLowStock"
  | "storeCashWaiting"
  | "storeVerificationEnding"
  | "storeVerificationLapsed"
  | "unknown";

interface KindLook {
  key: NotificationKey;
  icon: IconName;
}

/** Every kind the backend sends (its code -> the sentence key and the icon). */
export const KINDS: Readonly<Record<string, KindLook>> = {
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
  "account.new_sign_in": { key: "accountNewSignIn", icon: "lock" },
  "account.data_export_ready": { key: "dataExportReady", icon: "box" },
  "community.animateur_named": { key: "animateurNamed", icon: "users" },
  "community.animateur_removed": { key: "animateurRemoved", icon: "users" },
  "community.proposal_decided": { key: "proposalDecided", icon: "users" },
  "market.close_cheaper": { key: "closeCheaper", icon: "tag" },
  "order.another_day": { key: "orderAnotherDay", icon: "calendar" },
  "order.cancelled_by_store": { key: "orderCancelledByStore", icon: "orders" },
  "order.expected_changed": { key: "orderExpectedChanged", icon: "calendar" },
  "order.refused": { key: "orderRefused", icon: "returns" },
  "review.photo_hidden": { key: "reviewPhotoHidden", icon: "eyeOff" },
  "store.daily_summary": { key: "storeDailySummary", icon: "list" },
  "store.new_product": { key: "storeNewProduct", icon: "storefront" },
  "store.weekly_summary": { key: "storeWeeklySummary", icon: "list" },
  "product.low_stock": { key: "productLowStock", icon: "box" },
  "store.cash_waiting": { key: "storeCashWaiting", icon: "van" },
  "store.verification_ending": { key: "storeVerificationEnding", icon: "shield" },
  "store.verification_lapsed": { key: "storeVerificationLapsed", icon: "shield" },
};

export interface NotificationView {
  id: string;
  key: NotificationKey;
  icon: IconName;
  /** Where a click goes, or `null` when the payload names nothing we can open. */
  href: string | null;
  read: boolean;
  createdAt: Date;
}

function text(payload: Record<string, unknown>, field: string): string | null {
  const value = payload[field];
  return typeof value === "string" && value !== "" ? value : null;
}

/** A line of the tables below: the payload field that holds the id ("" = none needed), the page. */
type Line = readonly [field: string, href: (id: string) => string];

/** The communities view of the home, on one community when its slug is given. */
function communityFeed(slug?: string): string {
  const base = `${ROUTES.home}?feed=community`;
  return slug ? `${base}&community=${encodeURIComponent(slug)}` : base;
}

const COMMUNITY_SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/;

/**
 * Kinds that open one page of their own whatever ids they carry (backend services/push/links.py
 * `KIND_LINKS`, the same table): a store's summaries open "Ma boutique", a review of the store its
 * reviews, the buyer's own review her order.
 */
const KIND_LINKS: Readonly<Record<string, readonly Line[]>> = {
  "store.daily_summary": [["", () => ROUTES.dashboard]],
  "store.weekly_summary": [["", () => ROUTES.dashboard]],
  "rating.new": [["", () => `${dashboardHref("reputation")}?sub=reviews`]],
  "rating.replied": [
    ["order_id", orderHref],
    ["", () => ROUTES.orders],
  ],
  "rating.decided": [
    ["order_id", orderHref],
    ["", () => ROUTES.orders],
  ],
  "review.photo_hidden": [
    ["order_id", orderHref],
    ["", () => ROUTES.orders],
  ],
  "account.data_export_ready": [["", () => settingsHref("privacy")]],
  "product.low_stock": [["", () => dashboardHref("stock")]],
  "store.cash_waiting": [["", () => dashboardHref("delivery")]],
  "store.verification_ending": [["", () => ROUTES.setup]],
  "store.verification_lapsed": [["", () => ROUTES.setup]],
  "community.proposal_decided": [
    ["slug", communityFeed],
    ["", () => communityFeed()],
  ],
  "community.animateur_named": [
    ["slug", communityFeed],
    ["", () => communityFeed()],
  ],
  "community.animateur_removed": [["", () => communityFeed()]],
};

/** Otherwise the first id of the payload that names a page wins (the same order as the backend). */
const LINKS: readonly Line[] = [
  // a conversation (message.new): the Messages page, that conversation open
  ["conversation_id", (id) => `${ROUTES.messages}?c=${encodeURIComponent(id)}`],
  // a saved search's new results: the saved page
  ["search_id", () => ROUTES.saved],
  ["claim_id", disputeHref],
  ["post_id", postHref],
  // a public dispute (followed, or shared in a community): its public case number
  ["case_number", disputeHref],
  // an order: one page for both sides (the buyer's and the store's view)
  ["order_id", orderHref],
  // a product (a followed store's new product carries the store too: the product wins)
  ["product_id", productHref],
  // the store's verification (store.verified / store.refused): the new-store page
  ["profile_id", () => ROUTES.setup],
  ["ticket_id", () => settingsHref("tickets")],
  // a restriction or an appeal: her restrictions in Paramètres
  ["sanction_id", () => settingsHref("restrictions")],
  ["appeal_id", () => settingsHref("restrictions")],
  // a registered photo seen on another store: the store's products
  ["original_image_id", () => dashboardHref("products")],
  ["export_id", () => settingsHref("privacy")],
  ["proposal_id", () => communityFeed()],
];

function first(lines: readonly Line[], payload: Record<string, unknown>): string | null {
  for (const [field, href] of lines) {
    if (field === "") return href("");
    const id = text(payload, field);
    if (id === null) continue;
    if (field === "slug" && !COMMUNITY_SLUG.test(id)) continue;
    return href(id);
  }
  return null;
}

/** The page a notification opens, from its kind and the ids its payload carries. */
export function notificationHref(
  payload: Record<string, unknown>,
  kind?: string | null,
): string | null {
  const own = kind ? KIND_LINKS[kind] : undefined;
  if (own) return first(own, payload);
  return first(LINKS, payload);
}

export function viewOf(n: AppNotification): NotificationView {
  const look = KINDS[n.kind] ?? { key: "unknown", icon: "bell" };
  const fast = n.kind === "claim.approved" && n.payload["fast_tracked"] === true;
  return {
    id: n.id,
    key: fast ? "claimApprovedFast" : look.key,
    icon: look.icon,
    href: notificationHref(n.payload, n.kind),
    read: n.read,
    createdAt: new Date(n.created_at),
  };
}

export type DayGroup = "today" | "yesterday" | "earlier";

/** "AUJOURD'HUI" / "HIER" / "PLUS TÔT", in the Tunisian day (the app's time zone). */
export function dayGroup(at: Date, now: Date): DayGroup {
  const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tunis" }).format(d); // YYYY-MM-DD
  const today = day(now);
  const yesterday = day(new Date(now.getTime() - 24 * 60 * 60 * 1000));
  const key = day(at);
  if (key === today) return "today";
  if (key === yesterday) return "yesterday";
  return "earlier";
}

/** The popover's groups, newest first, empty groups left out. */
export function groupByDay(
  items: NotificationView[],
  now: Date,
): { group: DayGroup; items: NotificationView[] }[] {
  const order: DayGroup[] = ["today", "yesterday", "earlier"];
  return order
    .map((group) => ({ group, items: items.filter((n) => dayGroup(n.createdAt, now) === group) }))
    .filter((g) => g.items.length > 0);
}

/** The Tunisian day of a date (YYYY-MM-DD): the full page groups by day. */
export function tunisDay(at: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tunis" }).format(at);
}

/**
 * The full page's groups: one per Tunisian day, newest first, in the order the list arrived
 * (newest first). `today` / `yesterday` keep their words; the older days show their date.
 */
export function groupByDate(
  items: NotificationView[],
  now: Date,
): { day: string; group: DayGroup; items: NotificationView[] }[] {
  const out: { day: string; group: DayGroup; items: NotificationView[] }[] = [];
  for (const item of items) {
    const day = tunisDay(item.createdAt);
    const last = out[out.length - 1];
    if (last && last.day === day) last.items.push(item);
    else out.push({ day, group: dayGroup(item.createdAt, now), items: [item] });
  }
  return out;
}
