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

export function NavigationPendingLine({ className }: NavigationPendingLineProps) {
  const pending = useNavigationPending();
  const reduced = usePrefersReducedMotion();
  const pathname = usePathname();
  const locale = useLocale();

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
