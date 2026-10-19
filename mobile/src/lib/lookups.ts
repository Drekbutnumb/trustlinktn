import { useLocale, useTranslations } from "@/lib/i18n";
import { useMemo } from "react";

import { useReference, type Reference } from "@/lib/api";

export const LOOKUP_LISTS = ["claimTypes", "outcomes", "evidenceKinds"] as const;
export type LookupList = (typeof LOOKUP_LISTS)[number];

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

const ROW_LISTS: readonly AnyLookupList[] = LOOKUP_LISTS;

export interface Words {
  fr?: string | null;
  ar?: string | null;
  en?: string | null;
}

export function wordIn(words: Words | null | undefined, locale: string): string | null {
  if (!words || (locale !== "fr" && locale !== "ar" && locale !== "en")) return null;
  const word = words[locale];
  return word && word.trim() ? word : null;
}

type NamesSource = { names?: Partial<Reference["names"]> | null } | null | undefined;
type RowsSource = Partial<
  Pick<Reference, "claim_types" | "claim_outcomes" | "evidence_kinds" | "descriptions">
>;

export function lookupName(
  ref: NamesSource,
  list: AnyLookupList,
  code: string | null | undefined,
  locale: string,
): string | null {
  if (!code) return null;
  return wordIn(ref?.names?.[REFERENCE_KEY[list]]?.[code], locale);
}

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
  readonly ref: Reference | null;
  name(list: LookupList, code: string | null | undefined): string | null;
  type(code: string | null | undefined): string | null;
  outcome(code: string | null | undefined): string | null;
  kind(code: string | null | undefined): string | null;
  fromApi(list: AnyLookupList, code: string | null | undefined): string | null;
  named(list: MoreLookupList, code: string, fallback?: string | null): string;
  description(list: AnyLookupList, code: string | null | undefined): string | null;
}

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
