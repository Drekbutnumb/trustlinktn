import type { IconName } from "@/components/ui";
import type { Reference } from "@/lib/api";

import type { ClaimCase, ClaimSummary, QueueItem, QueueStage } from "./api";

export const STAGES: readonly QueueStage[] = [
  "submitted",
  "final_review",
  "disputed",
  "evidence_requested",
];

export const DEFAULT_STAGE: QueueStage = "submitted";

export const QUEUE_LIMIT = 200;

export const QUEUE_POLL_MS = 60_000;

export function asStage(value: string | null | undefined): QueueStage {
  return (STAGES as readonly string[]).includes(value ?? "")
    ? (value as QueueStage)
    : DEFAULT_STAGE;
}

export function countLabel(n: number | undefined, limit = QUEUE_LIMIT): string | undefined {
  if (n === undefined) return undefined;
  return n >= limit ? `${limit}+` : String(n);
}

export const AGE_THRESHOLDS_H = { warn: 24, late: 72 } as const;

export type AgeLevel = "fresh" | "warn" | "late";

export function ageLevel(
  fromIso: string,
  nowMs: number,
  thresholds: { warn: number; late: number } = AGE_THRESHOLDS_H,
): AgeLevel {
  const hours = (nowMs - Date.parse(fromIso)) / 3_600_000;
  if (!Number.isFinite(hours)) return "fresh";
  if (hours >= thresholds.late) return "late";
  if (hours >= thresholds.warn) return "warn";
  return "fresh";
}

export const AGE_TONE: Record<AgeLevel, string> = {
  fresh: "text-muted",
  warn: "text-warn-text",
  late: "text-red-text",
};

export function isLate(fromIso: string, nowMs: number): boolean {
  return ageLevel(fromIso, nowMs) === "late";
}

export function waitingSince(item: QueueItem, stage: QueueStage): string {
  if (stage === "evidence_requested" && item.more_evidence_requested_at)
    return item.more_evidence_requested_at;
  if (stage === "final_review" && item.fast_track.fast_tracked_at)
    return item.fast_track.fast_tracked_at;
  return item.claim.created_at;
}

export type BadgeTone = "neutral" | "strong" | "accent" | "green" | "warn" | "faint";

export interface BadgeDef {
  id: string;
  icon: IconName;
  tone: BadgeTone;
  count: (item: QueueItem) => number;
}

export const BADGES: readonly BadgeDef[] = [
  {
    id: "fast_track",
    icon: "sparkles",
    tone: "accent",
    count: (q) => (q.fast_track.fast_tracked_at || q.fast_track.final_review_pending ? 1 : 0),
  },
  { id: "label_words", icon: "alert", tone: "warn", count: (q) => q.label_words_found.length },
  { id: "reused", icon: "copy", tone: "warn", count: (q) => q.reused_evidence },
  { id: "ai_failed", icon: "info", tone: "warn", count: (q) => q.ai_failed_checks.length },
  { id: "unprocessed", icon: "clock", tone: "neutral", count: (q) => q.unprocessed_evidence },
  { id: "other_claims", icon: "claims", tone: "strong", count: (q) => q.other_claims_on_target },
  {
    id: "more_evidence",
    icon: "image",
    tone: "neutral",
    count: (q) => (q.more_evidence_requested_at ? 1 : 0),
  },
  { id: "assigned_me", icon: "userCheck", tone: "green", count: (q) => (q.assigned_to_me ? 1 : 0) },
  {
    id: "assigned_other",
    icon: "lock",
    tone: "faint",
    count: (q) => (q.assigned && !q.assigned_to_me ? 1 : 0),
  },
];

export function badgesOf(item: QueueItem): { def: BadgeDef; n: number }[] {
  return BADGES.map((def) => ({ def, n: def.count(item) })).filter((b) => b.n > 0);
}

export interface FilterDef {
  id: string;
  test: (item: QueueItem) => boolean;
}

const hasBadge = (id: string) => (item: QueueItem) =>
  (BADGES.find((b) => b.id === id)?.count(item) ?? 0) > 0;

export const FILTERS: readonly FilterDef[] = [
  { id: "all", test: () => true },
  { id: "unassigned", test: (q) => !q.assigned },
  { id: "label_words", test: hasBadge("label_words") },
  { id: "reused", test: hasBadge("reused") },
  { id: "ai_failed", test: hasBadge("ai_failed") },
  { id: "unprocessed", test: hasBadge("unprocessed") },
  { id: "other_claims", test: hasBadge("other_claims") },
  { id: "fast_track", test: hasBadge("fast_track") },
];

