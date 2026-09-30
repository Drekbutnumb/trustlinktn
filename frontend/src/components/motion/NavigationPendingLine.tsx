"use client";

import { clsx } from "clsx";
import { useLocale } from "next-intl";
import { useLayoutEffect } from "react";

import { usePathname } from "@/i18n/navigation";
import { settleOrphanedLinks, useNavigationPending } from "@/lib/navigation-pending";

import styles from "./motion.module.css";
import { usePrefersReducedMotion } from "./usePrefersReducedMotion";

export interface NavigationPendingLineProps {
  className?: string;
}

/**
 * The red scan line: while a navigation started from a `Link` is pending, a thin `--red` beam
 * sweeps across the very top of the viewport (towards the reading direction), then fades out
 * as the new page shows. Mount it once, in the layout.
 *
 * The state comes from `@/lib/navigation-pending` (every `Link` of `@/i18n/navigation` reports
 * Next's `useLinkStatus()` there); a new location (path or language) also ends the navigations
 * whose link unmounted on the way. The CSS does the timing (motion.module.css `.navLine`): the
 * line appears only when the wait lasts longer than `--dur-fast` (a fast navigation shows
 * nothing), fades out in `--dur`, and leaves the render tree once faded, so no animation runs
 * while nothing is pending. Decorative: screen readers get the new page itself. Under reduced
 * motion it is not rendered at all.
 */
export function NavigationPendingLine({ className }: NavigationPendingLineProps) {
  const pending = useNavigationPending();
  const reduced = usePrefersReducedMotion();
  const pathname = usePathname();
  const locale = useLocale();

  // In the commit that shows the new page, like the links' own reports.
  useLayoutEffect(() => {
    settleOrphanedLinks();
  }, [pathname, locale]);

  if (reduced) return null;

  return (
    <div
      aria-hidden="true"
      data-slot="navigation-pending"
      data-pending={pending ? "true" : "false"}
      className={clsx(styles.navLine, className)}
    >
      <span className={styles.navSweep} />
    </div>
  );
}
