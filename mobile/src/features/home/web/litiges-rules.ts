// SYNCED FROM frontend/src/features/home/litiges-rules.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The Litiges view's small pure rules (website holes 2026-10-16, tested in
 * `__tests__/litiges-rules.test.ts`): what counts as a newer dispute, where J / K go, a key that is
 * not the feed's, which day a draft was saved.
 */
import { tunisDay } from "./rules";

/** How many of `fresh` are newer than the feed on screen: not shown yet, moved after its newest. */
export function newerThan(
  fresh: readonly { caseNumber: string; at: string }[],
  shown: { cases: ReadonlySet<string>; newest: string | null },
): number {
  const after = shown.newest ? Date.parse(shown.newest) : Number.NEGATIVE_INFINITY;
  return fresh.filter((c) => !shown.cases.has(c.caseNumber) && Date.parse(c.at) > after).length;
}

/** The newest move of the cards on screen (ISO), or null. */
export function newestOf(cards: readonly { at: string }[]): string | null {
  let best: string | null = null;
  for (const c of cards) if (best === null || Date.parse(c.at) > Date.parse(best)) best = c.at;
  return best;
}

/**
 * J / K: the next or the previous card of the feed from the one in the viewfinder (the first one
 * when none is), kept inside the list. Null for an empty feed.
 */
export function walk(ids: readonly string[], current: string | null, step: 1 | -1): string | null {
  if (ids.length === 0) return null;
  const at = current === null ? -1 : ids.indexOf(current);
  if (at < 0) return ids[0];
  return ids[Math.max(0, Math.min(ids.length - 1, at + step))];
}

/** A key typed into a field (or with a modifier) is not the feed's. */
export function isTyping(event: {
  target: EventTarget | null;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
}): boolean {
  if (event.ctrlKey || event.metaKey || event.altKey) return true;
  const el = event.target as HTMLElement | null;
  if (!el || typeof el.tagName !== "string") return false;
  return el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName);
}

/** "Reprendre le brouillon d'aujourd'hui / d'hier / du 3 oct.": the Tunisian day it was saved. */
export function draftDay(savedAt: string, now: Date): "today" | "yesterday" | "date" {
  const saved = tunisDay(new Date(savedAt));
  if (saved === tunisDay(now)) return "today";
  if (saved === tunisDay(new Date(now.getTime() - 86_400_000))) return "yesterday";
  return "date";
}
