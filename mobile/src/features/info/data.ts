/**
 * The fact pages' looks on the phone, as data (the website's lists and numbers are in `web/`): the
 * tokens of the three public states and of the "who sees it" chips, and the pages themselves.
 */
import type { ThemeColors } from "@/theme";

import type { PUBLIC_STATES, Viewer } from "./web/data";

type StateKey = (typeof PUBLIC_STATES)[number]["key"];

/** A public state's card (the website's `border` / `text` classes, as theme tokens). */
export const STATE_LOOK: Record<
  StateKey,
  { border: keyof ThemeColors; text: keyof ThemeColors; dashed: boolean }
> = {
  unverified: { border: "lineHi", text: "muted", dashed: true },
  final_review: { border: "warnText", text: "warnText", dashed: false },
  verified: { border: "okLine", text: "green", dashed: false },
};

/** A viewer chip: "Personne" is the one dashed chip, "Tout le monde" the one filled. */
export function viewerLook(v: Viewer): {
  border: keyof ThemeColors;
  text: keyof ThemeColors;
  fill: keyof ThemeColors | null;
  dashed: boolean;
} {
  if (v === "nobody") return { border: "lineHi", text: "muted", fill: null, dashed: true };
  if (v === "everyone") return { border: "lineHi", text: "text", fill: "panel2", dashed: false };
  return { border: "line", text: "text", fill: null, dashed: false };
}

/** The three fact pages (the website's footer line), in its order. */
export const INFO_PAGES = ["rules", "privacy", "help"] as const;
export type InfoPageId = (typeof INFO_PAGES)[number];
