import type { IconName } from "@/components/ui";
import { moderationHref, postHref, productHref } from "@/lib/routes";

export const AI_PARTS = [
  "overview",
  "predictions",
  "models",
  "watcher",
  "glossary",
  "router",
] as const;
export type AiPart = (typeof AI_PARTS)[number];

export function partOf(value: string | null | undefined): AiPart {
  return (AI_PARTS as readonly string[]).includes(value ?? "") ? (value as AiPart) : "overview";
}

export const KEY_ACTIONS = [
  "next",
  "prev",
  "open",
  "close",
  "try",
  "copy",
  "resolve",
  "run",
  "versions",
  "examples",
  "search",
  "new",
  "confirm",
] as const;
export type KeyAction = (typeof KEY_ACTIONS)[number];

export interface Shortcut {
  key: string;
  label: string;
  action: KeyAction;
}

const MOVE: readonly Shortcut[] = [
  { key: "j", label: "J", action: "next" },
  { key: "k", label: "K", action: "prev" },
  { key: "Enter", label: "↵", action: "open" },
  { key: "Escape", label: "Esc", action: "close" },
];

export const SHORTCUTS: Record<AiPart, readonly Shortcut[]> = {
  overview: [],
  predictions: [
    ...MOVE,
    { key: "t", label: "T", action: "try" },
    { key: "c", label: "C", action: "copy" },
  ],
  models: [
    ...MOVE,
    { key: "1", label: "1", action: "versions" },
    { key: "2", label: "2", action: "try" },
    { key: "3", label: "3", action: "examples" },
  ],
  watcher: [
    ...MOVE,
    { key: "r", label: "R", action: "resolve" },
    { key: "u", label: "U", action: "run" },
  ],
  glossary: [
    ...MOVE,
    { key: "/", label: "/", action: "search" },
    { key: "n", label: "N", action: "new" },
    { key: "a", label: "A", action: "confirm" },
  ],
  router: [],
};

export function actionOfKey(part: AiPart, key: string): KeyAction | null {
  const k = key.length === 1 ? key.toLowerCase() : key;
  return SHORTCUTS[part].find((s) => s.key === k)?.action ?? null;
}

export function neighbour(
  ids: readonly string[],
  current: string | null,
  step: number,
): string | null {
  if (!ids.length) return null;
  const at = current ? ids.indexOf(current) : -1;
  if (at === -1) return ids[0]!;
  return ids[Math.min(ids.length - 1, Math.max(0, at + step))]!;
}

export function nextAfter(ids: readonly string[], current: string): string | null {
  const at = ids.indexOf(current);
  if (at === -1) return ids[0] ?? null;
  return ids[at + 1] ?? ids[at - 1] ?? null;
}

export const AGE_HOURS = { warn: 4, late: 24 } as const;
export type AgeTone = "fresh" | "warn" | "late";

export function ageTone(
  iso: string,
  now: number,
  hours: { warn: number; late: number } = AGE_HOURS,
): AgeTone {
  const h = (now - Date.parse(iso)) / 3_600_000;
  if (!Number.isFinite(h)) return "fresh";
  if (h >= hours.late) return "late";
  if (h >= hours.warn) return "warn";
  return "fresh";
}

export const AGE_CLASS: Record<AgeTone, string> = {
  fresh: "text-faint",
  warn: "text-warn-text",
  late: "text-red-text",
};

export const SOURCES = ["internal", "external", "rules"] as const;
export type Source = (typeof SOURCES)[number];

export const SOURCE_LOOK: Record<Source, { color: string }> = {
  internal: { color: "var(--step-mint)" },
  external: { color: "var(--step-blue)" },
  rules: { color: "var(--step-amber)" },
};

export const AI_ERROR_CODES = [
  "not_enough_data",
  "model_not_found",
  "model_version_not_found",
  "invalid_label",
  "invalid_text",
  "invalid_term",
  "already_resolved",
] as const;

export const TASKS = [
  "claim_type",
  "claim_checks",
  "accusation",
  "help_intent",
  "community_photo",
  "evidence_read",
  "summarize_claim",
  "translate",
  "assistant",
  "watcher_briefing",
  "claim_brief",
  "community_price",
  "name_masks",
  "claim_type_prefill",
  "community_suggest",
  "derja_normalize",
  "feed_personalize",
  "help_answer",
  "label_hint",
  "queue_priority",
  "similar_question",
  "accusation_flag",
  "claim_type_record",
  "evidence_summary",
  "fast_track",
  "outcome",
  "sanction",
] as const;

