/**
 * The database's word for a lookup code (claim types, outcomes, evidence kinds) in the app's
 * language: `GET /reference` `names.<list>.<code>.<locale>` (the website's `lookupName`). Pure,
 * read by `useCardWords` (lookups.ts).
 */

export type LookupKey = "claim_types" | "claim_outcomes" | "evidence_kinds";

interface Words {
  fr?: string | null;
  ar?: string | null;
  en?: string | null;
}

/** A code's name in `locale` from the reference, or null (missing, blank, unknown locale). */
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
