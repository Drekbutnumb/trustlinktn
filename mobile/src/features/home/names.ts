export type LookupKey = "claim_types" | "claim_outcomes" | "evidence_kinds";

interface Words {
  fr?: string | null;
  ar?: string | null;
  en?: string | null;
}

export function nameIn(
  ref: { names?: Partial<Record<LookupKey, Record<string, Words>>> | null } | null | undefined,
  key: LookupKey,
  code: string | null | undefined,
  locale: string,
): string | null {
  if (!code || (locale !== "fr" && locale !== "ar" && locale !== "en")) return null;
  const word = ref?.names?.[key]?.[code]?.[locale];
  return word && word.trim() ? word : null;
}
