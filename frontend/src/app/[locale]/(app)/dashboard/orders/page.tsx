import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";

import { PageTransition } from "@/components/motion";
import { StoreOrdersScreen } from "@/features/orders";
import type { Locale } from "@/i18n/routing";

type PageProps = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "orders.store" });
  return { title: t("title") };
}

/** "Ma boutique › Commandes" (docs/design/dashboard-desktop.dc.html, tab orders; ORD-5, ORD-7). */
export default async function Page({ params }: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <PageTransition>
      <Suspense>
        <StoreOrdersScreen />
      </Suspense>
    </PageTransition>
  );
}
