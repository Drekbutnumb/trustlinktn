import type { ReactNode } from "react";

import { Words } from "@/i18n/words";
import { SessionGate } from "@/lib/auth/gate";

export default function BareLayout({ children }: { children: ReactNode }) {
  return (
    <Words of="(bare)/layout">
      <div className="contents">
        <SessionGate>{children}</SessionGate>
      </div>
    </Words>
  );
}
