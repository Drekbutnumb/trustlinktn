import type { ReactNode } from "react";

import { AssistantBubble, AssistantMenuEntry } from "@/features/assistant";
import { MobileTabBar, SiteFooter, SiteHeader } from "@/features/chrome";

export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <div className="contents max-xl:[--assistant-offset:64px]">
      <SiteHeader menuExtra={<AssistantMenuEntry />} />
      {children}
      <SiteFooter />
      <MobileTabBar />
      <AssistantBubble />
    </div>
  );
}