export const MODEL_LABELS = {
  claim_type: [
    "cod_not_remitted",
    "delivery_bad_behavior",
    "delivery_delay",
    "different_product",
    "extra_fees_demanded",
    "fake_delivery_attempt",
    "fake_listing",
    "no_communication",
    "paid_not_received",
    "parcel_damaged",
    "parcel_lost",
    "parcel_tampered",
    "preorder_not_delivered",
    "refused_on_delivery",
    "return_lost",
    "return_manipulation",
    "wrong_variant",
  ],
  accusation: ["accusation", "insult", "neutral"],
  help_intent: [
    "account",
    "ai_role",
    "appeal",
    "buying_tips",
    "check_phone",
    "check_store",
    "claim_process",
    "communities",
    "delete_claim",
    "delivery",
    "evidence",
    "file_claim",
    "greeting",
    "my_status",
    "order_book",
    "original_photos",
    "outcomes",
    "privacy",
    "ratings",
    "reply_claim",
    "report_buyer",
    "resolve_agreement",
    "thanks",
    "tiers",
    "trust_card",
    "under_final_review",
    "verify_store",
  ],
  label_hint: ["label_words", "none"],
  community_photo: ["photo_seen_elsewhere"],
  fast_track: ["fast_track", "leave_for_moderator"],
} as const;
export type LabelGroup = keyof typeof MODEL_LABELS;

export function labelGroupOf(task: string): LabelGroup | null {
  if (task.startsWith("claim_type")) return "claim_type";
  if (task.startsWith("accusation")) return "accusation";
  if (task === "help_intent") return "help_intent";
  if (task === "label_hint") return "label_hint";
  if (task === "community_photo") return "community_photo";
  if (task === "fast_track") return "fast_track";
  return null;
}

export function labelWordsGroup(task: string, label: string): LabelGroup | null {
  const group = labelGroupOf(task);
  return group && (MODEL_LABELS[group] as readonly string[]).includes(label) ? group : null;
}

export function answerSummary(
  task: string,
  output: Record<string, unknown> | null | undefined,
):
  | { key: "brief"; values: { d: number; m: number; q: number } }
  | { key: "masks"; values: { boxes: number; files: number } }
  | null {
  if (!output) return null;
  const count = (v: unknown) => (Array.isArray(v) ? v.length : 0);
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  if (task === "claim_brief" && ("missing" in output || "questions" in output))
    return {
      key: "brief",
      values: {
        d: count(output.differences),
        m: count(output.missing),
        q: count(output.questions),
      },
    };
  if (task === "name_masks" && "boxes" in output)
    return { key: "masks", values: { boxes: num(output.boxes), files: num(output.files) } };
  return null;
}

export const FACT_KEYS = [
  "missing",
  "questions",
  "differences",
  "boxes",
  "files",
  "per_file",
  "matches",
  "code",
  "model",
  "evidence_pending",
] as const;

export const MODEL_NAMES = ["claim_type", "accusation", "help_intent"] as const;

export function isModelTask(task: string): boolean {
  return (MODEL_NAMES as readonly string[]).includes(task);
}

export function targetHref(type: string | null | undefined, id: string | null | undefined) {
  if (!type || !id) return null;
  switch (type) {
    case "claim":
      return moderationHref("claims", id);
    case "evidence":
      return moderationHref("evidence", id);
    case "user":
      return moderationHref("users", id);
    case "post":
      return postHref(id);
    case "product":
      return productHref(id);
    default:
      return null;
  }
}

export const TARGET_TYPES = [
  "claim",
  "evidence",
  "post",
  "comment",
  "product",
  "user",
  "playground",
  "assistant_message",
] as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value.trim());
}

export { shortId } from "@/lib/ids";

export function evidenceIdsOf(output: unknown): string[] {
  const found = new Set<string>();
  const walk = (value: unknown, cited: boolean) => {
    if (typeof value === "string") {
      const v = value.trim().replace(/^\[|\]$/g, "");
      if (cited && isUuid(v)) found.add(v.toLowerCase());
      return;
    }
    if (Array.isArray(value)) {
      for (const v of value) walk(v, cited);
      return;
    }
    if (value && typeof value === "object") {
      for (const [k, v] of Object.entries(value)) walk(v, cited || /evidence|cites/i.test(k));
    }
  };
  walk(output, false);
  return [...found];
}

