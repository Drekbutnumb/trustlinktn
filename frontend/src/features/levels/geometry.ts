import { CANVAS, MAIN_Y, mainTiers, tierByCode, type BranchTier, type LevelTier } from "./data";

const AXIS_OVERSHOOT = 36;
const ARROW_SIZE = 10;

export const ARROW = { width: ARROW_SIZE, height: ARROW_SIZE } as const;

export const axis = (() => {
  const first = mainTiers[0];
  const last = mainTiers[mainTiers.length - 1];
  const x1 = first?.x ?? 0;
  const xEnd = last?.x ?? 0;
  const x2 = xEnd + AXIS_OVERSHOOT;
  return {
    y: MAIN_Y,
    x1,
    x2,
    labelStart: x1,
    labelEnd: xEnd,
  };
})();

export function pct(x: number): string {
  return `${((x / CANVAS.width) * 100).toFixed(4)}%`;
}

export function branchPath(branch: BranchTier): string {
  const from = tierByCode(branch.branchFrom);
  const y1 = from.y;
  const y2 = branch.y;
  const c1y = y1 + 56;
  const c2y = y1 + 36;
  return `M${from.x},${y1} C${from.x},${c1y} ${branch.x},${c2y} ${branch.x},${y2}`;
}

export function labelTop(tier: LevelTier): number {
  return tier.y + (tier.kind === "branch" ? 26 : -30);
}

export function countTop(tier: LevelTier): number {
  return tier.y + 22;
}

export function resultTagTop(tier: LevelTier): number {
  return tier.y + (tier.kind === "branch" ? 44 : -50);
}

export function cardTop(tier: LevelTier): number {
  return tier.y + (tier.kind === "branch" ? 44 : -100);
}

export const CARD_WIDTH = 350;
const CARD_MARGIN = 170;

export function cardLeft(tier: LevelTier): string {
  return `clamp(${CARD_MARGIN}px, ${pct(tier.x)}, calc(100% - ${CARD_MARGIN}px))`;
}
