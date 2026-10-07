/**
 * The words of the lookup rows the pages show (claim types, claim outcomes, evidence kinds) in the
 * page's locale. They live in the database, in fr / ar / en (an admin edits them in
 * /moderation/system › Listes), and come with `GET /reference`: `names` holds the name of every
 * code (inactive ones too, an older claim may carry one), the active rows carry their
 * `descriptions`. Until the reference answers, or for a language not worded yet, the app's own
 * words (messages `claimTypes` / `outcomes` / `evidenceKinds`) stand in; after that the caller
 * picks its last word (the code, "Autre"...).
 *
 * No "use client" here: the pure functions may be imported anywhere; `useLookupWords` is a hook
 * for client components (it reads the cached reference).
 */
import { useLocale, useTranslations } from "next-intl";
import { useMemo } from "react";

import { useReference, type Reference } from "@/lib/api";

/** The three lists, named like their messages namespaces. */
export const LOOKUP_LISTS = ["claimTypes", "outcomes", "evidenceKinds"] as const;
export type LookupList = (typeof LOOKUP_LISTS)[number];

/** Where each list sits in `GET /reference` (`names.<key>` and the rows of `<key>`). */
const REFERENCE_KEY = {
  claimTypes: "claim_types",
  outcomes: "claim_outcomes",
  evidenceKinds: "evidence_kinds",
} as const satisfies Record<LookupList, keyof Reference["names"]>;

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

type NamesSource = { names?: Reference["names"] | null } | null | undefined;
type RowsSource = Partial<Pick<Reference, "claim_types" | "claim_outcomes" | "evidence_kinds">>;

/** A code's name in `locale` from the reference, or null. */
export function lookupName(
  ref: NamesSource,
  list: LookupList,
  code: string | null | undefined,
  locale: string,
): string | null {
  if (!code) return null;
  return wordIn(ref?.names?.[REFERENCE_KEY[list]]?.[code], locale);
}

/** An active code's description in `locale` from the reference, or null. */
export function lookupDescription(
  ref: RowsSource | null | undefined,
  list: LookupList,
  code: string | null | undefined,
  locale: string,
): string | null {
  if (!code) return null;
  const rows = ref?.[REFERENCE_KEY[list]] as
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
  fromApi(list: LookupList, code: string | null | undefined): string | null;
  /** An active code's description in the page's locale, or null. */
  description(list: LookupList, code: string | null | undefined): string | null;
}

/** The names and descriptions of claim types, outcomes and evidence kinds for this page. */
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
    const fromApi = (list: LookupList, code: string | null | undefined) =>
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
      description: (list, code) => lookupDescription(ref, list, code, locale),
    };
  }, [data, locale, types, outcomes, kinds]);
}
