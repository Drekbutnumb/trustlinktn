"use client";

/**
 * The six code boxes (drawing: `scode` / `fcode`), drawn over one transparent input: typing,
 * pasting and the phone's one-time-code autofill all land in the same field, and the flow
 * sends the code by itself at the 6th digit. Same parts and states as the sign-up page's code
 * step (red on a wrong code with a shake, green once accepted), at the sign-in drawing's size.
 */
import { useState } from "react";

import { cn } from "@/lib/utils";

import styles from "../sms-forgot.module.css";
import { CODE_LENGTH } from "./phone";
import type { CodeState } from "./types";

const BOXES = Array.from({ length: CODE_LENGTH }, (_, index) => index);

export interface CodeBoxesProps {
  id: string;
  label: string;
  code: string;
  codeState: CodeState;
  onChange: (value: string) => void;
  /** Nothing more can be typed (checking, accepted, locked, no account). */
  readOnly: boolean;
  describedBy?: string;
}

export function CodeBoxes({
  id,
  label,
  code,
  codeState,
  onChange,
  readOnly,
  describedBy,
}: CodeBoxesProps) {
  const [focused, setFocused] = useState(false);
  const shown = boxState(codeState);
  return (
    <>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <div
        dir="ltr"
        data-slot="code-boxes"
        data-state={codeState}
        className={cn("relative flex gap-2", codeState === "wrong" && styles.shake)}
      >
        {BOXES.map((index) => {
          const digit = code[index] ?? "";
          const active = focused && !readOnly && codeState === "idle" && index === code.length;
          return (
            <span
              key={index}
              aria-hidden="true"
              data-slot="code-box"
              data-state={shown}
              data-filled={digit !== ""}
              data-active={active}
              className={cn(
                styles.box,
                "flex h-16 min-w-0 flex-1 items-center justify-center rounded-md bg-input font-mono text-[26px] font-semibold text-text",
              )}
            >
              {digit}
              {active ? <span className="h-[26px] w-0.5 tl-caret bg-red-text" /> : null}
            </span>
          );
        })}
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          // The SMS was just sent: the field is ready to type or paste into.
          autoFocus
          value={code}
          readOnly={readOnly}
          onChange={(event) => onChange(event.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          aria-invalid={codeState === "wrong" || codeState === "locked" ? true : undefined}
          aria-describedby={describedBy}
          className="absolute inset-0 size-full cursor-text border-0 text-[16px] opacity-0"
        />
      </div>
    </>
  );
}

function boxState(codeState: CodeState): "wrong" | "locked" | "ok" | "idle" {
  if (codeState === "wrong" || codeState === "locked" || codeState === "ok") return codeState;
  return "idle";
}
