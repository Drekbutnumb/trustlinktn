/**
 * Moderation › Reviews: every list of the section is a data array here, so adding a filter, a
 * ready reason, a shortcut or a decision is adding one item (its words go in
 * messages/modReviews.json under the same id). Pure helpers only: tests in __tests__/data.test.ts.
 */
import type { IconName } from "@/components/ui";

/* ---------- the parts of the section (segmented buttons, `?part=`) ---------- */

export const PARTS = ["photos", "ratings"] as const;
export type Part = (typeof PARTS)[number];

export function partOf(raw: string | null | undefined): Part {
  return (PARTS as readonly string[]).includes(raw ?? "") ? (raw as Part) : "photos";
}

/** How many review photos one call asks for (the API allows 1..100). */
export const PHOTO_LIMIT = 100;

/* ---------- age of what waits (oldest first): a colour after a threshold ---------- */

export const AGE_THRESHOLDS = {
  /** waiting longer than this: warn colour */
  warnHours: 48,
  /** waiting longer than this: red */
  lateHours: 7 * 24,
} as const;

export type AgeLevel = "fresh" | "warn" | "late";

export function ageLevel(
  iso: string,
  now: number,
  thresholds: { warnHours: number; lateHours: number } = AGE_THRESHOLDS,
): AgeLevel {
  const hours = (now - new Date(iso).getTime()) / 3_600_000;
  if (!Number.isFinite(hours)) return "fresh";
  if (hours >= thresholds.lateHours) return "late";
  if (hours >= thresholds.warnHours) return "warn";
  return "fresh";
}

/** The token class of an age level (warn and red tokens only). */
export const AGE_CLASS: Record<AgeLevel, string> = {
  fresh: "text-muted",
  warn: "text-warn-text",
  late: "text-red-text",
};

/* ---------- the automatic media check of a photo (masking proposals) ---------- */

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MediaCheck {
  state: "ok" | "flag" | "masked" | "not_checked";
  phones?: Box[];
  faces?: Box[];
}

export const CHECK_STATES = ["ok", "flag", "masked", "not_checked"] as const;

/** The chip look of each check state. */
export const CHECK_LOOK: Record<MediaCheck["state"], "green" | "warn" | "neutral" | "faint"> = {
  ok: "green",
  flag: "warn",
  masked: "neutral",
  not_checked: "faint",
};

/** The kinds of zone the check proposes, with their colour (a token) and icon. */
export const ZONE_KINDS = [
  { id: "phones", icon: "phone", color: "var(--warn-text)" },
  { id: "faces", icon: "user", color: "var(--red-text)" },
] as const satisfies readonly { id: "phones" | "faces"; icon: IconName; color: string }[];

export function zoneCount(check: MediaCheck | null | undefined): number {
  if (!check) return 0;
  return (check.phones?.length ?? 0) + (check.faces?.length ?? 0);
}

/**
 * The photo asks for a careful look before it shows: the check flagged it, or it found phone
 * numbers / faces that are not masked yet. Information for the moderator, never a decision.
 */
export function needsCare(check: MediaCheck | null | undefined): boolean {
  if (!check) return false;
  if (check.state === "flag") return true;
  return check.state !== "masked" && zoneCount(check) > 0;
}

/** A box as CSS percentages, clamped inside the picture. */
export function boxStyle(b: Box): { left: string; top: string; width: string; height: string } {
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  const x = clamp(b.x);
  const y = clamp(b.y);
  const pct = (v: number) => `${(v * 100).toFixed(2)}%`;
  return {
    left: pct(x),
    top: pct(y),
    width: pct(Math.min(clamp(b.w), 1 - x)),
    height: pct(Math.min(clamp(b.h), 1 - y)),
  };
}

/* ---------- filters (chips with their counts) ---------- */

/** The part of a review photo the filters read. */
export interface PhotoLike {
  rating_id: string;
  media_id: string;
  stars: number | null;
  text: string | null;
  order_reference: string | null;
  store: { name: string; slug: string | null };
  check: MediaCheck | null;
}

export const PHOTO_FILTERS = [
  { id: "all", test: () => true },
  { id: "care", test: (p: PhotoLike) => needsCare(p.check) },
  { id: "phones", test: (p: PhotoLike) => (p.check?.phones?.length ?? 0) > 0 },
  { id: "faces", test: (p: PhotoLike) => (p.check?.faces?.length ?? 0) > 0 },
  { id: "clean", test: (p: PhotoLike) => p.check?.state === "ok" && zoneCount(p.check) === 0 },
  { id: "unchecked", test: (p: PhotoLike) => !p.check || p.check.state === "not_checked" },
] as const satisfies readonly { id: string; test: (p: PhotoLike) => boolean }[];
export type PhotoFilter = (typeof PHOTO_FILTERS)[number]["id"];

