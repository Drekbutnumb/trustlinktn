import type { IconName } from "@/components/ui";
import { ANCHORS, ROUTES } from "@/lib/routes";
import type { ThemeColors } from "@/theme";

export type JourneyStepId = "evidence" | "ai" | "review" | "reply" | "public";

export interface JourneyStep {
  id: JourneyStepId;
  accent?: boolean;
}

export const JOURNEY_STEPS: readonly JourneyStep[] = [
  { id: "evidence" },
  { id: "ai", accent: true },
  { id: "review" },
  { id: "reply" },
  { id: "public" },
];

export const HOW_WE_VERIFY = "/how-we-verify";

export function howWeVerifyHref(tier?: string | null): string {
  const code = tier?.trim();
  return code ? `${HOW_WE_VERIFY}?tier=${encodeURIComponent(code)}` : HOW_WE_VERIFY;
}

export const WEBSITE_SECTION = `${ROUTES.landing}#${ANCHORS.verify}`;

export type PublicState = "unverified" | "final_review" | "verified";

type Tone = keyof ThemeColors;

export interface PublicStateRow {
  state: PublicState;
  icon: IconName;
  border: Tone;
  dashed: boolean;
  tone: Tone;
  counts: boolean;
}

export const PUBLIC_STATES: readonly PublicStateRow[] = [
  {
    state: "unverified",
    icon: "clock",
    border: "lineHi",
    dashed: true,
    tone: "muted",
    counts: false,
  },
  {
    state: "final_review",
    icon: "sparkles",
    border: "warnText",
    dashed: false,
    tone: "warnText",
    counts: false,
  },
  {
    state: "verified",
    icon: "verify",
    border: "okLine",
    dashed: false,
    tone: "green",
    counts: true,
  },
];
