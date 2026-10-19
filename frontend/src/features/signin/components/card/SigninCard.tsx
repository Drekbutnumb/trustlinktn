"use client";

import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";

import { usePrefersReducedMotion } from "@/components/motion";
import { cn } from "@/lib/utils";

import { Crescent } from "./Crescent";
import styles from "../../signin.module.css";

export interface SigninCardProps {
  done: boolean;
  children: ReactNode;
}

const BORDERS = 2;

export function SigninCard({ done, children }: SigninCardProps) {
  const reduced = usePrefersReducedMotion();
  const cardRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | null>(null);

  useEffect(() => {
    const inner = innerRef.current;
    if (!inner || typeof ResizeObserver !== "function") return;
    const observer = new ResizeObserver(() => setHeight(inner.offsetHeight + BORDERS));
    observer.observe(inner);
    return () => observer.disconnect();
  }, []);

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const card = cardRef.current;
    if (!card || reduced || event.pointerType === "touch") return;
    const box = card.getBoundingClientRect();
    card.style.setProperty("--spot-x", `${event.clientX - box.left}px`);
    card.style.setProperty("--spot-y", `${event.clientY - box.top}px`);
    card.dataset.spot = "on";
  }

  function onPointerLeave() {
    const card = cardRef.current;
    if (card) delete card.dataset.spot;
  }

  return (
    <div
      ref={cardRef}
      data-slot="signin-card"
      data-done={done || undefined}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      style={height === null ? undefined : { height }}
      className={cn(styles.card, "relative w-full rounded-[22px] border border-line")}
    >
      <span aria-hidden="true" className={cn("tl-gb", done && styles.gbOk)} />
      <span aria-hidden="true" className={styles.edge} />
      <span
        aria-hidden="true"
        className={cn(styles.sheen, "pointer-events-none absolute inset-0 rounded-[inherit]")}
      />
      <span
        aria-hidden="true"
        className={cn(styles.glow, "pointer-events-none absolute inset-0 rounded-[inherit]")}
      />
      <span
        aria-hidden="true"
        className={cn(styles.grain, "pointer-events-none absolute inset-0 rounded-[inherit]")}
      />
      <span
        aria-hidden="true"
        className={cn(styles.spot, "pointer-events-none absolute inset-0 rounded-[inherit]")}
      />
      <Crescent size={150} fill="var(--si-card-moon)" className={styles.cornerMoon} />
      {done ? (
        <span
          aria-hidden="true"
          className={cn(styles.okWash, "pointer-events-none absolute inset-0")}
        />
      ) : null}
      <div ref={innerRef} className="relative flex flex-col gap-[22px] px-5 py-[30px] sm:px-8">
        {children}
      </div>
    </div>
  );
}
