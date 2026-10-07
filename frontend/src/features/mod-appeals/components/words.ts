"use client";

import { useTranslations } from "next-intl";
import { useCallback } from "react";

import { apiErrorText, type OriginalWord, type StaffUserWord } from "@/features/mod-stores";

import { ERROR_CODES, known } from "../data";

const PLATFORMS = ["instagram", "facebook", "tiktok", "tayara", "website"] as const;

/** An API error in words: the app's `errors.codes`, then this page's own, else a general line. */
export function useErrorText() {
  const t = useTranslations("modAppeals");
  const codes = useTranslations("errors.codes");
  return useCallback(
    (e: unknown) =>
      apiErrorText(
        e,
        [
          (c) => {
            const k = known(ERROR_CODES, c);
            return k ? t(`errors.${k}`) : null;
          },
          (c) => (codes.has(c as never) ? codes(c as never) : null),
        ],
        t("errors.generic"),
        t("errors.network"),
      ),
    [t, codes],
  );
}

/** The kit's words, and the names of codes the API sends, from this page's messages. */
export function useWords() {
  const t = useTranslations("modAppeals");
  const user = useCallback(
    (k: StaffUserWord, v?: Record<string, string | number>) => t(`user.${k}`, v as never),
    [t],
  );
  const original = useCallback((k: OriginalWord) => t(`original.${k}`), [t]);
  const platform = useCallback(
    (code: string | null) => {
      const k = known(PLATFORMS, code);
      return k ? t(`platforms.${k}`) : (code ?? "");
    },
    [t],
  );
  return { user, original, platform };
}