export function filterCounts(items: readonly QueueItem[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const f of FILTERS) out[f.id] = items.filter(f.test).length;
  return out;
}

export const SORTS = ["oldest", "newest", "evidence", "target"] as const;
export type SortId = (typeof SORTS)[number];

export function sortItems(
  items: readonly QueueItem[],
  sort: SortId,
  stage: QueueStage,
): QueueItem[] {
  const since = (q: QueueItem) => Date.parse(waitingSince(q, stage));
  const copy = [...items];
  switch (sort) {
    case "oldest":
      return copy.sort((a, b) => since(a) - since(b));
    case "newest":
      return copy.sort((a, b) => since(b) - since(a));
    case "evidence":
      return copy.sort((a, b) => b.evidence_count - a.evidence_count || since(a) - since(b));
    case "target":
      return copy.sort(
        (a, b) => b.other_claims_on_target - a.other_claims_on_target || since(a) - since(b),
      );
  }
}

function fold(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

export function matchesSearch(item: QueueItem, query: string): boolean {
  const q = fold(query.trim());
  if (!q) return true;
  const c = item.claim;
  return [c.title, c.case_number ?? "", c.id, c.type ?? "", c.platform ?? ""].some((v) =>
    fold(v).includes(q),
  );
}

export function visibleItems(
  items: readonly QueueItem[],
  opts: { query: string; filter: string; sort: SortId; stage: QueueStage },
): QueueItem[] {
  const f = FILTERS.find((x) => x.id === opts.filter) ?? FILTERS[0]!;
  return sortItems(
    items.filter((q) => f.test(q) && matchesSearch(q, opts.query)),
    opts.sort,
    opts.stage,
  );
}

export function nextAfter(ids: readonly string[], id: string | null): string | null {
  if (!ids.length) return null;
  const at = id ? ids.indexOf(id) : -1;
  if (at === -1) return ids[0] ?? null;
  return ids[at + 1] ?? ids[at - 1] ?? null;
}

export function moveCursor(
  ids: readonly string[],
  current: string | null,
  step: 1 | -1,
): string | null {
  if (!ids.length) return null;
  const at = current ? ids.indexOf(current) : -1;
  if (at === -1) return step === 1 ? ids[0]! : ids[ids.length - 1]!;
  return ids[Math.min(ids.length - 1, Math.max(0, at + step))]!;
}

export { shortId } from "@/lib/ids";

export type DecisionId =
  | "approve"
  | "request_evidence"
  | "final_confirm"
  | "pull_back"
  | "outcome"
  | "classify"
  | "publish"
  | "ai_checks"
  | "note";

export interface DecisionDef {
  id: DecisionId;
  key: string;
  icon: IconName;
  tone: "primary" | "outline";
  leavesQueue: boolean;
  confirm: boolean;
  when: (c: ClaimSummary) => boolean;
}

const CLOSED = new Set(["resolved_by_agreement", "closed_by_moderation", "removed_by_moderation"]);
const PULLABLE = new Set(["submitted", "awaiting_response", "disputed", "unanswered"]);

export function isClosedStatus(status: string): boolean {
  return CLOSED.has(status);
}

export function canRecordOutcome(c: ClaimSummary): boolean {
  if (c.status === "unanswered") return true;
  return c.outcome == null && !CLOSED.has(c.status);
}

export const DECISIONS: readonly DecisionDef[] = [
  {
    id: "approve",
    key: "a",
    icon: "check",
    tone: "primary",
    leavesQueue: true,
    confirm: true,
    when: (c) => c.status === "submitted" && !c.final_review_pending,
  },
  {
    id: "final_confirm",
    key: "f",
    icon: "shieldCheck",
    tone: "primary",
    leavesQueue: true,
    confirm: true,
    when: (c) => c.final_review_pending,
  },
  {
    id: "request_evidence",
    key: "e",
    icon: "image",
    tone: "outline",
    leavesQueue: true,
    confirm: true,
    when: (c) => c.status === "submitted" && !c.final_review_pending,
  },
  {
    id: "pull_back",
    key: "p",
    icon: "returns",
    tone: "outline",
    leavesQueue: true,
    confirm: true,
    when: (c) => c.final_review_pending && PULLABLE.has(c.status),
  },
  {
    id: "outcome",
    key: "o",
    icon: "scale",
    tone: "outline",
    leavesQueue: true,
    confirm: true,
    when: canRecordOutcome,
  },
  {
    id: "classify",
    key: "c",
    icon: "tag",
    tone: "outline",
    leavesQueue: false,
    confirm: false,
    when: (c) => !CLOSED.has(c.status),
  },
  {
    id: "publish",
    key: "u",
    icon: "share",
    tone: "outline",
    leavesQueue: false,
    confirm: true,
    when: (c) => c.visibility !== "private",
  },
  {
    id: "ai_checks",
    key: "i",
    icon: "sparkles",
    tone: "outline",
    leavesQueue: false,
    confirm: false,
    when: () => true,
  },
  {
    id: "note",
    key: "n",
    icon: "pencil",
    tone: "outline",
    leavesQueue: false,
    confirm: false,
    when: () => true,
  },
];

export function decisionsFor(c: ClaimSummary): DecisionDef[] {
  return DECISIONS.filter((d) => d.when(c));
}

export function decisionByKey(c: ClaimSummary, key: string): DecisionDef | null {
  const k = key.toLowerCase();
  return decisionsFor(c).find((d) => d.key === k) ?? null;
}

export const TEXT_LIMITS = {
  outcome: { min: 10, max: 2000 },
  pull_back: { min: 10, max: 2000 },
  final_confirm: { min: 0, max: 2000 },
  request_evidence: { min: 10, max: 2000 },
  hide: { min: 5, max: 500 },
  note: { min: 3, max: 2000 },
  approve: { min: 0, max: 2000 },
} as const;

export type TextKind = keyof typeof TEXT_LIMITS;

export function textValid(kind: TextKind, text: string): boolean {
  const n = text.trim().length;
  const { min, max } = TEXT_LIMITS[kind];
  return n >= min && n <= max;
}

export const READY_REASONS: Record<string, readonly string[]> = {
  request_evidence: ["target", "payment", "order", "unreadable", "item", "dates"],
  pull_back: ["target", "edited", "unreadable", "private"],
  final_confirm: ["checked", "target_seen"],
  approve: ["target_seen", "complete"],
  contested: ["contradicting", "not_contradicting", "both_partial"],
  dismissed: ["insufficient", "manipulated", "out_of_scope", "duplicate"],
  hide: ["insults", "personal_data", "label_words", "off_topic"],
};

export function readyReasonsFor(form: string): readonly string[] {
  return READY_REASONS[form] ?? [];
}

type ClaimTypeRef = Reference["claim_types"][number];
type OutcomeRef = Reference["claim_outcomes"][number];

export function typesFor(ref: Reference | null | undefined, direction: string): ClaimTypeRef[] {
  const all = ref?.claim_types ?? [];
  return all.filter((t) => t.direction === direction || t.direction === "either");
}

export function moderatorOutcomes(
  ref: Reference | null | undefined,
  direction: string,
): OutcomeRef[] {
  const order = ["contested", "dismissed"];
  return (ref?.claim_outcomes ?? [])
    .filter(
      (o) => o.set_by === "moderator" && (o.applies_to === "either" || o.applies_to === direction),
    )
    .sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category));
}

