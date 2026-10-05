import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";

import { PageTransition } from "@/components/motion";
import { ClaimWindow } from "@/features/claim";
import type { Locale } from "@/i18n/routing";

type PageProps = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "claim" });
  return { title: t("title") };
}

/**
 * "Déposer une réclamation" (docs/design/claim-desktop.dc.html, build map section 5): signed in only;
 * `?about=store|number|company|buyer` picks who, `?draft=<id>` resumes a draft.
 */
export default async function Page({ params }: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <PageTransition>
      <Suspense>
        <ClaimWindow />
      </Suspense>
    </PageTransition>
  );
}
