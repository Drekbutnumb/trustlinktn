import type { IconName } from "@/components/ui";
import type { components } from "@/lib/api";
import { scanReportHref, storeHref } from "@/lib/routes";

export type Account = components["schemas"]["UserOut"];
export type Sanction = components["schemas"]["SanctionOut"];
export type AccountStore = components["schemas"]["UserStoreOut"];
export type AuditRow = components["schemas"]["AuditOut"];
export type StaffAppeal = components["schemas"]["StaffAppealOut"];
export type SanctionKind = components["schemas"]["SanctionIn"]["kind"];
export type Role = components["schemas"]["RoleIn"]["role"];

export const PARTS = [
  { id: "facts", icon: "list", adminOnly: false },
  { id: "sanctions", icon: "scale", adminOnly: false },
  { id: "access", icon: "padlock", adminOnly: false },
  { id: "history", icon: "clock", adminOnly: true },
] as const satisfies readonly { id: string; icon: IconName; adminOnly: boolean }[];

export type PartId = (typeof PARTS)[number]["id"];

export function partOf(raw: string | null | undefined, isAdmin: boolean): PartId {
  const found = PARTS.find((p) => p.id === raw && (isAdmin || !p.adminOnly));
  return found ? found.id : PARTS[0].id;
}

export const SANCTION_KINDS = [
  { id: "filing_suspended", icon: "claims", adminOnly: false },
  { id: "lookups_suspended", icon: "search", adminOnly: false },
  { id: "account_suspended", icon: "padlock", adminOnly: true },
] as const satisfies readonly { id: SanctionKind; icon: IconName; adminOnly: boolean }[];

export const NAMED_SANCTION_KINDS: readonly string[] = [
  ...SANCTION_KINDS.map((k) => k.id),
  "buyer_checks_revoked",
];

export const DURATIONS: readonly (number | null)[] = [1, 3, 7, 30, 90, null];
export const MAX_DAYS = 3650;
export const REASON_MIN = 5;
export const REASON_MAX = 1000;

export const SOURCES = ["staff", "strikes"] as const;

export type SanctionState = "active" | "scheduled" | "ended" | "lifted";

export function sanctionState(s: Sanction, now: number): SanctionState {
  if (s.lifted_at) return "lifted";
  if (Date.parse(s.starts_at) > now) return "scheduled";
  if (s.ends_at && Date.parse(s.ends_at) <= now) return "ended";
  return "active";
}

export const SANCTION_FILTERS = [
  { id: "all", keep: (_: SanctionState) => true },
  { id: "active", keep: (s: SanctionState) => s === "active" || s === "scheduled" },
  { id: "ended", keep: (s: SanctionState) => s === "ended" || s === "lifted" },
] as const;

export type SanctionFilter = (typeof SANCTION_FILTERS)[number]["id"];

export function filterSanctions(
  list: readonly Sanction[],
  filter: SanctionFilter,
  now: number,
): Sanction[] {
  const f = SANCTION_FILTERS.find((x) => x.id === filter) ?? SANCTION_FILTERS[0];
  return list.filter((s) => f.keep(sanctionState(s, now)));
}

export function sanctionCounts(
  list: readonly Sanction[],
  now: number,
): Record<SanctionFilter, number> {
  return Object.fromEntries(
    SANCTION_FILTERS.map((f) => [f.id, filterSanctions(list, f.id, now).length]),
  ) as Record<SanctionFilter, number>;
}

export function isStaffRole(role: string | null | undefined): boolean {
  return role === "moderator" || role === "admin";
}

export type Permission = "ok" | "self" | "adminOnly";

export function sanctionPermission(
  actor: { id: string; role: string },
  target: { id: string; role: string },
  kind: string,
): Permission {
  if (actor.id === target.id) return "self";
  if (actor.role === "admin") return "ok";
  const kindOk = SANCTION_KINDS.some((k) => k.id === kind && !k.adminOnly);
  return kindOk && !isStaffRole(target.role) ? "ok" : "adminOnly";
}

export function allowedKinds(
  actor: { id: string; role: string },
  target: { id: string; role: string },
): SanctionKind[] {
  return SANCTION_KINDS.filter(
    (k) =>
      (actor.role === "admin" || !k.adminOnly) && sanctionPermission(actor, target, k.id) === "ok",
  ).map((k) => k.id);
}

export const READY_REASONS = {
  sanction: ["unsupported_claims", "edited_evidence", "lookup_burst", "repeat_messages"],
  lift: ["appeal_reviewed", "set_by_mistake", "new_facts", "ended_early"],
  freePhone: ["number_reassigned", "owner_returns", "ticket_checked"],
  reveal: ["ticket_identity", "authority_request", "number_check"],
} as const;

export type ReasonGroup = keyof typeof READY_REASONS;

export function reasonOk(text: string): boolean {
  const n = text.trim().length;
  return n >= REASON_MIN && n <= REASON_MAX;
}

export const ROLES = ["user", "moderator", "admin"] as const satisfies readonly Role[];

export const ROLE_CHIP: Record<string, "neutral" | "strong"> = {
  user: "neutral",
  moderator: "strong",
  admin: "strong",
};

