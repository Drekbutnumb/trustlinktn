import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { PageTransition } from "@/components/motion";
import { AppPage } from "@/features/shell";
import type { Locale } from "@/i18n/routing";

type PageProps = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "shell.pages" });
  return { title: t("home") };
}

/**
 * "Accueil" (docs/design/home-desktop.dc.html). Section 0 of the build plan: the frame only;
 * the two feeds and the right column come with section 3 (build map 2.3).
 */
export default async function Page({ params }: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "shell.pages" });

  return (
    <PageTransition>
      <AppPage title={t("home")} />
    </PageTransition>
  );
}
