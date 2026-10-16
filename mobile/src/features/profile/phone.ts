/**
 * The buyer profile on the phone: pure helpers next to the website's own rules (`web/rules.ts`,
 * synced). What the website's components compute inline (the record's figures, the eye badge, the
 * "Qui voit quoi" grid, the shortcuts' pages, the loose rows of the three tabs) lives here, tested
 * in `__tests__/phone.test.ts`.
 */
import type { ThemeColors } from "@/theme";
import { profileHref, ROUTES } from "@/lib/routes";

import { MATRIX, type AnyTab, type Eye, type Tint } from "./web/data";
import { delay, dialFill, nickProblem, parcels } from "./web/rules";

/* ---------------------------------------------------------------- the tint */

/** `sable` -> the theme's `tintSable` (light) and `tintSableDeep` (deep) tokens. */
export function tintTokens(tint: Tint): { hi: keyof ThemeColors; deep: keyof ThemeColors } {
  const name = `tint${tint.slice(0, 1).toUpperCase()}${tint.slice(1)}`;
  return { hi: name as keyof ThemeColors, deep: `${name}Deep` as keyof ThemeColors };
}

/** The tint as text (the drawing's `--stx`): light on the dark theme, deep on the light one. */
export function tintTextToken(tint: Tint, mode: "dark" | "light"): keyof ThemeColors {
  const { hi, deep } = tintTokens(tint);
  return mode === "dark" ? hi : deep;
}

/* ---------------------------------------------------------------- whose eyes */

/** The eyes the page is read with: hers (borrowed or not), a store's in an order, or the public's. */
export function viewOf(isMe: boolean, eye: Eye, storeRecord: boolean): Eye {
  if (isMe) return eye;
  return storeRecord ? "store" : "public";
}

/** The band's badge (`profile.eyeBadge.<key>`). */
export function badgeKey(
  isMe: boolean,
  eye: Eye,
  recordShown: boolean,
): "me" | "public" | "store" | "visitor" | "storeOrder" {
  if (isMe) return eye;
  return recordShown ? "storeOrder" : "visitor";
}

/** The record card's last line (`profile.record.<key>`). */
export function noteKey(eye: Eye, isMe: boolean): "noteMe" | "noteBorrowed" | "noteStore" {
  if (eye === "me") return "noteMe";
  return isMe ? "noteBorrowed" : "noteStore";
}

/* ---------------------------------------------------------------- the record */

export type LooseRecord = {
  record_number?: string | null;
  as_of?: string | null;
  account_state?: {
    status?: string;
    since?: string | null;
    email_confirmed?: boolean | null;
  } | null;
  orders?: {
    placed?: number;
    confirmed?: number;
    in_progress?: number;
    finished?: number;
    received?: number;
    said_received_median_hours?: number | null;
    returned_or_refused?: number;
    not_picked_up?: number;
    contested?: number;
    by_month?: { month: string; n: number }[];
  } | null;
  reports?: { reviewed?: number; stores?: number; answered?: number } | null;
};

export interface RecordFigures {
  placed: number;
  confirmed: number;
  finished: number;
  /** Parcels returned, refused or not picked up. */
  problems: number;
  inProgress: number;
  reviewed: number;
  /** The account is not limited (suspended accounts show the warning seal). */
  ok: boolean;
  emailConfirmed: boolean;
  said: { n: number; unit: "h" | "d" } | null;
  /** 0..1, how full the "said received" dial is. */
  fill: number;
  /** The last seven months, each bar's height in % (at least 12). */
  bars: { month: string; n: number; pct: number }[];
  /** One square per order, finished ones filled (eight at most, as on the website). */
  squares: boolean[];
}