export function outcomeAllowed(o: OutcomeRef, c: ClaimSummary): boolean {
  return o.category !== "contested" || c.status === "disputed";
}

export const CASE_PARTS = ["story", "brief", "entries", "target", "ai", "score", "notes"] as const;
export type CasePart = (typeof CASE_PARTS)[number];

export function casePartsOf(c: Pick<ClaimCase, "ai_brief">): CasePart[] {
  return CASE_PARTS.filter((p) => p !== "brief" || !!c.ai_brief);
}

export const CASE_PART_ICON: Record<CasePart, IconName> = {
  story: "clipboard",
  brief: "eye",
  entries: "list",
  target: "storefront",
  ai: "sparkles",
  score: "sliders",
  notes: "pencil",
};

export function splitEntries(c: ClaimCase): {
  thread: ClaimCase["entries"];
  notes: ClaimCase["entries"];
} {
  const byDate = [...c.entries].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  return {
    thread: byDate.filter((e) => e.entry_type !== "moderator_note"),
    notes: byDate.filter((e) => e.entry_type === "moderator_note"),
  };
}

export function canHide(e: ClaimCase["entries"][number]): boolean {
  return e.entry_type !== "opening" && e.entry_type !== "moderator_note" && e.status === "visible";
}

export function evidenceOrder(c: ClaimCase): string[] {
  return splitEntries(c).thread.flatMap((e) => e.evidence.map((ev) => ev.id));
}