/** The part of a rating to check the filters read. */
export interface RatingLike {
  id: string;
  shape: "review" | "criteria";
  stars: number;
  comment: string | null;
  order_reference: string | null;
  store: { platform: string; handle: string | null; url: string };
}

export const RATING_FILTERS = [
  { id: "all", test: () => true },
  { id: "low", test: (r: RatingLike) => r.stars <= 2 },
  { id: "withText", test: (r: RatingLike) => !!r.comment?.trim() },
  { id: "criteria", test: (r: RatingLike) => r.shape === "criteria" },
  { id: "review", test: (r: RatingLike) => r.shape === "review" },
] as const satisfies readonly { id: string; test: (r: RatingLike) => boolean }[];
export type RatingFilter = (typeof RATING_FILTERS)[number]["id"];

/** Count per filter id, from the rows the API returned (never an invented number). */
export function countBy<T, F extends { id: string; test: (row: T) => boolean }>(
  rows: readonly T[],
  filters: readonly F[],
): Record<F["id"], number> {
  const out = {} as Record<F["id"], number>;
  for (const f of filters) out[f.id as F["id"]] = rows.filter((r) => f.test(r)).length;
  return out;
}

export function applyFilter<T, F extends { id: string; test: (row: T) => boolean }>(
  rows: readonly T[],
  filters: readonly F[],
  id: string,
): T[] {
  const f = filters.find((x) => x.id === id) ?? filters[0];
  return f ? rows.filter((r) => f.test(r)) : [...rows];
}

/** Search inside the loaded list (the API has no search): every word must appear. */
export function matches(q: string, ...fields: (string | null | undefined)[]): boolean {
  const words = fold(q).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = fold(fields.filter(Boolean).join(" "));
  return words.every((w) => hay.includes(w));
}

