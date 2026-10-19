"use client";

import { useLocale, useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";

import { Link, usePathname } from "./navigation";
import { localeLabels, routing } from "./routing";

function subscribe(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  return () => window.removeEventListener("popstate", onChange);
}
const readSearch = () => window.location.search;
const noSearch = () => "";

type LanguageSwitchProps = {
  className?: string;
};

export function LanguageSwitch({ className = "" }: LanguageSwitchProps) {
  const locale = useLocale();
  const pathname = usePathname();
  const search = useSyncExternalStore(subscribe, readSearch, noSearch);
  const query = search ? Object.fromEntries(new URLSearchParams(search)) : undefined;
  const t = useTranslations("header");
  const tLocales = useTranslations("common.locales");

  return (
    <nav
      aria-label={t("language")}
      dir="ltr"
      className={`flex overflow-hidden rounded-md border border-line text-[13px] font-bold ${className}`}
    >
      {routing.locales.map((target) => {
        const active = target === locale;
        return (
          <Link
            key={target}
            href={query ? { pathname, query } : pathname}
            locale={target}
            hrefLang={target}
            lang={target}
            title={tLocales(target)}
            aria-label={tLocales(target)}
            aria-current={active ? "true" : undefined}
            className={[
              "flex h-9 items-center px-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-red max-md:min-h-11 max-md:min-w-11 max-md:justify-center",
              target === "ar" ? "font-arabic" : "",
              active ? "bg-panel2 text-text" : "text-muted hover:text-text",
            ].join(" ")}
          >
            {localeLabels[target]}
          </Link>
        );
      })}
    </nav>
  );
}
