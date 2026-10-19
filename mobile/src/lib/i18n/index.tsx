import { getLocales } from "expo-localization";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { IntlProvider, type AbstractIntlMessages } from "use-intl";

import { getItem, KEYS, setItem } from "@/lib/storage";

export const LOCALES = ["fr", "ar", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "fr";
export const TIME_ZONE = "Africa/Tunis";

const isLocale = (v: unknown): v is Locale => LOCALES.includes(v as Locale);

type Catalog = Record<string, unknown>;

const CATALOGS: Record<Locale, () => { web: Catalog; app: Catalog }> = {
  fr: () => ({ web: require("@/shared/messages/fr.json"), app: require("@/messages/fr.json") }),
  ar: () => ({ web: require("@/shared/messages/ar.json"), app: require("@/messages/ar.json") }),
  en: () => ({ web: require("@/shared/messages/en.json"), app: require("@/messages/en.json") }),
};

const built = new Map<Locale, AbstractIntlMessages>();

export function messagesFor(locale: Locale): AbstractIntlMessages {
  const cached = built.get(locale);
  if (cached) return cached;
  const { web, app } = CATALOGS[locale]();
  const { _review: _ignored, ...rest } = web;
  const messages = { ...rest, app } as AbstractIntlMessages;
  built.set(locale, messages);
  return messages;
}

export function builtLocales(): Locale[] {
  return [...built.keys()];
}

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
        messages={messagesFor(locale)}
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
