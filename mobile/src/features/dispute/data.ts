/**
 * The phone's lists for the dispute thread (the website's lists are synced in `web/data.ts`; these
 * map them to the theme's colour tokens, since the phone has no CSS variables). Lists are data:
 * a new state or status is one item.
 */
import type { IconName } from "@/components/ui";
import type { ThemeColors } from "@/theme";

import type { PublicState, Side, StatusKey, SystemLine } from "./web/types";

type Tone = keyof ThemeColors;

/** The status dot (website `STATUS_TONE`, `var(--step-*)` -> the same tokens). */
export const STATUS_TOKEN: Record<StatusKey, Tone> = {
  sent: "stepReview",
  proof: "stepAmber",
  awaiting: "stepReview",
  unanswered: "stepAmber",
  disputed: "stepBlue",
  resolved: "stepMint",
  decided: "stepBlue",
};

/** The band's state badge (website `STATES` + its CSS: ok / warn / dashed border, icon colour). */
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

/** Each side's colour on the thread (website `SIDE_TONE`). */
export const SIDE_TOKEN: Record<Side, Tone> = { buyer: "buyer", seller: "seller" };

/** A small system line's colour and icon (website `SYSTEM_TONE`). */
export const SYSTEM_LOOK: Record<SystemLine["tone"], { tone: Tone; icon: IconName }> = {
  ok: { tone: "green", icon: "check" },
  warn: { tone: "warnText", icon: "clock" },
  moderator: { tone: "stepBlue", icon: "scale" },
  neutral: { tone: "muted", icon: "info" },
};

/** The public state a "published" line shows as its tag (website `SYSTEM_TAG`). */
export const SYSTEM_TAG: Partial<Record<string, PublicState>> = {
  publishedUnverified: "unverified",
  publishedFinal: "final_review",
};

/** A finished dispute's colour: settled by both sides (green) or decided by a moderator (blue). */
export const END_TOKEN: Record<"resolved" | "decided", Tone> = {
  resolved: "green",
  decided: "blue",
};

/** The next step's tone (website `TONES`). */
export const NEXT_TOKEN: Record<"muted" | "red" | "warn" | "ending", Tone> = {
  muted: "muted",
  red: "redText",
  warn: "warnText",
  ending: "muted",
};

/** The settlement choices of the composer, with their outcome codes (lookup `claim_outcomes`). */
export const SETTLE_OPTIONS = [
  { key: "full", outcome: "refunded" },
  { key: "exchange", outcome: "replaced" },
  { key: "partial", outcome: "partially_compensated" },
] as const;

/** The files a proof can be (website composer `PROOF_TYPES`: the picker, a paste, a drop). */
export const PROOF_TYPES = ["image/png", "image/jpeg", "image/webp", "application/pdf"] as const;

/** A text needs this many characters before it can be previewed (website `MIN_TEXT`). */
export const MIN_TEXT = 10;
/** An appeal needs this many characters (website `APPEAL_MIN`). */
export const APPEAL_MIN = 20;

/** The lookup lists the dispute names (their place in `GET /reference` `names`). */
export const LOOKUP_KEY = {
  claimTypes: "claim_types",
  outcomes: "claim_outcomes",
  evidenceKinds: "evidence_kinds",
} as const;
export type LookupList = keyof typeof LOOKUP_KEY;
