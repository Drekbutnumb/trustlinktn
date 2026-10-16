import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { PageTransition } from "@/components/motion";
import { TrustCardScreen } from "@/features/public-links";
import type { Locale } from "@/i18n/routing";

type PageProps = { params: Promise<{ locale: Locale; slug: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "publicLinks.meta" });
  return { title: t("card") };
}

/** A store's trust card (api map 3.3): its link, QR code and story image open it. */
export default async function Page({ params }: PageProps) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  return (
    <PageTransition>
      <TrustCardScreen slug={decodeURIComponent(slug)} />
    </PageTransition>
  );
}
