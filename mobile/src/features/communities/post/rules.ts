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
