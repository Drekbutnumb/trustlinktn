"use client";

import { useTranslations } from "next-intl";
import { useCallback } from "react";

import { ERROR_CODES, known, PLATFORMS } from "../data";
import { apiErrorText } from "../kit/errors";
import type { OriginalWord } from "../kit/OriginalImage";
import type { StaffUserWord } from "../kit/StaffUserCard";

/** An API error in words: the app's `errors.codes`, then this page's own, else a general line. */
export function useErrorText() {
  const t = useTranslations("modStores");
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

/** The kit's words, from this page's messages. */
export function useKitWords() {
  const t = useTranslations("modStores");
  const user = useCallback(
    (k: StaffUserWord, v?: Record<string, string | number>) => t(`user.${k}`, v as never),
    [t],
  );
  const original = useCallback((k: OriginalWord) => t(`original.${k}`), [t]);
  const platform = useCallback(
    (code: string) => {
      const k = known(PLATFORMS, code);
      return k ? t(`platforms.${k}`) : code;
    },
    [t],
  );
  return { user, original, platform };
}