function fold(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function photoMatches(p: PhotoLike, q: string): boolean {
  return matches(q, p.store.name, p.store.slug, p.order_reference, p.text, p.rating_id, p.media_id);
}

export function ratingMatches(r: RatingLike, q: string): boolean {
  return matches(
    q,
    r.store.handle,
    r.store.platform,
    r.store.url,
    r.order_reference,
    r.comment,
    r.id,
  );
}

/* ---------- ids in the URL and moving in the queue ---------- */

/** One review photo is one rating + one media: `?id=<rating>.<media>`. */
export function photoKey(p: { rating_id: string; media_id: string }): string {
  return `${p.rating_id}.${p.media_id}`;
}

/** The id after `current`, else the one before (the queue moves on after a decision). */
export function nextAfter(ids: readonly string[], current: string | null): string | null {
  if (!current) return ids[0] ?? null;
  const i = ids.indexOf(current);
  if (i < 0) return ids[0] ?? null;
  return ids[i + 1] ?? ids[i - 1] ?? null;
}

/** J / K: the id `step` places away (stays inside the list). */
export function moveBy(
  ids: readonly string[],
  current: string | null,
  step: number,
): string | null {
  if (ids.length === 0) return null;
  const i = current ? ids.indexOf(current) : -1;
  if (i < 0) return ids[step > 0 ? 0 : ids.length - 1] ?? null;
  return ids[Math.min(ids.length - 1, Math.max(0, i + step))] ?? null;
}

/** Rows grouped by review, in the queue's order (photos of one review stay together). */
export function groupByRating<T extends { rating_id: string }>(
  rows: readonly T[],
): { ratingId: string; rows: T[] }[] {
  const out: { ratingId: string; rows: T[] }[] = [];
  for (const r of rows) {
    const last = out[out.length - 1];
    if (last && last.ratingId === r.rating_id) last.rows.push(r);
    else out.push({ ratingId: r.rating_id, rows: [r] });
  }
  return out;
}

/** "01a1146f…" — the head of an id, for display next to its copy button. */
export function shortId(id: string, n = 8): string {
  return id.length > n ? `${id.slice(0, n)}…` : id;
}

/* ---------- decisions ---------- */

export type DecisionId = "show" | "hide" | "publish" | "reject";

export interface DecisionDef {
  id: DecisionId;
  part: Part;
  /** the key that opens its confirmation */
  key: string;
  icon: IconName;
  /** a written reason is required by the API */
  reasonRequired: boolean;
  /** primary = the red button; the other is outlined */
  tone: "primary" | "outline";
}

export const DECISIONS: readonly DecisionDef[] = [
  { id: "hide", part: "photos", key: "h", icon: "eyeOff", reasonRequired: true, tone: "outline" },
  { id: "show", part: "photos", key: "s", icon: "eye", reasonRequired: false, tone: "primary" },
  {
    id: "reject",
    part: "ratings",
    key: "x",
    icon: "close",
    reasonRequired: true,
    tone: "outline",
  },
  {
    id: "publish",
    part: "ratings",
    key: "p",
    icon: "check",
    reasonRequired: true,
    tone: "primary",
  },
];

export function decisionsOf(part: Part): DecisionDef[] {
  return DECISIONS.filter((d) => d.part === part);
}

/** The API's limits on a written reason (RatingDecisionIn / ReviewPhotoDecisionIn). */
export const REASON_MIN = 3;
export const REASON_MAX = 500;

export function reasonOk(text: string, required: boolean): boolean {
  const n = text.trim().length;
  if (n > REASON_MAX) return false;
  return required ? n >= REASON_MIN : n === 0 || n >= REASON_MIN;
}

/** Ready reasons per decision: pick one, then edit the text (words: `reasons.<decision>.<id>`). */
export const READY_REASONS: Record<DecisionId, readonly string[]> = {
  show: ["maskOk", "nothingPrivate"],
  hide: ["phone", "face", "address", "name", "notOrder", "badMask"],
  publish: ["receiptMatches", "amountMatches", "storeMatches"],
  reject: ["unreadable", "otherStore", "nearCopy", "noPurchase", "noDate"],
};

/** What to look at before a photo shows (hard rule: names, numbers, addresses, faces hidden). */
export const MASK_CHECKLIST = ["names", "phones", "addresses", "faces"] as const;

/* ---------- ratings ---------- */

/** The four marks of the older rating shape (words: `criteria.<id>`). */
export const CRITERIA = ["matches_photos", "delivery_time", "communication", "packaging"] as const;

/** Kinds of a receipt file (words: `receiptKinds.<kind>`; another kind shows as is). */
export const RECEIPT_KINDS = [
  "purchase_receipt",
  "delivery_slip",
  "parcel_label",
  "payment_receipt",
] as const;

/** The groups of what was read in a receipt, in display order (words: `reading.<id>`). */
export const READING_GROUPS = ["amounts", "dates", "phones", "handles", "links"] as const;

/* ---------- keyboard ---------- */

export type KeyAction =
  "next" | "prev" | "open" | "back" | "zones" | "large" | "receipt" | "help" | DecisionId;

export interface Shortcut {
  /** `KeyboardEvent.key`, lower case for letters */
  key: string;
  /** what the key cap shows (a letter or a sign), or `word`: a translated name (`caps.<word>`) */
  cap: string;
  word?: "enter" | "esc";
  action: KeyAction;
  /** only in this part (both when absent) */
  part?: Part;
}

export const SHORTCUTS: readonly Shortcut[] = [
  { key: "j", cap: "J", action: "next" },
  { key: "k", cap: "K", action: "prev" },
  { key: "Enter", cap: "", word: "enter", action: "open" },
  { key: "Escape", cap: "", word: "esc", action: "back" },
  ...DECISIONS.map((d) => ({
    key: d.key,
    cap: d.key.toUpperCase(),
    action: d.id,
    part: d.part,
  })),
  { key: "z", cap: "Z", action: "zones", part: "photos" },
  { key: "f", cap: "F", action: "large" },
  { key: "v", cap: "V", action: "receipt", part: "ratings" },
  { key: "?", cap: "?", action: "help" },
];

/** The shortcut a key press means in this part, if any. */
export function shortcutFor(key: string, part: Part): Shortcut | null {
  const k = key.length === 1 ? key.toLowerCase() : key;
  return SHORTCUTS.find((s) => s.key === k && (!s.part || s.part === part)) ?? null;
}

export function shortcutOf(action: KeyAction, part: Part): Shortcut | null {
  return SHORTCUTS.find((s) => s.action === action && (!s.part || s.part === part)) ?? null;
}

/** Errors the section words itself (the rest: `errors.codes`, else a generic line). */
export const OWN_ERRORS = [
  "already_decided",
  "review_photo_not_found",
  "reason_required",
  "conflict_of_interest",
  "forbidden",
  "not_found",
] as const;

/** Platforms of a rated store (words: `platforms.<id>`; another one shows as the API wrote it). */
export const PLATFORMS = ["facebook", "instagram", "tiktok", "tayara", "web"] as const;

export function knownPlatform(p: string): p is (typeof PLATFORMS)[number] {
  return (PLATFORMS as readonly string[]).includes(p);
}

/** How a rating proves the purchase (words: `proofTypes.<id>`). */
export const PROOF_TYPES = ["receipt_photo", "order"] as const;

/** The store of a rating as one line: `@handle`, else the link without its scheme. */
export function storeLine(s: { handle: string | null; url: string }): string {
  if (s.handle) return `@${s.handle.replace(/^@/, "")}`;
  return s.url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
}
