"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Icon } from "@/components/ui";
import { cn } from "@/lib/utils";

import { SCAN_STEPS } from "../data";
import styles from "../verify.module.css";

/** The scan, in place (drawing "2 · what follows"): what is gathered, step by step. */
export function ScanSteps({ kind }: { kind: "store" | "phone" }) {
  const t = useTranslations("verify.scan");
  const steps = SCAN_STEPS[kind];
  const [at, setAt] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setAt((n) => Math.min(n + 1, steps.length - 1)), 220);
    return () => window.clearInterval(timer);
  }, [steps.length]);

  return (
    <div role="status" aria-live="polite" className={styles.scan} data-testid="verify-scan">
      {steps.map((s, i) => (
        <span key={s} className={cn(styles.scanStep, i <= at && styles.scanOn)}>
          <Icon name={i < at ? "check" : "clock"} size={13} strokeWidth={2.4} />
          {t(s)}
        </span>
      ))}
    </div>
  );
}
