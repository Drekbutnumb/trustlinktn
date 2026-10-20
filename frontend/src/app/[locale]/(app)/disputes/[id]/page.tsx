import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { PageTransition } from "@/components/motion";
import { DisputeScreen } from "@/features/dispute";
import type { Locale } from "@/i18n/routing";
import { Words } from "@/i18n/words";

type PageProps = { params: Promise<{ locale: Locale; id: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale, id } = await params;
  const t = await getTranslations({ locale, namespace: "dispute.screen" });
  const ref = decodeURIComponent(id);
  return { title: /^TL-/i.test(ref) ? `${t("title")} ${ref.slice(0, 20)}` : t("title") };
}

export default async function Page({ params }: PageProps) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  return (
    <Words of="(app)/disputes/[id]/page">
      <PageTransition>
        <DisputeScreen id={decodeURIComponent(id)} />
      </PageTransition>
    </Words>
  );
}
