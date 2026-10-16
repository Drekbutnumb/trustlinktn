/**
 * "Comment on vérifie" on the phone: the website's landing section `#verif` (features/journey + the
 * level map of features/levels) as a screen of its own, `/how-we-verify`, so the app explains the
 * evidence states without sending the reader to the website.
 *
 * The five steps are the website's `JOURNEY_STEPS` (frontend/src/features/journey/data.ts). That
 * file also imports the website's demo components, so it cannot be shared as is: its ids and accent
 * are mirrored here, and `__tests__/journey.test.ts` fails when the two lists drift apart. The
 * words are the website's (`journey.*`), the demo values its `facts.ts` (shared: `./web/facts`).
 */
import type { IconName } from "@/components/ui";
import { ANCHORS, ROUTES } from "@/lib/routes";
import type { ThemeColors } from "@/theme";

/** Ids of the steps: each one has its words under `journey.steps.<id>.{title,text}`. */
export type JourneyStepId = "evidence" | "ai" | "review" | "reply" | "public";

export interface JourneyStep {
  id: JourneyStepId;
  /** The red-lined card (the drawing marks the AI step). */
  accent?: boolean;
}

/** The five steps of "De la preuve au résultat public", in order (the website's list). */
export const JOURNEY_STEPS: readonly JourneyStep[] = [
  { id: "evidence" },
  { id: "ai", accent: true },
  { id: "review" },
  { id: "reply" },
  { id: "public" },
];

/** The screen's path: the app's own page for the website's "Comment on vérifie" section. */
export const HOW_WE_VERIFY = "/how-we-verify";

/**
 * A link to the screen; with a tier (the last scan's, e.g. `corroborated`), the level map marks
 * that tier as the website's landing does after a scan.
 */
export function howWeVerifyHref(tier?: string | null): string {
  const code = tier?.trim();
  return code ? `${HOW_WE_VERIFY}?tier=${encodeURIComponent(code)}` : HOW_WE_VERIFY;
}

/** The same section on the website (the footer's "Voir sur le site"). */
export const WEBSITE_SECTION = `${ROUTES.landing}#${ANCHORS.verify}`;

/** The public states of a dispute (hard rules: they describe the evidence, never the store). */
export type PublicState = "unverified" | "final_review" | "verified";

type Tone = keyof ThemeColors;

export interface PublicStateRow {
  state: PublicState;
  /** The badge's look: the website home's `STATE_LOOK` (icon, border, dashed, text colour). */
  icon: IconName;
  border: Tone;
  dashed: boolean;
  tone: Tone;
  /** Whether a dispute in this state counts in the store's level (only a moderator's check). */
  counts: boolean;
}

/**
 * The three states in the order a dispute goes through them: Non vérifié (the automatic checks
 * passed) -> Revue finale (the AI fast track) -> Vérifié par un modérateur. Their names are the
 * website's (`home.side.guide.states.<state>`), what they mean the app's (`app.journey.states.*`).
 */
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
