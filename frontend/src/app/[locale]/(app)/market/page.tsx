import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";

import { PageTransition } from "@/components/motion";
import { MarketScreen } from "@/features/market";
import type { Locale } from "@/i18n/routing";

type PageProps = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "market" });
  return { title: t("pageTitle") };
}

/**
 * The Marché (docs/design/home-desktop.dc.html, feed = market; build map section 6): public to read;
 * `?p=<id>` opens a product's window, `?q=` runs a search.
 */
export default async function Page({ params }: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <PageTransition>
      <Suspense>
        <MarketScreen />
      </Suspense>
    </PageTransition>
  );
}