export const FILE_CHECKS = [
  "found",
  "not_found",
  "no_text",
  "pending",
  "unchecked",
  "reply",
] as const;
export type FileCheck = (typeof FILE_CHECKS)[number];

const UNREAD = new Set(["no_text", "failed", "not_read"]);

type CheckSource = Pick<ClaimCase, "ai_checks" | "ai_brief">;
type StripEvidence = Pick<
  ClaimCase["entries"][number]["evidence"][number],
  "id" | "processing_status"
>;

export function targetCheckOf(c: Pick<ClaimCase, "ai_checks">) {
  return c.ai_checks?.checks.find((x) => x.code === "target_in_evidence") ?? null;
}

export function fileCheckOf(c: CheckSource, role: string, ev: StripEvidence): FileCheck {
  if (role !== "claimant") return "reply";
  const check = targetCheckOf(c);
  if (check?.evidence_ids.includes(ev.id)) return "found";
  if (ev.processing_status === "pending") return "pending";
  if (!check) return "unchecked";
  const read = c.ai_brief?.evidence.find((f) => f.evidence_id === ev.id)?.status;
  if (read === "pending") return "pending";
  if (read && UNREAD.has(read)) return "no_text";
  if (check.passed === null) return check.detail_code === "no_text_read" ? "no_text" : "unchecked";
  return "not_found";
}

export interface StripFile {
  ev: ClaimCase["entries"][number]["evidence"][number];
  number: number;
  role: string;
  check: FileCheck;
}

export function stripFiles(c: ClaimCase): StripFile[] {
  let n = 0;
  return splitEntries(c).thread.flatMap((e) =>
    e.evidence.map((ev) => ({ ev, number: ++n, role: e.role, check: fileCheckOf(c, e.role, ev) })),
  );
}

export const TARGET_NOUNS = ["phone", "store", "carrier", "wallet", "agent", "other"] as const;
export type TargetNoun = (typeof TARGET_NOUNS)[number];

const NOUN_OF: Record<string, TargetNoun> = {
  phone: "phone",
  profile: "store",
  store: "store",
  carrier: "carrier",
  payment_handle: "wallet",
  delivery_agent: "agent",
};

export function targetNounOf(c: Pick<ClaimCase, "ai_checks" | "target">): TargetNoun {
  const fromCheck = targetCheckOf(c)?.detail_params?.target;
  const code = typeof fromCheck === "string" ? fromCheck : c.target.type;
  return NOUN_OF[code] ?? "other";
}

export function targetSummary(
  c: Pick<ClaimCase, "ai_checks">,
  files: readonly StripFile[],
): { ran: boolean; found: number; files: number } {
  const own = files.filter((f) => f.check !== "reply");
  return {
    ran: !!targetCheckOf(c),
    found: own.filter((f) => f.check === "found").length,
    files: own.length,
  };
}