export const STATUSES = ["active", "suspended", "deleted"] as const;

export const STATUS_DOT: Record<string, string> = {
  active: "bg-muted",
  suspended: "bg-red",
  deleted: "bg-faint",
};

export const CLAIM_STATUSES = [
  { id: "submitted", open: true },
  { id: "awaiting_response", open: true },
  { id: "disputed", open: true },
  { id: "resolved_by_agreement", open: false },
  { id: "unanswered", open: false },
  { id: "closed_by_moderation", open: false },
  { id: "removed_by_moderation", open: false },
] as const;

export function claimRows(filed: Record<string, number>): { status: string; n: number }[] {
  const known: string[] = CLAIM_STATUSES.map((s) => s.id);
  const rows = CLAIM_STATUSES.filter((s) => (filed[s.id] ?? 0) > 0).map((s) => ({
    status: s.id as string,
    n: filed[s.id] ?? 0,
  }));
  const other = Object.entries(filed)
    .filter(([k, n]) => !known.includes(k) && n > 0)
    .map(([status, n]) => ({ status, n }));
  return [...rows, ...other];
}

export function claimsTotal(filed: Record<string, number>): number {
  return Object.values(filed).reduce((a, b) => a + b, 0);
}

export function claimsOpen(filed: Record<string, number>): number {
  return CLAIM_STATUSES.filter((s) => s.open).reduce((a, s) => a + (filed[s.id] ?? 0), 0);
}

export function isKnownClaimStatus(status: string): boolean {
  return CLAIM_STATUSES.some((s) => s.id === status);
}

export const LANGUAGES = ["fr", "ar", "en"] as const;

export const THRESHOLDS = {
  credibilityLow: 0.3,
  credibilityWatch: 0.45,
  strikesWatch: 1,
  strikesHigh: 3,
  inactiveDays: 90,
  appealWarnHours: 24,
  appealRedHours: 72,
} as const;

export type Tone = "normal" | "warn" | "red";

export function credibilityTone(c: number): Tone {
  if (c < THRESHOLDS.credibilityLow) return "red";
  if (c < THRESHOLDS.credibilityWatch) return "warn";
  return "normal";
}

export function strikesTone(n: number): Tone {
  if (n >= THRESHOLDS.strikesHigh) return "red";
  if (n >= THRESHOLDS.strikesWatch) return "warn";
  return "normal";
}

export function ageTone(since: string, now: number): Tone {
  const hours = (now - Date.parse(since)) / 3_600_000;
  if (hours >= THRESHOLDS.appealRedHours) return "red";
  if (hours >= THRESHOLDS.appealWarnHours) return "warn";
  return "normal";
}

export function isInactive(lastActive: string | null, now: number): boolean {
  if (!lastActive) return true;
  return now - Date.parse(lastActive) > THRESHOLDS.inactiveDays * 86_400_000;
}

export const TONE_TEXT: Record<Tone, string> = {
  normal: "text-text",
  warn: "text-text",
  red: "text-red-text",
};

export function storeLinks(s: AccountStore): {
  page: string | null;
  external: string | null;
  check: string | null;
} {
  if (s.verification_kind === "native" || s.platform === "trustlinktn") {
    return { page: s.handle ? storeHref(s.handle) : null, external: null, check: null };
  }
  return { page: null, external: s.url, check: scanReportHref(s.url) };
}

export function storeLapsed(s: AccountStore, now: number): boolean {
  return s.valid_until !== null && Date.parse(s.valid_until) <= now;
}

export const AUDIT_ACTIONS = [
  { prefix: "sanction.impose.", key: "impose" },
  { prefix: "sanction.lift.", key: "lift" },
  { prefix: "sanction.expired.", key: "expired" },
  { prefix: "user.reveal_phone", key: "reveal" },
  { prefix: "user.set_role", key: "role" },
  { prefix: "user.sign_out_everywhere", key: "signOut" },
  { prefix: "user.free_phone", key: "freePhone" },
] as const;

export type AuditKey = (typeof AUDIT_ACTIONS)[number]["key"];

export function auditKey(action: string): AuditKey | null {
  return AUDIT_ACTIONS.find((a) => action.startsWith(a.prefix))?.key ?? null;
}

export function auditKind(action: string): string | null {
  const m = /^sanction\.(?:impose|lift|expired)\.(.+)$/.exec(action);
  return m ? m[1]! : null;
}

export function auditFacts(detail: Record<string, unknown> | null | undefined): {
  reason: string | null;
  from: string | null;
  to: string | null;
  days: number | null;
  sessions: number | null;
  sanctionId: string | null;
} {
  const d = detail ?? {};
  const str = (v: unknown) => (typeof v === "string" && v ? v : null);
  const num = (v: unknown) => (typeof v === "number" ? v : null);
  return {
    reason: str(d.reason),
    from: str(d.from),
    to: str(d.to),
    days: num(d.days),
    sessions: num(d.sessions),
    sanctionId: str(d.sanction_id),
  };
}

export const AUDIT_PAGE = 30;

export * from "./data-list";