export interface Score {
  label: string;
  score: number;
}

export function scoresOf(value: unknown): Score[] {
  let out: Score[] = [];
  if (Array.isArray(value)) {
    out = value
      .filter(
        (s): s is Score =>
          !!s && typeof (s as Score).label === "string" && typeof (s as Score).score === "number",
      )
      .map((s) => ({ label: s.label, score: s.score }));
  } else if (value && typeof value === "object") {
    out = Object.entries(value)
      .filter((e): e is [string, number] => typeof e[1] === "number")
      .map(([label, score]) => ({ label, score }));
  }
  return out.sort((a, b) => b.score - a.score);
}

export const CLAIM_CHECKS = [
  "target_in_evidence",
  "required_evidence",
  "evidence_not_reused",
  "reporter_in_good_standing",
  "facts_only_wording",
  "dates_consistent",
  "amount_in_evidence",
  "no_edit_signs",
  "type_confident",
  "screenshot_signs",
  "no_instruction_text",
  "filed_after_being_reported",
  "kind_matches",
  "dates_by_file",
] as const;

export interface CheckRow {
  code: string;
  passed: boolean | null;
}

export function checksOf(value: unknown): CheckRow[] {
  let rows: CheckRow[] = [];
  if (Array.isArray(value)) {
    rows = value
      .filter((c): c is { code: string; passed?: unknown } => !!c && typeof c.code === "string")
      .map((c) => ({ code: c.code, passed: typeof c.passed === "boolean" ? c.passed : null }));
  } else if (value && typeof value === "object") {
    rows = Object.entries(value).map(([code, passed]) => ({
      code,
      passed: typeof passed === "boolean" ? passed : null,
    }));
  }
  const order = (c: string) => {
    const i = (CLAIM_CHECKS as readonly string[]).indexOf(c);
    return i === -1 ? CLAIM_CHECKS.length : i;
  };
  return rows.sort((a, b) => order(a.code) - order(b.code));
}

export const OUTPUT_SHOWN = [
  "label",
  "scores",
  "explanation",
  "input_preview",
  "checks",
  "type_suggestion",
] as const;

export function restOf(output: Record<string, unknown> | null | undefined): [string, unknown][] {
  if (!output) return [];
  return Object.entries(output).filter(([k]) => !(OUTPUT_SHOWN as readonly string[]).includes(k));
}

export const BRIEF_LOG_CODES = {
  differences: ["amount_differs", "dates_far", "target_not_found", "respondent_amount"],
  missing: [
    "checks_not_run",
    "type_unknown",
    "required_kind",
    "no_amount",
    "processing",
    "no_text",
    "failed",
    "not_read",
    "target_file",
    "no_answer",
  ],
  questions: [
    "ask_target",
    "ask_kind",
    "ask_amount_source",
    "ask_amount",
    "ask_date",
    "ask_file_origin",
    "ask_original",
    "ask_clearer",
    "ask_rewording",
    "ask_agreed_amount",
  ],
} as const;

const BRIEF_LOG_ALL: readonly string[] = Object.values(BRIEF_LOG_CODES).flat();

export function briefLogCode(task: string, code: string): string | null {
  return task === "claim_brief" && BRIEF_LOG_ALL.includes(code) ? code : null;
}

export const TEACHER_REASONS = [
  "teacher_unread_images",
  "teacher_type_unconfirmed",
  "teacher_reads_type",
] as const;

export type TeacherReason =
  | { key: (typeof TEACHER_REASONS)[number] | "teacher_reads_none"; count: number; type: string }
  | { key: null; text: string };

