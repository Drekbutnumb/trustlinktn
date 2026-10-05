import type { ReactNode } from "react";

/**
 * Bare pages (the ordering page, drawing order-desktop): no left menu, no site header or footer;
 * the page draws its own thin bar. Signed-in only, each page guards itself.
 */
export default function BareLayout({ children }: { children: ReactNode }) {
  return <div className="contents">{children}</div>;
}
