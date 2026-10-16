// SYNCED FROM frontend/src/features/communities/../post/rules.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The post page's rules (pure, tested in `__tests__/rules.test.ts`): how old a line is, which tags a
 * comment wears, when a "moi aussi" gets the nudge to file a claim, when "Traduire" is offered, and
 * how many people took part.
 */

export const REPORT_REASONS = ["accusation", "personal_info", "spam", "offensive"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export type AgoLine =
  | { key: "now" }
  | { key: "minutes" | "hours" | "days"; values: { n: number } }
  | { key: "date"; values: { date: Date } };

export function agoOf(at: string, now: number): AgoLine {
  const minutes = Math.floor((now - Date.parse(at)) / 60_000);
  if (minutes < 1) return { key: "now" };
  if (minutes < 60) return { key: "minutes", values: { n: minutes } };
  if (minutes < 24 * 60) return { key: "hours", values: { n: Math.floor(minutes / 60) } };
  if (minutes < 7 * 24 * 60) return { key: "days", values: { n: Math.floor(minutes / 1440) } };
  return { key: "date", values: { date: new Date(at) } };
}

export type Tag = "accepted" | "author" | "animateur" | "store" | "reporter" | "pinned";

export interface TagInput {
  authorId: string | null;
  authorName: string;
  postAuthorId: string | null;
  animateurs: string[];
  disputeSide: string | null;
  isStore: boolean;
  accepted: boolean;
  pinned: boolean;
}

/** The small chips after a name, in the drawing's order. */
export function tagsOf(c: TagInput): Tag[] {
  const tags: Tag[] = [];
  if (c.accepted) tags.push("accepted");
  if (c.pinned) tags.push("pinned");
  if (c.disputeSide === "store" || (c.isStore && c.disputeSide === null)) tags.push("store");
  if (c.disputeSide === "reporter") tags.push("reporter");
  else if (c.authorId && c.authorId === c.postAuthorId) tags.push("author");
  if (c.animateurs.includes(c.authorName.replace(/^@/, ""))) tags.push("animateur");
  return tags;
}

/** "Moi aussi" in the languages people write: such a comment counts for nothing without proof. */
const ME_TOO =
  /\b(moi aussi|pareil pour moi|me too|same here|ena zeda|ana zeda|7atta ana)\b|حتى أنا|أنا زادة/i;

export function isMeToo(text: string): boolean {
  return ME_TOO.test(text);
}

/** Arabic script, or Arabizi (digits used as letters inside words): "Traduire" is offered. */
const ARABIC = /[؀-ۿ]/;
const ARABIZI = /\b[a-z]*[a-z][2379][a-z]+\b|\b[2379][a-z]{2,}\b/i;

export function looksForeign(text: string, locale: string): boolean {
  if (locale === "ar") return !ARABIC.test(text);
  return ARABIC.test(text) || ARABIZI.test(text);
}

/** Distinct people who took part (the post's author included), from what is loaded. */
export function peopleOf(postAuthor: string, names: string[]): number {
  return new Set([postAuthor, ...names]).size;
}

// ---------- the composers' shared rules ----------

/** What `GET /me/posting-limits` says for one action, as the composer shows it. */
export type LimitState =
  | { kind: "suspended" }
  | { kind: "paused"; until: string | null }
  | { kind: "rate"; minutes: number }
  | { kind: "ok"; left: number | null; newUntil: string | null };

export interface LimitsIn {
  can_post: boolean;
  can_comment: boolean;
  reason: string | null;
  paused_until: string | null;
  new_account: boolean;
  new_account_until: string | null;
  actions: {
    action: string;
    per_day: number | null;
    used_day: number;
    allowed: boolean;
    retry_after_seconds: number | null;
  }[];
}

/** "En pause jusqu'au…", "limite atteinte", or what is left today (null: no daily limit). */
export function limitState(limits: LimitsIn, action: "post" | "comment"): LimitState {
  if (limits.reason === "account_suspended") return { kind: "suspended" };
  if (limits.paused_until) return { kind: "paused", until: limits.paused_until };
  const row = limits.actions.find((a) => a.action === action);
  const can = action === "post" ? limits.can_post : limits.can_comment;
  if (!can || (row && !row.allowed)) {
    return { kind: "rate", minutes: Math.max(1, Math.ceil((row?.retry_after_seconds ?? 60) / 60)) };
  }
  const left = row && row.per_day !== null ? Math.max(0, row.per_day - row.used_day) : null;
  return { kind: "ok", left, newUntil: limits.new_account ? limits.new_account_until : null };
}

/** Sending is off while paused, suspended or over the limit. */
export function isBlocked(state: LimitState | null): boolean {
  return state !== null && state.kind !== "ok";
}

/** The words the live check refused, as the writer typed them (label words, then numbers). */
export function refusedWords(
  check: { label_words: string[]; spans: { start: number; end: number }[] },
  text: string,
): string[] {
  const fromSpans = check.spans
    .map((s) => text.slice(s.start, s.end).trim())
    .filter((w) => w.length > 0);
  return [...new Set([...check.label_words, ...fromSpans])];
}

/** A piece of a reply: plain text, or an `@nickname` the server kept as a member mention. */
export type TextPiece = { kind: "text"; text: string } | { kind: "member"; nickname: string };

/**
 * Splits a text on the `@nickname` mentions the server recognised (`member_mentions`): only those
 * become links to the member's profile; any other "@word" stays plain text.
 */
export function mentionPieces(text: string, nicknames: readonly string[]): TextPiece[] {
  const known = new Set(nicknames.map((n) => n.replace(/^@/, "").toLowerCase()));
  if (known.size === 0) return text ? [{ kind: "text", text }] : [];
  const out: TextPiece[] = [];
  const re = /(^|[^\w@])@([\w.]{2,40})/g;
  let at = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const nick = m[2].replace(/\.+$/, "");
    if (!known.has(nick.toLowerCase())) continue;
    const start = m.index + m[1].length;
    if (start > at) out.push({ kind: "text", text: text.slice(at, start) });
    out.push({ kind: "member", nickname: nick });
    at = start + 1 + nick.length;
  }
  if (at < text.length) out.push({ kind: "text", text: text.slice(at) });
  return out;
}

/**
 * Who the "@" button may cite: the names already on the page (the post's author, the animateurs,
 * the store of a shared dispute), never a suggestion of other people; the writer types any other.
 */
export function citableNames(names: readonly (string | null | undefined)[], me: string): string[] {
  const mine = me.replace(/^@/, "").toLowerCase();
  const out: string[] = [];
  for (const raw of names) {
    const name = (raw ?? "").trim().replace(/^@/, "");
    if (!name || name.toLowerCase() === mine || /\s/.test(name)) continue;
    if (!out.some((o) => o.toLowerCase() === name.toLowerCase())) out.push(name);
  }
  return out;
}
