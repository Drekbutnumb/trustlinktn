import type { ThemeColors } from "@/theme";

import { sectionsFor, type Audience, type Channel, type SectionKey } from "./web/data";

export type { Channel };

export type Any = Record<string, unknown>;

export const str = (v: unknown): string => (typeof v === "string" ? v : "");

export function tokenOfVar(v: string, fallback: keyof ThemeColors = "muted"): keyof ThemeColors {
  const m = /^var\(--([\w-]+)\)$/.exec(v.trim());
  if (!m) return fallback;
  return m[1].replace(/-(\w)/g, (_, c: string) => c.toUpperCase()) as keyof ThemeColors;
}

export function resolveSection(asked: SectionKey, audience: Audience): SectionKey {
  const list = sectionsFor(audience);
  if (list.some((s) => s.key === asked)) return asked;
  if (asked === "delivery") return "selling";
  if (asked === "selling") return "delivery";
  return "account";
}

export function sectionNumber(key: SectionKey, audience: Audience): string {
  const i = sectionsFor(audience).findIndex((s) => s.key === key);
  return String(i + 1).padStart(2, "0");
}

export type CheckKey = "phone" | "password" | "alert" | "email";

export const CHECKS: { key: CheckKey; go: SectionKey }[] = [
  { key: "phone", go: "account" },
  { key: "password", go: "account" },
  { key: "alert", go: "security" },
  { key: "email", go: "account" },
];

export function protectionOf(s: unknown): Any | null {
  const p = (s as { protection?: unknown } | null)?.protection;
  return p && typeof p === "object" ? (p as Any) : null;
}

export function todoCount(p: Any | null): number {
  return p ? (["phone", "password", "email"] as const).filter((k) => p[k] !== true).length : 0;
}

export function missingChecks(p: Any | null): CheckKey[] {
  return p ? CHECKS.filter((c) => p[c.key] !== true).map((c) => c.key) : [];
}

export function mrzLine(o: {
  isStore: boolean;
  nickname: string;
  phone: string;
  createdAt: string;
  emailOk: boolean;
}): string {
  const tail = o.phone.replace(/\D/g, "").slice(-3);
  const since = o.createdAt.slice(0, 4);
  return `TLTN<${o.isStore ? "BOUTIQUE" : "ACHETEUR"}<<${o.nickname.toUpperCase()}<<${tail ? `216XXXXX${tail}<<` : ""}${since}<<${o.emailOk ? "EMAIL<OK" : "EMAIL<A<CONFIRMER"}<<`
    .padEnd(110, "<")
    .slice(0, 110);
}

export function ringArc(start: number, sweep: number, r = 34, c = 42): string {
  const at = (deg: number) => {
    const a = (deg * Math.PI) / 180;
    return `${(c + r * Math.cos(a)).toFixed(2)} ${(c + r * Math.sin(a)).toFixed(2)}`;
  };
  return `M ${at(start)} A ${r} ${r} 0 ${sweep > 180 ? 1 : 0} 1 ${at(start + sweep)}`;
}

export function masked(v: string, keep = 7): string {
  const k = Math.min(keep, Math.max(1, Math.floor(v.length / 2)));
  return `${v.slice(0, k)}${"•".repeat(Math.max(3, Math.min(8, v.length - k)))}`;
}

export function maskedEmail(e: string): string {
  const at = e.indexOf("@");
  return at > 0 ? `${e.slice(0, 1)}••••${e.slice(at)}` : masked(e, 1);
}

export function phoneMasked(p: string): string {
  const digits = p.replace(/\D/g, "");
  return digits.length >= 3 ? `+216 •• ••• ${digits.slice(-3)}` : "—";
}

export function labelIn(v: unknown, locale: string): string {
  if (typeof v === "string") return v;
  if (v && typeof v === "object") {
    const o = v as Record<string, string | undefined>;
    return o[locale] ?? o.fr ?? "";
  }
  return "";
}

export type NotifGroup = { code: string; locked?: string[] } & Partial<Record<Channel, boolean>>;
export type NotifBody = Record<string, Partial<Record<Channel, boolean>>>;

export function channelOn(groups: NotifGroup[], ch: Channel): boolean {
  return groups.some((g) => !!g[ch]);
}