/** The record card's numbers, read exactly as the website's RecordCard reads them. */
export function recordFigures(record: LooseRecord): RecordFigures {
  const o = record.orders ?? {};
  const placed = o.placed ?? 0;
  const confirmed = o.confirmed ?? placed;
  const finished = o.finished ?? 0;
  const problems = (o.returned_or_refused ?? 0) + (o.not_picked_up ?? 0);
  const inProgress = o.in_progress ?? Math.max(0, confirmed - finished - problems);
  const byMonth = (o.by_month ?? []).slice(-7);
  const max = Math.max(1, ...byMonth.map((m) => m.n));
  return {
    placed,
    confirmed,
    finished,
    problems,
    inProgress,
    reviewed: record.reports?.reviewed ?? 0,
    ok: record.account_state?.status !== "suspended",
    emailConfirmed: !!record.account_state?.email_confirmed,
    said: delay(o.said_received_median_hours),
    fill: dialFill(o.said_received_median_hours),
    bars: byMonth.map((m) => ({ ...m, pct: Math.max(12, Math.round((m.n / max) * 100)) })),
    squares: parcels(finished, inProgress, 8),
  };
}

/** "N° TL-4F7K2Q · à jour aujourd'hui", or "… à jour le <date>" when the record is older. */
export function serialOf(
  record: LooseRecord,
  now: Date,
): { key: "serial" | "serialOn"; n: string; date: Date | null } | null {
  if (!record.record_number) return null;
  const asOf = record.as_of ? new Date(record.as_of) : null;
  if (asOf && !Number.isNaN(asOf.getTime()) && asOf.toDateString() !== now.toDateString())
    return { key: "serialOn", n: record.record_number, date: asOf };
  return { key: "serial", n: record.record_number, date: null };
}

/** The watermark printed over a record a store sees: four slanted lines, its words three times. */
export function watermarkLines(text: string): { top: number; text: string }[] {
  return [8, 34, 60, 86].map((top) => ({ top, text: `${text} · `.repeat(3) }));
}

/* ---------------------------------------------------------------- "Qui voit quoi" */

export interface MatrixRow {
  key: string;
  /** [the public, a store in a confirmed order, you] */
  cells: [boolean, boolean, boolean];
}

/** The grid of the side, with her "show my finished orders" switch applied. */
export function matrixRows(showFinished: boolean): MatrixRow[] {
  return MATRIX.map((m) => ({
    key: m.key,
    cells: [m.pub === "switch" ? showFinished : m.pub, m.store, true],
  }));
}

/** Her shortcuts' pages (the website's choice: "Mon panier" opens the Marché). */
export function shortcutHref(key: "orders" | "disputes" | "saved" | "basket"): string {
  switch (key) {
    case "orders":
      return ROUTES.orders;
    case "disputes":
      return ROUTES.disputes;
    case "saved":
      return ROUTES.saved;
    case "basket":
      return ROUTES.market;
  }
}

/** "a regardé votre fiche (commande)" ...: what the store looked at first, else why. */
export function lookedKey(view: { what?: string | null; why?: string | null }): string {
  return view.what ?? view.why ?? "record";
}

/* ---------------------------------------------------------------- the identity */

