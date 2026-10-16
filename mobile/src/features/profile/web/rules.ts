// SYNCED FROM frontend/src/features/profile/rules.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The buyer profile's rules (pure, tested in `__tests__/rules.test.ts`): which colour, how the
 * "said received in" dial reads, the parcels row, and what each pair of eyes may see.
 */
import {
  DEFAULT_TINT,
  MODERATED,
  NICK_MAX,
  NICK_MIN,
  OWN_TABS,
  TABS,
  TINTS,
  type AnyTab,
  type Eye,
  type Tint,
} from "./data";

type Moderated = (typeof MODERATED)[number];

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

/** Which tabs show: her own lists only on her own profile, through her own eyes. */
export function tabsFor(isMe: boolean, eye: Eye): AnyTab[] {
  return isMe && eye === "me" ? [...TABS, ...OWN_TABS] : [...TABS];
}

/** A nickname as she types it: lowercase, no "@", only a-z, 0-9, "." and "_", 20 at most. */
export function cleanNick(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/^@+/, "")
    .replace(/[^a-z0-9._]/g, "")
    .slice(0, NICK_MAX);
}

/** What the nickname's format says before the server is asked (null = ask the server). */
export function nickProblem(nick: string): "short" | "digits" | null {
  if (nick.length < NICK_MIN) return "short";
  if (/\d{6,}/.test(nick)) return "digits"; // a phone number is never a nickname
  return null;
}

/** The 30-day rule: may she change it now? (`nickname_change_after`: null = now.) */
export function nickChangeOpen(after: string | null | undefined, now: number): boolean {
  if (!after) return true;
  const at = Date.parse(after);
  return !Number.isFinite(at) || at <= now;
}

/** The moderation stamp of one of her own posts or comments (none when visible). */
export function moderationOf(status: string | null | undefined): Moderated | null {
  return (MODERATED as readonly string[]).includes(status ?? "") ? (status as Moderated) : null;
}
