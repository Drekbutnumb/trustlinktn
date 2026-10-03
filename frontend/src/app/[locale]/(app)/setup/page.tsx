import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { PageTransition } from "@/components/motion";
import { SetupScreen } from "@/features/setup";
import type { Locale } from "@/i18n/routing";

type PageProps = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "setup" });
  return { title: t("title") };
}

/**
 * The new store (docs/design/start-desktop.dc.html, build map section 1): verify, prepare, open.
 * Sign-up sends a store account here; the frame's "Ma boutique (à vérifier)" too.
 */
export default async function Page({ params }: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <PageTransition>
      <SetupScreen />
    </PageTransition>
  );
}
