import type { ReactNode } from "react";

import { AssistantBubble } from "@/features/assistant";
import { GuideHost } from "@/features/guide";
import { AppFrame } from "@/features/shell";

/**
 * Every app page (signed in, or the guest version of an open page) sits in the app frame:
 * the left menu, the page, the phone's bottom bar (docs/design/home-desktop.dc.html). A page
 * that needs an account guards itself (`RequireAuth`), so open pages keep their guest view.
 *
 * `contents`: see (site)/layout.tsx; the bottom bar exists only under 640px here.
 *
 * `GuideHost`: the guide "Premiers pas" of a signed-in account (its windows and lit steps).
 */
export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="contents max-[640px]:[--assistant-offset:64px]">
      <AppFrame>{children}</AppFrame>
      <AssistantBubble />
      <GuideHost />
    </div>
  );
}
