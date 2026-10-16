/**
 * The phone's settings rules (pure, tested in `__tests__/logic.test.ts`). The website keeps these
 * inside its components (frontend/src/features/settings/components/*.tsx), so they are written once
 * more here, word for word; the website's own pure files are shared in `web/` (`rules.ts`,
 * `data.ts`, `api.ts`).
 */
import type { ThemeColors } from "@/theme";

import { sectionsFor, type Audience, type Channel, type SectionKey } from "./web/data";

export type { Channel };

export type Any = Record<string, unknown>;

export const str = (v: unknown): string => (typeof v === "string" ? v : "");

/* ---------------------------------------------------------------- colours */

/**
 * The website's colours are CSS variables ("var(--step-blue)"); on the phone the same token by its
 * camelCase name ("stepBlue"), so the section, channel and subject lists stay the website's data.
 */
export function tokenOfVar(v: string, fallback: keyof ThemeColors = "muted"): keyof ThemeColors {
  const m = /^var\(--([\w-]+)\)$/.exec(v.trim());
  if (!m) return fallback;
  return m[1].replace(/-(\w)/g, (_, c: string) => c.toUpperCase()) as keyof ThemeColors;
}

/* ---------------------------------------------------------------- sections */

/**
 * The section shown for the one a URL names: a section of the other audience falls back to its
 * neighbour (a store's "Livraison" is "Vente et livraison"; a buyer has no "Boutique").
 */
export function resolveSection(asked: SectionKey, audience: Audience): SectionKey {
  const list = sectionsFor(audience);
  if (list.some((s) => s.key === asked)) return asked;
  if (asked === "delivery") return "selling";
  if (asked === "selling") return "delivery";
  return "account";
}

/** "01", "02"… the section's place in its audience's list. */
export function sectionNumber(key: SectionKey, audience: Audience): string {
  const i = sectionsFor(audience).findIndex((s) => s.key === key);
  return String(i + 1).padStart(2, "0");
}

/* ---------------------------------------------------------------- the account card */

export type CheckKey = "phone" | "password" | "alert" | "email";

/** The four facts that protect an account, each opening the section where it is set. */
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

/** What is left to do on "Compte" (the number next to it in the list). */
export function todoCount(p: Any | null): number {
  return p ? (["phone", "password", "email"] as const).filter((k) => p[k] !== true).length : 0;
}

export function missingChecks(p: Any | null): CheckKey[] {
  return p ? CHECKS.filter((c) => p[c.key] !== true).map((c) => c.key) : [];
}

/** The machine-readable line at the foot of the card (the drawing's passport strip). */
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

/**
 * One quarter of the account card's lock ring as an SVG path: an arc of `sweep` degrees from
 * `start` (0 = 3 o'clock, clockwise), on a circle of radius `r` centred on (c, c).
 */
export function ringArc(start: number, sweep: number, r = 34, c = 42): string {
  const at = (deg: number) => {
    const a = (deg * Math.PI) / 180;
    return `${(c + r * Math.cos(a)).toFixed(2)} ${(c + r * Math.sin(a)).toFixed(2)}`;
  };
  return `M ${at(start)} A ${r} ${r} 0 ${sweep > 180 ? 1 : 0} 1 ${at(start + sweep)}`;
}

/* ---------------------------------------------------------------- masks (her own values) */

/** Masks the middle of a value she may reveal ("Amira B••••••••"). */
export function masked(v: string, keep = 7): string {
  const k = Math.min(keep, Math.max(1, Math.floor(v.length / 2)));
  return `${v.slice(0, k)}${"•".repeat(Math.max(3, Math.min(8, v.length - k)))}`;
}

/** Her own address, the start hidden, the domain kept ("a••••@exemple.tn"). */
export function maskedEmail(e: string): string {
  const at = e.indexOf("@");
  return at > 0 ? `${e.slice(0, 1)}••••${e.slice(at)}` : masked(e, 1);
}

export function phoneMasked(p: string): string {
  const digits = p.replace(/\D/g, "");
  return digits.length >= 3 ? `+216 •• ••• ${digits.slice(-3)}` : "—";
}

/* ---------------------------------------------------------------- names in three languages */

/** A name given as a string or in the three languages: this locale's, else the French one. */
export function labelIn(v: unknown, locale: string): string {
  if (typeof v === "string") return v;
  if (v && typeof v === "object") {
    const o = v as Record<string, string | undefined>;
    return o[locale] ?? o.fr ?? "";
  }
  return "";
}

/* ---------------------------------------------------------------- notifications */

/** A notification group's switches: the bell, WhatsApp, e-mail and the phone app (`push`). */
export type NotifGroup = { code: string; locked?: string[] } & Partial<Record<Channel, boolean>>;
export type NotifBody = Record<string, Partial<Record<Channel, boolean>>>;

/** Whether any group has this channel on (the strip's "tout" switch). */
export function channelOn(groups: NotifGroup[], ch: Channel): boolean {
  return groups.some((g) => !!g[ch]);
}

