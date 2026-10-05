import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { PageTransition } from "@/components/motion";
import { PostScreen } from "@/features/post";
import type { Locale } from "@/i18n/routing";

type PageProps = { params: Promise<{ locale: Locale; id: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "post" });
  return { title: t("title") };
}

/**
 * One community post (docs/design/post-desktop.dc.html, build map COM-3 / COM-6): public to read,
 * an account to reply, react or follow.
 */
export default async function Page({ params }: PageProps) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  return (
    <PageTransition>
      <PostScreen id={decodeURIComponent(id)} />
    </PageTransition>
  );
}
