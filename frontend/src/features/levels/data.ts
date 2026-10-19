import type { Tier } from "@/lib/api";
import { TIER_LOOK, type TierColorToken } from "@/lib/tiers";

export type { TierColorToken };

export type MainTierCode =
  "no_reports" | "under_review" | "single_report" | "multiple_reports" | "corroborated";

export type BranchTierCode = "disputed" | "resolved";

export type LevelTierCode = MainTierCode | BranchTierCode;

interface TierBase {
  aliases: readonly Tier[];
  color: TierColorToken;
  x: number;
  y: number;
}

export interface MainTier extends TierBase {
  kind: "main";
  code: MainTierCode;
}

export interface BranchTier extends TierBase {
  kind: "branch";
  code: BranchTierCode;
  branchFrom: MainTierCode;
  hintX: number;
}

export type LevelTier = MainTier | BranchTier;

export const CANVAS = { width: 1260, height: 204 } as const;

export const MAIN_Y = 34;
export const BRANCH_Y = 126;

const PLACEMENTS: readonly (Omit<MainTier, "color"> | Omit<BranchTier, "color">)[] = [
  { kind: "main", code: "no_reports", aliases: [], x: 100, y: MAIN_Y },
  { kind: "main", code: "under_review", aliases: ["under_final_review"], x: 365, y: MAIN_Y },
  { kind: "main", code: "single_report", aliases: [], x: 630, y: MAIN_Y },
  { kind: "main", code: "multiple_reports", aliases: [], x: 895, y: MAIN_Y },
  { kind: "main", code: "corroborated", aliases: [], x: 1160, y: MAIN_Y },
  {
    kind: "branch",
    code: "disputed",
    aliases: [],
    x: 505,
    y: BRANCH_Y,
    branchFrom: "single_report",
    hintX: 536,
  },
  {
    kind: "branch",
    code: "resolved",
    aliases: [],
    x: 1000,
    y: BRANCH_Y,
    branchFrom: "multiple_reports",
    hintX: 928,
  },
];

export const tiers: readonly LevelTier[] = PLACEMENTS.map((tier) => ({
  ...tier,
  color: TIER_LOOK[tier.code].color,
}));

export const mainTiers: readonly MainTier[] = tiers.filter(
  (tier): tier is MainTier => tier.kind === "main",
);

export const branchTiers: readonly BranchTier[] = tiers.filter(
  (tier): tier is BranchTier => tier.kind === "branch",
);

export function tierByCode(code: LevelTierCode): LevelTier {
  const found = tiers.find((tier) => tier.code === code);
  if (!found) throw new Error(`Unknown level tier: ${code}`);
  return found;
}

export function branchesOf(code: MainTierCode): readonly BranchTier[] {
  return branchTiers.filter((tier) => tier.branchFrom === code);
}

export function resolveLevelTier(code: string | null | undefined): LevelTier | null {
  if (!code) return null;
  return (
    tiers.find(
      (tier) => tier.code === code || (tier.aliases as readonly string[]).includes(code),
    ) ?? null
  );
}
