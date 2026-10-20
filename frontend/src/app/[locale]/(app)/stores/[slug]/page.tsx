import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { Suspense } from "react";

import { PageTransition } from "@/components/motion";
import { StoreScreen } from "@/features/store";
import type { Locale } from "@/i18n/routing";
import { Words } from "@/i18n/words";

type PageProps = { params: Promise<{ locale: Locale; slug: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  return { title: decodeURIComponent(slug) };
}

export default async function Page({ params }: PageProps) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  return (
    <Words of="(app)/stores/[slug]/page">
      <PageTransition>
        <Suspense>
          <StoreScreen slug={decodeURIComponent(slug)} />
        </Suspense>
      </PageTransition>
    </Words>
  );
}
