import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { PageTransition } from "@/components/motion";
import { SignupPage } from "@/features/signup";
import type { Locale } from "@/i18n/routing";

type PageProps = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "signup.meta" });
  return { title: t("title"), description: t("description") };
}

export default async function Page({ params }: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  return (
    <PageTransition>
      <main id="main" className="relative mx-auto flex w-full max-w-[1440px] flex-1 flex-col">
        <SignupPage />
      </main>
    </PageTransition>
  );
}
