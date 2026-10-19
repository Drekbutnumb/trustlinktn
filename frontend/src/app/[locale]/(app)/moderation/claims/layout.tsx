import { setRequestLocale } from "next-intl/server";
import { Suspense, type ReactNode } from "react";

import { ClaimsScreen } from "@/features/mod-claims";
import type { Locale } from "@/i18n/routing";

type LayoutProps = { children: ReactNode; params: Promise<{ locale: string }> };

export default async function Layout({ children, params }: LayoutProps) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  return (
    <Suspense>
      <ClaimsScreen>{children}</ClaimsScreen>
    </Suspense>
  );
}
