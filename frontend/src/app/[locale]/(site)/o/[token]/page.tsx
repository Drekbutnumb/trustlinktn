import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";

import { PageTransition } from "@/components/motion";
import { OrderLinkScreen } from "@/features/public-links";
import type { Locale } from "@/i18n/routing";

type PageProps = { params: Promise<{ locale: Locale; token: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "publicLinks.meta" });
  // The order's token is in the URL: never indexed, never sent to another site as a referrer.
  return { title: t("order"), robots: { index: false, follow: false }, referrer: "no-referrer" };
}

/** The order link of the WhatsApp message (api map 3.6): confirm, then received or not. */
export default async function Page({ params }: PageProps) {
  const { locale, token } = await params;
  setRequestLocale(locale);
  return (
    <PageTransition>
      <Suspense>
        <OrderLinkScreen token={decodeURIComponent(token)} />
      </Suspense>
    </PageTransition>
  );
}
