/**
 * How the bell words each notification (api map 5.2): payloads carry ids only, so the app writes
 * one neutral sentence per kind (messages `shell.notifications.kinds.<key>`) and links by the ids
 * present. Unknown kinds read "Mise à jour". Adding a kind = one entry.
 */
import type { IconName } from "@/components/ui";
import type { AppNotification } from "@/lib/api";
import { disputeHref, orderHref, postHref, ROUTES } from "@/lib/routes";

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
  | "unknown";

interface KindLook {
  key: NotificationKey;
  icon: IconName;
}

const KINDS: Record<string, KindLook> = {
  "claim.approved": { key: "claimApproved", icon: "claims" },
  "claim.response": { key: "claimResponse", icon: "message" },
  "claim.proposal": { key: "claimProposal", icon: "check" },
  "claim.outcome": { key: "claimOutcome", icon: "check" },
  "claim.reopened": { key: "claimReopened", icon: "refresh" },
  "claim.deadline_soon": { key: "claimDeadline", icon: "clock" },
  "claim.evidence_requested": { key: "claimEvidence", icon: "image" },
  "claim.pulled_back": { key: "claimPulledBack", icon: "moderator" },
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

/** The page a notification opens, from the ids its payload carries. */
export function notificationHref(payload: Record<string, unknown>): string | null {
  // the store's verification (store.verified / store.refused): the new-store page
  if (text(payload, "profile_id")) return ROUTES.setup;
  const claim = text(payload, "claim_id");
  if (claim) return disputeHref(claim);
  const order = text(payload, "order_id");
  if (order) return orderHref(order);
  const post = text(payload, "post_id");
  if (post) return postHref(post);
  // Sanctions, appeals, ratings, photos: their pages come with Paramètres and Ma boutique
  // (build map sections 8-9); until then the row reads as a plain line.
  return null;
}

export function viewOf(n: AppNotification): NotificationView {
  const look = KINDS[n.kind] ?? { key: "unknown", icon: "bell" };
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
