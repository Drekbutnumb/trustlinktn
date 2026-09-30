"use client";

import { motion } from "motion/react";

import { usePrefersReducedMotion } from "@/components/motion";
import { cn } from "@/lib/utils";

import { travelKeyframes } from "../travel";

export interface TravelLineProps {
  /** Number of step cards below the line: one stop per card. */
  count: number;
  className?: string;
}

const DOT = "absolute top-[5px] -ml-2 size-4 rounded-full bg-red-hi shadow-dot";

/**
 * The straight line above the cards with the glowing dot that pauses at the
 * centre of each card and fades at both ends (drawing: `tl-travel`, 8 s for
 * five stops; timeline computed in travel.ts). Only drawn when the cards sit
 * in one row (xl and up). In right-to-left pages the whole track is mirrored
 * so the dot still starts at the first card. Under reduced motion the dot
 * rests on the first stop.
 */
export function TravelLine({ count, className }: TravelLineProps) {
  const reduced = usePrefersReducedMotion();
  const frames = travelKeyframes(count);
  if (!frames) return null;

  return (
    <div
      aria-hidden="true"
      data-slot="journey-track"
      data-steps={count}
      className={cn("relative mt-2 hidden h-[26px] xl:block rtl:-scale-x-100", className)}
    >
      <span className="absolute inset-x-0 top-3 h-0.5 bg-line-hi" />
      {reduced ? (
        <span data-slot="journey-dot" className={DOT} style={{ left: frames.left[0] }} />
      ) : (
        <motion.span
          data-slot="journey-dot"
          className={DOT}
          initial={{ left: frames.left[0], opacity: 0 }}
          animate={{ left: frames.left, opacity: frames.opacity }}
          transition={{
            duration: frames.duration,
            times: frames.times,
            ease: "easeInOut",
            repeat: Infinity,
          }}
        />
      )}
    </div>
  );
}
