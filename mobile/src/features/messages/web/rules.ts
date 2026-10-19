import { PAY_FIRST_HINTS, RAIL } from "./data";

export function railOf(status: string | null | undefined, received: boolean): number {
  if (received) return RAIL.length - 1;
  switch (status) {
    case "pending_confirmation":
      return 0;
    case "confirmed":
      return 1;
    case "shipped":
      return 2;
    case "delivered":
      return 3;
    default:
      return -1;
  }
}

export function withMore<T extends { id: string }>(first: readonly T[], more: readonly T[]): T[] {
  const seen = new Set(first.map((c) => c.id));
  return [...first, ...more.filter((c) => !seen.has(c.id))];
}

export function stepState(current: number, i: number): 0 | 1 | 2 {
  if (current < 0) return 0;
  return i < current ? 2 : i === current ? 1 : 0;
}

export interface StreamLike {
  type: string;
  at: string;
}

export function withDays<T extends StreamLike>(
  items: T[],
): ({ kind: "day"; day: string; at: string } | { kind: "item"; item: T })[] {
  const out: ({ kind: "day"; day: string; at: string } | { kind: "item"; item: T })[] = [];
  let last = "";
  for (const item of items) {
    const day = dayKey(item.at);
    if (day !== last) {
      out.push({ kind: "day", day, at: item.at });
      last = day;
    }
    out.push({ kind: "item", item });
  }
  return out;
}

export function dayKey(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tunis" }).format(new Date(iso));
}

const PHONE = /(\+?216[\s.-]?)?\d{2}[\s.-]?\d{3}[\s.-]?\d{3}/;

export function hasPhone(text: string): boolean {
  return PHONE.test(text);
}

export function looksPayFirst(text: string): boolean {
  const t = text.toLowerCase();
  return PAY_FIRST_HINTS.some((w) => t.includes(w));
}

export function fillReply(
  body: string,
  vars: { pseudo?: string | null; commande?: string | null; jour?: string | null },
): string {
  return body
    .replaceAll("{pseudo}", vars.pseudo ?? "")
    .replaceAll("{commande}", vars.commande ?? "")
    .replaceAll("{jour}", vars.jour ?? "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function initials(name: string | null | undefined): string {
  const words = (name ?? "")
    .replace(/^@/, "")
    .split(/[\s._-]+/)
    .filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0]!.slice(0, 1).toUpperCase();
  return (words[0]!.slice(0, 1) + words[1]!.slice(0, 1)).toUpperCase();
}

export function otherName(other: { kind: string; name?: string | null }): string | null {
  if (!other.name) return null;
  return other.kind === "buyer" && !other.name.startsWith("@") ? `@${other.name}` : other.name;
}

export interface Guard {
  key: "guardLabel" | "guardNumberStore" | "guardNumberBuyer" | "guardPayFirst";
  tone: "block" | "warn";
}

export function guardsOf(draft: string, side: "buyer" | "store", labels: boolean): Guard[] {
  const store = side === "store";
  const out: Guard[] = [];
  if (labels) out.push({ key: "guardLabel", tone: "block" });
  if (hasPhone(draft))
    out.push({ key: store ? "guardNumberStore" : "guardNumberBuyer", tone: "warn" });
  if (store && looksPayFirst(draft)) out.push({ key: "guardPayFirst", tone: "warn" });
  return out;
}

export const LABEL_ERRORS = ["accusation_not_allowed", "content_blocked"] as const;
