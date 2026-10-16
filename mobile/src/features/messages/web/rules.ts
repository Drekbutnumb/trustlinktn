// SYNCED FROM frontend/src/features/messages/rules.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The Messages page's rules (pure, tested in `__tests__/rules.test.ts`): where an order stands on
 * the five-step rail, how the stream is cut into days, which hints the composer shows, and the
 * ready replies' variables.
 */
import { PAY_FIRST_HINTS, RAIL } from "./data";

/** How far an order is on the rail: steps done, and the current one (−1 when it ended early). */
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

/** The list as shown: the first page (refreshed by the polling), then the older pages read with
 * "Voir plus", without the conversations the first page already has (one moved up). */
export function withMore<T extends { id: string }>(first: readonly T[], more: readonly T[]): T[] {
  const seen = new Set(first.map((c) => c.id));
  return [...first, ...more.filter((c) => !seen.has(c.id))];
}

/** A step's look: 2 done, 1 current, 0 to come. */
export function stepState(current: number, i: number): 0 | 1 | 2 {
  if (current < 0) return 0;
  return i < current ? 2 : i === current ? 1 : 0;
}

export interface StreamLike {
  type: string;
  at: string;
}

/** The stream with a day chip before the first item of each day (the Tunisian day). */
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

/** YYYY-MM-DD in Tunis. */
export function dayKey(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tunis" }).format(new Date(iso));
}

/** A phone number in a draft (it will be masked when sent). */
const PHONE = /(\+?216[\s.-]?)?\d{2}[\s.-]?\d{3}[\s.-]?\d{3}/;

export function hasPhone(text: string): boolean {
  return PHONE.test(text);
}

/** A store's draft that asks to be paid before delivery (a hint; the server decides). */
export function looksPayFirst(text: string): boolean {
  const t = text.toLowerCase();
  return PAY_FIRST_HINTS.some((w) => t.includes(w));
}

/** Fills a ready reply's variables from the conversation ({pseudo}, {commande}, {jour}). */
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

/** Two letters for an avatar ("Chic Store" → "CS", "@amira" → "A"). */
export function initials(name: string | null | undefined): string {
  const words = (name ?? "")
    .replace(/^@/, "")
    .split(/[\s._-]+/)
    .filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0]!.slice(0, 1).toUpperCase();
  return (words[0]!.slice(0, 1) + words[1]!.slice(0, 1)).toUpperCase();
}

/** The other side's name as shown: a store by its name, a buyer by "@nickname" (null: anonymous). */
export function otherName(other: { kind: string; name?: string | null }): string | null {
  if (!other.name) return null;
  return other.kind === "buyer" && !other.name.startsWith("@") ? `@${other.name}` : other.name;
}

/** A hint under the composer: its words (`messages.composer.<key>`) and how strong it is. */
export interface Guard {
  key: "guardLabel" | "guardNumberStore" | "guardNumberBuyer" | "guardPayFirst";
  /** `block`: the message cannot leave (a label word); `warn`: it leaves, the hint says how. */
  tone: "block" | "warn";
}

/**
 * The composer's hints for a draft, in the order they show (one place for the Messages page and
 * the order page): a label word found by the content check blocks sending; a phone number will be
 * masked; a store's draft that asks to be paid first leaves with a warning for the buyer. Hints
 * only: the server decides.
 */
export function guardsOf(draft: string, side: "buyer" | "store", labels: boolean): Guard[] {
  const store = side === "store";
  const out: Guard[] = [];
  if (labels) out.push({ key: "guardLabel", tone: "block" });
  if (hasPhone(draft))
    out.push({ key: store ? "guardNumberStore" : "guardNumberBuyer", tone: "warn" });
  if (store && looksPayFirst(draft)) out.push({ key: "guardPayFirst", tone: "warn" });
  return out;
}

/** The API refuses a message for a label word (`422 accusation_not_allowed`, older `content_blocked`). */
export const LABEL_ERRORS = ["accusation_not_allowed", "content_blocked"] as const;
