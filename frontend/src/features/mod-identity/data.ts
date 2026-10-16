/**
 * "Modération › Identités" as data: the parts of the page, the decisions with their keys and ready
 * reasons, the words of the codes the API sends, and the small pure rules the page shows (who is
 * at the other end of a link, which links are live / waiting / removed, what a history row
 * changed). Adding one is adding one item (and its words in messages/mod-identity.json).
 */
import type { IconName } from "@/components/ui";
import type { AgeThresholds } from "@/features/mod-stores";
import { moderationHref } from "@/lib/routes";

import type { Cluster, Edge, HistoryRow, Member, Suggestion } from "./api";

/* ---- the parts of the page (kept in ?part=) ---- */

export const PARTS = ["suggestions", "groups"] as const;
export type Part = (typeof PARTS)[number];

export function partOf(value: string | null | undefined): Part {
  return (PARTS as readonly string[]).includes(value ?? "") ? (value as Part) : "suggestions";
}

const DAY_MS = 86_400_000;

/** A suggestion waits: amber after two days, red after a week. */
export const AGE: AgeThresholds = { warn: 2 * DAY_MS, late: 7 * DAY_MS };

/* ---- decisions ---- */

export const SUGGESTION_DECISIONS = [
  { id: "confirm", key: "C", tone: "primary", icon: "check" },
  { id: "reject", key: "X", tone: "neutral", icon: "close" },
] as const satisfies readonly {
  id: "confirm" | "reject";
  key: string;
  tone: "primary" | "neutral";
  icon: IconName;
}[];
export type SuggestionDecision = (typeof SUGGESTION_DECISIONS)[number]["id"];

/** Every written decision of the page (words: `decisions.<id>`, `dialog.<id>.*`). */
export const DECISIONS = ["confirm", "reject", "remove", "link"] as const;
export type DecisionId = (typeof DECISIONS)[number];

/** The API's limits for a written reason (IdentityReasonIn.reason). */
export const REASON_LIMITS = { min: 5, max: 1000 } as const;

/** Ready reasons (words: `reasons.<decision>.<id>`): facts, never a label on a person. */
export const READY_REASONS: Record<DecisionId, readonly string[]> = {
  confirm: ["sameNumber", "samePhotos", "sameOwner"],
  reject: ["stockPhoto", "otherPerson", "courierNumber"],
  remove: ["wrongLink", "recycledNumber", "courierNumber"],
  link: ["numberInBio", "samePayment", "ownerSaid"],
};

/** The keys of the suggestions queue (words: `keys.<id>`). */
export const SHORTCUTS = [
  { keys: ["J", "K"], id: "move" },
  { keys: ["↵"], id: "open" },
  { keys: ["C"], id: "confirm" },
  { keys: ["X"], id: "reject" },
] as const;

/* ---- codes the API sends ---- */

/** Identifier types the page has an icon for (any other shows the tag icon). */
export const MEMBER_ICON: Record<string, IconName> = {
  phone: "phone",
  profile: "storefront",
  payment_handle: "deal",
  name: "user",
  carrier: "truck",
  image_hash: "picture",
};

export function memberIcon(type: string): IconName {
  return MEMBER_ICON[type] ?? "tag";
}

/** How a link stands (a neutral outline with a dot; green once it is a link). */
export const EDGE_STATUSES = ["active", "suggested", "removed"] as const;
export const EDGE_DOT: Record<string, string> = {
  active: "bg-green",
  suggested: "bg-warn-text",
  removed: "bg-faint",
};

/** What produced a link (`source_type`; words: `sources.<id>`). */
export const SOURCES = ["evidence", "image", "moderator", "demo", "claim", "listing"] as const;

/** What a row of the history did (`action`; words: `actions.<id>`). */
export const ACTIONS = ["merge", "split", "link", "unlink", "confirm", "reject"] as const;

/** How a search found its match (`matched_by`; words: `matchedBy.<id>`). */
export const MATCHED_BY = ["id", "phone", "link", "handle", "store", "account"] as const;

/** What a moderator links to (`IdentityRefIn.type`; words: `link.types.<id>`). */
export const LINK_TYPES = ["phone", "profile"] as const;
export type LinkType = (typeof LINK_TYPES)[number];

