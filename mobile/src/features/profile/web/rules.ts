// SYNCED FROM frontend/src/features/profile/rules.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The buyer profile's rules (pure, tested in `__tests__/rules.test.ts`): which colour, how the
 * "said received in" dial reads, the parcels row, and what each pair of eyes may see.
 */
import { DEFAULT_TINT, TINTS, type Eye, type Tint } from "./data";

export function tintOf(code: string | null | undefined): Tint {
  return (TINTS as readonly string[]).includes(code ?? "") ? (code as Tint) : DEFAULT_TINT;
}

/** "~1 jour", "~5 h": the median time between "livré" and "reçu", in words' parts. */
export function delay(hours: number | null | undefined): { n: number; unit: "h" | "d" } | null {
  if (hours == null || !Number.isFinite(hours)) return null;
  if (hours < 20) return { n: Math.max(1, Math.round(hours)), unit: "h" };
  return { n: Math.max(1, Math.round(hours / 24)), unit: "d" };
}

/** How full the dial is (quick answers fill it): 1 at once, 0 after three days or more. */
export function dialFill(hours: number | null | undefined): number {
  if (hours == null || !Number.isFinite(hours)) return 0;
  return Math.max(0.06, Math.min(1, 1 - hours / 72));
}

/** The parcels row: one square per order, finished ones filled (at most `max` squares). */
export function parcels(finished: number, inProgress: number, max = 10): boolean[] {
  const done = Math.min(finished, max);
  const open = Math.min(Math.max(0, inProgress), max - done);
  return [...Array<boolean>(done).fill(true), ...Array<boolean>(open).fill(false)];
}

/** The record shows to her own eyes, and to a store's (hers borrowed, or a real one in an order). */
export function showsRecord(eye: Eye, isMe: boolean, hasRecord: boolean): boolean {
  if (eye === "me") return isMe;
  if (eye === "store") return isMe || hasRecord;
  return false;
}
