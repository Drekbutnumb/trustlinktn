"use client";

import { clsx } from "clsx";
import { useEffect, useState, type HTMLAttributes } from "react";

import styles from "./motion.module.css";
import { usePrefersReducedMotion } from "./usePrefersReducedMotion";

/** Drawing: one tick every 70 ms; a finished sample holds for 18 ticks. */
export const TYPEWRITER_TICK_MS = 70;
export const TYPEWRITER_HOLD_MS = TYPEWRITER_TICK_MS * 18;

export interface TypewriterOptions {
  /** Milliseconds per typed character (default 70). */
  typeMs?: number;
  /** Milliseconds per erased character (default 70). */
  deleteMs?: number;
  /** Pause once a string is complete before erasing it (default 1260). */
  holdMs?: number;
  /** Start again from the first string after the last one (default true). */
  loop?: boolean;
  /** Freeze where it is. */
  paused?: boolean;
}

export type TypewriterPhase = "typing" | "holding" | "deleting" | "done";

export interface TypewriterState {
  /** What is typed right now. */
  text: string;
  /** Index of the current string. */
  index: number;
  phase: TypewriterPhase;
}

interface Cursor {
  key: string;
  index: number;
  pos: number;
  phase: TypewriterPhase;
}

const SEPARATOR = "\u001f";

const START: Omit<Cursor, "key"> = { index: 0, pos: 0, phase: "typing" };

/**
 * Types each string character by character, holds it, erases it and moves
 * on (the placeholder of the paste box). Restarts from the first string when
 * the list changes. Under reduced motion it shows the first string, complete
 * and still.
 */
export function useTypewriter(
  strings: readonly string[],
  options: TypewriterOptions = {},
): TypewriterState {
  const {
    typeMs = TYPEWRITER_TICK_MS,
    deleteMs = TYPEWRITER_TICK_MS,
    holdMs = TYPEWRITER_HOLD_MS,
    loop = true,
    paused = false,
  } = options;
  const reduced = usePrefersReducedMotion();
  const key = strings.join(SEPARATOR);

  const [stored, setCursor] = useState<Cursor>({ key, ...START });
  let cursor = stored;
  if (stored.key !== key) {
    // The list changed: restart (React's "adjust state on prop change" pattern).
    cursor = { key, ...START };
    setCursor(cursor);
  }
  const { index, pos, phase } = cursor;

  useEffect(() => {
    if (reduced || paused || phase === "done" || key === "") return;

    const list = key.split(SEPARATOR);
    const target = list[index % list.length] ?? "";
    const last = index % list.length === list.length - 1;
    let delay: number;
    let next: Cursor;

    if (phase === "typing") {
      if (pos < target.length) {
        const nextPos = pos + 1;
        const finished = nextPos >= target.length;
        delay = typeMs;
        next = {
          key,
          index,
          pos: nextPos,
          phase: finished ? (!loop && last ? "done" : "holding") : "typing",
        };
      } else {
        delay = typeMs;
        next = { key, index, pos, phase: !loop && last ? "done" : "holding" };
      }
    } else if (phase === "holding") {
      delay = holdMs;
      next = { key, index, pos, phase: "deleting" };
    } else if (pos > 0) {
      delay = deleteMs;
      next = { key, index, pos: pos - 1, phase: "deleting" };
    } else {
      delay = typeMs;
      next = { key, index: (index + 1) % list.length, pos: 0, phase: "typing" };
    }

    const timer = setTimeout(() => setCursor(next), delay);
    return () => clearTimeout(timer);
  }, [key, index, pos, phase, reduced, paused, typeMs, deleteMs, holdMs, loop]);

  if (reduced) {
    return { text: strings[0] ?? "", index: 0, phase: "done" };
  }
  const current = strings[index % Math.max(strings.length, 1)] ?? "";
  return { text: current.slice(0, pos), index, phase };
}

export interface TypewriterProps extends TypewriterOptions, HTMLAttributes<HTMLSpanElement> {
  strings: readonly string[];
  /** Show the blinking red caret after the text (default true). */
  caret?: boolean;
}

/**
 * Renders {@link useTypewriter} with the drawing's caret (2 × 20 px, red
 * text colour, blinking in steps every second). Decorative (`aria-hidden`):
 * the real input keeps its own label.
 */
export function Typewriter({
  strings,
  typeMs,
  deleteMs,
  holdMs,
  loop,
  paused,
  caret = true,
  className,
  ...rest
}: TypewriterProps) {
  const { text } = useTypewriter(strings, { typeMs, deleteMs, holdMs, loop, paused });
  return (
    <span aria-hidden="true" className={clsx(styles.typewriter, className)} {...rest}>
      {text}
      {caret ? <span data-caret="" className={styles.caret} /> : null}
    </span>
  );
}
