import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";

import { PageTransition } from "@/components/motion";
import { CatalogueScreen } from "@/features/catalogue";
import type { Locale } from "@/i18n/routing";

type PageProps = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "catalogue" });
  return { title: t("title") };
}

/**
 * "Ma boutique › Produits" (docs/design/dashboard-desktop.dc.html, tab products; build map section 6):
 * a verified store only; `?product=new|<id>` opens the product window.
 */
export default async function Page({ params }: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <PageTransition>
      <Suspense>
        <CatalogueScreen />
      </Suspense>
    </PageTransition>
  );
}
