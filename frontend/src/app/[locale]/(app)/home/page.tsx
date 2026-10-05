import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";

import { PageTransition } from "@/components/motion";
import { HomeScreen } from "@/features/home";
import type { Locale } from "@/i18n/routing";

type PageProps = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "shell.pages" });
  return { title: t("home") };
}

/**
 * "Accueil" (docs/design/home-desktop.dc.html, build map 2.3): the public disputes and the
 * communities, open to guests (a signed-in reader also gets what is due).
 */
export default async function Page({ params }: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <PageTransition>
      <Suspense>
        <HomeScreen />
      </Suspense>
    </PageTransition>
  );
}
