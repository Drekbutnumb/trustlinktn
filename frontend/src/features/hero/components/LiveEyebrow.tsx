"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState, type HTMLAttributes } from "react";

import { LiveDot } from "@/components/brand";
import { usePrefersReducedMotion } from "@/components/motion";
import { cn } from "@/lib/utils";

import { LIVE_PLATFORMS, LIVE_ROTATE_MS } from "../data";

export type LiveEyebrowProps = HTMLAttributes<HTMLDivElement>;

/**
 * "EN DIRECT · Facebook" with the pulsing dot; the platform name moves on every
 * 2.2 s (drawing). Under reduced motion the first name stays.
 */
export function LiveEyebrow({ className, ...rest }: LiveEyebrowProps) {
  const t = useTranslations("hero");
  const tCommon = useTranslations("common");
  const reduced = usePrefersReducedMotion();
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (reduced) return;
    const timer = setInterval(
      () => setIndex((i) => (i + 1) % LIVE_PLATFORMS.length),
      LIVE_ROTATE_MS,
    );
    return () => clearInterval(timer);
  }, [reduced]);

  const platform = LIVE_PLATFORMS[reduced ? 0 : index];

  return (
    <div
      data-slot="live-eyebrow"
      className={cn(
        "flex tl-up items-center gap-3 text-[13px] font-bold tracking-[0.06em] text-red-text uppercase",
        className,
      )}
      {...rest}
    >
      <LiveDot />
      <span>
        {t("live")} {tCommon("separator")}{" "}
        <span data-slot="live-platform" className="text-text">
          {t(`platforms.${platform}`)}
        </span>
      </span>
    </div>
  );
}