/** Error codes this page has its own words for (`errors.<code>`); the app's `errors.codes` first. */
export const ERROR_CODES = [
  "edge_not_suggested",
  "edge_not_active",
  "already_linked",
  "self_link",
  "reason_required",
  "invalid_identifier",
  "invalid_phone",
] as const;

/** The word of a code when the list knows it, else null (the page shows the code itself). */
export function known<T extends string>(
  list: readonly T[],
  code: string | null | undefined,
): T | null {
  return code && (list as readonly string[]).includes(code) ? (code as T) : null;
}

/* ---- the rules the page shows ---- */

/** What names an identifier best: its store's name, its page's @handle, else its masked hint. */
export function memberTitle(m: Pick<Member, "display" | "page" | "store">): string {
  if (m.store?.name) return m.store.name;
  if (m.page?.handle) return `@${m.page.handle}`;
  return m.display;
}

/** The value staff read: the clear value in a group's view, else the masked hint. */
export function memberValue(m: Pick<Member, "display" | "value">): string {
  return m.value ?? m.display;
}

/** The end of a link that is not `id` (a link seen from one of its ends). */
export function otherEnd(edge: Pick<Edge, "a" | "b">, id: string): string {
  return edge.a === id ? edge.b : edge.a;
}

export interface EdgeGroups {
  live: Edge[];
  waiting: Edge[];
  removed: Edge[];
}

/** A group's links in three lists: live ones, suggestions waiting, removed ones (history). */
export function edgeGroups(edges: readonly Edge[]): EdgeGroups {
  return {
    live: edges.filter((e) => e.status === "active"),
    waiting: edges.filter((e) => e.status === "suggested"),
    removed: edges.filter((e) => e.status === "removed"),
  };
}

/** Every identifier a group's view knows (its members and the far ends of its links), by id. */
export function membersById(cluster: Pick<Cluster, "members" | "neighbours">): Map<string, Member> {
  return new Map([...cluster.neighbours, ...cluster.members].map((m) => [m.id, m]));
}

/** A link that leaves the group (its far end belongs to another group). */
export function leavesGroup(edge: Pick<Edge, "a" | "b">, memberIds: ReadonlySet<string>): boolean {
  return !memberIds.has(edge.a) || !memberIds.has(edge.b);
}

/** How many groups a history row saw before and after it (a merge: 2 -> 1, a split: 1 -> 2...). */
export function groupsChange(row: Pick<HistoryRow, "before" | "after">): {
  before: number;
  after: number;
} {
  const count = (side: Record<string, unknown>) => {
    const clusters = side?.clusters;
    return clusters && typeof clusters === "object" ? Object.keys(clusters).length : 0;
  };
  return { before: count(row.before), after: count(row.after) };
}

/** The reasons of the waiting suggestions, with how many each (a filter chip each). */
export function reasonCounts(items: readonly Suggestion[]): { reason: string; n: number }[] {
  const counts = new Map<string, number>();
  for (const s of items) counts.set(s.edge.reason, (counts.get(s.edge.reason) ?? 0) + 1);
  return [...counts.entries()]
    .map(([reason, n]) => ({ reason, n }))
    .sort((x, y) => y.n - x.n || x.reason.localeCompare(y.reason));
}

/** What a moderator typed to find a group: nothing to ask for blanks and single letters. */
export function searchable(q: string): boolean {
  return q.trim().length >= 2;
}

/** A value to link: a number has digits enough, a store link has a dot or a slash. */
export function linkValueOk(type: LinkType, value: string): boolean {
  const v = value.trim();
  if (type === "phone") {
    const digits = v.replace(/\D/g, "");
    return /^\+?[\d\s().-]+$/.test(v) && digits.length >= 8 && digits.length <= 15;
  }
  return v.length >= 3 && v.length <= 512 && /[./@]/.test(v);
}

/** The page of one group (the "Groupes" part, the group opened). */
export function groupHref(clusterId: string): string {
  return `${moderationHref("identity")}?part=groups&cluster=${encodeURIComponent(clusterId)}`;
}

/** A claim's state, for the claims about a group (words: `claimStatuses.<id>`). */
export const CLAIM_STATUSES = [
  "submitted",
  "awaiting_response",
  "disputed",
  "resolved_by_agreement",
  "unanswered",
  "closed_by_moderation",
  "removed_by_moderation",
] as const;