export const BRIEF_CODES = {
  say: [
    "title",
    "type",
    "type_unknown",
    "claim_facts",
    "storyline",
    "entry",
    "text_amounts",
    "text_dates",
  ],
  file: [
    "text_read",
    "target_seen",
    "target_not_seen",
    "amounts",
    "claim_amount_seen",
    "claim_amount_not_seen",
    "no_amount_read",
    "dates",
    "no_date_read",
    "handles",
    "links",
    "phones",
    "no_text",
    "no_text_expected",
    "pending",
    "failed",
    "not_read",
    "duplicate_upload",
    "reused",
    "reused_file",
    "reused_picture",
    "edit_sign",
    "edit_sign_editor",
    "edit_sign_versions",
    "picture_sign",
    "picture_sign_clock",
    "picture_sign_ela",
    "picture_sign_ratio",
  ],
  list: [
    "amount_differs",
    "dates_far",
    "target_not_found",
    "respondent_amount",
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
    "no_answer_open",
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

export type BriefGroup = keyof typeof BRIEF_CODES;

export const CLAIM_FACT_PARTS = ["incident", "amount", "platform", "carrier", "order"] as const;

export const BRIEF_LANGUAGES = ["ar", "derja", "fr", "en"] as const;

export const BRIEF_FILE_STATUSES = ["read", "no_text", "pending", "failed", "not_read"] as const;

export const BRIEF_VARIANTS: Partial<
  Record<BriefGroup, Record<string, { param: string; keys: Record<string, string> }>>
> = {
  file: {
    edit_sign: {
      param: "sign_code",
      keys: { editor_software: "edit_sign_editor", two_versions: "edit_sign_versions" },
    },
    reused: {
      param: "how_code",
      keys: { same_file: "reused_file", same_picture: "reused_picture" },
    },
    picture_sign: {
      param: "sign_code",
      keys: {
        clock_before_messages: "picture_sign_clock",
        line_compressed_differently: "picture_sign_ela",
        not_a_screen_ratio: "picture_sign_ratio",
      },
    },
  },
};

export function briefKey(
  group: BriefGroup,
  item: { code: string | null; by: string; params?: Record<string, unknown> },
): string | null {
  if (item.by === "ai" || !item.code) return null;
  let code: string = item.code;
  if (group === "list" && code === "no_answer" && !item.params?.deadline) code = "no_answer_open";
  const variant = BRIEF_VARIANTS[group]?.[code];
  if (variant) code = variant.keys[String(item.params?.[variant.param] ?? "")] ?? code;
  return (BRIEF_CODES[group] as readonly string[]).includes(code) ? code : null;
}

export const TIMELINE_CODES = [
  "incident",
  "story",
  "entry",
  "evidence_date",
  "more_evidence_requested",
  "published_unverified",
  "fast_tracked",
  "reviewed",
  "closed",
  "deadline",
] as const;

export type TimelineCode = (typeof TIMELINE_CODES)[number];

export function timelineCode(item: { code?: string | null }): TimelineCode | null {
  return (TIMELINE_CODES as readonly string[]).includes(item.code ?? "")
    ? (item.code as TimelineCode)
    : null;
}

export const RESPONDENTS = [
  "buyer",
  "delivery_company",
  "delivery_agent",
  "store",
  "wallet_holder",
  "seller",
] as const;

export function timelineWho(params: Record<string, unknown> | undefined): string {
  if (params?.role === "claimant") return "claimant";
  const r = String(params?.respondent ?? "");
  return (RESPONDENTS as readonly string[]).includes(r) ? r : "seller";
}

export function timelineHasTime(at: string): boolean {
  return /T\d{2}:\d{2}/.test(at);
}

export const SUMMARY_ANSWERS = ["answered", "not_published", "none"] as const;

export interface SummaryLine {
  key: string;
  values: Record<string, string | number>;
}

export function summaryLines(
  code: string | null | undefined,
  p: Record<string, unknown> | undefined,
  words: { type: string; facts: string; display: string },
): SummaryLine[] | null {
  if (code !== "case_summary" || !p) return null;
  const n = (k: string) => (typeof p[k] === "number" ? (p[k] as number) : 0);
  const respondent = String(p.respondent ?? "seller");
  const lines: SummaryLine[] = [
    {
      key: "reported",
      values: {
        reporter: String(p.reporter ?? "buyer"),
        type: words.type,
        target: String(p.target ?? "other"),
        target_display: words.display,
        facts: words.facts,
        files: n("files"),
      },
    },
  ];
  const answer = (SUMMARY_ANSWERS as readonly string[]).includes(String(p.answer))
    ? String(p.answer)
    : "none";
  lines.push({
    key: answer,
    values: { respondent, answers: n("answers"), respondent_files: n("respondent_files") },
  });
  if (n("hidden") > 0) lines.push({ key: "hidden", values: { hidden: n("hidden") } });
  lines.push(
    p.checks_run
      ? {
          key: "checks",
          values: {
            passed: n("checks_passed"),
            failed: n("checks_failed"),
            open: n("checks_open"),
          },
        }
      : { key: "checks_none", values: {} },
  );
  return lines;
}

export const ORIGINAL_NOTE_MAX = 300;

export const ORIGINAL_REASONS = [
  "appeal",
  "ticket",
  "identity_check",
  "leak_trace",
  "legal_request",
  "quality_review",
] as const;

export type OriginalAccessView =
  | { kind: "none" }
  | { kind: "auto"; reason: string }
  | { kind: "ask"; reasons: string[] }
  | { kind: "given"; reason: string; until: string | null };

export function originalAccessView(
  access:
    | {
        reason: string | null;
        auto: boolean;
        needs_reason: boolean;
        until: string | null;
        reasons: string[];
      }
    | null
    | undefined,
): OriginalAccessView {
  if (!access) return { kind: "none" };
  if (access.needs_reason || !access.reason) return { kind: "ask", reasons: access.reasons };
  if (access.auto) return { kind: "auto", reason: access.reason };
  return { kind: "given", reason: access.reason, until: access.until };
}

export const CHECK_DETAIL_CODES = {
  target_in_evidence: [
    "no_text_read",
    "no_handle",
    "target_unsupported",
    "target_found",
    "target_not_found",
  ],
  required_evidence: ["type_unknown", "type_not_found", "kinds_missing", "kinds_covered"],
  evidence_not_reused: ["no_evidence", "files_reused", "not_reused"],
  reporter_in_good_standing: ["reporter_problems", "reporter_ok"],
  facts_only_wording: ["label_words", "facts_only"],
  dates_consistent: ["no_dates", "date_near", "dates_far"],
  amount_in_evidence: ["no_claim_amount", "no_amounts_read", "amount_found", "amount_not_found"],
  no_edit_signs: ["no_processed_image", "edit_signs", "no_edit_signs"],
  screenshot_signs: ["not_looked_at", "picture_signs", "no_picture_signs"],
  no_instruction_text: ["instruction_text", "no_instruction_text"],
  type_confident: [
    "no_model",
    "model_agrees",
    "model_reads_other",
    "model_type_unfit",
    "model_unsure",
    "model_reads",
  ],
  filed_after_being_reported: ["not_store_claim", "reported_before", "not_reported_before"],
  kind_matches: ["no_item_photo", "kind_mismatch", "kinds_ok"],
  dates_by_file: ["no_file_dates", "file_dates_far", "file_dates_near"],
} as const;

export type CheckCode = keyof typeof CHECK_DETAIL_CODES;

export const REPORTER_PROBLEMS = [
  "young_account",
  "low_credibility",
  "strikes",
  "dismissed",
  "sanctions",
] as const;

export function checkDetailCode(check: {
  code: string;
  detail_code?: string | null;
}): { check: CheckCode; detail: string } | null {
  const codes = (CHECK_DETAIL_CODES as Record<string, readonly string[]>)[check.code];
  if (!codes || !check.detail_code || !codes.includes(check.detail_code)) return null;
  return { check: check.code as CheckCode, detail: check.detail_code };
}

export interface CheckWords {
  date: (iso: string) => string;
  list: (items: string[], type?: "conjunction" | "disjunction") => string;
  money: (amount: string, currency: string | null) => string;
  kind: (code: string) => string;
  type: (code: string) => string;
  sanction: (code: string) => string;
  problem: (code: string, values: Record<string, string | number>) => string;
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);

export function checkValues(
  params: Record<string, unknown> | undefined,
  w: CheckWords,
): Record<string, string | number> {
  const p = params ?? {};
  const out: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(p)) {
    if (typeof v === "number") out[k] = v;
  }
  out.target = typeof p.target === "string" ? p.target : "other";
  for (const k of ["type", "reporter_type", "teacher_type"]) {
    if (typeof p[k] === "string") out[k] = w.type(p[k] as string);
  }
  if (typeof p.incident_date === "string") out.incident_date = w.date(p.incident_date);
  if (typeof p.case === "string") out.case = p.case;
  if (typeof p.amount === "string")
    out.amount = w.money(p.amount, typeof p.currency === "string" ? p.currency : null);
  if (Array.isArray(p.read)) out.read = w.list(strings(p.read));
  if (Array.isArray(p.phrases)) out.phrases = w.list(strings(p.phrases));
  if (Array.isArray(p.sanctions)) out.sanctions = w.list(strings(p.sanctions).map(w.sanction));
  if (Array.isArray(p.missing)) {
    const groups = (p.missing as unknown[]).map((g) => strings(g).map(w.kind));
    out.missing = w.list(groups.map((g) => w.list(g, "disjunction")));
  }
  if (Array.isArray(p.problems)) {
    const known = strings(p.problems).filter((x) =>
      (REPORTER_PROBLEMS as readonly string[]).includes(x),
    );
    out.problems = w.list(known.map((x) => w.problem(x, out)));
  }
  return out;
}

export function typeRouteKey(params: Record<string, unknown> | undefined): {
  key: "teacherReads" | "teacherNone" | "notRecorded";
  type: string | null;
} | null {
  if (params?.teacher) {
    const type = typeof params.teacher_type === "string" ? params.teacher_type : null;
    return { key: type ? "teacherReads" : "teacherNone", type };
  }
  if (params?.not_recorded) return { key: "notRecorded", type: null };
  return null;
}

export const FT_REASON_CODES = [
  "fast_track_off",
  "more_evidence_requested",
  "confidence_low",
  "required_check",
  "images_processing",
  "moderator_on_it",
  "unverified_not_published",
  "teacher_unread_images",
  "teacher_type_unconfirmed",
  "teacher_reads_type",
  "teacher_disagreed",
] as const;

export const REQUIRED_CHECK_STATES = ["not_passed", "could_not_run", "not_run"] as const;

export const ROUTE_REASONS = [
  "low_risk",
  "no_local_answer",
  "local_trusted",
  "local_not_trusted",
  "teacher_unavailable",
  "high_risk",
  "no_answer",
  "instruction_text",
] as const;

export type CalcNote =
  | { kind: "reason"; key: string; params: Record<string, unknown> }
  | { kind: "route"; key: (typeof ROUTE_REASONS)[number] }
  | { kind: "text"; text: string };

export function calcNotes(ai: {
  reasons: readonly string[];
  reason_codes?: readonly { code: string; params?: Record<string, unknown> }[] | null;
  route?: { reason?: string | null } | null;
}): CalcNote[] {
  const codes = ai.reason_codes ?? [];
  const coded = codes.length === ai.reasons.length && codes.length > 0;
  const items: (string | { code: string; params?: Record<string, unknown> })[] = coded
    ? [...codes]
    : [...ai.reasons];
  const out: CalcNote[] = items.map((item, i): CalcNote => {
    if (typeof item === "string") return { kind: "text", text: item };
    const params = item.params ?? {};
    const known = (FT_REASON_CODES as readonly string[]).includes(item.code);
    if (!known) return { kind: "text", text: ai.reasons[i] ?? item.code };
    let key: string = item.code;
    if (key === "confidence_low" && typeof params.confidence !== "number") key = "confidence_none";
    if (key === "teacher_reads_type" && typeof params.type !== "string") key = "teacher_reads_none";
    return { kind: "reason", key, params };
  });
  const route = ai.route?.reason;
  if (route) {
    out.push(
      (ROUTE_REASONS as readonly string[]).includes(route)
        ? { kind: "route", key: route as (typeof ROUTE_REASONS)[number] }
        : { kind: "text", text: route },
    );
  }
  return out;
}

export function reasonValues(
  params: Record<string, unknown>,
  w: {
    percent: (n: number) => string;
    check: (code: string) => string;
    type: (code: string) => string;
  },
): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  if (typeof params.count === "number") out.count = params.count;
  if (typeof params.confidence === "number") out.confidence = w.percent(params.confidence);
  if (typeof params.threshold === "number") out.threshold = w.percent(params.threshold);
  if (typeof params.check === "string") out.check = w.check(params.check);
  const state = String(params.state ?? "");
  out.state = (REQUIRED_CHECK_STATES as readonly string[]).includes(state) ? state : "not_run";
  if (typeof params.type === "string") out.type = w.type(params.type);
  return out;
}

