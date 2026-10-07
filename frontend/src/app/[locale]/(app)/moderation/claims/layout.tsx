import { setRequestLocale } from "next-intl/server";
import { Suspense, type ReactNode } from "react";

import { ClaimsScreen } from "@/features/mod-claims";
import type { Locale } from "@/i18n/routing";

type LayoutProps = { children: ReactNode; params: Promise<{ locale: string }> };

/**
 * "Modération › Réclamations": the frame and the queue stay mounted while cases open on the right
 * (a layout does not re-render between /moderation/claims/<a> and /<b>), so the list keeps its
 * place, search and filters; each page brings its side (and its own page transition).
 */
export default async function Layout({ children, params }: LayoutProps) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  return (
    <Suspense>
      <ClaimsScreen>{children}</ClaimsScreen>
    </Suspense>
  );
}
