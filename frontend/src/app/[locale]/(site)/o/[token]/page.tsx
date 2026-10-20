import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";

import { PageTransition } from "@/components/motion";
import { OrderLinkScreen } from "@/features/public-links";
import type { Locale } from "@/i18n/routing";
import { Words } from "@/i18n/words";

type PageProps = { params: Promise<{ locale: Locale; token: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "publicLinks.meta" });
  return { title: t("order"), robots: { index: false, follow: false }, referrer: "no-referrer" };
}

export default async function Page({ params }: PageProps) {
  const { locale, token } = await params;
  setRequestLocale(locale);
  return (
    <Words of="(site)/o/[token]/page">
      <PageTransition>
        <Suspense>
          <OrderLinkScreen token={decodeURIComponent(token)} />
        </Suspense>
      </PageTransition>
    </Words>
  );
}
