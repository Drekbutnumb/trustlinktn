import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";

import { PageTransition } from "@/components/motion";
import { CaseView } from "@/features/mod-claims";
import type { Locale } from "@/i18n/routing";

type PageProps = { params: Promise<{ locale: Locale; id: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "shell.moderation" });
  return { title: t("title") };
}

/** One claim case, on the right of the queue (the layout keeps the list mounted). */
export default async function Page({ params }: PageProps) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const claimId = decodeURIComponent(id);
  return (
    <PageTransition>
      <Suspense>
        <CaseView key={claimId} id={claimId} />
      </Suspense>
    </PageTransition>
  );
}
