import type { ReactNode } from "react";

import { Words } from "@/i18n/words";

export default function BareLayout({ children }: { children: ReactNode }) {
  return (
    <Words of="(bare)/layout">
      <div className="contents">{children}</div>
    </Words>
  );
}
