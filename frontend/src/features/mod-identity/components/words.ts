"use client";

import { useTranslations } from "next-intl";
import { useCallback } from "react";

import { apiErrorText } from "@/features/mod-stores";
import { useLookupWords } from "@/lib/lookups";

import { ACTIONS, ERROR_CODES, known, MATCHED_BY, SOURCES } from "../data";

/** An API error in words: the app's `errors.codes`, then this page's own, else a general line. */
export function useErrorText() {
  const t = useTranslations("modIdentity");
  const codes = useTranslations("errors.codes");
  return useCallback(
    (e: unknown) =>
      apiErrorText(
        e,
        [
          (c) => (codes.has(c as never) ? codes(c as never) : null),
          (c) => {
            const k = known(ERROR_CODES, c);
            return k ? t(`errors.${k}`) : null;
          },
        ],
        t("errors.generic"),
        t("errors.network"),
      ),
    [t, codes],
  );
}

/** The words of the codes on this page: link reasons and identifier types come from the
 * database (`GET /reference`), the rest from this page's messages; an unknown code shows itself. */
export function useCodeWords() {
  const t = useTranslations("modIdentity");
  const lookups = useLookupWords();
  const reason = useCallback((code: string) => lookups.named("edgeReasons", code), [lookups]);
  const reasonText = useCallback(
    (code: string) => lookups.description("edgeReasons", code),
    [lookups],
  );
  const type = useCallback((code: string) => lookups.named("identifierTypes", code), [lookups]);
  const platform = useCallback((code: string) => lookups.named("platforms", code), [lookups]);
  const source = useCallback(
    (code: string | null | undefined) => {
      const k = known(SOURCES, code);
      return k ? t(`sources.${k}`) : (code ?? t("sources.none"));
    },
    [t],
  );
  const action = useCallback(
    (code: string) => {
      const k = known(ACTIONS, code);
      return k ? t(`actions.${k}`) : code;
    },
    [t],
  );
  const matchedBy = useCallback(
    (code: string) => {
      const k = known(MATCHED_BY, code);
      return k ? t(`matchedBy.${k}`) : code;
    },
    [t],
  );
  return { reason, reasonText, type, platform, source, action, matchedBy };
}
