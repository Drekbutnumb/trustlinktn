import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";

import { PageTransition } from "@/components/motion";
import { EvidenceScreen } from "@/features/mod-evidence";
import type { Locale } from "@/i18n/routing";

type PageProps = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as Locale, namespace: "shell.moderation" });
  return { title: t("title") };
}

/** Modération › Preuves à masquer: the queue (on a wide screen the oldest file opens beside it). */
export default async function Page({ params }: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  return (
    <PageTransition>
      <Suspense>
        <EvidenceScreen />
      </Suspense>
    </PageTransition>
  );
}
