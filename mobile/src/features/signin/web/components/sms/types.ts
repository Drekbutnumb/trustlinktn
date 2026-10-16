// SYNCED FROM frontend/src/features/signin/components/sms/types.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/** What the dev demo box follows: the number typed, and how to fill its code boxes. */
export interface DemoTarget {
  /** E.164 number once complete, else null. */
  phone: string | null;
  /** Fills the code boxes (and so sends the code) while they are shown, else null. */
  fillCode: ((code: string) => void) | null;
}

export type OnDemoTarget = (target: DemoTarget) => void;

/**
 * The six boxes: `checking` (spinner), `wrong` (red, attempts left), `locked` (a new code is
 * needed), `ok` (accepted), `idle` otherwise.
 */
export type CodeState = "idle" | "checking" | "wrong" | "locked" | "ok";
