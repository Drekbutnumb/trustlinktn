import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { ReactNode } from "react";

import "@/app/globals.css";
import { MotionProvider, NavigationPendingLine } from "@/components/motion";
import { DEFAULT_THEME, ThemeProvider, ThemeScript } from "@/components/theme";
import { Toaster } from "@/components/ui";
import { AssistantBubble, AssistantMenuEntry } from "@/features/assistant";
import { MobileTabBar, SiteFooter, SiteHeader } from "@/features/chrome";
import { localeDir, routing, type Locale } from "@/i18n/routing";
import { AuthProvider } from "@/lib/auth";
import { fontClassName } from "@/styles/fonts";
import { THEME_COLOR } from "@/styles/theme-color";

/**
 * This is the root layout: <html> needs the locale for `lang` and `dir`, so there is no
 * src/app/layout.tsx above it (Next.js allows the root layout under a dynamic segment; `locale`
 * is therefore also readable server-side through `next/root-params`).
 *
 * Providers, outermost first: messages (next-intl), theme (`data-theme` on <html>, set before
 * paint by <ThemeScript /> in <head>), auth session (restored from the refresh cookie on mount),
 * motion (Framer Motion's `reducedMotion="user"` + Lenis smooth scrolling, off under reduced
 * motion).
 *
 * The site chrome is mounted here once for every page: skip link, the red scan line of a
 * pending navigation, header (with the scroll progress line), the page, footer, the phone tab
 * bar (sticky bottom, last in the flow), then the fixed widgets (assistant bubble, toasts).
 * Phones have no floating assistant button (the phone drawing has none): the header's menu
 * sheet gets the assistant's row instead. Each page wraps its `<main>` in `<PageTransition>`
 * (the layout itself never enters or exits, so it cannot carry the page transition).
 */

type Params = Promise<{ locale: string }>;
type LayoutProps = { children: ReactNode; params: Params };

const OG_LOCALE: Record<Locale, string> = { fr: "fr_TN", ar: "ar_TN", en: "en_GB" };

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  colorScheme: "dark light",
  // The browser bar on phones matches the page, not the OS: the server always renders the default
  // theme (dark), whatever `prefers-color-scheme` says. ThemeProvider switches this <meta> to the
  // light `--bg` for a visitor who chose light mode.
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
  // Enables static rendering of the pages below.
  setRequestLocale(locale);
  const tCommon = await getTranslations({ locale, namespace: "common" });
  const tHeader = await getTranslations({ locale, namespace: "header" });

  return (
    <html
      lang={locale}
      dir={localeDir(locale)}
      // `min-h-full`, not `h-full`: <html> must be as tall as the page so the body background
      // (one red glow, top right) is placed the same with Lenis, without it and before hydration.
      className={`${fontClassName} min-h-full antialiased`}
      // The server always renders the design's default (dark); ThemeScript switches the attribute
      // to the visitor's stored choice, if any, before the first paint (the OS preference is never
      // read: dark first), hence no hydration warning for it.
      data-theme={DEFAULT_THEME}
      suppressHydrationWarning
    >
      <head>
        <ThemeScript />
      </head>
      {/* Below xl the phone tab bar (64px) takes the bottom: fixed widgets move up by that much. */}
      <body className="flex min-h-svh flex-col bg-bg font-sans text-text max-xl:[--assistant-offset:64px]">
        <NextIntlClientProvider>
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
                <SiteHeader menuExtra={<AssistantMenuEntry />} />
                {children}
                <SiteFooter />
                <MobileTabBar />
                <AssistantBubble />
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
