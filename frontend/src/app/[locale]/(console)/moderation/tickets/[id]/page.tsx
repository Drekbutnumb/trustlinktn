import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";

import { PageTransition } from "@/components/motion";
import { TicketsScreen } from "@/features/mod-tickets";
import type { Locale } from "@/i18n/routing";
import { Words } from "@/i18n/words";

type PageProps = { params: Promise<{ locale: string; id: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as Locale, namespace: "shell.moderation" });
  return { title: t("title") };
}

export default async function Page({ params }: PageProps) {
  const { locale, id } = await params;
  setRequestLocale(locale as Locale);
  return (
    <Words of="(console)/moderation/tickets/[id]/page">
      <PageTransition>
        <Suspense>
          <TicketsScreen ticketId={decodeURIComponent(id)} />
        </Suspense>
      </PageTransition>
    </Words>
  );
}