export function teacherReasons(
  task: string,
  output: Record<string, unknown> | null | undefined,
): TeacherReason[] {
  if (task !== "fast_track" || !output) return [];
  const data = (output.data ?? {}) as Record<string, unknown>;
  const texts = Array.isArray(data.reasons) ? data.reasons.map(String) : [];
  const codes = Array.isArray(data.reason_codes)
    ? (data.reason_codes as unknown[]).filter(
        (c): c is { code: string; params?: Record<string, unknown> } =>
          !!c && typeof (c as { code?: unknown }).code === "string",
      )
    : [];
  if (codes.length !== texts.length) return texts.map((text) => ({ key: null, text }));
  return codes.map((c, i) => {
    const p = c.params ?? {};
    if (!(TEACHER_REASONS as readonly string[]).includes(c.code))
      return { key: null, text: texts[i] ?? c.code };
    const type = typeof p.type === "string" ? p.type : "";
    const key =
      c.code === "teacher_reads_type" && !type
        ? "teacher_reads_none"
        : (c.code as (typeof TEACHER_REASONS)[number]);
    return { key, count: typeof p.count === "number" ? p.count : 0, type };
  });
}

export function countsBy<T extends { count: number }>(
  rows: readonly T[],
  key: (row: T) => string,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows) out[key(r)] = (out[key(r)] ?? 0) + r.count;
  return out;
}

export function taskChips(counted: Record<string, number>, current: string | null): string[] {
  const seen = new Set<string>(Object.keys(counted).filter((k) => counted[k]! > 0));
  for (const k of TASKS) if (counted[k]) seen.add(k);
  if (current) seen.add(current);
  const order = (c: string) => {
    const i = (TASKS as readonly string[]).indexOf(c);
    return i === -1 ? TASKS.length : i;
  };
  return [...seen].sort((a, b) => order(a) - order(b) || a.localeCompare(b));
}

export const MODEL_TABS = ["versions", "try", "examples"] as const;
export type ModelTab = (typeof MODEL_TABS)[number];

export function modelTabOf(value: string | null | undefined): ModelTab {
  return (MODEL_TABS as readonly string[]).includes(value ?? "") ? (value as ModelTab) : "versions";
}

export const METRICS = [
  { key: "macro_f1", kind: "share" },
  { key: "accuracy", kind: "share" },
  { key: "confident_accuracy", kind: "share" },
  { key: "confident_share", kind: "share" },
  { key: "mean_confidence", kind: "share" },
  { key: "holdout", kind: "count" },
  { key: "classes", kind: "count" },
  { key: "samples_seed", kind: "count" },
  { key: "samples_real", kind: "count" },
  { key: "samples_silver", kind: "count" },
  { key: "features", kind: "count" },
  { key: "train_seconds", kind: "seconds" },
] as const;
export type MetricKey = (typeof METRICS)[number]["key"];

export const DIRECTIONS = ["buyer_to_seller", "seller_to_buyer", "to_delivery"] as const;
export const REPORTER_ROLES = ["buyer", "store"] as const;
export const TRY_MAX = 4000;
export const EXAMPLE_MIN = 3;
export const EXAMPLE_MAX = 2000;

export const NOTE_CODES = [
  "first_version",
  "activated",
  "kept_inactive",
  "no_new_data",
  "already_active",
] as const;
export type NoteCode = (typeof NOTE_CODES)[number];

export const TRAIN_EVENTS = ["first_use", "nightly", "dashboard", "command_line"] as const;
export type TrainEvent = (typeof TRAIN_EVENTS)[number];

export interface VersionNote {
  code: NoteCode;
  event: TrainEvent | null;
  rawEvent: string | null;
  f1: number | null;
  before: number | null;
  version: number | null;
}

export function versionNote(
  code: string | null | undefined,
  params: Record<string, unknown> | null | undefined,
): VersionNote | null {
  if (!code || !(NOTE_CODES as readonly string[]).includes(code)) return null;
  const p = params ?? {};
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const raw = typeof p.event === "string" && p.event ? p.event : null;
  const note: VersionNote = {
    code: code as NoteCode,
    event: raw && (TRAIN_EVENTS as readonly string[]).includes(raw) ? (raw as TrainEvent) : null,
    rawEvent: raw,
    f1: num(p.macro_f1),
    before: num(p.compared_macro_f1),
    version: num(p.compared_version),
  };
  if (
    (code === "activated" || code === "kept_inactive") &&
    (note.f1 == null || note.before == null)
  )
    return null;
  return note;
}

export function f1Delta(current: number | null | undefined, before: number | null | undefined) {
  if (current == null || before == null) return null;
  return Math.round((current - before) * 1000) / 10;
}

export const ALERT_STATUSES = ["open", "resolved", "all"] as const;
export type AlertStatus = (typeof ALERT_STATUSES)[number];

