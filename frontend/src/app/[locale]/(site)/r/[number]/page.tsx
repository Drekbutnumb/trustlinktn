import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { PageTransition } from "@/components/motion";
import { ReceiptScreen } from "@/features/public-links";
import type { Locale } from "@/i18n/routing";

type PageProps = { params: Promise<{ locale: Locale; number: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "publicLinks.meta" });
  return { title: t("receipt"), robots: { index: false, follow: false } };
}

/** The receipt check (api map 3.5): the QR code printed on a receipt opens it. */
export default async function Page({ params }: PageProps) {
  const { locale, number } = await params;
  setRequestLocale(locale);
  return (
    <PageTransition>
      <ReceiptScreen number={decodeURIComponent(number)} />
    </PageTransition>
  );
}
