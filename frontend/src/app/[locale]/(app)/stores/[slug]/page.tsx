import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { Suspense } from "react";

import { PageTransition } from "@/components/motion";
import { StoreScreen } from "@/features/store";
import type { Locale } from "@/i18n/routing";

type PageProps = { params: Promise<{ locale: Locale; slug: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  return { title: decodeURIComponent(slug) };
}

/** A store's page (docs/design/store-desktop.dc.html; build map SPG-1…6): public, no sign-in. */
export default async function Page({ params }: PageProps) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  return (
    <PageTransition>
      <Suspense>
        <StoreScreen slug={decodeURIComponent(slug)} />
      </Suspense>
    </PageTransition>
  );
}
