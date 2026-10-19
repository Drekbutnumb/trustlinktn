import { setRequestLocale } from "next-intl/server";
import type { ReactNode } from "react";

import { AssistantBubble, AssistantMenuEntry } from "@/features/assistant";
import { MobileTabBar, SiteFooter, SiteHeader } from "@/features/chrome";
import type { Locale } from "@/i18n/routing";
import { Words } from "@/i18n/words";

type LayoutProps = { children: ReactNode; params: Promise<{ locale: string }> };

export default async function SiteLayout({ children, params }: LayoutProps) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  return (
    <Words of="(site)/layout">
      <div className="contents max-xl:[--assistant-offset:64px]">
        <SiteHeader menuExtra={<AssistantMenuEntry />} />
        {children}
        <SiteFooter />
        <MobileTabBar />
        <AssistantBubble />
      </div>
    </Words>
  );
}
