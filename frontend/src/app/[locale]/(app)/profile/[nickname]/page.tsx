import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { Suspense } from "react";

import { PageTransition } from "@/components/motion";
import { ProfileScreen } from "@/features/profile";
import type { Locale } from "@/i18n/routing";
import { Words } from "@/i18n/words";

type PageProps = { params: Promise<{ locale: Locale; nickname: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { nickname } = await params;
  return { title: `@${decodeURIComponent(nickname).replace(/^@/, "")}` };
}

export default async function Page({ params }: PageProps) {
  const { locale, nickname } = await params;
  setRequestLocale(locale);
  return (
    <Words of="(app)/profile/[nickname]/page">
      <PageTransition>
        <Suspense>
          <ProfileScreen nickname={decodeURIComponent(nickname).replace(/^@/, "")} />
        </Suspense>
      </PageTransition>
    </Words>
  );
}
