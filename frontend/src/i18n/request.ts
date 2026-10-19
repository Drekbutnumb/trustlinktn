import type { AbstractIntlMessages } from "next-intl";
import { hasLocale } from "next-intl";
import { getRequestConfig } from "next-intl/server";

import { routing, type Locale } from "./routing";

export const TIME_ZONE = "Africa/Tunis";

export async function loadMessages(locale: Locale): Promise<AbstractIntlMessages> {
  const mod = (await import(`../../messages/${locale}.json`)) as {
    default: Record<string, unknown>;
  };
  const messages = { ...mod.default };
  delete messages._review;
  return messages as AbstractIntlMessages;
}

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;

  return {
    locale,
    messages: await loadMessages(locale),
    timeZone: TIME_ZONE,
  };
});
