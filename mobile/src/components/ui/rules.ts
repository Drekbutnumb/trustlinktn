import type { IconName } from "./icons";

export const FLIPS: ReadonlySet<IconName> = new Set<IconName>([
  "arrowRight",
  "arrowLeft",
  "chevronRight",
]);

export function mirrorsInRtl(name: IconName, flipRtl?: boolean): boolean {
  return flipRtl ?? FLIPS.has(name);
}

export const TAP_TARGET = 44;

export interface HitInsets {
  top: number;
  bottom: number;
  left?: number;
  right?: number;
}

export function hitSlopFor(height: number, width?: number): HitInsets | undefined {
  const v = Math.max(0, Math.ceil((TAP_TARGET - height) / 2));
  const h = width === undefined ? 0 : Math.max(0, Math.ceil((TAP_TARGET - width) / 2));
  if (!v && !h) return undefined;
  return h ? { top: v, bottom: v, left: h, right: h } : { top: v, bottom: v };
}

export interface FooterInsetInput {
  edges: readonly string[];
  bottomInset: number;
  tabBarHeight?: number;
  keyboard: boolean;
  raise?: number;
}

export function footerInset({
  edges,
  bottomInset,
  tabBarHeight,
  keyboard,
  raise = 0,
}: FooterInsetInput) {
  if (keyboard) return 0;
  if ((tabBarHeight ?? 0) > 0) return Math.max(0, raise);
  if (edges.includes("bottom")) return 0;
  return Math.max(0, bottomInset);
}

export function fieldScrollTarget(
  field: { y: number; height: number },
  view: { offset: number; height: number },
  margin = 16,
): number | null {
  if (view.height <= 0) return null;
  const bottom = field.y + field.height + margin;
  if (bottom <= view.offset + view.height) return null;
  return Math.max(0, Math.min(field.y - margin, bottom - view.height));
}

export function tierInkToken(ink: "black" | "white"): "tierInkBlack" | "tierInkWhite" {
  return ink === "white" ? "tierInkWhite" : "tierInkBlack";
}
