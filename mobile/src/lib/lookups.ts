// SYNCED FROM frontend/src/lib/lookups.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The words of the lookup rows the pages show (claim types, claim outcomes, evidence kinds) in the
 * page's locale. They live in the database, in fr / ar / en (an admin edits them in
 * /moderation/system › Listes), and come with `GET /reference`: `names` holds the name of every
 * code (inactive ones too, an older claim may carry one), the active rows carry their
 * `descriptions`. Until the reference answers, or for a language not worded yet, the app's own
 * words (messages `claimTypes` / `outcomes` / `evidenceKinds`) stand in; after that the caller
 * picks its last word (the code, "Autre"...).
 *
 * The other lists (report reasons, post and reaction kinds, payment methods, platforms, roles,
 * store states, identifier types, edge reasons, verification kinds: `MORE_LOOKUP_LISTS`) are
 * worded the same way (`names`, and `descriptions` for the worded ones); there `named()` falls
 * back to the API's older English label, then the code.
 *
 * No "use client" here: the pure functions may be imported anywhere; `useLookupWords` is a hook
 * for client components (it reads the cached reference).
 */
import { useLocale, useTranslations } from "@/lib/i18n";
import { useMemo } from "react";

import { useReference, type Reference } from "@/lib/api";

/** The three lists, named like their messages namespaces. */
export const LOOKUP_LISTS = ["claimTypes", "outcomes", "evidenceKinds"] as const;
export type LookupList = (typeof LOOKUP_LISTS)[number];

/**
 * The other lists the reference words (migration 0045): no app words behind them, so a feature
 * keeps its own (often richer) words and reads these for a code it does not know, before the
 * API's older English `label` / `name`.
 */
export const MORE_LOOKUP_LISTS = [
  "reportReasons",
  "postKinds",
  "reactionKinds",
  "paymentMethods",
  "platforms",
  "roles",
  "storeStatuses",
  "identifierTypes",
  "edgeReasons",
  "verificationKinds",
] as const;
export type MoreLookupList = (typeof MORE_LOOKUP_LISTS)[number];
export type AnyLookupList = LookupList | MoreLookupList;

/** Where each list sits in `GET /reference` (`names.<key>`, and the rows or `descriptions`). */
const REFERENCE_KEY = {
  claimTypes: "claim_types",
  outcomes: "claim_outcomes",
  evidenceKinds: "evidence_kinds",
  reportReasons: "content_report_reasons",
  postKinds: "post_kinds",
  reactionKinds: "reaction_kinds",
  paymentMethods: "payment_methods",
  platforms: "platforms",
  roles: "roles",
  storeStatuses: "store_statuses",
  identifierTypes: "identifier_types",
  edgeReasons: "edge_reasons",
  verificationKinds: "verification_kinds",
} as const satisfies Record<AnyLookupList, keyof Reference["names"]>;

/** The lists whose rows are in the reference (their descriptions are on the rows). */
const ROW_LISTS: readonly AnyLookupList[] = LOOKUP_LISTS;

/** One text in the three languages (`LookupWords` of the API); null = not worded yet. */
export interface Words {
  fr?: string | null;
  ar?: string | null;
  en?: string | null;
}

/** The word of `locale`, or null when there is none (missing, blank or an unknown locale). */
export function wordIn(words: Words | null | undefined, locale: string): string | null {
  if (!words || (locale !== "fr" && locale !== "ar" && locale !== "en")) return null;
  const word = words[locale];
  return word && word.trim() ? word : null;
}

type NamesSource = { names?: Partial<Reference["names"]> | null } | null | undefined;
type RowsSource = Partial<
  Pick<Reference, "claim_types" | "claim_outcomes" | "evidence_kinds" | "descriptions">
>;

/** A code's name in `locale` from the reference, or null. */
export function lookupName(
  ref: NamesSource,
  list: AnyLookupList,
  code: string | null | undefined,
  locale: string,
): string | null {
  if (!code) return null;
  return wordIn(ref?.names?.[REFERENCE_KEY[list]]?.[code], locale);
}

/**
 * A code's description in `locale` from the reference, or null: an active row's for the claim
 * lists, any code's for the worded lists of `descriptions` (roles, store states...).
 */
export function lookupDescription(
  ref: RowsSource | null | undefined,
  list: AnyLookupList,
  code: string | null | undefined,
  locale: string,
): string | null {
  if (!code || !ref) return null;
  const key = REFERENCE_KEY[list];
  if (!ROW_LISTS.includes(list)) {
    const described = ref.descriptions as
      Partial<Record<string, Record<string, Words>>> | undefined;
    return wordIn(described?.[key]?.[code], locale);
  }
  const rows = ref[key as "claim_types"] as
    readonly { code: string; descriptions?: Words | null }[] | undefined;
  return wordIn(rows?.find((r) => r.code === code)?.descriptions, locale);
}

export interface LookupWords {
  /** `GET /reference` once it answered. */
  readonly ref: Reference | null;
  /** The name of a code: the database's word for the page's locale, else the app's own word. */
  name(list: LookupList, code: string | null | undefined): string | null;
  type(code: string | null | undefined): string | null;
  outcome(code: string | null | undefined): string | null;
  kind(code: string | null | undefined): string | null;
  /** The database's word only (for pages that keep their own words as the fallback). */
  fromApi(list: AnyLookupList, code: string | null | undefined): string | null;
  /**
   * A code of the other lists (report reasons, payment methods, platforms, roles...): the
   * database's word for the page's locale, else `fallback` (the API's older English label), else
   * the code itself.
   */
  named(list: MoreLookupList, code: string, fallback?: string | null): string;
  /** A code's description in the page's locale (see `lookupDescription`), or null. */
  description(list: AnyLookupList, code: string | null | undefined): string | null;
}

/** The names and descriptions of the lookup lists (claim types, outcomes, evidence kinds and the
 * other lists) for this page. */
export function useLookupWords(): LookupWords {
  const locale = useLocale();
  const { data } = useReference();
  const types = useTranslations("claimTypes");
  const outcomes = useTranslations("outcomes");
  const kinds = useTranslations("evidenceKinds");
  return useMemo(() => {
    const ref = data ?? null;
    const appWord = (list: LookupList, code: string): string | null => {
      const key = code as never;
      if (list === "claimTypes") return types.has(key) ? types(key) : null;
      if (list === "outcomes") return outcomes.has(key) ? outcomes(key) : null;
      return kinds.has(key) ? kinds(key) : null;
    };
    const fromApi = (list: AnyLookupList, code: string | null | undefined) =>
      lookupName(ref, list, code, locale);
    const name = (list: LookupList, code: string | null | undefined): string | null => {
      if (!code) return null;
      return fromApi(list, code) ?? appWord(list, code);
    };
    return {
      ref,
      name,
      type: (code) => name("claimTypes", code),
      outcome: (code) => name("outcomes", code),
      kind: (code) => name("evidenceKinds", code),
      fromApi,
      named: (list, code, fallback) => fromApi(list, code) ?? (fallback || code),
      description: (list, code) => lookupDescription(ref, list, code, locale),
    };
  }, [data, locale, types, outcomes, kinds]);
}
