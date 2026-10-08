/**
 * The lookup lists and the carriers as data (re-exported by data.ts): which lists exist and in
 * which group, which can grow, the claim type fields and their bounds (the API's, openapi
 * ClaimTypeIn / OutcomeIn / EvidenceKindIn / AdminLookupIn / CarrierIn), what changed in a draft,
 * and a carrier's representatives read from the audit log.
 */
import { sameValue } from "./settings-data";

/** The claim lists: their own routes and editors (a claim type has many more fields). */
export const CLAIM_LISTS = ["claim_types", "outcomes", "evidence_kinds"] as const;

/**
 * The other lists an administrator words (`GET / PATCH /admin/lists/{list}`, the API's list
 * keys): only their names and descriptions in fr / ar / en and, where the API says so, their
 * on / off flag. Their codes come with the code (a migration adds a row). Adding one = one item
 * here, in a group of `LIST_GROUPS`, and its words in messages/mod-system.json.
 */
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

/** The lists in groups, in order (the chips of "Listes", one small title per group). */
export const LIST_GROUPS = [
  { id: "claims", lists: CLAIM_LISTS },
  { id: "community", lists: ["content_report_reasons", "post_kinds", "reaction_kinds"] },
  { id: "stores", lists: ["payment_methods", "platforms", "store_statuses", "verification_kinds"] },
  { id: "staff", lists: ["roles", "identifier_types", "edge_reasons"] },
] as const satisfies readonly { id: string; lists: readonly ListId[] }[];
export type ListGroupId = (typeof LIST_GROUPS)[number]["id"];

/** Where the public reference keeps a list's words (`names.<key>`; `descriptions.<key>` for the
 * other lists that have one): the claim outcomes are `claim_outcomes` there. */
export function referenceKey(id: ListId) {
  return id === "outcomes" ? "claim_outcomes" : id;
}

/** Lists a row can be added to (claim outcomes come with the code: here their words, weights and
 * "active" change; a new outcome needs a migration). */
export const ADDABLE_LISTS: readonly ListId[] = ["claim_types", "evidence_kinds"];

export const DIRECTIONS = ["buyer_to_seller", "seller_to_buyer", "either", "to_delivery"] as const;
export type Direction = (typeof DIRECTIONS)[number];
export const REPORTER_ROLES = ["buyer", "store"] as const;
export type ReporterRole = (typeof REPORTER_ROLES)[number];

/** The facts an outcome carries, read-only here (the code decides them). */
export const OUTCOME_FACTS = ["category", "set_by", "applies_to"] as const;

/** A code the API accepts for a new type, kind or carrier. */
export const CODE_PATTERN = /^[a-z0-9_]{2,32}$/;

/** The bounds the API sets. */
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

/** The languages a row is worded in (its name and description live in the database). */
export const WORD_LANGS = ["fr", "ar", "en"] as const;
export type WordLang = (typeof WORD_LANGS)[number];
export type WordsDraft = Record<WordLang, string>;

/** A row's words as a draft (the API's `name` / `descriptions`; a language not worded yet = ""). */
export function wordsDraft(
  words: { fr?: string | null; ar?: string | null; en?: string | null } | null | undefined,
): WordsDraft {
  return { fr: words?.fr ?? "", ar: words?.ar ?? "", en: words?.en ?? "" };
}

export function trimWords(w: WordsDraft): WordsDraft {
  return { fr: w.fr.trim(), ar: w.ar.trim(), en: w.en.trim() };
}

/** The languages still blank (a row needs its name and description in all three). */
export function blankLangs(w: WordsDraft): WordLang[] {
  return WORD_LANGS.filter((l) => !w[l].trim());
}

type RowWords = { fr?: string | null; ar?: string | null; en?: string | null } | null | undefined;

/** Does a row match the list's search (its code, or a word of its name or description in any
 * language, case-insensitive)? */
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

/** What still stops a row's words from being saved (word keys `problems.*`); empty = ready. */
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

/** What still stops a claim type from being saved (word keys); empty = ready. */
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

/**
 * The body of `PUT /admin/claim-types/{code}`: every field for a new type, only what changed for
 * an existing one (the API keeps the rest). Empty evidence groups are dropped; roles [] = anyone.
 * The words go as `name` / `descriptions` (fr / ar / en; `descriptions.en` is the older
 * `description`).
 */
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

/** Only the fields that changed ("send only the fields to change"). */
export function changedFields<T extends object>(before: T, draft: T): Partial<T> {
  const out: Partial<T> = {};
  for (const k of Object.keys(draft) as (keyof T)[]) {
    if (!sameValue(before[k], draft[k])) out[k] = draft[k];
  }
  return out;
}

/* ---- the other lists (words, and the on / off flag where the API allows it) ---- */

/** What a list allows (the API's `AdminLookupListOut` without its rows). */
export interface WordListRules {
  descriptions: boolean;
  switchable: boolean;
  kept_active: readonly string[];
}

export interface WordRowDraft {
  name: WordsDraft;
  /** null: the list has no description. */
  descriptions: WordsDraft | null;
  /** null: the list has no on / off flag, or an administrator can't switch it (roles). */
  active: boolean | null;
}

type WordRowLike = {
  name?: { fr?: string | null; ar?: string | null; en?: string | null } | null;
  descriptions?: { fr?: string | null; ar?: string | null; en?: string | null } | null;
  active?: boolean | null;
};

/** A row of the other lists as a draft, under its list's rules. */
export function wordRowDraft(row: WordRowLike, rules: WordListRules): WordRowDraft {
  return {
    name: wordsDraft(row.name),
    descriptions: rules.descriptions ? wordsDraft(row.descriptions) : null,
    active: rules.switchable ? (row.active ?? true) : null,
  };
}

/** What still stops a row of the other lists from being saved (word keys); empty = ready. */
export function wordRowProblems(d: WordRowDraft): string[] {
  const out: string[] = [];
  if (blankLangs(d.name).length) out.push("name");
  if (d.descriptions && blankLangs(d.descriptions).length) out.push("description");
  return out;
}

/** The languages whose word changed (trimmed), as the API takes them; null = none changed. */
function changedLangs(before: WordsDraft, draft: WordsDraft): Partial<WordsDraft> | null {
  const out: Partial<WordsDraft> = {};
  for (const lang of WORD_LANGS) {
    const word = draft[lang].trim();
    if (word !== before[lang].trim()) out[lang] = word;
  }
  return Object.keys(out).length ? out : null;
}

/**
 * The body of `PATCH /admin/lists/{list}/{code}`: only the languages that changed, `active`
 * only when it changed (and the list can be switched). `{}` = nothing to save.
 */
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

/** Can an administrator switch this row off / on (its list allows it, the app does not need it on)? */
export function canSwitch(rules: WordListRules, code: string): boolean {
  return rules.switchable && !rules.kept_active.includes(code);
}

/** For each evidence kind, the claim types that ask for it (the "asked by" line of a kind). */
export function kindsUsage(
  types: readonly { code: string; required_evidence: readonly (readonly string[])[] }[],
): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const t of types)
    for (const code of new Set(t.required_evidence.flat())) (out[code] ??= []).push(t.code);
  return out;
}

/* ---- carriers ---- */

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

/**
 * A carrier's representatives named or removed through the API, read from the audit log (newest
 * first): the last action on each account wins. Links made outside the API (the demo seed) are
 * not in the log, so they are not listed.
 */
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

/** An account id typed or pasted (a representative to remove who is not in the log). */
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
