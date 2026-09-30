"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Mono } from "@/components/ui";
import { cn } from "@/lib/utils";

import { ATTEMPT_BARS, CODE_LENGTH, smsDigits } from "./data";
import styles from "./monitor.module.css";
import { SceneTitle, titleTags } from "./SceneTitle";
import type { CodeState } from "../../types";

export interface CodeSceneProps {
  /** The digits the user typed (0 to 6). */
  code: string;
  codeState: CodeState;
  attemptsLeft: number;
}

const BOXES = Array.from({ length: CODE_LENGTH }, (_, i) => i);
const BARS = Array.from({ length: ATTEMPT_BARS }, (_, i) => i);

function boxLine(state: CodeState, filled: boolean): string {
  if (state === "wrong") return "border-red-hi/70";
  if (state === "ok") return "border-mint/60";
  return filled ? "border-white/22" : "border-white/8";
}

function statusColor(state: CodeState): string {
  if (state === "ok") return "text-mint";
  if (state === "wrong" || state === "locked") return "text-(--m-red-soft)";
  return "text-screen-muted";
}

/**
 * Step 2 on the screen: the SMS bubble, the six boxes the typed digits fly into, the status and
 * one bar per attempt left. The bubble shows only what the user typed (`48••••`), never a code.
 */
export function CodeScene({ code, codeState, attemptsLeft }: CodeSceneProps) {
  const t = useTranslations("signup.monitor");
  const wrong = codeState === "wrong";
  return (
    <div data-scene="code" className="flex flex-col gap-[18px]">
      <SceneTitle>{t.rich("code.title", titleTags)}</SceneTitle>

      <div className="flex max-w-[360px] tl-up2 flex-col gap-1.5 self-start rounded-lg rounded-es-[4px] border border-white/8 bg-screen-panel px-4 py-3.5">
        <span className="flex justify-between gap-[30px] text-xs font-bold text-screen-muted">
          <span>{t("code.sender")}</span>
          <span className="font-medium">{t("code.now")}</span>
        </span>
        <span data-slot="sms" className="font-mono text-[17px]">
          {t.rich("code.body", {
            code: smsDigits(code),
            b: (chunks: ReactNode) => <Mono className="font-bold text-white">{chunks}</Mono>,
          })}
        </span>
      </div>

      <div dir="ltr" data-slot="mini-boxes" className="flex gap-2">
        {BOXES.map((i) => {
          const digit = code[i] ?? "";
          return (
            <span
              key={i}
              data-filled={digit ? true : undefined}
              className={cn(
                "flex h-[52px] grow items-center justify-center rounded-pill border bg-white/4",
                "font-mono text-xl font-semibold",
                boxLine(codeState, Boolean(digit)),
                wrong ? "text-(--m-red-soft)" : "text-screen-text",
              )}
            >
              {digit ? (
                <span key={digit} className={styles.fly}>
                  {digit}
                </span>
              ) : null}
            </span>
          );
        })}
      </div>

      <span
        data-slot="code-status"
        data-state={codeState}
        className={cn(
          "flex items-center gap-2 text-[13.5px] font-semibold",
          statusColor(codeState),
        )}
      >
        <span aria-hidden="true" className="size-[7px] rounded-full bg-current" />
        {t(`code.status.${codeState}`)}
      </span>

      <span aria-hidden="true" data-slot="attempts" className="flex gap-1.5">
        {BARS.map((i) => (
          <span
            key={i}
            data-left={i < attemptsLeft || undefined}
            className={cn(
              "h-1 w-[22px] rounded-[2px]",
              i < attemptsLeft ? "bg-mint" : "bg-red-hi/55",
            )}
          />
        ))}
      </span>

      <p className="m-0 text-[13px] leading-[1.5] text-screen-faint">{t("code.note")}</p>
    </div>
  );
}
