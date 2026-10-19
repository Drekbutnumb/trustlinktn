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

export function colorKey(token: TierColorToken): keyof ThemeColors {
  return token
    .replace(/^--/, "")
    .replace(/-(\w)/g, (_, c: string) => c.toUpperCase()) as keyof ThemeColors;
}

export function levelRows(): readonly LevelTier[] {
  return mainTiers.flatMap((tier): LevelTier[] => [tier, ...branchesOf(tier.code)]);
}

export function resultCodeOf(
  param: string | readonly string[] | null | undefined,
): LevelTierCode | null {
  const value = typeof param === "string" ? param : (param?.[0] ?? null);
  return resolveLevelTier(value)?.code ?? null;
}

export const LIST = {
  dotColumn: 28,
  axisStart: 28 / 2 - 1,
  dotCenterY: 8 + 28 / 2,
  connectorWidth: 28 + 1,
  tail: 46,
  halo: 24,
  dot: 12,
  ring: 3,
} as const;
