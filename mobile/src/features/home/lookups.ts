/**
 * The words of the lookup rows a card shows (claim types, outcomes, evidence kinds) in the app's
 * language: the database's word from `GET /reference` (an admin edits them), else the website's
 * own words (`claimTypes` / `outcomes` / `evidenceKinds`), else "Autre". The same order as the
 * website's `useLookupWords` (frontend/src/lib/lookups.ts), kept here until `@/lib/lookups` is
 * synced into the app.
 */
import { useMemo } from "react";

import { useReference, type Reference } from "@/lib/api";
import { useLocale, useTranslations } from "@/lib/i18n";

import { nameIn } from "./names";
import type { CardLabels } from "./web/adapters";

export interface CardWords extends CardLabels {
  outcome: (code: string) => string;
}

/** The card's labels: kind of proof, type of claim, outcome. */
export function useCardWords(): CardWords {
  const locale = useLocale();
  const { data } = useReference();
  const types = useTranslations("claimTypes");
  const outcomes = useTranslations("outcomes");
  const kinds = useTranslations("evidenceKinds");
  return useMemo(() => {
    const ref = (data ?? null) as Reference | null;
    const app = (t: typeof types, code: string): string | null =>
      t.has(code as never) ? t(code as never) : null;
    return {
      kind: (code) =>
        nameIn(ref, "evidence_kinds", code, locale) ?? app(kinds, code) ?? kinds("other"),
      type: (code) =>
        nameIn(ref, "claim_types", code, locale) ?? app(types, code) ?? types("other"),
      outcome: (code) =>
        nameIn(ref, "claim_outcomes", code, locale) ?? app(outcomes, code) ?? outcomes("other"),
    };
  }, [data, locale, types, outcomes, kinds]);
}
