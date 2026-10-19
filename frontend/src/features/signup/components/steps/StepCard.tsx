"use client";

import { useId, type ReactNode } from "react";

import { SHARED_ELEMENTS, SharedElement } from "@/components/motion";
import { Icon } from "@/components/ui";
import { cn } from "@/lib/utils";

import styles from "../signup.module.css";

export interface StepCardProps {
  number: number | null;
  title: ReactNode;
  meta: string;
  gapClassName?: string;
  footer?: ReactNode;
  children: ReactNode;
}

export function StepCard({
  number,
  title,
  meta,
  gapClassName = "gap-5",
  footer,
  children,
}: StepCardProps) {
  const titleId = useId();
  return (
    <SharedElement name={SHARED_ELEMENTS.signUpCard} kind="panel">
      <section
        aria-labelledby={titleId}
        data-slot="step-card"
        className={cn(
          styles.unfold,
          "relative flex flex-col rounded-xl border border-line bg-paper px-[30px] pt-6 pb-[30px] shadow-md",
          gapClassName,
        )}
      >
        <span aria-hidden="true" className="tl-gb" />
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-3">
            {number === null ? (
              <span
                aria-hidden="true"
                className={cn(
                  styles.dotEnding,
                  "flex size-[30px] shrink-0 items-center justify-center rounded-full bg-green text-black",
                )}
              >
                <Icon name="check" size={14} strokeWidth={3.4} />
              </span>
            ) : (
              <span
                aria-hidden="true"
                className={cn(
                  styles.dotActive,
                  "flex size-[30px] shrink-0 items-center justify-center rounded-full bg-red font-mono text-[13px] font-bold text-on-red",
                )}
              >
                {number}
              </span>
            )}
            <h2 id={titleId} className="m-0 font-display text-[22px] font-bold tracking-[-0.01em]">
              {title}
            </h2>
          </span>
          <span className="shrink-0 font-mono text-[12px] font-semibold text-faint">{meta}</span>
        </div>
        {children}
        {footer}
      </section>
    </SharedElement>
  );
}
