import type { AbstractIntlMessages } from "next-intl";
import { hasLocale } from "next-intl";
import { getRequestConfig } from "next-intl/server";

import { routing, type Locale } from "./routing";

/** Tunisia has a single time zone; fixing it avoids server/client date mismatches. */
export const TIME_ZONE = "Africa/Tunis";

/**
 * Loads `messages/<locale>.json`. The optional top-level `_review` array (translation notes for
 * the user to check) is dropped so it never reaches next-intl or the browser.
 */
export async function loadMessages(locale: Locale): Promise<AbstractIntlMessages> {
  const mod = (await import(`../../messages/${locale}.json`)) as {
    default: Record<string, unknown>;
  };
  const messages = { ...mod.default };
  delete messages._review;
  return messages as AbstractIntlMessages;
}

export default getRequestConfig(async ({ requestLocale }) => {
  // `requestLocale` is the `[locale]` segment matched by src/proxy.ts; unknown values fall back
  // to the default locale (the segment also acts as a catch-all for unknown paths).
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;

  return {
    locale,
    messages: await loadMessages(locale),
    timeZone: TIME_ZONE,
  };
});
