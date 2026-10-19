import { sameValue } from "./settings-data";

export const CLAIM_LISTS = ["claim_types", "outcomes", "evidence_kinds"] as const;

export const WORD_LISTS = [
  "content_report_reasons",
  "post_kinds",
  "reaction_kinds",
  "payment_methods",
  "platforms",
  "store_statuses",
  "verification_kinds",
  "roles",
  "identifier_types",
  "edge_reasons",
] as const;
export type WordListId = (typeof WORD_LISTS)[number];

export const LISTS = [...CLAIM_LISTS, ...WORD_LISTS] as const;
export type ListId = (typeof LISTS)[number];

export function listOf(value: string | null | undefined): ListId {
  return (LISTS as readonly string[]).includes(value ?? "") ? (value as ListId) : "claim_types";
}

export function isWordList(id: ListId): id is WordListId {
  return (WORD_LISTS as readonly string[]).includes(id);
}

export const LIST_GROUPS = [
  { id: "claims", lists: CLAIM_LISTS },
  { id: "community", lists: ["content_report_reasons", "post_kinds", "reaction_kinds"] },
  { id: "stores", lists: ["payment_methods", "platforms", "store_statuses", "verification_kinds"] },
  { id: "staff", lists: ["roles", "identifier_types", "edge_reasons"] },
] as const satisfies readonly { id: string; lists: readonly ListId[] }[];
export type ListGroupId = (typeof LIST_GROUPS)[number]["id"];

export function referenceKey(id: ListId) {
  return id === "outcomes" ? "claim_outcomes" : id;
}

export const ADDABLE_LISTS: readonly ListId[] = ["claim_types", "evidence_kinds"];

export const DIRECTIONS = ["buyer_to_seller", "seller_to_buyer", "either", "to_delivery"] as const;
export type Direction = (typeof DIRECTIONS)[number];
export const REPORTER_ROLES = ["buyer", "store"] as const;
export type ReporterRole = (typeof REPORTER_ROLES)[number];

export const OUTCOME_FACTS = ["category", "set_by", "applies_to"] as const;

export const CODE_PATTERN = /^[a-z0-9_]{2,32}$/;

export const LIMITS = {
  typeWeight: { min: 0, max: 5, step: 0.1 },
  windowDays: { min: 1, max: 90, step: 1 },
  outcomeWeight: { min: 0, max: 2, step: 0.1 },
  penalty: { min: 0, max: 1, step: 0.05 },
  name: 80,
  typeDescription: 500,
  outcomeDescription: 200,
  kindDescription: 300,
  lookupDescription: 300,
  carrierName: 64,
  carrierWebsite: 300,
} as const;

export const WORD_LANGS = ["fr", "ar", "en"] as const;
export type WordLang = (typeof WORD_LANGS)[number];
export type WordsDraft = Record<WordLang, string>;

export function wordsDraft(
  words: { fr?: string | null; ar?: string | null; en?: string | null } | null | undefined,
): WordsDraft {
  return { fr: words?.fr ?? "", ar: words?.ar ?? "", en: words?.en ?? "" };
}

export function trimWords(w: WordsDraft): WordsDraft {
  return { fr: w.fr.trim(), ar: w.ar.trim(), en: w.en.trim() };
}

export function blankLangs(w: WordsDraft): WordLang[] {
  return WORD_LANGS.filter((l) => !w[l].trim());
}

type RowWords = { fr?: string | null; ar?: string | null; en?: string | null } | null | undefined;

export function rowMatches(
  row: { code: string; description: string; name?: RowWords; descriptions?: RowWords },
  query: string,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const texts = [row.code, row.description];
  for (const w of [row.name, row.descriptions])
    for (const l of WORD_LANGS) texts.push(w?.[l] ?? "");
  return texts.some((s) => s.toLowerCase().includes(q));
}

export function wordsProblems(d: { name: WordsDraft; descriptions: WordsDraft }): string[] {
  const out: string[] = [];
  if (blankLangs(d.name).length) out.push("name");
  if (blankLangs(d.descriptions).length) out.push("description");
  return out;
}

export interface ClaimTypeDraft {
  name: WordsDraft;
  descriptions: WordsDraft;
  direction: Direction;
  required_evidence: string[][];
  reporter_roles: ReporterRole[];
  weight: number;
  response_window_days: number;
  active: boolean;
}

export function emptyClaimType(): ClaimTypeDraft {
  return {
    name: wordsDraft(null),
    descriptions: wordsDraft(null),
    direction: "buyer_to_seller",
    required_evidence: [[]],
    reporter_roles: [],
    weight: 1,
    response_window_days: 10,
    active: true,
  };
}

