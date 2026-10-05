import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { PageTransition } from "@/components/motion";
import { MyDisputesScreen } from "@/features/my-disputes";
import type { Locale } from "@/i18n/routing";

type PageProps = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "myDisputes" });
  return { title: t("title") };
}

/**
 * "Mes litiges" (docs/design/disputes-desktop.dc.html, build map section 5): signed in only.
 */
export default async function Page({ params }: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <PageTransition>
      <MyDisputesScreen />
    </PageTransition>
  );
}
