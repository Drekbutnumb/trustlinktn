import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";

import { PageTransition } from "@/components/motion";
import { sectionOf, SettingsScreen } from "@/features/settings";
import type { Locale } from "@/i18n/routing";

type PageProps = { params: Promise<{ locale: Locale; section: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "settings" });
  return { title: t("title") };
}

/** One section of "Paramètres" (docs/design/settings-desktop.dc.html; build map ACC-3…6, TKT-2). */
export default async function Page({ params }: PageProps) {
  const { locale, section } = await params;
  setRequestLocale(locale);
  return (
    <PageTransition>
      <Suspense>
        <SettingsScreen section={sectionOf(section)} />
      </Suspense>
    </PageTransition>
  );
}
