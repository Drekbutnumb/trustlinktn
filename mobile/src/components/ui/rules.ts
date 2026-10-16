/**
 * The kit's pure rules (no React, no native module), tested in __tests__/rules.test.ts:
 * which icons mirror in Arabic, the 44 px tap target, the space under a screen's footer, where to
 * scroll so a focused field shows above the keyboard, and the tier chip's ink token.
 */
import type { IconName } from "./icons";

/* ---------------------------------------------------------------- RTL */

/**
 * Icons that point along the reading direction: mirrored in Arabic by `Icon` itself, so every
 * caller (ListRow's chevron, Button's `iconEnd`, a "Voir tout →") is right without asking. The
 * website does the same with `rtl:-scale-x-100` on these icons.
 */
export const FLIPS: ReadonlySet<IconName> = new Set<IconName>([
  "arrowRight",
  "arrowLeft",
  "chevronRight",
]);

/**
 * Whether an icon is mirrored in Arabic: `flipRtl` decides when given (`true` mirrors any icon,
 * `false` keeps a directional one as drawn), else the icons of `FLIPS`.
 */
export function mirrorsInRtl(name: IconName, flipRtl?: boolean): boolean {
  return flipRtl ?? FLIPS.has(name);
}

/* ---------------------------------------------------------------- tap target */

/** The smallest tap target of the app (mobile/CLAUDE.md, Apple and Material guidelines). */
export const TAP_TARGET = 44;

export interface HitInsets {
  top: number;
  bottom: number;
  left?: number;
  right?: number;
}

/**
 * The hit slop that grows a control drawn `height` px high (and `width` px wide, when given) to a
 * 44 px tap target without changing how it is drawn; `undefined` when it is already big enough.
 * Symmetric, so it is the same in Arabic.
 */
export function hitSlopFor(height: number, width?: number): HitInsets | undefined {
  const v = Math.max(0, Math.ceil((TAP_TARGET - height) / 2));
  const h = width === undefined ? 0 : Math.max(0, Math.ceil((TAP_TARGET - width) / 2));
  if (!v && !h) return undefined;
  return h ? { top: v, bottom: v, left: h, right: h } : { top: v, bottom: v };
}

/* ---------------------------------------------------------------- footer */

export interface FooterInsetInput {
  /** The screen's safe-area edges (`bottom` = the screen already keeps clear of the bottom). */
  edges: readonly string[];
  /** The phone's bottom safe area (home indicator, Android navigation bar). */
  bottomInset: number;
  /** The tab bar's height when the screen is a tab (0 or `undefined` = no tab bar under it). */
  tabBarHeight?: number;
  /** The keyboard is up: the footer rides on it, the bottom safe area is under the keyboard. */
  keyboard: boolean;
  /**
   * How far the tab bar's raised button reaches above the bar (the screen is a tab): the footer
   * keeps that much room under its buttons, so the button never covers them.
   */
  raise?: number;
}

/**
 * The space under a screen's footer so its buttons never sit under the home indicator, nor under
 * the tab bar's raised button.
 */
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

/* ---------------------------------------------------------------- keyboard */

/**
 * Where to scroll so a focused field (`y`, `height` in the scroll content) shows whole in the
 * visible part (`offset`, `height` of the scroll view once the keyboard is up), with `margin`
 * under it; `null` when it already shows. A field taller than the view shows its top.
 */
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

/* ---------------------------------------------------------------- tiers */

/** The token of a tier chip's text colour (`TierLook.ink` of the synced lib/tiers.ts). */
export function tierInkToken(ink: "black" | "white"): "tierInkBlack" | "tierInkWhite" {
  return ink === "white" ? "tierInkWhite" : "tierInkBlack";
}
