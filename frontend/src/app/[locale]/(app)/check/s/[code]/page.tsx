import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { PageTransition } from "@/components/motion";
import { SharedReportScreen } from "@/features/public-links";
import type { Locale } from "@/i18n/routing";
import { Words } from "@/i18n/words";

type PageProps = { params: Promise<{ locale: Locale; code: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "publicLinks.meta" });
  return { title: t("shared") };
}

export default async function Page({ params }: PageProps) {
  const { locale, code } = await params;
  setRequestLocale(locale);
  return (
    <Words of="(app)/check/s/[code]/page">
      <PageTransition>
        <SharedReportScreen code={decodeURIComponent(code)} />
      </PageTransition>
    </Words>
  );
}
