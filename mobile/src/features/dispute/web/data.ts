// SYNCED FROM frontend/src/features/dispute/data.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The dispute page's lists and small rules (drawing dispute-desktop). Lists are data: a new
 * state or status is one item (its words in messages/dispute.json under the same key).
 */
import type { IconName } from "@/components/ui";

import type { PublicState, StatusKey, ThreadView } from "./types";

/** The state badge of the band (drawing `STATE`; "unverified" comes from the hard rules). */
export const STATES: Record<
  PublicState,
  { icon: IconName; border: "ok" | "warn" | "dashed"; iconTone: string }
> = {
  verified: { icon: "verify", border: "ok", iconTone: "text-green" },
  final_review: { icon: "sparkles", border: "warn", iconTone: "text-warn-text" },
  unverified: { icon: "shieldPlain", border: "warn", iconTone: "text-warn-text" },
  private: { icon: "padlock", border: "dashed", iconTone: "text-muted" },
};

/** The status chip: its dot colour (a token). */
export const STATUS_TONE: Record<StatusKey, string> = {
  sent: "var(--step-review)",
  proof: "var(--step-amber)",
  awaiting: "var(--step-review)",
  unanswered: "var(--step-amber)",
  disputed: "var(--step-blue)",
  resolved: "var(--step-mint)",
  decided: "var(--step-blue)",
};

/** The five steps of a dispute (drawing `stepNames`). */
export const STEPS = ["filed", "verified", "answer", "reply", "outcome"] as const;
export type StepKey = (typeof STEPS)[number];

/** Which step the dispute is at (0-based; 5 = finished), as the drawing counts it. */
export function currentStep(view: Pick<ThreadView, "state" | "status" | "ending">): number {
  if (view.ending) return 5;
  if (view.state === "private") return 1;
  if (view.status === "awaiting" || view.status === "unanswered") return 2;
  return 3;
}

/** The band's left edge: red for a party's own dispute (their view), else the status colour. */
export function edgeColor(view: Pick<ThreadView, "viewer" | "status">, asPublic: boolean): string {
  const party = view.viewer === "reporter" || view.viewer === "store";
  return party && !asPublic ? "var(--red)" : STATUS_TONE[view.status];
}

/** Initials of a store or company name (two letters). */
export function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => [...word][0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

/** Evidence kinds with their own words (`dispute.kinds.*`); any other code reads "Preuve". */
export const EVIDENCE_KINDS: readonly string[] = [
  "chat_screenshot",
  "call_log",
  "payment_receipt",
  "listing_screenshot",
  "item_photo",
  "unboxing_video",
  "packing_video",
  "tracking_screenshot",
  "delivery_slip",
  "parcel_label",
  "promo_screenshot",
];

/** Automatic checks with their own words (`dispute.checks.*`); any other code reads "other". */
export const CHECK_CODES: readonly string[] = [
  "target_in_evidence",
  "required_evidence",
  "evidence_not_reused",
  "reporter_in_good_standing",
  "facts_only_wording",
  "dates_consistent",
  "amount_in_evidence",
  "no_edit_signs",
  "type_confident",
];

/**
 * Claim types (lookup codes) that are about a parcel on its way: a party of such a dispute against
 * a store is offered "Signaler la société de livraison" (a delivery company answers for its own
 * part in a claim of its own). A new type is one item.
 */
export const DELIVERY_PROBLEM_TYPES: readonly string[] = [
  "paid_not_received",
  "refused_on_delivery",
  "return_manipulation",
];

/** Platform codes → their own spelling (brand names, the same in every language). */
const PLATFORM_NAMES: Record<string, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  tayara: "Tayara",
  whatsapp: "WhatsApp",
};

/** A platform's name as written ("TikTok"); an unknown code gets a capital letter. */
export function platformName(code: string | null): string | null {
  if (!code) return null;
  return PLATFORM_NAMES[code.toLowerCase()] ?? code.charAt(0).toUpperCase() + code.slice(1);
}
