import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";

import { PageTransition } from "@/components/motion";
import { TicketsScreen } from "@/features/mod-tickets";
import type { Locale } from "@/i18n/routing";

type PageProps = { params: Promise<{ locale: string; id: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as Locale, namespace: "shell.moderation" });
  return { title: t("title") };
}

/** Moderation › Tickets with one ticket open (a link to /moderation/tickets/<id> opens it). */
export default async function Page({ params }: PageProps) {
  const { locale, id } = await params;
  setRequestLocale(locale as Locale);
  return (
    <PageTransition>
      <Suspense>
        <TicketsScreen ticketId={decodeURIComponent(id)} />
      </Suspense>
    </PageTransition>
  );
}
