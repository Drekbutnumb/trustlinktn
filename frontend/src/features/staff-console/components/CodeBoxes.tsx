"use client";

import { useState } from "react";

import { cn } from "@/lib/utils";

import { CODE_LENGTH } from "../signin-logic";

export type CodeTone = "idle" | "checking" | "wrong" | "ok";

export interface CodeBoxesProps {
  id: string;
  label: string;
  code: string;
  tone: CodeTone;
  onChange: (value: string) => void;
  readOnly?: boolean;
  describedBy?: string;
  autoFocus?: boolean;
}

const BOXES = Array.from({ length: CODE_LENGTH }, (_, index) => index);

export function CodeBoxes({
  id,
  label,
  code,
  tone,
  onChange,
  readOnly = false,
  describedBy,
  autoFocus = true,
}: CodeBoxesProps) {
  const [focused, setFocused] = useState(false);
  return (
    <>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <div
        dir="ltr"
        data-slot="code-boxes"
        data-tone={tone}
        className={cn("relative flex gap-2", tone === "wrong" && "tl-nudge")}
      >
        {BOXES.map((index) => {
          const digit = code[index] ?? "";
          const active = focused && !readOnly && tone === "idle" && index === code.length;
          return (
            <span
              key={index}
              aria-hidden="true"
              data-slot="code-box"
              data-filled={digit !== "" || undefined}
              data-active={active || undefined}
              className={cn(
                "flex h-14 min-w-0 flex-1 items-center justify-center rounded-md border bg-input font-mono text-[24px] font-semibold text-text transition-[border-color,box-shadow] duration-fast",
                tone === "wrong"
                  ? "border-red-line"
                  : tone === "ok"
                    ? "border-green"
                    : digit
                      ? "border-line-hi"
                      : "border-line",
                active && "border-red-text shadow-[0_0_0_3px_color-mix(in_srgb,var(--red)_18%,transparent)]",
              )}
            >
              {digit}
              {active ? <span className="h-6 w-0.5 tl-caret bg-red-text" /> : null}
            </span>
          );
        })}
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus={autoFocus}
          value={code}
          readOnly={readOnly}
          onChange={(event) => onChange(event.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          aria-invalid={tone === "wrong" ? true : undefined}
          aria-describedby={describedBy}
          className="absolute inset-0 size-full cursor-text border-0 text-[16px] opacity-0"
          data-testid="console-code-input"
        />
      </div>
    </>
  );
}
