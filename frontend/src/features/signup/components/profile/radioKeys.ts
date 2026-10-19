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
