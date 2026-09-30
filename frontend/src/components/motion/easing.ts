/**
 * The `--ease-out` token of src/styles/tokens.css (`cubic-bezier(0.2, 0.8, 0.2, 1)`) as the
 * number tuple `motion` wants. CSS uses the token (`ease-out`, `var(--ease-out)`); JavaScript
 * transitions use this constant, never the four numbers typed again.
 *
 * Plain module (no "use client"): server code can read the value too.
 * `__tests__/easing.test.ts` fails when it drifts from tokens.css.
 */
export const EASE_OUT: [number, number, number, number] = [0.2, 0.8, 0.2, 1];
