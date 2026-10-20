export * from "./health-data";
export * from "./lists-data";
export * from "./ops-data";
export * from "./settings-data";

export const PARTS = ["settings", "lists", "carriers", "jobs", "audit", "tools", "health"] as const;
export type PartId = (typeof PARTS)[number];

export function partOf(value: string | null | undefined): PartId {
  return (PARTS as readonly string[]).includes(value ?? "") ? (value as PartId) : "settings";
}

export const READ_ONLY_PARTS: readonly PartId[] = ["lists", "carriers", "health"];

export function isAdmin(role: string | null | undefined): boolean {
  return role === "admin";
}

export const SECTION_ERRORS = [
  "already_dispatched",
  "invalid_setting",
  "invalid_required_evidence",
  "invalid_carrier",
  "not_configured",
  "kept_active",
  "accusation_not_allowed",
  "phone_number_not_allowed",
] as const;
export type SectionError = (typeof SECTION_ERRORS)[number];

export function sectionError(code: string): SectionError | null {
  return (SECTION_ERRORS as readonly string[]).includes(code) ? (code as SectionError) : null;
}

export const WHATSAPP_TEST = {
  template: "hello_world",
  langs: ["en_US", "fr", "ar"],
} as const;

export const TOOLS = ["whatsapp", "recompute"] as const;

export type ShortcutAction =
  "move" | "open" | "search" | "save" | "reset" | "add" | "toggle" | "retry";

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
  { parts: ["jobs"], keys: ["T"], action: "retry" },
];

export function shortcutsFor(part: PartId) {
  return SHORTCUTS.filter((s) => s.parts === "all" || s.parts.includes(part));
}

export function isTypingTarget(el: EventTarget | null): boolean {
  if (!el || typeof (el as HTMLElement).tagName !== "string") return false;
  const node = el as HTMLElement;
  const tag = node.tagName.toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select" || node.isContentEditable;
}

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

export function nextAfter(ids: readonly string[], current: string): string | null {
  const i = ids.indexOf(current);
  if (i === -1) return ids[0] ?? null;
  return ids[i + 1] ?? ids[i - 1] ?? null;
}

export { shortId } from "@/lib/ids";
