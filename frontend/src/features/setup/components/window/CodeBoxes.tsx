"use client";

/**
 * The six boxes of the e-mail code (drawing `ob-boxes`): one real input per digit, each named
 * "Chiffre n sur 6", numeric keyboard. Typing moves to the next box, Backspace on an empty box
 * goes back and clears it, the arrows move, a pasted (or autofilled) 6-digit code fills every
 * box. The code never has a gap, and Tab stops once, on the box to type in next. The parent
 * sends the code when the sixth digit is there. Digits always read left to right.
 */
import { useTranslations } from "next-intl";
import { useRef, type ClipboardEvent, type KeyboardEvent } from "react";

import { cn } from "@/lib/utils";

import { CODE_LENGTH } from "./data";
import { digitsOf } from "./view";
import styles from "./window.module.css";

const BOXES = Array.from({ length: CODE_LENGTH }, (_, index) => index);

export interface CodeBoxesProps {
  value: string;
  onChange: (value: string) => void;
  /** The sixth digit is in: the parent confirms. */
  onComplete: (value: string) => void;
  /** Read-only while the code is checked. */
  readOnly?: boolean;
  invalid?: boolean;
  describedBy?: string;
}

export function CodeBoxes({
  value,
  onChange,
  onComplete,
  readOnly = false,
  invalid = false,
  describedBy,
}: CodeBoxesProps) {
  const t = useTranslations("setup.window.mail");
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  // Set while the boxes move the focus themselves (the new value is not rendered yet).
  const moving = useRef(false);

  const focusBox = (index: number) => {
    const box = inputs.current[Math.max(0, Math.min(CODE_LENGTH - 1, index))];
    moving.current = true;
    box?.focus();
    box?.select();
    moving.current = false;
  };

  /**
   * Writes `digits` over the boxes from `from` on (the code never has a gap: `from` is at most the
   * number of digits typed), then moves to the box after the last one written.
   */
  const fill = (from: number, digits: string) => {
    const chars = value.split("");
    for (let i = 0; i < digits.length && from + i < CODE_LENGTH; i += 1) {
      chars[from + i] = digits[i];
    }
    const result = chars.join("").slice(0, CODE_LENGTH);
    onChange(result);
    focusBox(Math.min(from + digits.length, CODE_LENGTH - 1));
    if (result.length === CODE_LENGTH) onComplete(result);
  };

  const removeAt = (index: number) => {
    onChange(value.slice(0, index) + value.slice(index + 1));
  };

  const onInput = (index: number, raw: string) => {
    if (readOnly) return;
    const at = Math.min(index, value.length);
    let digits = digitsOf(raw, CODE_LENGTH);
    if (!digits) {
      // Emptied (a phone keyboard's delete sends no Backspace key): the digit goes.
      if (raw === "" && at < value.length) removeAt(at);
      return;
    }
    // A box holds one digit: typed next to the old one, keep the new one.
    const old = value[at] ?? "";
    if (old && digits.length === 2) digits = digits.replace(old, "") || old;
    // A whole code (autofill, a paste the browser did not report) fills from the first box.
    fill(digits.length === CODE_LENGTH ? 0 : at, digits);
  };

  const onKeyDown = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (readOnly) return;
    switch (event.key) {
      case "Backspace": {
        event.preventDefault();
        if (index < value.length) {
          removeAt(index);
          focusBox(index);
        } else if (index > 0) {
          removeAt(index - 1);
          focusBox(index - 1);
        }
        break;
      }
      case "Delete": {
        event.preventDefault();
        if (index < value.length) removeAt(index);
        break;
      }
      case "ArrowLeft":
        event.preventDefault();
        focusBox(index - 1);
        break;
      case "ArrowRight":
        event.preventDefault();
        focusBox(Math.min(index + 1, value.length));
        break;
      case "Home":
        event.preventDefault();
        focusBox(0);
        break;
      case "End":
        event.preventDefault();
        focusBox(Math.min(value.length, CODE_LENGTH - 1));
        break;
    }
  };

  const onPaste = (index: number, event: ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    if (readOnly) return;
    const digits = digitsOf(event.clipboardData.getData("text"), CODE_LENGTH);
    if (!digits) return;
    // A whole code always fills from the first box; a few digits go where the caret is.
    fill(digits.length === CODE_LENGTH ? 0 : Math.min(index, value.length), digits);
  };

  return (
    <div
      role="group"
      aria-label={t("group")}
      dir="ltr"
      data-slot="code-boxes"
      className="grid grid-cols-6 gap-[9px]"
    >
      {BOXES.map((index) => {
        const digit = value[index] ?? "";
        return (
          <input
            key={index}
            ref={(node) => {
              inputs.current[index] = node;
            }}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete={index === 0 ? "one-time-code" : "off"}
            aria-label={t("digit", { n: index + 1, total: CODE_LENGTH })}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
            // One stop for Tab: the box to type in next (the arrows reach the others).
            tabIndex={index === Math.min(value.length, CODE_LENGTH - 1) ? 0 : -1}
            data-autofocus={index === Math.min(value.length, CODE_LENGTH - 1) ? "" : undefined}
            data-filled={digit !== ""}
            readOnly={readOnly}
            value={digit}
            onChange={(event) => onInput(index, event.target.value)}
            onKeyDown={(event) => onKeyDown(index, event)}
            onPaste={(event) => onPaste(index, event)}
            onFocus={(event) => {
              // Never leave a gap: a click on a box after the typed digits goes to the first empty one.
              if (!moving.current && index > value.length) focusBox(value.length);
              else event.target.select();
            }}
            className={cn(
              styles.digit,
              "h-[58px] w-full min-w-0 rounded-strip border border-line-hi bg-input text-center font-mono text-[24px] font-semibold text-text caret-(--sc)",
            )}
          />
        );
      })}
    </div>
  );
}
