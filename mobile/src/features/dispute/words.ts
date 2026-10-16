/**
 * The words of lookup codes on the dispute (claim types, outcomes, evidence kinds): the database's
 * word in the reader's language (`GET /reference` `names`), else the dispute's own word, else
 * "other" (the website's `useLookupWords().fromApi` + its fallbacks).
 */
import { useCallback, useMemo } from "react";

import { useReference } from "@/lib/api";
import { useLocale, useTranslations } from "@/lib/i18n";

import type { LookupList } from "./data";
import { lookupName } from "./logic";
import type { Labels } from "./web/adapters";
import { EVIDENCE_KINDS } from "./web/data";

function useFromApi(): (list: LookupList, code: string) => string | null {
  const locale = useLocale();
  const { data } = useReference();
  return useCallback((list, code) => lookupName(data, list, code, locale), [data, locale]);
}

/** An outcome's words ("Remboursement", "Réponse avec des preuves contraires"). */
export function useOutcomeWords(): (code: string) => string {
  const t = useTranslations("dispute.outcome");
  const fromApi = useFromApi();
  return useCallback(
    (code: string) =>
      fromApi("outcomes", code) ?? (t.has(code as never) ? t(code as never) : t("other")),
    [fromApi, t],
  );
}

/** The adapters' words: an evidence kind, a claim type. */
export function useLabels(): Labels {
  const t = useTranslations("dispute");
  const tk = useTranslations("dispute.kinds");
  const fromApi = useFromApi();
  return useMemo(
    () => ({
      kind: (code: string) =>
        fromApi("evidenceKinds", code) ??
        (EVIDENCE_KINDS.includes(code) ? tk(code as never) : tk("other")),
      type: (code: string) =>
        fromApi("claimTypes", code) ??
        (t.has(`types.${code}` as never) ? t(`types.${code}` as never) : t("types.other")),
    }),
    [fromApi, t, tk],
  );
}
