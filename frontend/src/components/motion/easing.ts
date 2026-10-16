/**
 * The motion tokens of src/styles/tokens.css as the numbers `motion` wants. CSS uses the tokens
 * (`ease-out`, `var(--ease-emph)`, `var(--dur-win)`); the few JavaScript transitions left (the
 * toasts' stack, the guide's glide) use these constants, never the numbers typed again.
 *
 * Plain module (no "use client"): server code can read the values too.
 * `__tests__/easing.test.ts` fails when one drifts from tokens.css.
 */
/** `--ease-out`: cubic-bezier(0.2, 0.8, 0.2, 1). */
export const EASE_OUT: [number, number, number, number] = [0.2, 0.8, 0.2, 1];
/** `--ease-emph`: a window opening (quick start, long soft landing, no overshoot). */
export const EASE_EMPH: [number, number, number, number] = [0.16, 1, 0.3, 1];
/** `--ease-exit`: a window closing (accelerates away). */
export const EASE_EXIT: [number, number, number, number] = [0.4, 0, 1, 1];
/** `--dur-win` / `--dur-win-out` in seconds. */
export const DUR_WIN = 0.22;
export const DUR_WIN_OUT = 0.15;
