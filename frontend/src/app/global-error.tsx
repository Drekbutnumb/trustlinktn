"use client";

import { useParams } from "next/navigation";
import type { AbstractIntlMessages } from "next-intl";
import { hasLocale, NextIntlClientProvider, useTranslations } from "next-intl";
import { useEffect } from "react";

import "@/app/globals.css";
import { ThemeScript } from "@/components/theme";
import { Button, ErrorFallback } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { localeDir, routing, type Locale } from "@/i18n/routing";
import { ROUTES } from "@/lib/routes";
import { fontClassName } from "@/styles/fonts";

import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import fr from "../../messages/fr.json";

/**
 * Last-resort boundary: replaces the root layout when the layout itself throws.
 * It must render its own <html> / <body>, so it repeats the layout's shell (fonts,
 * theme script, tokens) and mounts a next-intl provider with the catalog of the
 * current locale (from the URL segment; French when unknown). The copy is the
 * same as error.tsx: `errors.generic` + `common.actions`.
 */
const CATALOGS: Record<Locale, Record<string, unknown>> = { fr, ar, en };

/** Drops the translators' `_review` notes (ar.json) that request.ts strips on the server. */
function messagesFor(locale: Locale): AbstractIntlMessages {
  const { _review: _notes, ...messages } = CATALOGS[locale];
  return messages as AbstractIntlMessages;
}

function GlobalErrorScreen({ error, retry }: { error: Error; retry: () => void }) {
  const t = useTranslations("errors.generic");
  const tActions = useTranslations("common.actions");
  return (
    <main className="flex min-h-full flex-1 flex-col items-center justify-center px-4 py-16">
      <ErrorFallback
        className="w-full max-w-md"
        size="lg"
        title={t("title")}
        text={t("text")}
        retryLabel={tActions("retry")}
        onRetry={retry}
        error={error}
        actions={
          <Button asChild variant="outline" size="lg">
            <Link href={ROUTES.landing}>{tActions("backHome")}</Link>
          </Button>
        }
      />
    </main>
  );
}

export default function GlobalError({
  error,
  retry,
  reset,
}: {
  error: Error & { digest?: string };
  retry?: () => void;
  reset: () => void;
}) {
  const params = useParams<{ locale?: string }>();
  const requested = params?.locale;
  const locale: Locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html
      lang={locale}
      dir={localeDir(locale)}
      data-theme="dark"
      className={`${fontClassName} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <ThemeScript />
      </head>
      <body className="flex min-h-full flex-col bg-bg font-sans text-text">
        <NextIntlClientProvider locale={locale} messages={messagesFor(locale)}>
          <GlobalErrorScreen error={error} retry={retry ?? reset} />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
