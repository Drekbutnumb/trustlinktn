/**
 * Moderation › Système as data: the parts of the section, who may change what, the keyboard, the
 * tools. The settings, the lists and the jobs / log have their own data files, re-exported here so
 * every list of the section is one import. Adding one = one item + its words in
 * messages/mod-system.json. Pure functions only (tested in __tests__/data.test.ts).
 */
export * from "./lists-data";
export * from "./ops-data";
export * from "./settings-data";

/** The parts of "Système", in order (the segmented buttons of the job line, kept as `?part=`). */
export const PARTS = ["settings", "lists", "carriers", "jobs", "audit", "tools"] as const;
export type PartId = (typeof PARTS)[number];

export function partOf(value: string | null | undefined): PartId {
  return (PARTS as readonly string[]).includes(value ?? "") ? (value as PartId) : "settings";
}

/** Parts a moderator (not an administrator) can still read, from the public reference lists. */
export const READ_ONLY_PARTS: readonly PartId[] = ["lists", "carriers"];

/** Only an administrator changes the platform (the API answers 403 to everyone else). */
export function isAdmin(role: string | null | undefined): boolean {
  return role === "admin";
}

/**
 * API error codes this section words itself (messages/mod-system.json `errors`) when the app has
 * no words for them in `errors.codes`. Adding one = one item + its words.
 */
export const SECTION_ERRORS = [
  "already_dispatched",
  "invalid_setting",
  "invalid_required_evidence",
  "invalid_carrier",
  "not_configured",
] as const;
export type SectionError = (typeof SECTION_ERRORS)[number];

export function sectionError(code: string): SectionError | null {
  return (SECTION_ERRORS as readonly string[]).includes(code) ? (code as SectionError) : null;
}

/* ---- tools ---- */

/** The WhatsApp test: Meta's ready-made template and the languages offered. */
export const WHATSAPP_TEST = {
  template: "hello_world",
  langs: ["en_US", "fr", "ar"],
} as const;

/** The tools, in order (each a card of "Outils"). */
export const TOOLS = ["whatsapp", "recompute"] as const;

/* ---- keyboard ---- */

export type ShortcutAction =
  "move" | "open" | "search" | "save" | "reset" | "add" | "toggle" | "retry" | "refresh";

/** The keys of each part, shown with <Kbd> under the list; "all" = every part with a list. */
export const SHORTCUTS: readonly {
  parts: readonly PartId[] | "all";
  keys: readonly string[];
  action: ShortcutAction;
}[] = [
  { parts: "all", keys: ["J", "K"], action: "move" },
  { parts: "all", keys: ["Enter"], action: "open" },
  { parts: "all", keys: ["/"], action: "search" },
  { parts: ["settings", "lists", "carriers"], keys: ["Ctrl", "Enter"], action: "save" },
  { parts: ["settings"], keys: ["D"], action: "reset" },
  { parts: ["lists", "carriers"], keys: ["N"], action: "add" },
  { parts: ["lists", "carriers"], keys: ["A"], action: "toggle" },
  { parts: ["jobs"], keys: ["R"], action: "retry" },
  { parts: ["jobs", "audit"], keys: ["U"], action: "refresh" },
];

export function shortcutsFor(part: PartId) {
  return SHORTCUTS.filter((s) => s.parts === "all" || s.parts.includes(part));
}

/** Never take a key while the person types (a field, a text box, an editable area). */
export function isTypingTarget(el: EventTarget | null): boolean {
  if (!el || typeof (el as HTMLElement).tagName !== "string") return false;
  const node = el as HTMLElement;
  const tag = node.tagName.toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select" || node.isContentEditable;
}

/** The next / previous id of a list (J / K); stops at both ends. */
export function stepId(
  ids: readonly string[],
  current: string | null,
  step: 1 | -1,
): string | null {
  if (ids.length === 0) return null;
  const i = current ? ids.indexOf(current) : -1;
  if (i === -1) return step === 1 ? ids[0]! : ids[ids.length - 1]!;
  return ids[Math.min(ids.length - 1, Math.max(0, i + step))]!;
}

/** The id to open once this one leaves the list (after a decision): the next, else the one before. */
export function nextAfter(ids: readonly string[], current: string): string | null {
  const i = ids.indexOf(current);
  if (i === -1) return ids[0] ?? null;
  return ids[i + 1] ?? ids[i - 1] ?? null;
}

/**
 * The first 8 characters of a generated id, shown in mono (the copy button copies the whole id).
 * A readable code (a setting's key, a carrier's code) is shown whole.
 */
export function shortId(id: string): string {
  return id.length > 8 && /^[0-9a-f-]+$/i.test(id) ? id.slice(0, 8) : id;
}
