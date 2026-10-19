import { getLocales } from "expo-localization";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { IntlProvider, type AbstractIntlMessages } from "use-intl";

import { getItem, KEYS, setItem } from "@/lib/storage";
import appAr from "@/messages/ar.json";
import appEn from "@/messages/en.json";
import appFr from "@/messages/fr.json";
import webAr from "@/shared/messages/ar.json";
import webEn from "@/shared/messages/en.json";
import webFr from "@/shared/messages/fr.json";

export const LOCALES = ["fr", "ar", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "fr";
export const TIME_ZONE = "Africa/Tunis";

const isLocale = (v: unknown): v is Locale => LOCALES.includes(v as Locale);

function messagesOf(
  web: Record<string, unknown>,
  app: Record<string, unknown>,
): AbstractIntlMessages {
  const { _review: _ignored, ...rest } = web;
  return { ...rest, app } as AbstractIntlMessages;
}

const MESSAGES: Record<Locale, AbstractIntlMessages> = {
  fr: messagesOf(webFr, appFr),
  ar: messagesOf(webAr, appAr),
  en: messagesOf(webEn, appEn),
};

function firstLocale(): Locale {
  const stored = getItem(KEYS.locale);
  if (isLocale(stored)) return stored;
  const phone = getLocales()[0]?.languageCode;
  return phone === "ar" || phone === "en" ? phone : DEFAULT_LOCALE;
}

interface LocaleContextValue {
  locale: Locale;
  rtl: boolean;
  setLocale: (locale: Locale) => void;
}

const LocaleContext = createContext<LocaleContextValue>({
  locale: DEFAULT_LOCALE,
  rtl: false,
  setLocale: () => {},
});

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setState] = useState<Locale>(firstLocale);
  const setLocale = useCallback((next: Locale) => {
    setItem(KEYS.locale, next);
    setState(next);
  }, []);
  const value = useMemo(() => ({ locale, rtl: locale === "ar", setLocale }), [locale, setLocale]);
  return (
    <LocaleContext.Provider value={value}>
      <IntlProvider
        locale={locale}
        messages={MESSAGES[locale]}
        timeZone={TIME_ZONE}
        onError={(error) => {
          if (__DEV__) console.warn(error.message);
        }}
      >
        {children}
      </IntlProvider>
    </LocaleContext.Provider>
  );
}

export function useAppLocale(): LocaleContextValue {
  return useContext(LocaleContext);
}

const RTL_LETTER = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
const LTR_LETTER = /[A-Za-z\u00C0-\u024F\u1E00-\u1EFF]/;

export function directionOf(words: string): "ltr" | "rtl" | null {
  for (const ch of words) {
    if (RTL_LETTER.test(ch)) return "rtl";
    if (LTR_LETTER.test(ch)) return "ltr";
  }
  return null;
}

export { useFormatter, useLocale, useNow, useTranslations } from "use-intl";
