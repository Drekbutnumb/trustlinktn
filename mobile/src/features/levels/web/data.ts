// SYNCED FROM frontend/src/features/levels/data.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The level map (docs/design/landing-desktop.dc.html, the outlined box after
 * "Comment on vérifie"): five dots on a thin line, two branches.
 *
 * Every tier here is a backend evidence-state tier (`SideOut.tier`, api map
 * 2.7): `code` is the tier the dot stands for and the message key, `aliases`
 * are the other backend codes shown at the same dot (`under_final_review` is
 * "En examen" too: published after the automatic checks, a moderator still
 * reviews it).
 *
 * What a tier shares with the rest of the app lives in `@/lib/tiers`: its
 * colour (`TIER_LOOK[code].color`, copied onto each item below) and its short
 * name (`tiers.<code>.label`). The map adds the positions and its own strings,
 * `levels.tiers.<code>.text` plus `count` for a dot on the line or `hint` for a
 * branch (nothing else: `__tests__/data.test.ts` checks the exact shape).
 *
 * Positions are the drawing's, on its 1260 × 204 canvas; components convert
 * them to percentages so the map scales with the box. Adding a tier = adding
 * one item here + its strings in messages/{fr,ar,en}.json (+ its row in
 * `@/lib/tiers`, and a `--tier-*` token if the drawing gives a colour).
 */
import type { Tier } from "@/lib/api";
import { TIER_LOOK, type TierColorToken } from "@/lib/tiers";

export type { TierColorToken };

/** Tiers that sit on the main line, in evidence order (left → right). */
export type MainTierCode =
  "no_reports" | "under_review" | "single_report" | "multiple_reports" | "corroborated";

/** Tiers reached from the line through a dotted branch. */
export type BranchTierCode = "disputed" | "resolved";

export type LevelTierCode = MainTierCode | BranchTierCode;

interface TierBase {
  /** Backend codes (besides `code`) displayed at this dot. */
  aliases: readonly Tier[];
  /** The tier's colour token, from the shared table (`TIER_LOOK` in `@/lib/tiers`). */
  color: TierColorToken;
  /** Centre of the dot on the drawing's 1260-wide canvas. */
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
  /** The main-line dot the dotted branch leaves from. */
  branchFrom: MainTierCode;
  /** Left edge of the branch hint ("réponse avec preuves") on the canvas. */
  hintX: number;
}

export type LevelTier = MainTier | BranchTier;

/** The drawing's canvas: the map area is 1260 px wide and 204 px tall. */
export const CANVAS = { width: 1260, height: 204 } as const;

/** Vertical position of the main line and of the branch dots (drawing). */
export const MAIN_Y = 34;
export const BRANCH_Y = 126;

/** Where each dot sits (the map's own part of a tier; the colour is added below). */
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

/** Branches leaving a main-line dot (in data order). */
export function branchesOf(code: MainTierCode): readonly BranchTier[] {
  return branchTiers.filter((tier) => tier.branchFrom === code);
}

/**
 * The dot a backend tier is shown at, or `null` when nothing should be
 * highlighted (no scan yet, or a code this build does not know).
 */
export function resolveLevelTier(code: string | null | undefined): LevelTier | null {
  if (!code) return null;
  return (
    tiers.find(
      (tier) => tier.code === code || (tier.aliases as readonly string[]).includes(code),
    ) ?? null
  );
}