function channelChanges(groups: NotifGroup[], ch: Channel): { on: boolean; changed: NotifGroup[] } {
  const on = !channelOn(groups, ch);
  return { on, changed: groups.filter((g) => !g.locked?.includes(ch) && !!g[ch] !== on) };
}

export function channelBody(groups: NotifGroup[], ch: Channel): NotifBody {
  const { on, changed } = channelChanges(groups, ch);
  return Object.fromEntries(changed.map((g) => [g.code, { [ch]: on }]));
}

export function channelBack(groups: NotifGroup[], ch: Channel): NotifBody {
  const { on, changed } = channelChanges(groups, ch);
  return Object.fromEntries(changed.map((g) => [g.code, { [ch]: !on }]));
}

export function stepHour(h: number, delta: 1 | -1): number {
  return (h + delta + 24) % 24;
}

export function noteChoiceOf<C extends string>(
  note: string | null | undefined,
  choices: readonly C[],
  valueOf: (c: C) => string | null,
): C | null {
  return choices.find((c) => (note ?? null) === valueOf(c)) ?? null;
}

export function isPhoneDevice(
  device: { platform?: string | null; system?: string | null } | null | undefined,
): boolean {
  return /android|ios|iphone/i.test(`${device?.system ?? ""} ${device?.platform ?? ""}`);
}

export type TicketFilter = "all" | "open" | "handled";

export const isOpenTicket = (r: { status?: unknown }): boolean => r.status !== "handled";

export function filterTickets<T extends { status?: unknown }>(rows: T[], f: TicketFilter): T[] {
  return rows.filter((r) => f === "all" || (f === "open" ? isOpenTicket(r) : !isOpenTicket(r)));
}

export function nameMatches(typed: string, name: string): boolean {
  const clean = (s: string) => s.trim().replace(/^@/, "").toLowerCase().replace(/\s+/g, "");
  return !!clean(name) && clean(typed) === clean(name);
}

export function absoluteUrl(url: string, origin: string): string {
  return /^https?:\/\//i.test(url) ? url : `${origin}${url.startsWith("/") ? "" : "/"}${url}`;
}

export interface AddressFields {
  label: string;
  governorate_code: string;
  city: string;
  address: string;
  recipient: string;
  phone2: string;
}

export function addressStart(a?: {
  label?: string | null;
  governorate?: { code: string } | null;
  city?: string | null;
  address?: string;
  recipient?: string;
  phone2?: string | null;
}): AddressFields {
  return {
    label: a?.label ?? "",
    governorate_code: a?.governorate?.code ?? "sfax",
    city: a?.city ?? "",
    address: a?.address ?? "",
    recipient: a?.recipient ?? "",
    phone2: a?.phone2 ?? "",
  };
}

export function addressChanges(
  start: AddressFields,
  f: AddressFields,
): {
  label?: string | null;
  governorate_code?: string;
  city?: string | null;
  address?: string;
  recipient?: string;
  phone2?: string | null;
} {
  const changed = (k: keyof AddressFields) => f[k].trim() !== start[k].trim();
  return {
    ...(changed("label") ? { label: f.label.trim() || null } : {}),
    ...(changed("governorate_code") ? { governorate_code: f.governorate_code } : {}),
    ...(changed("city") ? { city: f.city.trim() || null } : {}),
    ...(changed("address") ? { address: f.address.trim() } : {}),
    ...(changed("recipient") ? { recipient: f.recipient.trim() } : {}),
    ...(changed("phone2") ? { phone2: f.phone2.trim() || null } : {}),
  };
}

export function helpLang(locale: string): "fr" | "ar" | "en" {
  return locale === "ar" || locale === "en" ? locale : "fr";
}

export function sanctionState(s: {
  active: boolean;
  lifted_at: string | null;
}): "active" | "lifted" | "ended" {
  return s.active ? "active" : s.lifted_at ? "lifted" : "ended";
}

export function appealReady(text: string, min: number): boolean {
  return text.trim().length >= min;
}

export function pageLinkOk(url: string): boolean {
  const v = url.trim();
  return v.length >= 9 && v.includes(".");
}

export function pageHost(url: string): string {
  const v = url.trim();
  return v.replace(/^https?:\/\//i, "").split("/")[0] || v;
}

export function appendPage<T extends { id: string }>(rows: readonly T[], more: readonly T[]): T[] {
  const seen = new Set(rows.map((r) => r.id));
  return [...rows, ...more.filter((r) => !seen.has(r.id))];
}
