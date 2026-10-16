// SYNCED FROM frontend/src/lib/tiers.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * How an evidence-state tier looks, once for the whole app.
 *
 * The codes are the backend's (`TIERS` / `Tier` in `@/lib/api`, api map 2.7). This table
 * holds what every screen showing a tier shares: its colour token and the filled chip
 * (fill + a text colour that reads on it). The short name of a tier is the message
 * `tiers.<code>.label` (messages/{fr,ar,en}.json, the level map's wording:
 * "Corroborés"), read with `useTranslations("tiers")`.
 *
 * Features add their own part on top, keyed by the same code: the level map its dot
 * positions (`features/levels/data.ts`), the scan console its chip icon, strip tint and
 * sentence (`features/console/data.ts`). `Record<Tier, …>` makes a new backend tier a
 * compile error here until it has a row.
 *
 * Contrast: `ink` on `color` is >= 4.5:1 in both themes (the `--tier-*` tokens are
 * theme-independent); `src/styles/__tests__/contrast.test.ts` checks every row.
 */
import type { Tier } from "@/lib/api";

/** Colour tokens of src/styles/tokens.css (`--tier-*`). */
export type TierColorToken =
  | "--tier-none"
  | "--tier-review"
  | "--tier-one"
  | "--tier-several"
  | "--tier-corroborated"
  | "--tier-contested"
  | "--tier-resolved";

export interface TierLook {
  /** The tier's colour: dot and halo of the level map, fill of the chip. */
  color: TierColorToken;
  /** Text colour on that fill: black on the light hues, white on the flag red. */
  ink: "black" | "white";
  /**
   * The filled chip: the `bg-tier-*` utility of `color` + the `text-*` utility of `ink`
   * (spelled out so Tailwind sees the class names; `lib/__tests__/tiers.test.ts` checks
   * they match `color` and `ink`).
   */
  chipClassName: string;
}

export const TIER_LOOK: Record<Tier, TierLook> = {
  no_reports: { color: "--tier-none", ink: "black", chipClassName: "bg-tier-none text-black" },
  under_review: {
    color: "--tier-review",
    ink: "black",
    chipClassName: "bg-tier-review text-black",
  },
  // Same dot as "En examen" on the level map: published, a moderator still confirms.
  under_final_review: {
    color: "--tier-review",
    ink: "black",
    chipClassName: "bg-tier-review text-black",
  },
  disputed: {
    color: "--tier-contested",
    ink: "black",
    chipClassName: "bg-tier-contested text-black",
  },
  single_report: { color: "--tier-one", ink: "black", chipClassName: "bg-tier-one text-black" },
  multiple_reports: {
    color: "--tier-several",
    ink: "black",
    chipClassName: "bg-tier-several text-black",
  },
  corroborated: {
    color: "--tier-corroborated",
    ink: "white",
    chipClassName: "bg-tier-corroborated text-white",
  },
  resolved: {
    color: "--tier-resolved",
    ink: "black",
    chipClassName: "bg-tier-resolved text-black",
  },
};

/** The look of a tier. Total for every `Tier`: there is no fallback row. */
export function tierLook(code: Tier): TierLook {
  return TIER_LOOK[code];
}