/** The groups a whole-channel switch changes (locked switches stay as they are). */
function channelChanges(groups: NotifGroup[], ch: Channel): { on: boolean; changed: NotifGroup[] } {
  const on = !channelOn(groups, ch);
  return { on, changed: groups.filter((g) => !g.locked?.includes(ch) && !!g[ch] !== on) };
}

/** The body that turns a whole channel on or off. */
export function channelBody(groups: NotifGroup[], ch: Channel): NotifBody {
  const { on, changed } = channelChanges(groups, ch);
  return Object.fromEntries(changed.map((g) => [g.code, { [ch]: on }]));
}

/** The body "Annuler" sends after a whole-channel switch: each changed group as it was. */
export function channelBack(groups: NotifGroup[], ch: Channel): NotifBody {
  const { on, changed } = channelChanges(groups, ch);
  return Object.fromEntries(changed.map((g) => [g.code, { [ch]: !on }]));
}

/** One hour earlier or later, around the clock. */
export function stepHour(h: number, delta: 1 | -1): number {
  return (h + delta + 24) % 24;
}

/* ---------------------------------------------------------------- delivery note */

/** Which ready word is the saved one ("none" for no word; null when she wrote her own elsewhere). */
export function noteChoiceOf<C extends string>(
  note: string | null | undefined,
  choices: readonly C[],
  valueOf: (c: C) => string | null,
): C | null {
  return choices.find((c) => (note ?? null) === valueOf(c)) ?? null;
}

/* ---------------------------------------------------------------- sessions */

export function isPhoneDevice(
  device: { platform?: string | null; system?: string | null } | null | undefined,
): boolean {
  return /android|ios|iphone/i.test(`${device?.system ?? ""} ${device?.platform ?? ""}`);
}

/* ---------------------------------------------------------------- tickets */

export type TicketFilter = "all" | "open" | "handled";

export const isOpenTicket = (r: { status?: unknown }): boolean => r.status !== "handled";

export function filterTickets<T extends { status?: unknown }>(rows: T[], f: TicketFilter): T[] {
  return rows.filter((r) => f === "all" || (f === "open" ? isOpenTicket(r) : !isOpenTicket(r)));
}

/* ---------------------------------------------------------------- the sensitive zone */

/** The typed confirmation matches the nickname or the store's name (case, spaces and "@" aside). */
export function nameMatches(typed: string, name: string): boolean {
  const clean = (s: string) => s.trim().replace(/^@/, "").toLowerCase().replace(/\s+/g, "");
  return !!clean(name) && clean(typed) === clean(name);
}

/* ---------------------------------------------------------------- links */

/** A link from the API on the phone: a relative one is on the API's origin. */
export function absoluteUrl(url: string, origin: string): string {
  return /^https?:\/\//i.test(url) ? url : `${origin}${url.startsWith("/") ? "" : "/"}${url}`;
}

/* ---------------------------------------------------------------- addresses */

/** The address form's fields, as typed. */
export interface AddressFields {
  label: string;
  governorate_code: string;
  city: string;
  address: string;
  recipient: string;
  phone2: string;
}

/** The form's start: an address she has ("Modifier"), or a new one (Sfax first, as on the website). */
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

/**
 * "Modifier" an address (`PATCH /me/addresses/{id}`): only the fields that changed are sent; an
 * emptied label, town or second number is sent as null (cleared). Nothing changed: an empty body.
 */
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

/* ---------------------------------------------------------------- help */

/** The help centre answers in the app's language (Arabic, English, else French). */
export function helpLang(locale: string): "fr" | "ar" | "en" {
  return locale === "ar" || locale === "en" ? locale : "fr";
}

/* ---------------------------------------------------------------- restrictions and appeals */

/** A restriction's state stamp: in force, lifted by a moderator, or ended by its date. */
export function sanctionState(s: {
  active: boolean;
  lifted_at: string | null;
}): "active" | "lifted" | "ended" {
  return s.active ? "active" : s.lifted_at ? "lifted" : "ended";
}

/** An appeal that can be sent: 20 characters at least once trimmed (`AppealIn.text`). */
export function appealReady(text: string, min: number): boolean {
  return text.trim().length >= min;
}

/** "Ajouter un compte": a link that looks like a page (the website's check before sending). */
export function pageLinkOk(url: string): boolean {
  const v = url.trim();
  return v.length >= 9 && v.includes(".");
}

/** The name a new page's proof shows before the platform is known: its host ("instagram.com"). */
export function pageHost(url: string): string {
  const v = url.trim();
  return v.replace(/^https?:\/\//i, "").split("/")[0] || v;
}

/* ---------------------------------------------------------------- pages ("Voir plus") */

/** The next page added under the rows shown, the same row never twice (a row moved meanwhile). */
export function appendPage<T extends { id: string }>(rows: readonly T[], more: readonly T[]): T[] {
  const seen = new Set(rows.map((r) => r.id));
  return [...rows, ...more.filter((r) => !seen.has(r.id))];
}
