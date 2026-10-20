import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";
import type { ReactNode } from "react";

import "@/app/globals.css";
import { MotionProvider, NavigationPendingLine } from "@/components/motion";
import { DEFAULT_THEME, ThemeProvider, ThemeScript } from "@/components/theme";
import { Toaster } from "@/components/ui";
import { pickNamespaces, WORDS } from "@/i18n/namespaces";
import { localeDir, routing, type Locale } from "@/i18n/routing";
import { AuthProvider } from "@/lib/auth";
import { fontClassName, fontPreloads } from "@/styles/fonts";
import { THEME_COLOR } from "@/styles/theme-color";

type Params = Promise<{ locale: string }>;
type LayoutProps = { children: ReactNode; params: Params };

const OG_LOCALE: Record<Locale, string> = { fr: "fr_TN", ar: "ar_TN", en: "en_GB" };

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  colorScheme: "dark light",
  themeColor: THEME_COLOR[DEFAULT_THEME],
};

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

function metadataBase(): URL | undefined {
  try {
    return new URL(process.env.PUBLIC_BASE_URL ?? "http://127.0.0.1:3000");
  } catch {
    return undefined;
  }
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale: requested } = await params;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;
  const t = await getTranslations({ locale, namespace: "common.meta" });
  const title = t("title");
  const description = t("description");

  return {
    metadataBase: metadataBase(),
    applicationName: "TrustLinkTN",
    title: { default: title, template: t("titleTemplate") },
    description,
    icons: { icon: [{ url: "/favicon.svg", type: "image/svg+xml" }] },
    openGraph: {
      type: "website",
      siteName: "TrustLinkTN",
      title,
      description,
      locale: OG_LOCALE[locale],
      alternateLocale: routing.locales.filter((l) => l !== locale).map((l) => OG_LOCALE[l]),
    },
  };
}

export default async function LocaleLayout({ children, params }: LayoutProps) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const tCommon = await getTranslations({ locale, namespace: "common" });
  const tHeader = await getTranslations({ locale, namespace: "header" });

  return (
    <html
      lang={locale}
      dir={localeDir(locale)}
      className={`${fontClassName} min-h-full antialiased`}
      data-theme={DEFAULT_THEME}
      suppressHydrationWarning
    >
      <head>
        <ThemeScript />
        {fontPreloads(locale).map((href) => (
          <link key={href} rel="preload" href={href} as="font" type="font/woff2" crossOrigin="" />
        ))}
      </head>
      <body className="flex min-h-svh flex-col bg-bg font-sans text-text">
        <NextIntlClientProvider
          messages={pickNamespaces(await getMessages({ locale }), WORDS.layout)}
        >
          <ThemeProvider>
            <AuthProvider>
              <MotionProvider>
                <a
                  href="#main"
                  className="sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:start-4 focus-visible:top-4 focus-visible:z-[80] focus-visible:rounded-md focus-visible:border focus-visible:border-line-hi focus-visible:bg-panel focus-visible:px-4 focus-visible:py-2 focus-visible:text-[14px] focus-visible:font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red"
                >
                  {tCommon("skipToContent")}
                </a>
                <NavigationPendingLine />
                {children}
                <Toaster
                  closeLabel={tCommon("actions.close")}
                  label={tHeader("notifications")}
                  position="top-end"
                />
              </MotionProvider>
            </AuthProvider>
          </ThemeProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
