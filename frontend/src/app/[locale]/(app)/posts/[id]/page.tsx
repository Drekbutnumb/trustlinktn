import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { PageTransition } from "@/components/motion";
import { PostScreen } from "@/features/post";
import type { Locale } from "@/i18n/routing";
import { Words } from "@/i18n/words";

type PageProps = { params: Promise<{ locale: Locale; id: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "post" });
  return { title: t("title") };
}

export default async function Page({ params }: PageProps) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  return (
    <Words of="(app)/posts/[id]/page">
      <PageTransition>
        <PostScreen id={decodeURIComponent(id)} />
      </PageTransition>
    </Words>
  );
}