export function alertStatusOf(value: string | null | undefined): AlertStatus {
  return (ALERT_STATUSES as readonly string[]).includes(value ?? "")
    ? (value as AlertStatus)
    : "open";
}

type ModSectionId = "claims" | "community" | "system" | "users";

export const ALERT_KINDS: readonly { kind: string; icon: IconName; section: ModSectionId }[] = [
  { kind: "claim_spike", icon: "claims", section: "claims" },
  { kind: "sybil_filing", icon: "userCheck", section: "claims" },
  { kind: "vote_ring", icon: "users", section: "community" },
  { kind: "claims_backlog", icon: "clock", section: "claims" },
  { kind: "final_review_backlog", icon: "scale", section: "claims" },
  { kind: "content_backlog", icon: "bubbles", section: "community" },
  { kind: "outbox_failing", icon: "alert", section: "system" },
  { kind: "outbox_stuck", icon: "timer", section: "system" },
  { kind: "staff_access", icon: "shield", section: "system" },
];

export function alertKindLook(kind: string) {
  return ALERT_KINDS.find((k) => k.kind === kind) ?? null;
}

export const ALERT_DETAIL_KEYS = [
  "target",
  "carrier",
  "claims_24h",
  "baseline_per_day",
  "baseline_days",
  "accounts",
  "votes",
  "reactions_uncounted",
  "targets_recounted",
  "days",
  "new_accounts",
  "account_days",
  "window_hours",
  "claim_ids",
  "jobs",
  "by_type",
  "oldest_minutes",
  "waiting",
  "over_hours",
  "oldest_hours",
  "originals",
  "outside_case",
  "cases",
  "last_seen",
  "resolution_note",
  "auto_resolved",
] as const;

export const ALERT_DETAIL_ELSEWHERE = [
  "accounts",
  "claim_ids",
  "hint",
  "hint_code",
  "hint_params",
  "last_seen",
  "resolution_note",
  "auto_resolved",
] as const;

export const ALERT_HINTS = [{ code: "worker_not_running", kind: "outbox_stuck" }] as const;
export type AlertHintCode = (typeof ALERT_HINTS)[number]["code"];

export function alertHint(
  a: Pick<AlertLike, "kind" | "detail">,
): { code: AlertHintCode; command: string | null } | null {
  const d = a.detail ?? {};
  const params = (d.hint_params ?? {}) as Record<string, unknown>;
  const byCode = ALERT_HINTS.find((h) => h.code === d.hint_code);
  const byKind =
    typeof d.hint === "string" && d.hint ? ALERT_HINTS.find((h) => h.kind === a.kind) : undefined;
  const hint = byCode ?? (d.hint_code ? undefined : byKind);
  if (!hint) return null;
  const command =
    typeof params.command === "string" && params.command
      ? params.command
      : typeof d.hint === "string"
        ? (/\(([^()]+)\)\s*$/.exec(d.hint)?.[1] ?? null)
        : null;
  return { code: hint.code, command };
}

export interface AlertLike {
  id: string;
  kind: string;
  severity: string;
  subject_type: string | null;
  subject_id: string | null;
  detail: Record<string, unknown>;
  created_at: string;
  resolved_at: string | null;
}

export function sortAlerts<T extends AlertLike>(items: readonly T[], status: AlertStatus): T[] {
  const open = items.filter((a) => !a.resolved_at);
  const done = items.filter((a) => a.resolved_at);
  const byAge = (a: T, b: T) => Date.parse(a.created_at) - Date.parse(b.created_at);
  if (status === "open") return [...open].sort(byAge);
  if (status === "resolved") return [...done].sort((a, b) => byAge(b, a));
  return [...[...open].sort(byAge), ...[...done].sort((a, b) => byAge(b, a))];
}

export function alertCounts(items: readonly AlertLike[]) {
  const kinds: Record<string, number> = {};
  let open = 0;
  for (const a of items) {
    kinds[a.kind] = (kinds[a.kind] ?? 0) + 1;
    if (!a.resolved_at) open += 1;
  }
  return { open, resolved: items.length - open, all: items.length, kinds };
}

