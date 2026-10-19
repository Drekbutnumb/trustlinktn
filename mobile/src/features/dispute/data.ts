import type { IconName } from "@/components/ui";
import type { ThemeColors } from "@/theme";

import type { PublicState, Side, StatusKey, SystemLine } from "./web/types";

type Tone = keyof ThemeColors;

export const STATUS_TOKEN: Record<StatusKey, Tone> = {
  sent: "stepReview",
  proof: "stepAmber",
  awaiting: "stepReview",
  unanswered: "stepAmber",
  disputed: "stepBlue",
  resolved: "stepMint",
  decided: "stepBlue",
};

export const STATE_LOOK: Record<
  PublicState,
  { icon: IconName; border: Tone; dashed: boolean; iconTone: Tone; textTone: Tone }
> = {
  verified: {
    icon: "verify",
    border: "okLine",
    dashed: false,
    iconTone: "green",
    textTone: "text",
  },
  final_review: {
    icon: "sparkles",
    border: "warnText",
    dashed: false,
    iconTone: "warnText",
    textTone: "text",
  },
  unverified: {
    icon: "shieldPlain",
    border: "warnText",
    dashed: false,
    iconTone: "warnText",
    textTone: "text",
  },
  private: {
    icon: "padlock",
    border: "lineHi",
    dashed: true,
    iconTone: "muted",
    textTone: "muted",
  },
};

export const SIDE_TOKEN: Record<Side, Tone> = { buyer: "buyer", seller: "seller" };

export const SYSTEM_LOOK: Record<SystemLine["tone"], { tone: Tone; icon: IconName }> = {
  ok: { tone: "green", icon: "check" },
  warn: { tone: "warnText", icon: "clock" },
  moderator: { tone: "stepBlue", icon: "scale" },
  neutral: { tone: "muted", icon: "info" },
};

export const SYSTEM_TAG: Partial<Record<string, PublicState>> = {
  publishedUnverified: "unverified",
  publishedFinal: "final_review",
};

export const END_TOKEN: Record<"resolved" | "decided", Tone> = {
  resolved: "green",
  decided: "blue",
};

export const NEXT_TOKEN: Record<"muted" | "red" | "warn" | "ending", Tone> = {
  muted: "muted",
  red: "redText",
  warn: "warnText",
  ending: "muted",
};

export const SETTLE_OPTIONS = [
  { key: "full", outcome: "refunded" },
  { key: "exchange", outcome: "replaced" },
  { key: "partial", outcome: "partially_compensated" },
] as const;

export const PROOF_TYPES = ["image/png", "image/jpeg", "image/webp", "application/pdf"] as const;

export const MIN_TEXT = 10;
export const APPEAL_MIN = 20;

export const LOOKUP_KEY = {
  claimTypes: "claim_types",
  outcomes: "claim_outcomes",
  evidenceKinds: "evidence_kinds",
} as const;
export type LookupList = keyof typeof LOOKUP_KEY;