export const CITE_KINDS = ["phone", "wallet", "store", "amount", "date"] as const;
export type CiteKind = (typeof CITE_KINDS)[number];

export interface FoundWords {
  words: readonly string[];
  quote?: string | null;
  kind?: string | null;
}

export function foundByFile(
  cited: readonly ({ evidence_id: string } & FoundWords)[] | undefined,
): Record<string, FoundWords> {
  return Object.fromEntries(
    (cited ?? []).filter((c) => c.words.length).map((c) => [c.evidence_id, c]),
  );
}

export function wordsByFile(words: Record<string, readonly string[]> | undefined) {
  return Object.fromEntries(
    Object.entries(words ?? {})
      .filter(([, ids]) => ids.length)
      .map(([id, ids]) => [id, { words: ids }]),
  ) as Record<string, FoundWords>;
}

export function viewerQuery(found: FoundWords | undefined): string {
  return found?.words.length ? `?words=${found.words.map(encodeURIComponent).join(",")}` : "";
}

export function citeKind(kind: string | null | undefined): CiteKind | null {
  return (CITE_KINDS as readonly string[]).includes(kind ?? "") ? (kind as CiteKind) : null;
}

export function parseCite(cite: string): { kind: "entry" | "evidence"; id: string } | null {
  const at = cite.indexOf(":");
  const kind = cite.slice(0, at);
  const id = cite.slice(at + 1);
  if ((kind === "entry" || kind === "evidence") && id) return { kind, id };
  return null;
}

