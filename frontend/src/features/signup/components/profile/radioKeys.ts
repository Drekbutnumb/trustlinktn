/**
 * Arrow keys of a radio group made of buttons (`role="radio"`, one tab stop): the index of the
 * option to pick next, or `null` for any other key. The horizontal arrows follow the reading
 * direction (flipped in right-to-left); up / down always go forward / back. Shared by the
 * account-type cards and the two store tiles.
 */
import type { KeyboardEvent } from "react";

const ARROWS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]);

export function nextRadioIndex(
  event: KeyboardEvent<HTMLElement>,
  index: number,
  count: number,
): number | null {
  if (!ARROWS.has(event.key)) return null;
  event.preventDefault();
  const forward = event.key === "ArrowRight" || event.key === "ArrowDown";
  const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
  const horizontal = event.key === "ArrowLeft" || event.key === "ArrowRight";
  const step = (forward ? 1 : -1) * (horizontal && rtl ? -1 : 1);
  return (index + step + count) % count;
}
