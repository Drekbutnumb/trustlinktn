"use client";

import { motion, useMotionValueEvent, useScroll, useTransform } from "motion/react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { usePrefersReducedMotion } from "@/components/motion";
import { Icon } from "@/components/ui";
import { cn } from "@/lib/utils";

export interface ScrollHintProps {
  targetId: string;
  label?: string;
  fadeDistance?: number;
  className?: string;
}

export function ScrollHint({ targetId, label, fadeDistance = 120, className }: ScrollHintProps) {
  const t = useTranslations("header");
  const reduced = usePrefersReducedMotion();
  const { scrollY } = useScroll();
  const opacity = useTransform(scrollY, [0, fadeDistance], [1, 0]);
  const [hidden, setHidden] = useState(false);

  useMotionValueEvent(scrollY, "change", (value) => {
    setHidden(value >= fadeDistance);
  });

  return (
    <motion.a
      href={`#${targetId}`}
      style={{ opacity: reduced ? (hidden ? 0 : 1) : opacity }}
      aria-hidden={hidden || undefined}
      tabIndex={hidden ? -1 : undefined}
      data-hidden={hidden ? "" : undefined}
      className={cn(
        "absolute bottom-3 left-1/2 flex -translate-x-1/2 flex-col items-center gap-1 rounded-tag text-[12px] font-bold tracking-[0.06em] text-muted uppercase",
        hidden && "pointer-events-none",
        className,
      )}
    >
      {label ?? t("nav.howWeVerify")}
      <Icon name="chevronDown" size={22} strokeWidth={2.4} className="tl-bounce text-red-text" />
    </motion.a>
  );
}
