import type { ReactNode } from "react";

import { AssistantBubble } from "@/features/assistant";
import { GuideHost } from "@/features/guide";
import { AppFrame } from "@/features/shell";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="contents max-[640px]:[--assistant-offset:64px]">
      <AppFrame>{children}</AppFrame>
      <AssistantBubble />
      <GuideHost />
    </div>
  );
}
