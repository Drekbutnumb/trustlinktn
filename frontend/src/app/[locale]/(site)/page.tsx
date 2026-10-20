import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { PageTransition } from "@/components/motion";
import { LandingPage } from "@/features/landing";
import { getPathname } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import { Words } from "@/i18n/words";

type PageProps = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "common.meta" });
  const languages = Object.fromEntries(
    routing.locales.map((l) => [l, getPathname({ locale: l, href: "/" })]),
  );

  return {
    title: { absolute: t("title") },
    description: t("description"),
    alternates: {
      canonical: getPathname({ locale, href: "/" }),
      languages: {
        ...languages,
        "x-default": getPathname({ locale: routing.defaultLocale, href: "/" }),
      },
    },
  };
}

export default async function Page({ params }: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  return (
    <Words of="(site)/page">
      <PageTransition>
        <main id="main" className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col">
          <LandingPage />
        </main>
      </PageTransition>
    </Words>
  );
}
