import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { PageTransition } from "@/components/motion";
import { ProductPage } from "@/features/market";
import type { Locale } from "@/i18n/routing";

type PageProps = { params: Promise<{ locale: Locale; id: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "market.window" });
  return { title: t("pageTitle") };
}

/** One product as a page (a shared link): the Marché's product window, in place. */
export default async function Page({ params }: PageProps) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  return (
    <PageTransition>
      <ProductPage id={decodeURIComponent(id)} />
    </PageTransition>
  );
}
