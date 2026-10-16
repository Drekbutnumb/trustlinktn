// SYNCED FROM frontend/src/features/settings/rules.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The settings page's rules (pure, tested in `__tests__/rules.test.ts`): which section a URL names,
 * the search over every section's lines, the quiet hours' length and the dial's arc.
 */
import { ALL_SECTIONS, sectionsFor, type Audience, type SectionKey } from "./data";

export function sectionOf(param: string | null | undefined): SectionKey {
  return ALL_SECTIONS.find((k) => k === param) ?? "account";
}

/** The section after / before this one (the buttons at the foot of a section). */
export function neighbours(
  key: SectionKey,
  audience: Audience = "buyer",
): { prev: SectionKey | null; next: SectionKey | null } {
  const list = sectionsFor(audience);
  const i = list.findIndex((s) => s.key === key);
  if (i < 0) return { prev: null, next: null };
  return { prev: list[i - 1]?.key ?? null, next: list[i + 1]?.key ?? null };
}

/** Lines whose words contain every typed word (accents ignored). */
export function search(
  q: string,
  lines: { section: SectionKey; key: string; text: string }[],
): { section: SectionKey; key: string; text: string }[] {
  const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const words = norm(q).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return lines.filter((l) => words.every((w) => norm(l.text).includes(w)));
}

/** How many hours the quiet time lasts (22 → 7 = 9 h). */
export function quietLength(start: number, end: number): number {
  return (end - start + 24) % 24 || 24;
}

/** A point on the 24-hour dial (0 h at the top, clockwise), for an SVG of size `r`. */
export function dialPoint(hour: number, r: number, c = r): { x: number; y: number } {
  const a = ((hour % 24) / 24) * 2 * Math.PI - Math.PI / 2;
  return { x: c + r * Math.cos(a), y: c + r * Math.sin(a) };
}

/** "3 sur 4": the account's own facts (not the trust score). */
export function protectionCount(p: Record<string, unknown> | null | undefined): number {
  if (!p) return 0;
  return ["phone", "email", "password", "alert"].filter((k) => p[k] === true).length;
}
