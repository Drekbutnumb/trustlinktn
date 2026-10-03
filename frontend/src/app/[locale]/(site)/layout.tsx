import type { ReactNode } from "react";

import { AssistantBubble, AssistantMenuEntry } from "@/features/assistant";
import { MobileTabBar, SiteFooter, SiteHeader } from "@/features/chrome";

/**
 * The public site's chrome (landing, sign-in, sign-up, the 404): header with the scroll
 * progress line and the assistant's row for the phone menu sheet, the page, footer, the phone
 * tab bar (sticky bottom, last in the flow), then the assistant bubble. The signed-in app has
 * its own frame: src/app/[locale]/(app)/layout.tsx.
 *
 * `contents`: the wrapper adds no box (the body's flex column keeps header, page and footer as
 * its items); it only carries `--assistant-offset`, so the bubble rises above the tab bar (64px)
 * below xl.
 */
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
