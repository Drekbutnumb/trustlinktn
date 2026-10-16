import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { PageTransition } from "@/components/motion";
import { HelpScreen } from "@/features/info";
import { HelpSection } from "@/features/settings";
import type { Locale } from "@/i18n/routing";

type PageProps = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "info.help" });
  return { title: t("title"), description: t("lead") };
}

/** "Aide" for everyone (/help): the help topics of Paramètres › Aide, then who to ask. Public. */
export default async function Page({ params }: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <PageTransition>
      <HelpScreen topics={<HelpSection />} />
    </PageTransition>
  );
}
