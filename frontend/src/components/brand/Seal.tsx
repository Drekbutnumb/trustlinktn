import { useId } from "react";

import { cn } from "@/lib/utils";

import styles from "./brand.module.css";

export interface SealProps {
  size: number;
  /** The words turning on the rim, e.g. "TENU PAR TRUSTLINKTN · DES FAITS, PAS UNE NOTE ·". */
  text: string;
  className?: string;
}

/**
 * The round seal of the drawings (store set-up, buyer profile, store record): a dotted rim, the
 * words turning slowly on a circle, a disc with the tick, stamped in. Colour = `currentColor`
 * (green by default). Decorative: the title next to it says the same thing. Still under reduced
 * motion (globals.css stops every animation).
 */
export function Seal({ size, text, className }: SealProps) {
  const arc = `seal-arc-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <svg
      viewBox="0 0 120 120"
      width={size}
      height={size}
      aria-hidden="true"
      data-slot="seal"
      className={cn(styles.seal, className)}
    >
      <defs>
        <path id={arc} d="M60 60m-49 0a49 49 0 1 1 98 0a49 49 0 1 1-98 0" />
      </defs>
      <circle
        cx="60"
        cy="60"
        r="58"
        fill="none"
        stroke="currentColor"
        strokeWidth="1"
        strokeDasharray="1.5 4.2"
        opacity=".8"
      />
      <g className={styles.sealSpin}>
        <text
          fontFamily="var(--font-mono)"
          fontSize="7.4"
          fontWeight="700"
          letterSpacing="2.3"
          fill="currentColor"
        >
          <textPath href={`#${arc}`}>{text}</textPath>
        </text>
      </g>
      <circle cx="60" cy="60" r="38" fill="currentColor" opacity=".15" />
      <circle cx="60" cy="60" r="38" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M5 12.5l4.5 4.5L19 7.5"
        transform="translate(40 40) scale(1.667)"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
