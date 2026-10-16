// SYNCED FROM frontend/src/features/guide/placement.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * Where the guide's popover goes and what the cut-out shows (pure maths, unit-tested): beside the
 * lit part on the side with room, in the contract's order (bottom, top, end, start; `end` is
 * the left in Arabic), never over it and never off screen. Under 640px it docks at the bottom of
 * the screen (at the top when the part sits low and cannot move up). A part too tall for any
 * side keeps its top: the cut-out stops above the popover.
 *
 * Every rectangle is in viewport pixels (`getBoundingClientRect()`).
 */

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Size {
  w: number;
  h: number;
}

export type Side = "bottom" | "top" | "end" | "start" | "center" | "dockBottom" | "dockTop";

/** The popover's edge that carries the little arrow, as a physical edge. */
export type ArrowEdge = "top" | "bottom" | "left" | "right";

export interface Placement {
  side: Side;
  /** The popover's top-left corner. */
  x: number;
  y: number;
  /** The arrow on the popover's edge facing the part, `offset` along that edge (px). */
  arrow: { edge: ArrowEdge; offset: number } | null;
  /** The cut-out drawn (the part with its room, cut where the popover would cover it). */
  hole: Rect | null;
}

export interface PlaceInput {
  /** The lit part with its room (`GUIDE_SPOTLIGHT_PAD`), or `null`: no part, centred. */
  part: Rect | null;
  popover: Size;
  viewport: Size;
  dir: "ltr" | "rtl";
  /** Under 640px: the popover is docked. */
  phone: boolean;
}

/** Space between the part and the popover. */
export const GAP = 14;
/** Space kept to the viewport's edges (the phone's popover is the width minus 2 × 8 px). */
export const EDGE = 16;
export const PHONE_EDGE = 8;
/** The arrow never sits closer than this to a corner of the popover. */
export const ARROW_INSET = 22;
/** The smallest cut-out kept when a tall part is cut above the popover. */
export const MIN_HOLE = 48;
/** Where a tall part's top is scrolled to: below a sticky bar of the page (the home's small scan
 * box, the store page's tabs) on a desktop, near the top on a phone. */
export const SCROLL_TOP = { desktop: 88, phone: 56 } as const;

const clamp = (v: number, min: number, max: number) =>
  Math.min(Math.max(v, min), Math.max(min, max));

export const bottomOf = (r: Rect) => r.y + r.h;
export const rightOf = (r: Rect) => r.x + r.w;

/** The part of `r` inside the viewport (a part scrolled out is pinned to the nearest edge). */
export function visiblePart(r: Rect, view: Size): Rect {
  const top = clamp(r.y, 0, view.h);
  const bottom = clamp(bottomOf(r), 0, view.h);
  const left = clamp(r.x, 0, view.w);
  const right = clamp(rightOf(r), 0, view.w);
  return { x: left, y: top, w: Math.max(0, right - left), h: Math.max(0, bottom - top) };
}

function cutBelow(r: Rect, limit: number): Rect {
  return { ...r, h: Math.max(Math.min(r.h, limit - r.y), Math.min(r.h, MIN_HOLE)) };
}

function cutAbove(r: Rect, limit: number): Rect {
  const top = Math.min(Math.max(r.y, limit), bottomOf(r) - Math.min(r.h, MIN_HOLE));
  return { ...r, y: top, h: bottomOf(r) - top };
}

