import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";

import { PageTransition } from "@/components/motion";
import { CheckoutScreen } from "@/features/checkout";
import type { Locale } from "@/i18n/routing";

type PageProps = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "checkout" });
  return { title: t("title") };
}

/**
 * The ordering page (docs/design/order-desktop.dc.html; build map ORD-2): opens in its own tab from
 * the basket or the product window, `?store=<profile id>` = the basket's group of that store.
 */
export default async function Page({ params }: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <PageTransition>
      <Suspense>
        <CheckoutScreen />
      </Suspense>
    </PageTransition>
  );
}