export interface BriefWords {
  date: (iso: string) => string;
  list: (items: string[]) => string;
  kind: (code: string) => string;
  entryType: (code: string) => string;
  by: (code: string) => string;
  type: (code: string) => string;
  platform: (code: string) => string;
  language: (code: string) => string;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}/;

export function briefValues(
  params: Record<string, unknown> | undefined,
  w: BriefWords,
): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(params ?? {})) {
    if (v == null || typeof v === "boolean") continue;
    if (Array.isArray(v)) {
      const xs = v.map(String);
      if (k === "kinds") out[k] = xs.map(w.kind).join(" / ");
      else if (k === "files") out[k] = w.list(xs.map((n) => `P${n}`));
      else out[k] = w.list(xs.map((x) => (ISO_DAY.test(x) ? w.date(x) : x)));
    } else if (typeof v === "number") {
      out[k] = k === "file" ? `P${v}` : v;
    } else {
      const s = String(v);
      if (k === "entry_type") out[k] = w.entryType(s);
      else if (k === "by") out[k] = w.by(s);
      else if (k === "type") out[k] = w.type(s);
      else if (k === "platform") out[k] = w.platform(s);
      else if (k === "language") out[k] = w.language(s);
      else out[k] = ISO_DAY.test(s) ? w.date(s) : s;
    }
  }
  return out;
}

