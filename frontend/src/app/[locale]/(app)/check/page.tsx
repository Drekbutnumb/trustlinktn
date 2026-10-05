import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";

import { PageTransition } from "@/components/motion";
import { VerifyScreen } from "@/features/verify";
import type { Locale } from "@/i18n/routing";

type PageProps = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "verify" });
  return { title: t("title") };
}

/**
 * "Vérifier" (docs/design/verify-desktop.dc.html, build map section 4): open to guests; a store's
 * report is public (`?q=<store link>` opens it), a number's report needs an account.
 */
export default async function Page({ params }: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <PageTransition>
      <Suspense>
        <VerifyScreen />
      </Suspense>
    </PageTransition>
  );
}
