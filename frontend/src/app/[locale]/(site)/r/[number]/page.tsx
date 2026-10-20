import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { PageTransition } from "@/components/motion";
import { ReceiptScreen } from "@/features/public-links";
import type { Locale } from "@/i18n/routing";
import { Words } from "@/i18n/words";

type PageProps = { params: Promise<{ locale: Locale; number: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "publicLinks.meta" });
  return { title: t("receipt"), robots: { index: false, follow: false } };
}

export default async function Page({ params }: PageProps) {
  const { locale, number } = await params;
  setRequestLocale(locale);
  return (
    <Words of="(site)/r/[number]/page">
      <PageTransition>
        <ReceiptScreen number={decodeURIComponent(number)} />
      </PageTransition>
    </Words>
  );
}
