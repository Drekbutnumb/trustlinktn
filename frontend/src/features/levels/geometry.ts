/**
 * Geometry of the horizontal map, derived from the data so that adding a tier
 * moves the line, the arrow and the end labels with it. All numbers are in
 * the drawing's canvas units (1260 wide); `pct()` turns an x into a
 * percentage of the box so the map scales with the page.
 */
import { CANVAS, MAIN_Y, mainTiers, tierByCode, type BranchTier, type LevelTier } from "./data";

/** Drawing: the line runs 36 px past the last dot, the arrow tip 10 px further. */
const AXIS_OVERSHOOT = 36;
const ARROW_SIZE = 10;

/** Half-widths of the arrow head (drawing: 1196,29 1206,34 1196,39). */
export const ARROW = { width: ARROW_SIZE, height: ARROW_SIZE } as const;

export const axis = (() => {
  const first = mainTiers[0];
  const last = mainTiers[mainTiers.length - 1];
  const x1 = first?.x ?? 0;
  const xEnd = last?.x ?? 0;
  const x2 = xEnd + AXIS_OVERSHOOT;
  return {
    y: MAIN_Y,
    /** Start of the line = first dot. */
    x1,
    /** End of the line (the arrow head starts here). */
    x2,
    /** Where the two end labels sit: under the first dot, right-aligned under the last. */
    labelStart: x1,
    labelEnd: xEnd,
  };
})();

/** x → percentage of the map width (`left` of an absolutely positioned child). */
export function pct(x: number): string {
  return `${((x / CANVAS.width) * 100).toFixed(4)}%`;
}

/** Drawing: `M630,34 C630,90 505,70 505,126` — a vertical drop that bends to the branch dot. */
export function branchPath(branch: BranchTier): string {
  const from = tierByCode(branch.branchFrom);
  const y1 = from.y;
  const y2 = branch.y;
  const c1y = y1 + 56;
  const c2y = y1 + 36;
  return `M${from.x},${y1} C${from.x},${c1y} ${branch.x},${c2y} ${branch.x},${y2}`;
}

/** Label offset from the dot: above a main dot, below a branch dot. */
export function labelTop(tier: LevelTier): number {
  return tier.y + (tier.kind === "branch" ? 26 : -30);
}

/** Mono count under a main dot. */
export function countTop(tier: LevelTier): number {
  return tier.y + 22;
}

/** "résultat du scan" tag: above a main dot's label, under a branch dot's label. */
export function resultTagTop(tier: LevelTier): number {
  return tier.y + (tier.kind === "branch" ? 44 : -50);
}

/** The explanation card: over the axis for a main dot, under a branch dot. */
export function cardTop(tier: LevelTier): number {
  return tier.y + (tier.kind === "branch" ? 44 : -100);
}

/**
 * Horizontal position of the explanation card. The drawing clamps its centre to
 * 170..1090 so it stays inside the box; here the clamp is done in CSS so it
 * also holds when the box is narrower than the canvas.
 *
 * Width = the card's outer (border-box) width: the drawing's 320 px of text
 * plus its 14 px side padding and 1 px border (the drawing is content-box).
 */
export const CARD_WIDTH = 350;
const CARD_MARGIN = 170;

export function cardLeft(tier: LevelTier): string {
  return `clamp(${CARD_MARGIN}px, ${pct(tier.x)}, calc(100% - ${CARD_MARGIN}px))`;
}
