/**
 * The spotlight's small helpers (pure but for `revealOnWeb`, unit-tested): the dimmed screen with
 * its rounded hole as one SVG path (even-odd: the outer rectangle, then the hole), comparing
 * rectangles, and waiting without blocking.
 */
import type { Rect } from "./web/placement";

/** Under half a pixel apart: the same place on screen. */
export function sameRect(a: Rect | null, b: Rect | null): boolean {
  if (a === null || b === null) return a === b;
  return (
    Math.abs(a.x - b.x) < 0.5 &&
    Math.abs(a.y - b.y) < 0.5 &&
    Math.abs(a.w - b.w) < 0.5 &&
    Math.abs(a.h - b.h) < 0.5
  );
}

/** How close the cut-out comes to the screen's sides: its ring always shows, all round. */
export const SIDE_ROOM = 3;

/** A part that reaches the screen's sides (a list's row) keeps its cut-out just inside them. */
export function insideScreen(hole: Rect, width: number): Rect {
  const left = Math.max(hole.x, SIDE_ROOM);
  const right = Math.min(hole.x + hole.w, width - SIDE_ROOM);
  return right - left >= 8 ? { ...hole, x: left, w: right - left } : hole;
}

const f = (n: number) => (Math.round(n * 10) / 10).toString();

/**
 * The dim: the whole screen (`box`), minus the hole (a rounded rectangle, its corners at most half
 * its smaller side). Drawn with `fillRule="evenodd"`.
 */
export function dimPath(box: { w: number; h: number }, hole: Rect | null, radius: number): string {
  const outer = `M0 0H${f(box.w)}V${f(box.h)}H0Z`;
  if (!hole || hole.w < 1 || hole.h < 1) return outer;
  const r = Math.max(0, Math.min(radius, hole.w / 2, hole.h / 2));
  const { x, y, w, h } = hole;
  return (
    `${outer}M${f(x + r)} ${f(y)}` +
    `H${f(x + w - r)}A${f(r)} ${f(r)} 0 0 1 ${f(x + w)} ${f(y + r)}` +
    `V${f(y + h - r)}A${f(r)} ${f(r)} 0 0 1 ${f(x + w - r)} ${f(y + h)}` +
    `H${f(x + r)}A${f(r)} ${f(r)} 0 0 1 ${f(x)} ${f(y + h - r)}` +
    `V${f(y + r)}A${f(r)} ${f(r)} 0 0 1 ${f(x + r)} ${f(y)}Z`
  );
}

/** Resolves `true` after `ms`, or `false` as soon as `cancelled()` (checked every 50 ms). */
export function sleep(ms: number, cancelled: () => boolean): Promise<boolean> {
  return waitFor(() => false, ms, cancelled).then((ok) => ok && !cancelled());
}

/**
 * Resolves when `test()` holds (checked every 50 ms) or after `timeout` ms with `true` (the step
 * then shows anyway); `false` as soon as `cancelled()`.
 */
export function waitFor(
  test: () => boolean,
  timeout: number,
  cancelled: () => boolean,
): Promise<boolean> {
  return new Promise((resolve) => {
    if (cancelled()) return resolve(false);
    if (test()) return resolve(true);
    const started = Date.now();
    const id = setInterval(() => {
      if (cancelled()) {
        clearInterval(id);
        resolve(false);
      } else if (test() || Date.now() - started >= timeout) {
        clearInterval(id);
        resolve(true);
      }
    }, 50);
  });
}

/** Where the top of a part brought into view lands (px from the top of the screen). */
export const REVEAL_TOP = 56;

/**
 * How far a list scrolls so a part shows (`null`: it already does): its top under the screen's top
 * when its top is hidden or sits below the upper half (the card docks under it); a tall part keeps
 * its top in view, never its end.
 */
export function revealDelta(top: number, screenHeight: number): number | null {
  if (top >= 40 && top <= screenHeight * 0.5) return null;
  return Math.round(top - REVEAL_TOP);
}

interface WebNode {
  getBoundingClientRect(): { top: number; bottom: number };
  parentElement: WebNode | null;
  scrollHeight: number;
  clientHeight: number;
  scrollBy?: (options: { top: number; behavior: "auto" | "smooth" }) => void;
}

/**
 * The browser build only: a part whose screen cannot scroll to it (no `reveal`) is brought into
 * view by its nearest list that scrolls (`revealDelta`).
 */
export function revealOnWeb(view: unknown, reduced: boolean): void {
  const el = view as WebNode | null;
  if (!el?.getBoundingClientRect || typeof window === "undefined") return;
  const delta = revealDelta(el.getBoundingClientRect().top, window.innerHeight);
  if (delta === null) return;
  for (let node = el.parentElement; node; node = node.parentElement) {
    const { overflowY } = window.getComputedStyle(node as unknown as Element);
    if (
      (overflowY === "auto" || overflowY === "scroll") &&
      node.scrollHeight > node.clientHeight + 1
    ) {
      node.scrollBy?.({ top: delta, behavior: reduced ? "auto" : "smooth" });
      return;
    }
  }
}