function inRange(n: number, r: { min: number; max: number }): boolean {
  return Number.isFinite(n) && n >= r.min && n <= r.max;
}

export function claimTypeProblems(d: ClaimTypeDraft): string[] {
  const out: string[] = wordsProblems(d);
  if (d.required_evidence.length === 0 || d.required_evidence.every((g) => g.length === 0))
    out.push("evidence");
  if (!inRange(d.weight, LIMITS.typeWeight)) out.push("weight");
  if (
    !Number.isInteger(d.response_window_days) ||
    !inRange(d.response_window_days, LIMITS.windowDays)
  )
    out.push("window");
  return out;
}

export function claimTypePatch(
  before: ClaimTypeDraft | null,
  draft: ClaimTypeDraft,
): Partial<ClaimTypeDraft> {
  const clean: ClaimTypeDraft = {
    ...draft,
    name: trimWords(draft.name),
    descriptions: trimWords(draft.descriptions),
    required_evidence: draft.required_evidence.filter((g) => g.length > 0),
  };
  if (!before) return clean;
  return changedFields(before, clean);
}

export function changedFields<T extends object>(before: T, draft: T): Partial<T> {
  const out: Partial<T> = {};
  for (const k of Object.keys(draft) as (keyof T)[]) {
    if (!sameValue(before[k], draft[k])) out[k] = draft[k];
  }
  return out;
}

export interface WordListRules {
  descriptions: boolean;
  switchable: boolean;
  kept_active: readonly string[];
}

export interface WordRowDraft {
  name: WordsDraft;
  descriptions: WordsDraft | null;
  active: boolean | null;
}

type WordRowLike = {
  name?: { fr?: string | null; ar?: string | null; en?: string | null } | null;
  descriptions?: { fr?: string | null; ar?: string | null; en?: string | null } | null;
  active?: boolean | null;
};

export function wordRowDraft(row: WordRowLike, rules: WordListRules): WordRowDraft {
  return {
    name: wordsDraft(row.name),
    descriptions: rules.descriptions ? wordsDraft(row.descriptions) : null,
    active: rules.switchable ? (row.active ?? true) : null,
  };
}

export function wordRowProblems(d: WordRowDraft): string[] {
  const out: string[] = [];
  if (blankLangs(d.name).length) out.push("name");
  if (d.descriptions && blankLangs(d.descriptions).length) out.push("description");
  return out;
}

function changedLangs(before: WordsDraft, draft: WordsDraft): Partial<WordsDraft> | null {
  const out: Partial<WordsDraft> = {};
  for (const lang of WORD_LANGS) {
    const word = draft[lang].trim();
    if (word !== before[lang].trim()) out[lang] = word;
  }
  return Object.keys(out).length ? out : null;
}

export function wordRowPatch(
  before: WordRowDraft,
  draft: WordRowDraft,
): {
  name?: Partial<WordsDraft>;
  descriptions?: Partial<WordsDraft>;
  active?: boolean;
} {
  const out: ReturnType<typeof wordRowPatch> = {};
  const name = changedLangs(before.name, draft.name);
  if (name) out.name = name;
  if (before.descriptions && draft.descriptions) {
    const descriptions = changedLangs(before.descriptions, draft.descriptions);
    if (descriptions) out.descriptions = descriptions;
  }
  if (draft.active !== null && draft.active !== before.active) out.active = draft.active;
  return out;
}

export function canSwitch(rules: WordListRules, code: string): boolean {
  return rules.switchable && !rules.kept_active.includes(code);
}

export function kindsUsage(
  types: readonly { code: string; required_evidence: readonly (readonly string[])[] }[],
): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const t of types)
    for (const code of new Set(t.required_evidence.flat())) (out[code] ??= []).push(t.code);
  return out;
}

export interface AuditRowLike {
  id: string;
  actor_id: string | null;
  action: string;
  target_type: string;
  target_id: string;
  detail: Record<string, unknown> | null;
  created_at: string;
}

export const REP_ADD = "carrier.add_representative";
export const REP_REMOVE = "carrier.remove_representative";

export interface Representative {
  user_id: string;
  since: string;
  by: string | null;
}

export function representativesFromAudit(
  rows: readonly AuditRowLike[],
  carrier: string,
): Representative[] {
  const seen = new Set<string>();
  const out: Representative[] = [];
  for (const r of rows) {
    if (r.action !== REP_ADD && r.action !== REP_REMOVE) continue;
    if ((r.detail?.carrier as string | undefined) !== carrier) continue;
    if (seen.has(r.target_id)) continue;
    seen.add(r.target_id);
    if (r.action === REP_ADD)
      out.push({ user_id: r.target_id, since: r.created_at, by: r.actor_id });
  }
  return out;
}

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
