import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";

import { PageTransition } from "@/components/motion";
import { ProofsScreen } from "@/features/proofs";
import type { Locale } from "@/i18n/routing";

type PageProps = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "proofs" });
  return { title: t("title"), description: t("lead") };
}

/** "Mes preuves": the proof locker and the in-app recorder (no drawing; project-context 14). */
export default async function Page({ params }: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <PageTransition>
      <Suspense>
        <ProofsScreen />
      </Suspense>
    </PageTransition>
  );
}
