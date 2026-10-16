/**
 * Moderation › Comptes, as data: the parts of an account page, the sanction kinds and durations the
 * API takes, the ready reasons, the shortcuts, the thresholds of the colours, the audit actions the
 * history names. Adding one of them = adding one item here (+ its words in messages/mod-users.json).
 * Pure functions only (tested in __tests__/data.test.ts); the API calls are in api.ts.
 */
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

/* ---------------------------------------------------------------- parts of the account page */

/** The parts of an account page (the frame's segmented buttons, kept in `?part=`). */
export const PARTS = [
  { id: "facts", icon: "list", adminOnly: false },
  { id: "sanctions", icon: "scale", adminOnly: false },
  { id: "access", icon: "padlock", adminOnly: false },
  { id: "history", icon: "clock", adminOnly: true },
] as const satisfies readonly { id: string; icon: IconName; adminOnly: boolean }[];

export type PartId = (typeof PARTS)[number]["id"];

/** The part asked for in the address, if the viewer may open it; else the first one. */
export function partOf(raw: string | null | undefined, isAdmin: boolean): PartId {
  const found = PARTS.find((p) => p.id === raw && (isAdmin || !p.adminOnly));
  return found ? found.id : PARTS[0].id;
}

/* ---------------------------------------------------------------- sanctions */

/** The kinds `POST /moderation/users/{id}/sanctions` takes; `adminOnly`: a moderator never sees it. */
export const SANCTION_KINDS = [
  { id: "filing_suspended", icon: "claims", adminOnly: false },
  { id: "lookups_suspended", icon: "search", adminOnly: false },
  { id: "account_suspended", icon: "padlock", adminOnly: true },
] as const satisfies readonly { id: SanctionKind; icon: IconName; adminOnly: boolean }[];

/**
 * Every sanction kind a moderator may read on an account, with a name: the ones above (imposed here)
 * and `buyer_checks_revoked` (imposed from "Rapports acheteurs", lifted here like the others).
 */
export const NAMED_SANCTION_KINDS: readonly string[] = [
  ...SANCTION_KINDS.map((k) => k.id),
  "buyer_checks_revoked",
];

/** Ready durations in days; `null` = until a moderator lifts it (the API's empty `days`). */
export const DURATIONS: readonly (number | null)[] = [1, 3, 7, 30, 90, null];
export const MAX_DAYS = 3650;
export const REASON_MIN = 5;
export const REASON_MAX = 1000;

/** Where a sanction comes from (`SanctionOut.source`); another code shows as it is. */
export const SOURCES = ["staff", "strikes"] as const;

export type SanctionState = "active" | "scheduled" | "ended" | "lifted";

/** Same rule as the backend's `is_active`: not lifted, started, not ended. */
export function sanctionState(s: Sanction, now: number): SanctionState {
  if (s.lifted_at) return "lifted";
  if (Date.parse(s.starts_at) > now) return "scheduled";
  if (s.ends_at && Date.parse(s.ends_at) <= now) return "ended";
  return "active";
}

/** The filters of the sanctions history, with what each keeps. */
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

/* ---------------------------------------------------------------- who may do what */

export function isStaffRole(role: string | null | undefined): boolean {
  return role === "moderator" || role === "admin";
}

export type Permission = "ok" | "self" | "adminOnly";

/**
 * The backend's `_check_actor` (app/services/sanctions.py), so the page never offers a button the
 * API refuses: nobody sanctions themselves; a moderator only gives filing / lookup suspensions, and
 * only to a member who is not staff. The API still decides (`403 admin_only`, `403 self_sanction`).
 */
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

/** The kinds this viewer may give this account (a moderator never sees the admin-only ones). */
export function allowedKinds(
  actor: { id: string; role: string },
  target: { id: string; role: string },
): SanctionKind[] {
  return SANCTION_KINDS.filter(
    (k) =>
      (actor.role === "admin" || !k.adminOnly) && sanctionPermission(actor, target, k.id) === "ok",
  ).map((k) => k.id);
}

