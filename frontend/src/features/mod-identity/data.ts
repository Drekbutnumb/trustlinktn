import type { IconName } from "@/components/ui";
import type { AgeThresholds } from "@/features/mod-stores";
import { moderationHref } from "@/lib/routes";

import type { Cluster, Edge, HistoryRow, Member, Suggestion } from "./api";

export const PARTS = ["suggestions", "groups"] as const;
export type Part = (typeof PARTS)[number];

export function partOf(value: string | null | undefined): Part {
  return (PARTS as readonly string[]).includes(value ?? "") ? (value as Part) : "suggestions";
}

const DAY_MS = 86_400_000;

export const AGE: AgeThresholds = { warn: 2 * DAY_MS, late: 7 * DAY_MS };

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

export const DECISIONS = ["confirm", "reject", "remove", "link"] as const;
export type DecisionId = (typeof DECISIONS)[number];

export const REASON_LIMITS = { min: 5, max: 1000 } as const;

export const READY_REASONS: Record<DecisionId, readonly string[]> = {
  confirm: ["sameNumber", "samePhotos", "sameOwner"],
  reject: ["stockPhoto", "otherPerson", "courierNumber"],
  remove: ["wrongLink", "recycledNumber", "courierNumber"],
  link: ["numberInBio", "samePayment", "ownerSaid"],
};

export const SHORTCUTS = [
  { keys: ["J", "K"], id: "move" },
  { keys: ["↵"], id: "open" },
  { keys: ["C"], id: "confirm" },
  { keys: ["X"], id: "reject" },
] as const;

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

export const EDGE_STATUSES = ["active", "suggested", "removed"] as const;
export const EDGE_DOT: Record<string, string> = {
  active: "bg-green",
  suggested: "bg-warn-text",
  removed: "bg-faint",
};

export const SOURCES = ["evidence", "image", "moderator", "demo", "claim", "listing"] as const;

export const ACTIONS = ["merge", "split", "link", "unlink", "confirm", "reject"] as const;

export const MATCHED_BY = ["id", "phone", "link", "handle", "store", "account"] as const;

export const LINK_TYPES = ["phone", "profile"] as const;
export type LinkType = (typeof LINK_TYPES)[number];

export const ERROR_CODES = [
  "edge_not_suggested",
  "edge_not_active",
  "already_linked",
  "self_link",
  "reason_required",
  "invalid_identifier",
  "invalid_phone",
] as const;

export function known<T extends string>(
  list: readonly T[],
  code: string | null | undefined,
): T | null {
  return code && (list as readonly string[]).includes(code) ? (code as T) : null;
}

const RECORDED_HANDLE = /@[^\s@]+$/;

export function memberTitle(m: Pick<Member, "display" | "page" | "store">): string {
  if (m.store?.name) return m.store.name;
  if (m.page?.handle) return RECORDED_HANDLE.exec(m.display)?.[0] ?? `@${m.page.handle}`;
  return m.display;
}

export function memberValue(m: Pick<Member, "display" | "value">): string {
  return m.value ?? m.display;
}

export function otherEnd(edge: Pick<Edge, "a" | "b">, id: string): string {
  return edge.a === id ? edge.b : edge.a;
}

export interface EdgeGroups {
  live: Edge[];
  waiting: Edge[];
  removed: Edge[];
}

export function edgeGroups(edges: readonly Edge[]): EdgeGroups {
  return {
    live: edges.filter((e) => e.status === "active"),
    waiting: edges.filter((e) => e.status === "suggested"),
    removed: edges.filter((e) => e.status === "removed"),
  };
}

export function membersById(cluster: Pick<Cluster, "members" | "neighbours">): Map<string, Member> {
  return new Map([...cluster.neighbours, ...cluster.members].map((m) => [m.id, m]));
}

export function leavesGroup(edge: Pick<Edge, "a" | "b">, memberIds: ReadonlySet<string>): boolean {
  return !memberIds.has(edge.a) || !memberIds.has(edge.b);
}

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

export function reasonCounts(items: readonly Suggestion[]): { reason: string; n: number }[] {
  const counts = new Map<string, number>();
  for (const s of items) counts.set(s.edge.reason, (counts.get(s.edge.reason) ?? 0) + 1);
  return [...counts.entries()]
    .map(([reason, n]) => ({ reason, n }))
    .sort((x, y) => y.n - x.n || x.reason.localeCompare(y.reason));
}

export function searchable(q: string): boolean {
  return q.trim().length >= 2;
}

export function linkValueOk(type: LinkType, value: string): boolean {
  const v = value.trim();
  if (type === "phone") {
    const digits = v.replace(/\D/g, "");
    return /^\+?[\d\s().-]+$/.test(v) && digits.length >= 8 && digits.length <= 15;
  }
  return v.length >= 3 && v.length <= 512 && /[./@]/.test(v);
}

export function groupHref(clusterId: string): string {
  return `${moderationHref("identity")}?part=groups&cluster=${encodeURIComponent(clusterId)}`;
}

export const CLAIM_STATUSES = [
  "submitted",
  "awaiting_response",
  "disputed",
  "resolved_by_agreement",
  "unanswered",
  "closed_by_moderation",
  "removed_by_moderation",
] as const;