/** "membre depuis" reads the month only (YYYY-MM), the 15th at noon so no time zone moves it. */
export function sinceDate(memberSince: string | null | undefined): Date | null {
  if (!memberSince || memberSince.length < 7) return null;
  const d = new Date(`${memberSince.slice(0, 7)}-15T12:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** A governorate's name in the reader's language (French when that one is missing). */
export function governorateName(
  gov: { name?: Record<string, string | null | undefined> | string | null } | null | undefined,
  locale: string,
): string {
  if (!gov?.name) return "";
  if (typeof gov.name === "string") return gov.name;
  return gov.name[locale] ?? gov.name.fr ?? "";
}

/** The profile's address on the website (what "Partager" sends). */
export function profileLink(webOrigin: string, nickname: string): string {
  return `${webOrigin.replace(/\/+$/, "")}${profileHref(nickname)}`;
}

/** "trustlinktn.tn/@amira": the short address under a visitor's view. */
export function shortHandle(nickname: string): string {
  return `@${nickname.replace(/^@/, "")}`;
}

/* ---------------------------------------------------------------- the three tabs' rows */

type Row = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" ? v : 0);
const obj = (v: unknown): Row => (v && typeof v === "object" ? (v as Row) : {});

export interface PostRowData {
  id: string;
  author: string;
  community: string;
  at: string;
  title: string;
  body: string;
  useful: number;
  comments: number;
  shared: unknown;
}

/** A post of hers, read loosely as the website's PostRow does. */
export function postRow(r: Row): PostRowData {
  const counts = obj(r.counts);
  return {
    id: str(r.id),
    author: str(obj(r.author).display_name),
    community: str(obj(r.community).name),
    at: str(r.created_at),
    title: str(r.title),
    body: str(r.body_preview) || str(r.body) || str(r.text),
    useful: num(counts.helpful) || num(r.useful) || num(r.useful_count),
    comments: num(counts.comments) || num(r.comments) || num(r.comment_count),
    shared: r.shared_product ?? null,
  };
}

export interface ReviewRowData {
  id: string;
  store: string;
  storeSlug: string;
  stars: number;
  asPictured: boolean | null;
  reply: string;
  product: string;
  useful: number;
  text: string;
}

/** One of her reviews (verified purchases), read loosely as the website's ReviewRow does. */
export function reviewRow(r: Row): ReviewRowData {
  const store = obj(r.store);
  return {
    id: str(r.id),
    store: str(store.name),
    storeSlug: str(store.slug),
    stars: num(r.stars) || num(r.overall),
    asPictured: typeof r.as_pictured === "boolean" ? r.as_pictured : null,
    reply: str(r.store_reply) || str(obj(r.reply).text),
    product: str(r.product_name) || str(obj(r.product).name),
    useful: num(r.useful_count),
    text: str(r.text) || str(r.comment),
  };
}

export interface CommunityRowData {
  id: string;
  name: string;
  /** Her posts there, when the API says; else the community's description. */
  posts: number | null;
  description: string;
  members: number;
}

export function communityRow(r: Row): CommunityRowData {
  const mine = r.my_posts ?? r.posts;
  return {
    id: str(r.id) || str(r.slug) || str(r.name),
    name: str(r.name),
    posts: typeof mine === "number" ? mine : null,
    description: str(r.description),
    members: num(r.members) || num(r.member_count),
  };
}

/** Two letters of a store's name (the side's "Qui a regardé" and the reviews' squares). */
export function initials(name: string | null | undefined, n = 2): string {
  return (name || "?").slice(0, n).toUpperCase();
}

/* ---------------------------------------------------------------- the tabs */

/** The tab shown: the one picked when these eyes have it (her own lists are hers), else posts. */
export function shownTab(tabs: readonly AnyTab[], picked: AnyTab): AnyTab {
  return tabs.includes(picked) ? picked : "posts";
}

/** Her own lists ("Mes publications", "Mes commentaires"): only she sees them. */
export const isOwnTab = (tab: AnyTab): boolean => tab === "myPosts" || tab === "myComments";

/* ---------------------------------------------------------------- the nickname */

export type NickState =
  | "same"
  | "short"
  | "digits"
  | "checking"
  | "free"
  | "nickname_taken"
  | "nickname_invalid"
  | "nickname_reserved"
  | "nickname_not_allowed"
  | "failed";

const NICK_REFUSALS: readonly NickState[] = [
  "nickname_taken",
  "nickname_invalid",
  "nickname_reserved",
  "nickname_not_allowed",
];

/** A refusal (the availability answer's reason, or a save's error code) as the field's state. */
export function nickRefusal(code: string | null | undefined, fallback: NickState): NickState {
  return NICK_REFUSALS.includes(code as NickState) ? (code as NickState) : fallback;
}

/**
 * What the nickname field says now (the website's NickField): unchanged, then its own rules (3
 * letters, no number), then the server's answer for this very draft, else "checking".
 */
export function nickStateOf(
  draft: string,
  current: string,
  checked: { nick: string; state: NickState } | null,
): NickState {
  if (draft === current) return "same";
  const local = nickProblem(draft);
  if (local) return local;
  return checked?.nick === draft ? checked.state : "checking";
}

/** A state that says something is wrong (the warning colour; no "Changer"). */
export function nickBad(state: NickState): boolean {
  return state !== "same" && state !== "free" && state !== "checking";
}
