import type { ThemeColors } from "@/theme";
import { profileHref, ROUTES } from "@/lib/routes";

import { MATRIX, type AnyTab, type Eye, type Tint } from "./web/data";
import { delay, dialFill, nickProblem, parcels } from "./web/rules";

export function tintTokens(tint: Tint): { hi: keyof ThemeColors; deep: keyof ThemeColors } {
  const name = `tint${tint.slice(0, 1).toUpperCase()}${tint.slice(1)}`;
  return { hi: name as keyof ThemeColors, deep: `${name}Deep` as keyof ThemeColors };
}

export function tintTextToken(tint: Tint, mode: "dark" | "light"): keyof ThemeColors {
  const { hi, deep } = tintTokens(tint);
  return mode === "dark" ? hi : deep;
}

export function viewOf(isMe: boolean, eye: Eye, storeRecord: boolean): Eye {
  if (isMe) return eye;
  return storeRecord ? "store" : "public";
}

export function badgeKey(
  isMe: boolean,
  eye: Eye,
  recordShown: boolean,
): "me" | "public" | "store" | "visitor" | "storeOrder" {
  if (isMe) return eye;
  return recordShown ? "storeOrder" : "visitor";
}

export function noteKey(eye: Eye, isMe: boolean): "noteMe" | "noteBorrowed" | "noteStore" {
  if (eye === "me") return "noteMe";
  return isMe ? "noteBorrowed" : "noteStore";
}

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
  problems: number;
  inProgress: number;
  reviewed: number;
  ok: boolean;
  emailConfirmed: boolean;
  said: { n: number; unit: "h" | "d" } | null;
  fill: number;
  bars: { month: string; n: number; pct: number }[];
  squares: boolean[];
}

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

export function watermarkLines(text: string): { top: number; text: string }[] {
  return [8, 34, 60, 86].map((top) => ({ top, text: `${text} · `.repeat(3) }));
}

export interface MatrixRow {
  key: string;
  cells: [boolean, boolean, boolean];
}

export function matrixRows(showFinished: boolean): MatrixRow[] {
  return MATRIX.map((m) => ({
    key: m.key,
    cells: [m.pub === "switch" ? showFinished : m.pub, m.store, true],
  }));
}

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

export function lookedKey(view: { what?: string | null; why?: string | null }): string {
  return view.what ?? view.why ?? "record";
}

export function sinceDate(memberSince: string | null | undefined): Date | null {
  if (!memberSince || memberSince.length < 7) return null;
  const d = new Date(`${memberSince.slice(0, 7)}-15T12:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function governorateName(
  gov: { name?: Record<string, string | null | undefined> | string | null } | null | undefined,
  locale: string,
): string {
  if (!gov?.name) return "";
  if (typeof gov.name === "string") return gov.name;
  return gov.name[locale] ?? gov.name.fr ?? "";
}

export function profileLink(webOrigin: string, nickname: string): string {
  return `${webOrigin.replace(/\/+$/, "")}${profileHref(nickname)}`;
}

export function shortHandle(nickname: string): string {
  return `@${nickname.replace(/^@/, "")}`;
}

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

export function initials(name: string | null | undefined, n = 2): string {
  return (name || "?").slice(0, n).toUpperCase();
}

export function shownTab(tabs: readonly AnyTab[], picked: AnyTab): AnyTab {
  return tabs.includes(picked) ? picked : "posts";
}

export const isOwnTab = (tab: AnyTab): boolean => tab === "myPosts" || tab === "myComments";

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

export function nickRefusal(code: string | null | undefined, fallback: NickState): NickState {
  return NICK_REFUSALS.includes(code as NickState) ? (code as NickState) : fallback;
}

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

export function nickBad(state: NickState): boolean {
  return state !== "same" && state !== "free" && state !== "checking";
}