export function alertLinks(a: AlertLike): { claims: string[]; users: string[] } {
  const list = (v: unknown) => (Array.isArray(v) ? v.filter(isUuid) : []);
  const users = list(a.detail.accounts);
  if (a.subject_type === "user" && a.subject_id && !users.includes(a.subject_id))
    users.unshift(a.subject_id);
  return { claims: list(a.detail.claim_ids), users };
}

export function alertValues(a: Pick<AlertLike, "detail">) {
  const d = a.detail ?? {};
  const n = (k: string) => (typeof d[k] === "number" ? (d[k] as number) : 0);
  const s = (k: string) => (typeof d[k] === "string" ? (d[k] as string) : "");
  const len = (k: string) => (Array.isArray(d[k]) ? (d[k] as unknown[]).length : n(k));
  return {
    claims: n("claims_24h"),
    base: n("baseline_per_day"),
    days: n("baseline_days") || n("days") || n("account_days"),
    target: s("target") || s("carrier") || "—",
    accounts: len("accounts") || n("new_accounts"),
    votes: n("votes"),
    uncounted: n("reactions_uncounted"),
    hours: n("window_hours") || n("over_hours"),
    jobs: n("jobs"),
    minutes: n("oldest_minutes"),
    waiting: n("waiting"),
    oldest: n("oldest_hours"),
    originals: n("originals"),
    outside: n("outside_case"),
    cases: n("cases"),
  };
}

export const WEAK_F1 = 0.6;

export const RESOLVE_REASONS = [
  "checked",
  "claims_reviewed",
  "accounts_checked",
  "jobs_restarted",
  "expected",
] as const;
export const NOTE_MIN = 5;
export const NOTE_MAX = 1000;

export const TERM_STATES = ["all", "active", "suggested"] as const;
export type TermState = (typeof TERM_STATES)[number];

export function termStateOf(value: string | null | undefined): TermState {
  return (TERM_STATES as readonly string[]).includes(value ?? "") ? (value as TermState) : "all";
}

export function activeParam(state: TermState): boolean | undefined {
  return state === "active" ? true : state === "suggested" ? false : undefined;
}

export const TERM_CATEGORIES = [
  "payment",
  "delivery",
  "order",
  "product",
  "platform",
  "communication",
  "status",
  "time",
  "evidence",
  "people",
  "warning",
  "label",
  "insult",
] as const;

export const CATEGORY_PATTERN = /^[a-z_]{2,32}$/;
export const TERM_MAX = 64;
export const MEANING_MAX = 300;

export function categoryChips(counted: Record<string, number>): string[] {
  const seen = new Set<string>([...TERM_CATEGORIES, ...Object.keys(counted)]);
  const order = (c: string) => {
    const i = (TERM_CATEGORIES as readonly string[]).indexOf(c);
    return i === -1 ? TERM_CATEGORIES.length : i;
  };
  return [...seen].sort((a, b) => order(a) - order(b) || a.localeCompare(b));
}

export const ROUTER_DAYS = [7, 14, 30, 90] as const;
export const ROUTER_DEFAULT_DAYS = 14;

export const ENGINES = [
  { id: "local", color: "var(--step-mint)" },
  { id: "teacher", color: "var(--step-blue)" },
  { id: "rules", color: "var(--step-amber)" },
] as const;
export type EngineId = (typeof ENGINES)[number]["id"];

export const RISKS = ["low", "medium", "high"] as const;
export const RISK_CHIP: Record<(typeof RISKS)[number], "neutral" | "warn" | "accent"> = {
  low: "neutral",
  medium: "warn",
  high: "accent",
};

export const ROUTER_SETTINGS = [
  { key: "ai_teacher_sample_rate", kind: "share" },
  { key: "ai_teacher_trust_confidence", kind: "share" },
  { key: "ai_teacher_trust_agreement", kind: "share" },
  { key: "ai_teacher_trust_min_items", kind: "count" },
  { key: "ai_teacher_window_days", kind: "days" },
  { key: "ai_silver_label_weight", kind: "times" },
] as const;

export function engineShares(e: { local: number; teacher: number; rules: number }) {
  const total = e.local + e.teacher + e.rules;
  return ENGINES.map((x) => ({
    id: x.id,
    color: x.color,
    n: e[x.id],
    share: total ? e[x.id] / total : 0,
  }));
}

export const FEEDBACK_SIGNALS = [
  "training_example",
  "teacher_label",
  "ai_route",
  "assistant_helpful",
  "assistant_unhelpful",
  "not_interested",
  "not_interested_undo",
  "instruction_text",
  "finding_verdict",
] as const;

