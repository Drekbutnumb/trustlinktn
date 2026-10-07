import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";

import { PageTransition } from "@/components/motion";
import { UsersScreen } from "@/features/mod-users";
import type { Locale } from "@/i18n/routing";

type PageProps = { params: Promise<{ locale: Locale; id: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "shell.moderation" });
  return { title: t("title") };
}

/** Moderation › Comptes › one account (its facts, sanctions, access, history; `?part=`). */
export default async function Page({ params }: PageProps) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  return (
    <PageTransition>
      <Suspense>
        <UsersScreen id={decodeURIComponent(id)} />
      </Suspense>
    </PageTransition>
  );
}
