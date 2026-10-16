import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";

import { PageTransition } from "@/components/motion";
import { VerifyEmailScreen } from "@/features/public-links";
import type { Locale } from "@/i18n/routing";

type PageProps = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "publicLinks.meta" });
  // The token is in the URL: never indexed, never sent to another site as a referrer.
  return {
    title: t("verifyEmail"),
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
}

/** The e-mail confirmation link (`?token=`, api map 4.0), built by the backend's e-mail. */
export default async function Page({ params }: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <PageTransition>
      <Suspense>
        <VerifyEmailScreen />
      </Suspense>
    </PageTransition>
  );
}
