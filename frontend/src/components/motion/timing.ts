/**
 * The reveal timings of the drawing: `tl-up` = 14 px rise + fade in 0.5 s ease, siblings in
 * steps of 0.12 s (`tl-up2` / `tl-up3` / `tl-up4`).
 *
 * Plain module (no "use client"), like `easing.ts`: a server component can read the numbers
 * too (`<Reveal delay={REVEAL_STEP * index}>` in a section rendered on the server). Exported
 * from a client module they would reach the server as client references, not as numbers.
 */
export const REVEAL_Y = 14;
export const REVEAL_DURATION = 0.5;
export const REVEAL_STEP = 0.12;
/** CSS `ease`, the curve of the drawing's `tl-up`. */
export const REVEAL_EASE: [number, number, number, number] = [0.25, 0.1, 0.25, 1];
