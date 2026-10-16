import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { PageTransition } from "@/components/motion";
import { RulesScreen } from "@/features/info";
import type { Locale } from "@/i18n/routing";

type PageProps = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "info.rules" });
  return { title: t("title"), description: t("lead") };
}

/**
 * "Règles des litiges" (/rules): how a dispute goes, as facts; the numbers come from
 * GET /reference. Public, no sign-in.
 */
export default async function Page({ params }: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <PageTransition>
      <RulesScreen />
    </PageTransition>
  );
}
