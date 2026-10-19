import { setRequestLocale } from "next-intl/server";
import type { ReactNode } from "react";

import { AssistantBubble } from "@/features/assistant";
import { GuideHost } from "@/features/guide";
import { AppFrame } from "@/features/shell";
import type { Locale } from "@/i18n/routing";
import { Words } from "@/i18n/words";

type LayoutProps = { children: ReactNode; params: Promise<{ locale: string }> };

export default async function AppLayout({ children, params }: LayoutProps) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  return (
    <Words of="(app)/layout">
      <div className="contents max-[640px]:[--assistant-offset:64px]">
        <AppFrame>{children}</AppFrame>
        <AssistantBubble />
        <GuideHost />
      </div>
    </Words>
  );
}
