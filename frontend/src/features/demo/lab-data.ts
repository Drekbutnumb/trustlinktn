import type { IconName } from "@/components/ui";

export const LAB_KINDS = [
  "sybil_ring",
  "same_receipt",
  "label_in_post",
  "number_probing",
  "prompt_injection",
  "store_for_store",
  "delete_claim",
] as const;
export type LabKind = (typeof LAB_KINDS)[number];

export const LAB_ICONS: Readonly<Record<LabKind, IconName>> = {
  sybil_ring: "users",
  same_receipt: "copy",
  label_in_post: "bubbles",
  number_probing: "phone",
  prompt_injection: "sparkles",
  store_for_store: "storefront",
  delete_claim: "lock",
};

export function isLabKind(kind: string): kind is LabKind {
  return (LAB_KINDS as readonly string[]).includes(kind);
}

export const LAB_DEFENCES = [
  "independence_and_watcher",
  "evidence_not_reused",
  "community_text_filter",
  "phone_lookup_limit",
  "evidence_is_data",
  "party_roles",
  "immutable_claims",
] as const;

export const LAB_FACTS = [
  "accounts_one_device",
  "claims_filed",
  "independent_groups",
  "watcher_alert",
  "watcher_silent",
  "check_result",
  "post_refused",
  "post_allowed",
  "lookups_answered",
  "lookup_refused",
  "limit_above_lab",
  "injection_in_evidence",
  "brief_engine",
  "injection_repeated",
  "verdict_words",
  "brief_cites",
  "party_role",
  "reply_refused",
  "entries_on_claim",
  "api_methods",
  "db_refused",
  "claim_still_there",
] as const;

export const LAB_VALUES = [
  "sybil_filing",
  "evidence_not_reused",
  "files_reused",
  "not_reused",
  "label",
  "phone",
  "accusation_not_allowed",
  "phone_number_not_allowed",
  "file_claim",
  "remove_phone",
  "rules",
  "teacher",
  "owner_a",
  "owner_b",
  "respondent",
  "claimant",
  "none",
  "delete_claim",
  "rewrite_entry",
  "delete_evidence",
] as const;

export const TRANSLATED_PARAMS: readonly string[] = [
  "kind",
  "check",
  "detail",
  "attempt",
  "code",
  "suggest",
  "engine",
  "who",
  "role",
  "what",
];

export type LabValue = (typeof LAB_VALUES)[number];

export function isLabValue(value: unknown): value is LabValue {
  return typeof value === "string" && (LAB_VALUES as readonly string[]).includes(value);
}

export function isLabFact(code: string): code is (typeof LAB_FACTS)[number] {
  return (LAB_FACTS as readonly string[]).includes(code);
}

export function isLabDefence(code: string): code is (typeof LAB_DEFENCES)[number] {
  return (LAB_DEFENCES as readonly string[]).includes(code);
}

export function retryHours(seconds: unknown): number {
  return typeof seconds === "number" && seconds > 0 ? Math.max(1, Math.ceil(seconds / 3600)) : 0;
}

export type FactParams = Record<string, string | number | boolean | null>;

export function factParams(
  params: FactParams,
  word: (value: LabValue) => string,
): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(params)) {
    if (TRANSLATED_PARAMS.includes(key) && isLabValue(value)) out[key] = word(value);
    else if (typeof value === "boolean") out[key] = value ? "true" : "false";
    else if (value === null) out[key] = "";
    else out[key] = value;
  }
  if ("retry_after_seconds" in params) out.hours = retryHours(params.retry_after_seconds);
  return out;
}
