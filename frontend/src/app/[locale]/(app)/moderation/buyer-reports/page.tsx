import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";

import { PageTransition } from "@/components/motion";
import { BuyerReportsScreen } from "@/features/mod-buyer-reports";
import type { Locale } from "@/i18n/routing";

type PageProps = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "shell.moderation" });
  return { title: t("title") };
}

/**
 * "Modération › Rapports acheteurs": flagged accounts and the trace of a code (`?part=`
 * flags | trace, the flag state in `?status=`, the opened flag in `?id=`).
 */
export default async function Page({ params }: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <PageTransition>
      <Suspense>
        <BuyerReportsScreen />
      </Suspense>
    </PageTransition>
  );
}