export const TRIPWIRE_PLACES = ["claim", "entry", "evidence", "post", "comment"] as const;

export const FAST_TRACK_KEYS = [
  "analyzed",
  "fast_tracked",
  "awaiting_final_review",
  "confirmed",
  "pulled_back",
  "fast_tracked_7d",
] as const;

export function statOf(stats: Record<string, unknown> | null | undefined, key: string): number {
  const v = stats?.[key];
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

export function mapOf(
  stats: Record<string, unknown> | null | undefined,
  key: string,
): Record<string, number> {
  const v = stats?.[key];
  if (!v || typeof v !== "object") return {};
  return Object.fromEntries(
    Object.entries(v as Record<string, unknown>).filter(
      (e): e is [string, number] => typeof e[1] === "number",
    ),
  );
}

export type BriefKey = "alerts" | "waiting" | "waitingOld" | "finalReview" | "reports" | "calm";

export interface BriefLine {
  key: BriefKey;
  n: number;
  extra?: number;
  kinds?: string[];
  section?: "claims" | "community" | "watcher";
}

export function briefLines(stats: Record<string, unknown> | null | undefined): BriefLine[] {
  const lines: BriefLine[] = [];
  const attention = statOf(stats, "open_attention_alerts");
  if (attention) {
    const kinds = [
      ...new Set(
        Object.keys(mapOf(stats, "open_alerts"))
          .filter((k) => k.endsWith(":attention"))
          .map((k) => k.split(":")[0]!),
      ),
    ].sort();
    lines.push({ key: "alerts", n: attention, kinds, section: "watcher" });
  }
  const waiting = statOf(stats, "claims_waiting_review");
  if (waiting) {
    const oldest = stats?.oldest_waiting_hours;
    lines.push(
      typeof oldest === "number"
        ? { key: "waitingOld", n: waiting, extra: oldest, section: "claims" }
        : { key: "waiting", n: waiting, section: "claims" },
    );
  }
  const final = statOf(stats, "waiting_final_review");
  if (final) lines.push({ key: "finalReview", n: final, section: "claims" });
  const reports = mapOf(stats, "open_content_reports");
  const total = Object.values(reports).reduce((n, v) => n + v, 0);
  if (total) lines.push({ key: "reports", n: total, extra: reports.ai ?? 0, section: "community" });
  if (!lines.length) lines.push({ key: "calm", n: 0 });
  return lines;
}

export const BRIEF_ITEM_CODES = [
  "alerts_attention",
  "claims_waiting",
  "final_review_waiting",
  "content_reports",
  "calm",
  "last_24h",
] as const;

export function briefLinesOf(
  items: readonly { code: string; params?: Record<string, unknown> | null }[] | null | undefined,
  stats: Record<string, unknown> | null | undefined,
): BriefLine[] {
  if (!items?.length) return briefLines(stats);
  const lines: BriefLine[] = [];
  for (const { code, params } of items) {
    const p = params ?? {};
    const n = typeof p.n === "number" && Number.isFinite(p.n) ? p.n : 0;
    if (code === "alerts_attention") {
      const kinds = Array.isArray(p.kinds) ? p.kinds.filter((k) => typeof k === "string") : [];
      lines.push({ key: "alerts", n, kinds, section: "watcher" });
    } else if (code === "claims_waiting") {
      lines.push(
        typeof p.oldest_hours === "number"
          ? { key: "waitingOld", n, extra: p.oldest_hours, section: "claims" }
          : { key: "waiting", n, section: "claims" },
      );
    } else if (code === "final_review_waiting") {
      lines.push({ key: "finalReview", n, section: "claims" });
    } else if (code === "content_reports") {
      const ai = typeof p.ai === "number" ? p.ai : 0;
      lines.push({ key: "reports", n, extra: ai, section: "community" });
    } else if (code === "calm") {
      lines.push({ key: "calm", n: 0 });
    }
  }
  return lines.length ? lines : [{ key: "calm", n: 0 }];
}

export function isForbidden(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { status?: unknown; code?: unknown };
  return e.status === 403 || e.code === "forbidden" || e.code === "admin_only";
}

export function isAdmin(role: string | null | undefined): boolean {
  return role === "admin";
}
