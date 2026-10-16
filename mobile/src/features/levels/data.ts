/**
 * The level map on the phone (website `features/levels`). The tiers, their order, the branches and
 * the aliases are the website's own list (`./web/data`, shared by `pnpm sync`): adding a tier there
 * adds it here. This file only adds what the phone needs on top: the theme key of a tier's colour,
 * the rows of the vertical list (the website's `LevelList`, its phone layout) and that list's sizes.
 */
import type { ThemeColors } from "@/theme";

import {
  branchesOf,
  mainTiers,
  resolveLevelTier,
  type LevelTier,
  type LevelTierCode,
  type TierColorToken,
} from "./web/data";

export type { LevelTier, LevelTierCode };

/** `--tier-one` -> `tierOne`: the synced theme key of a `--tier-*` token. */
export function colorKey(token: TierColorToken): keyof ThemeColors {
  return token
    .replace(/^--/, "")
    .replace(/-(\w)/g, (_, c: string) => c.toUpperCase()) as keyof ThemeColors;
}

/**
 * The rows of the vertical list, top to bottom: each tier of the main line, followed by the
 * branches that leave it (as the website's `LevelList` lays them out).
 */
export function levelRows(): readonly LevelTier[] {
  return mainTiers.flatMap((tier): LevelTier[] => [tier, ...branchesOf(tier.code)]);
}

/**
 * The tier marked as the scan's result, read from a link's `?tier=` (the backend code, e.g.
 * `corroborated`, or an alias such as `under_final_review`). Empty or unknown: nothing marked.
 */
export function resultCodeOf(
  param: string | readonly string[] | null | undefined,
): LevelTierCode | null {
  const value = typeof param === "string" ? param : (param?.[0] ?? null);
  return resolveLevelTier(value)?.code ?? null;
}

/**
 * Sizes of the vertical list, from the website's `LevelList`: a 28 px column for the dots, the
 * axis 13 px from the start edge, a dot's centre 22 px below its row's top (8 px padding + half the
 * column), branch rows indented by one column with a dotted curve across it.
 */
export const LIST = {
  dotColumn: 28,
  axisStart: 28 / 2 - 1,
  dotCenterY: 8 + 28 / 2,
  connectorWidth: 28 + 1,
  /** Room under the last row for the arrow head. */
  tail: 46,
  /** Halo and dot (the dot's 3 px ring in the page colour is drawn as its border). */
  halo: 24,
  dot: 12,
  ring: 3,
} as const;
