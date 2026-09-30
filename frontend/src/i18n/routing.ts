import { defineRouting } from "next-intl/routing";

/** Supported locales. French is the default and carries no URL prefix (`/`), Arabic is `/ar`, English `/en`. */
export const locales = ["fr", "ar", "en"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "fr";

export const routing = defineRouting({
  locales,
  defaultLocale,
  // "/" for French, "/ar/..." and "/en/..." for the others.
  localePrefix: "as-needed",
  // The URL is the only source of truth: "/" is always French, whatever the browser language.
  // (The account's `language` preference can redirect after sign-in if wanted.)
  localeDetection: false,
});

/** Locales written right-to-left. Adding one here is enough: layout `dir` and helpers follow. */
export const rtlLocales: readonly Locale[] = ["ar"];

/**
 * Short label of each locale (drawing: FR · ع · EN). The language pill and the phone header
 * read this one table; a new locale is a compile error here until it has a label.
 */
export const localeLabels: Record<Locale, string> = { fr: "FR", ar: "ع", en: "EN" };

export function isRtl(locale: string): boolean {
  return (rtlLocales as readonly string[]).includes(locale);
}

export function localeDir(locale: string): "rtl" | "ltr" {
  return isRtl(locale) ? "rtl" : "ltr";
}