export const CASE_ERROR_CODES = [
  "confirm_target",
  "not_answered",
  "invalid_outcome",
  "not_in_final_review",
  "reason_required",
  "ai_disabled",
  "cannot_hide_opening",
  "not_publishable",
  "invalid_type",
  "invalid_direction",
  "nothing_to_confirm",
] as const;

export function isCaseErrorCode(code: string): code is (typeof CASE_ERROR_CODES)[number] {
  return (CASE_ERROR_CODES as readonly string[]).includes(code);
}

export const KNOWN = {
  statuses: [
    "submitted",
    "awaiting_response",
    "disputed",
    "resolved_by_agreement",
    "unanswered",
    "closed_by_moderation",
    "removed_by_moderation",
  ],
  directions: ["buyer_to_seller", "seller_to_buyer", "to_delivery"],
  visibility: ["private", "pending_public", "public"],
  publicStates: ["unverified", "final_review", "verified"],
  roles: ["claimant", "respondent", "moderator"],
  entryTypes: [
    "opening",
    "response",
    "rebuttal",
    "correction",
    "resolution_request",
    "moderator_note",
  ],
  slots: ["opening", "reply", "ajout", "review"],
  classifiedBy: ["user", "ai", "moderator"],
  targetTypes: ["profile", "phone", "carrier", "delivery_agent", "store"],
  processing: ["pending", "done", "skipped", "failed"],
  checks: [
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
  ],
  ftDecisions: [
    "fast_tracked",
    "published_unverified",
    "waiting_final_review",
    "left_for_moderator",
    "rechecked",
  ],
  engines: ["teacher", "rules"],
  sides: ["seller", "buyer", "delivery"],
  sanctions: ["filing_suspended", "lookups_suspended", "account_suspended"],
} as const;

export type KnownList = keyof typeof KNOWN;

export function isKnown(list: KnownList, code: string | null | undefined): boolean {
  return !!code && (KNOWN[list] as readonly string[]).includes(code);
}

export function scoreSide(side: string): "seller" | "buyer" | "delivery" | null {
  return isKnown("sides", side) ? (side as "seller" | "buyer" | "delivery") : null;
}

export function sizeParts(bytes: number): { n: number; unit: "kb" | "mb" } {
  if (bytes >= 1_000_000) return { n: Math.round(bytes / 100_000) / 10, unit: "mb" };
  return { n: Math.max(1, Math.round(bytes / 1000)), unit: "kb" };
}

export interface ShortcutDef {
  id: string;
  keys: readonly string[];
}

export const LIST_SHORTCUTS: readonly ShortcutDef[] = [
  { id: "next", keys: ["J"] },
  { id: "prev", keys: ["K"] },
  { id: "open", keys: ["Enter"] },
  { id: "search", keys: ["/"] },
  { id: "refresh", keys: ["R"] },
  { id: "back", keys: ["Esc"] },
  { id: "help", keys: ["?"] },
];

export function isShortcutTarget(e: {
  target: EventTarget | null;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
}): boolean {
  if (e.ctrlKey || e.altKey || e.metaKey) return false;
  const el = e.target as { tagName?: string; isContentEditable?: boolean } | null;
  if (!el) return true;
  if (el.isContentEditable) return false;
  return !["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName ?? "");
}
