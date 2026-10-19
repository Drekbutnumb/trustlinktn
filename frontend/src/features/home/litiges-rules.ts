import { tunisDay } from "./rules";

export function newerThan(
  fresh: readonly { caseNumber: string; at: string }[],
  shown: { cases: ReadonlySet<string>; newest: string | null },
): number {
  const after = shown.newest ? Date.parse(shown.newest) : Number.NEGATIVE_INFINITY;
  return fresh.filter((c) => !shown.cases.has(c.caseNumber) && Date.parse(c.at) > after).length;
}

export function newestOf(cards: readonly { at: string }[]): string | null {
  let best: string | null = null;
  for (const c of cards) if (best === null || Date.parse(c.at) > Date.parse(best)) best = c.at;
  return best;
}

export function walk(ids: readonly string[], current: string | null, step: 1 | -1): string | null {
  if (ids.length === 0) return null;
  const at = current === null ? -1 : ids.indexOf(current);
  if (at < 0) return ids[0];
  return ids[Math.max(0, Math.min(ids.length - 1, at + step))];
}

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

export function draftDay(savedAt: string, now: Date): "today" | "yesterday" | "date" {
  const saved = tunisDay(new Date(savedAt));
  if (saved === tunisDay(now)) return "today";
  if (saved === tunisDay(new Date(now.getTime() - 86_400_000))) return "yesterday";
  return "date";
}