export function place({ part, popover, viewport, dir, phone }: PlaceInput): Placement {
  const { w: vw, h: vh } = viewport;
  const { w: pw, h: ph } = popover;

  if (phone) {
    const x = Math.round((vw - pw) / 2);
    const low = { side: "dockBottom" as const, x, y: Math.round(vh - PHONE_EDGE - ph) };
    if (!part) return { ...low, arrow: null, hole: null };
    const seen = visiblePart(part, viewport);
    // the part fits above the docked popover
    if (bottomOf(seen) <= low.y - GAP) return { ...low, arrow: null, hole: part };
    // it sits low (the page cannot scroll it up): the popover docks at the top
    const highY = PHONE_EDGE;
    if (seen.y >= highY + ph + GAP) {
      return { side: "dockTop", x, y: highY, arrow: null, hole: part };
    }
    return { ...low, arrow: null, hole: cutBelow(part, low.y - GAP) };
  }

  if (!part) {
    return {
      side: "center",
      x: Math.round((vw - pw) / 2),
      y: Math.round((vh - ph) / 2),
      arrow: null,
      hole: null,
    };
  }

  const seen = visiblePart(part, viewport);
  const midX = seen.x + seen.w / 2;
  const midY = seen.y + seen.h / 2;
  const alongX = () => clamp(Math.round(midX - pw / 2), EDGE, vw - EDGE - pw);
  // a part taller than the popover: top-aligned (its top is what the step talks about)
  const alongY = () =>
    clamp(Math.round(seen.h > ph ? seen.y : midY - ph / 2), EDGE, vh - EDGE - ph);
  const arrowX = (x: number) => clamp(Math.round(midX - x), ARROW_INSET, pw - ARROW_INSET);
  const arrowY = (y: number) =>
    clamp(Math.round((seen.h > ph ? seen.y + 28 : midY) - y), ARROW_INSET, ph - ARROW_INSET);

  // below
  if (vh - EDGE - bottomOf(seen) - GAP >= ph) {
    const x = alongX();
    const y = Math.round(bottomOf(seen) + GAP);
    return { side: "bottom", x, y, arrow: { edge: "top", offset: arrowX(x) }, hole: part };
  }
  // above
  if (seen.y - GAP - EDGE >= ph) {
    const x = alongX();
    const y = Math.round(seen.y - GAP - ph);
    return { side: "top", x, y, arrow: { edge: "bottom", offset: arrowX(x) }, hole: part };
  }
  // beside: end, then start (physical sides follow the writing direction)
  const roomRight = vw - EDGE - rightOf(seen) - GAP;
  const roomLeft = seen.x - GAP - EDGE;
  const sides: ("end" | "start")[] = ["end", "start"];
  for (const side of sides) {
    const right = (side === "end") === (dir === "ltr");
    if ((right ? roomRight : roomLeft) >= pw) {
      const x = Math.round(right ? rightOf(seen) + GAP : seen.x - GAP - pw);
      const y = alongY();
      return {
        side,
        x,
        y,
        arrow: { edge: right ? "left" : "right", offset: arrowY(y) },
        hole: part,
      };
    }
  }
  // no side has room (a long list): the popover at the bottom, the cut-out stops above it,
  // or, when the part only shows low on the screen, at the top with the cut-out below it
  const lowY = Math.round(vh - EDGE - ph);
  if (seen.y + MIN_HOLE <= lowY - GAP) {
    const x = alongX();
    return {
      side: "bottom",
      x,
      y: lowY,
      arrow: { edge: "top", offset: arrowX(x) },
      hole: cutBelow(part, lowY - GAP),
    };
  }
  const x = alongX();
  return {
    side: "top",
    x,
    y: EDGE,
    arrow: { edge: "bottom", offset: arrowX(x) },
    hole: cutAbove(part, EDGE + ph + GAP),
  };
}

/**
 * Where the page should scroll so the part shows well (`null`: it already does): its top at
 * `top` px when it is taller than the room left by the popover, else centred with it.
 */
export function scrollDelta(
  part: Rect,
  popover: Size,
  viewport: Size,
  phone: boolean,
): number | null {
  const margin = phone ? PHONE_EDGE : EDGE;
  const reserved = phone ? popover.h + GAP + PHONE_EDGE : 0;
  const room = viewport.h - reserved - 2 * margin;
  const fits = part.h <= room;
  // already in view with room for the popover on some side: nothing moves
  const inView = part.y >= margin && bottomOf(part) <= viewport.h - margin - reserved;
  if (inView && (phone || fits)) return null;
  const top = phone ? SCROLL_TOP.phone : SCROLL_TOP.desktop;
  if (!fits || phone) {
    // the part's top under the page's top margin
    const delta = part.y - top;
    return Math.abs(delta) < 2 ? null : Math.round(delta);
  }
  // centred in the room (desktop: the popover goes beside it, so the whole height counts)
  const delta = part.y + part.h / 2 - (margin + room / 2);
  return Math.abs(delta) < 2 ? null : Math.round(delta);
}
