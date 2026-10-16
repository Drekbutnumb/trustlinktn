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

/** The kinds of restriction in force now (each once), in the order the page explains them. */
export function activeKinds(sanctions: readonly { kind: string; active: boolean }[]): string[] {
  return [...new Set(sanctions.filter((s) => s.active).map((s) => s.kind))];
}

/**
 * Where an appeal's decision lives: a dispute's thread (a moderator's outcome), the new-store page
 * (a refused verification), or nowhere else (a restriction: this very section).
 */
export function appealTargetHref(
  a: { target_type: string; target_id: string },
  hrefs: { dispute: (id: string) => string; setup: string },
): string | null {
  if (a.target_type === "claim_outcome") return hrefs.dispute(a.target_id);
  if (a.target_type === "ownership_rejection") return hrefs.setup;
  return null;
}

/**
 * A verified store's line in "Vérification de la boutique": a store born here never ends; a store
 * with a page elsewhere ends at `valid_until` (lapsed when `active` is false), and is offered
 * "Revérifier" once it is within `soonDays` of the end.
 */
export function verificationState(
  s: { verification_kind: string; valid_until: string | null; active: boolean },
  now: number,
  soonDays: number,
): "native" | "valid" | "soon" | "lapsed" {
  if (s.verification_kind === "native") return "native";
  if (!s.active) return "lapsed";
  if (!s.valid_until) return "valid";
  const left = new Date(s.valid_until).getTime() - now;
  return left <= soonDays * 86_400_000 ? "soon" : "valid";
}

/**
 * Her verification attempts worth a line next to her stores: the newest one per page, when it is
 * still going (a code to publish, a check running, a moderator looking) or refused, and the page
 * is not one of her verified stores already.
 */
export function openAttempts<
  T extends { status: string; store: { url: string }; created_at: string },
>(attempts: readonly T[], verifiedUrls: readonly string[]): T[] {
  const seen = new Set(verifiedUrls.map((u) => u.toLowerCase()));
  const out: T[] = [];
  const newest = [...attempts].sort((a, b) => b.created_at.localeCompare(a.created_at));
  for (const a of newest) {
    const key = a.store.url.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    if (["pending", "checking", "pending_review", "rejected"].includes(a.status)) out.push(a);
  }
  return out;
}

/** "3 sur 4": the account's own facts (not the trust score). */
export function protectionCount(p: Record<string, unknown> | null | undefined): number {
  if (!p) return 0;
  return ["phone", "email", "password", "alert"].filter((k) => p[k] === true).length;
}

/**
 * A signed-in device's name (Paramètres › Sécurité): "Chrome sur Windows", one side alone when the
 * other is unknown, "Appareil inconnu" for a session that says neither (a script, an API client),
 * never "? sur ?".
 */
export function deviceLabel(
  device: { browser?: string | null; system?: string | null } | null | undefined,
): { key: "deviceName" | "deviceOne" | "deviceUnknown"; values: Record<string, string> } {
  const browser = device?.browser?.trim() || null;
  const system = device?.system?.trim() || null;
  if (browser && system) return { key: "deviceName", values: { browser, system } };
  if (browser || system) return { key: "deviceOne", values: { name: (browser ?? system)! } };
  return { key: "deviceUnknown", values: {} };
}

/** How many sessions Sécurité lists before "Voir les … autres" (the current one always shows). */
export const SESSIONS_SHOWN = 6;
