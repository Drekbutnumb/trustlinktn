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

export function delay(hours: number | null | undefined): { n: number; unit: "h" | "d" } | null {
  if (hours == null || !Number.isFinite(hours)) return null;
  if (hours < 20) return { n: Math.max(1, Math.round(hours)), unit: "h" };
  return { n: Math.max(1, Math.round(hours / 24)), unit: "d" };
}

export function dialFill(hours: number | null | undefined): number {
  if (hours == null || !Number.isFinite(hours)) return 0;
  return Math.max(0.06, Math.min(1, 1 - hours / 72));
}

export function parcels(finished: number, inProgress: number, max = 10): boolean[] {
  const done = Math.min(finished, max);
  const open = Math.min(Math.max(0, inProgress), max - done);
  return [...Array<boolean>(done).fill(true), ...Array<boolean>(open).fill(false)];
}

export function showsRecord(eye: Eye, isMe: boolean, hasRecord: boolean): boolean {
  if (eye === "me") return isMe;
  if (eye === "store") return isMe || hasRecord;
  return false;
}

export function tabsFor(isMe: boolean, eye: Eye): AnyTab[] {
  return isMe && eye === "me" ? [...TABS, ...OWN_TABS] : [...TABS];
}

export function cleanNick(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/^@+/, "")
    .replace(/[^a-z0-9._]/g, "")
    .slice(0, NICK_MAX);
}

export function nickProblem(nick: string): "short" | "digits" | null {
  if (nick.length < NICK_MIN) return "short";
  if (/\d{6,}/.test(nick)) return "digits";
  return null;
}

export function nickChangeOpen(after: string | null | undefined, now: number): boolean {
  if (!after) return true;
  const at = Date.parse(after);
  return !Number.isFinite(at) || at <= now;
}

export function moderationOf(status: string | null | undefined): Moderated | null {
  return (MODERATED as readonly string[]).includes(status ?? "") ? (status as Moderated) : null;
}