/* ---------------------------------------------------------------- ready reasons */

/**
 * Ready reasons for each written decision: the moderator picks one, then edits the words. Facts
 * only, never a label. `reveal` is for the admin's own note: the API takes no reason there (the
 * audit log keeps who and when).
 */
export const READY_REASONS = {
  sanction: ["unsupported_claims", "edited_evidence", "lookup_burst", "repeat_messages"],
  lift: ["appeal_reviewed", "set_by_mistake", "new_facts", "ended_early"],
  freePhone: ["number_reassigned", "owner_returns", "ticket_checked"],
  reveal: ["ticket_identity", "authority_request", "number_check"],
} as const;

export type ReasonGroup = keyof typeof READY_REASONS;

/** A written reason the API accepts: 5 to 1000 characters once trimmed. */
export function reasonOk(text: string): boolean {
  const n = text.trim().length;
  return n >= REASON_MIN && n <= REASON_MAX;
}

/* ---------------------------------------------------------------- roles, statuses, claims */

export const ROLES = ["user", "moderator", "admin"] as const satisfies readonly Role[];

/** The chip of a role and of an account status (Chip variants). */
export const ROLE_CHIP: Record<string, "neutral" | "strong"> = {
  user: "neutral",
  moderator: "strong",
  admin: "strong",
};

export const STATUSES = ["active", "suspended", "deleted"] as const;

/** The dot of a status chip (a neutral outline with its text): red for a suspended account. */
export const STATUS_DOT: Record<string, string> = {
  active: "bg-muted",
  suspended: "bg-red",
  deleted: "bg-faint",
};

/** The claim statuses (`claims.status`), in the order of a dispute's life; `open` = still running. */
export const CLAIM_STATUSES = [
  { id: "submitted", open: true },
  { id: "awaiting_response", open: true },
  { id: "disputed", open: true },
  { id: "resolved_by_agreement", open: false },
  { id: "unanswered", open: false },
  { id: "closed_by_moderation", open: false },
  { id: "removed_by_moderation", open: false },
] as const;

/** `claims_filed` (by status) as rows in the life order; a status this list lacks comes last. */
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

/** The account's language (`UserOut.language`). */
export const LANGUAGES = ["fr", "ar", "en"] as const;

/* ---------------------------------------------------------------- thresholds (colours) */

export const THRESHOLDS = {
  /** Credibility (0..1): under `low` red, under `watch` amber. */
  credibilityLow: 0.3,
  credibilityWatch: 0.45,
  /** Strikes: from `watch` amber, from `high` red (the backend's default suspension limit is 3). */
  strikesWatch: 1,
  strikesHigh: 3,
  /** Days without activity before "inactive" shows. */
  inactiveDays: 90,
  /** Hours an appeal has waited before amber / red. */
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

/** The text colour of a tone (token utilities): red past the limit, never amber. */
export const TONE_TEXT: Record<Tone, string> = {
  normal: "text-text",
  warn: "text-text",
  red: "text-red-text",
};

/* ---------------------------------------------------------------- stores */

/**
 * The links of a store of the account: its page on TrustLinkTN (a store born here: platform
 * `trustlinktn`, the handle is the slug), its page elsewhere, and the public scan of that link.
 */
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

/** A verification that lapsed (`valid_until` in the past); `null` never expires. */
export function storeLapsed(s: AccountStore, now: number): boolean {
  return s.valid_until !== null && Date.parse(s.valid_until) <= now;
}

/* ---------------------------------------------------------------- audit history */

/** The audit actions about an account, by prefix, and the words each one takes. */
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

/** The sanction kind at the end of `sanction.impose.<kind>` (or lift / expired). */
export function auditKind(action: string): string | null {
  const m = /^sanction\.(?:impose|lift|expired)\.(.+)$/.exec(action);
  return m ? m[1]! : null;
}

/** The facts of an audit row's `detail` worth showing (text only, never a whole object). */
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

// The left list, the keys and the ids (data-list.ts), from the same entry.
export * from "./data-list";
