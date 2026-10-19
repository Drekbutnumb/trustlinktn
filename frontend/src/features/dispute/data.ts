import type { IconName } from "@/components/ui";

import type { PublicState, StatusKey, ThreadView } from "./types";

export const STATES: Record<
  PublicState,
  { icon: IconName; border: "ok" | "warn" | "dashed"; iconTone: string }
> = {
  verified: { icon: "verify", border: "ok", iconTone: "text-green" },
  final_review: { icon: "sparkles", border: "warn", iconTone: "text-warn-text" },
  unverified: { icon: "shieldPlain", border: "warn", iconTone: "text-warn-text" },
  private: { icon: "padlock", border: "dashed", iconTone: "text-muted" },
};

export const STATUS_TONE: Record<StatusKey, string> = {
  sent: "var(--step-review)",
  proof: "var(--step-amber)",
  awaiting: "var(--step-review)",
  unanswered: "var(--step-amber)",
  disputed: "var(--step-blue)",
  resolved: "var(--step-mint)",
  decided: "var(--step-blue)",
};

export const STEPS = ["filed", "verified", "answer", "reply", "outcome"] as const;
export type StepKey = (typeof STEPS)[number];

export function currentStep(view: Pick<ThreadView, "state" | "status" | "ending">): number {
  if (view.ending) return 5;
  if (view.state === "private") return 1;
  if (view.status === "awaiting" || view.status === "unanswered") return 2;
  return 3;
}

export function edgeColor(view: Pick<ThreadView, "viewer" | "status">, asPublic: boolean): string {
  const party = view.viewer === "reporter" || view.viewer === "store";
  return party && !asPublic ? "var(--red)" : STATUS_TONE[view.status];
}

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

export const DELIVERY_PROBLEM_TYPES: readonly string[] = [
  "paid_not_received",
  "refused_on_delivery",
  "return_manipulation",
];

const PLATFORM_NAMES: Record<string, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  tayara: "Tayara",
  whatsapp: "WhatsApp",
};

export function platformName(code: string | null): string | null {
  if (!code) return null;
  return PLATFORM_NAMES[code.toLowerCase()] ?? code.charAt(0).toUpperCase() + code.slice(1);
}
