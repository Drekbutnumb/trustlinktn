"use client";

/**
 * A finished step, folded into a green strip (drawing: 54px, green check, the step's name and
 * what was given). The phone strip adds the "chiffré" pill and "Modifier" through `children`.
 */
import type { ReactNode } from "react";

import { Icon } from "@/components/ui";
import { cn } from "@/lib/utils";

import styles from "../signup.module.css";

export interface StepStripProps {
  name: string;
  value: ReactNode;
  children?: ReactNode;
}

export function StepStrip({ name, value, children }: StepStripProps) {
  return (
    <div
      data-slot="step-strip"
      className={cn(
        styles.fold,
        styles.strip,
        "flex h-[54px] items-center gap-3 rounded-tile border border-line bg-strip ps-[31px] pe-2.5",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          styles.dotStrip,
          "flex size-7 shrink-0 items-center justify-center rounded-full bg-green text-black",
        )}
      >
        <Icon name="check" size={13} strokeWidth={3.4} />
      </span>
      <span className="w-[110px] shrink-0 text-[14.5px] font-bold">{name}</span>
      <span className="min-w-0 grow truncate font-mono text-[14px] text-muted">{value}</span>
      {children}
    </div>
  );
}
