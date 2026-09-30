"use client";

/**
 * Step 2, the SMS code (drawing: "Le code reçu par SMS"). Six boxes drawn over one transparent
 * input: typing, pasting and the phone's one-time-code autofill all land in the same field, and
 * the flow sends the code by itself at the 6th digit. States: checking (spinner), wrong (red
 * boxes, shake, attempts left), locked (a new code is needed), ok ("Numéro confirmé"). Below:
 * the expiry clock and "Renvoyer", available 60 s after a send. A number that already has an
 * account gets the sign-in notice in their place.
 */
import { useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";

import { Icon, Mono, Spinner } from "@/components/ui";
import { cn } from "@/lib/utils";

import { formatClock, secondsUntil, useNow } from "../../hooks/useNow";
import { useSignupFlow } from "../../hooks/useSignupFlow";
import { CODE_LENGTH, formatFullPhone } from "../../rules";
import type { CodeState } from "../../types";
import styles from "../signup.module.css";
import { AccountExists } from "./AccountExists";

const BOXES = Array.from({ length: CODE_LENGTH }, (_, index) => index);

export function CodeStep() {
  const t = useTranslations("signup.code");
  const { state, actions } = useSignupFlow();
  const now = useNow();
  const inputId = useId();
  const statusId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);

  const { code, codeState } = state;
  const expiresIn = secondsUntil(state.codeExpiresAt, now);
  const resendIn = secondsUntil(state.resendAt, now);
  const rateWait = secondsUntil(state.rateLimitedUntil, now);
  const canResend = resendIn === 0 && rateWait === 0 && !state.sending;
  const readOnly = codeState === "checking" || codeState === "ok" || codeState === "locked";
  const expired = state.codeExpiresAt !== null && expiresIn === 0;

  async function resend() {
    if (!canResend) return;
    await actions.resendCode();
    inputRef.current?.focus();
  }

  return (
    <>
      <p className="m-0 text-[16px] leading-[1.5] text-muted">
        {t.rich("sentTo", {
          phone: formatFullPhone(state.phone),
          num: (chunks) => <Mono className="font-semibold text-text">{chunks}</Mono>,
        })}{" "}
        <button
          type="button"
          onClick={actions.changeNumber}
          className="border-0 bg-transparent p-0 font-bold text-text underline decoration-red decoration-2 underline-offset-4"
        >
          {t("notMine")}
        </button>
      </p>

      <label htmlFor={inputId} className="sr-only">
        {t("label")}
      </label>
      <div
        dir="ltr"
        data-slot="code-boxes"
        data-state={codeState}
        className={cn("relative flex gap-2.5", codeState === "wrong" && styles.shake)}
      >
        {BOXES.map((index) => {
          const digit = code[index] ?? "";
          const active = focused && codeState === "idle" && index === code.length;
          return (
            <span
              key={index}
              aria-hidden="true"
              data-slot="code-box"
              data-state={boxState(codeState)}
              data-filled={digit !== ""}
              data-active={active}
              className={cn(
                styles.box,
                "flex h-[84px] min-w-0 flex-1 items-center justify-center rounded-tile bg-input font-mono text-[32px] font-semibold text-text",
              )}
            >
              {digit}
              {active ? <span className="h-8 w-0.5 tl-caret bg-red-text" /> : null}
            </span>
          );
        })}
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          // The SMS was just sent: the field is ready to type or paste into.
          autoFocus
          value={code}
          readOnly={readOnly}
          onChange={(event) => actions.setCode(event.target.value)}
          onFocus={() => {
            setFocused(true);
            actions.setFocus("code");
          }}
          onBlur={() => {
            setFocused(false);
            actions.setFocus(null);
          }}
          aria-invalid={codeState === "wrong" || codeState === "locked" ? true : undefined}
          aria-describedby={statusId}
          className="absolute inset-0 size-full cursor-text border-0 text-[16px] opacity-0"
        />
      </div>

      <div
        id={statusId}
        aria-live="polite"
        data-slot="code-status"
        className="flex min-h-[22px] items-center gap-2 text-[14px] text-muted"
      >
        <CodeStatus codeState={codeState} attemptsLeft={state.attemptsLeft} expired={expired} />
      </div>

      {state.accountExists ? (
        <AccountExists />
      ) : (
        <div className="flex items-center justify-between gap-4 rounded-md bg-panel2 px-3.5 py-3">
          <span className="flex items-center gap-2.5 text-[14px] text-muted">
            <Icon name="timer" size={16} strokeWidth={2.2} />
            {t.rich("expiresIn", {
              time: formatClock(expiresIn),
              mono: (chunks) => <Mono className="font-semibold text-text">{chunks}</Mono>,
            })}
          </span>
          <button
            type="button"
            onClick={() => void resend()}
            aria-disabled={canResend ? undefined : true}
            aria-busy={state.sending || undefined}
            data-ready={canResend}
            className={cn(
              "flex h-[38px] shrink-0 items-center gap-2 rounded-pill border border-line-hi bg-transparent px-3.5 text-[13.5px] font-bold text-text",
              !canResend && "opacity-50",
            )}
          >
            {state.sending ? <Spinner size={14} /> : null}
            {state.sending
              ? t("resending")
              : resendIn > 0
                ? t("resendIn", { time: formatClock(resendIn) })
                : t("resend")}
          </button>
        </div>
      )}
    </>
  );
}

function boxState(codeState: CodeState): "wrong" | "locked" | "ok" | "idle" {
  if (codeState === "wrong" || codeState === "locked" || codeState === "ok") return codeState;
  return "idle";
}

function CodeStatus({
  codeState,
  attemptsLeft,
  expired,
}: {
  codeState: CodeState;
  attemptsLeft: number;
  expired: boolean;
}) {
  const t = useTranslations("signup.code");
  switch (codeState) {
    case "checking":
      return (
        <span className="flex items-center gap-2 font-semibold text-text">
          <Spinner size={15} />
          {t("checking")}
        </span>
      );
    case "wrong":
      return (
        <span
          // A new attempt pops again.
          key={attemptsLeft}
          className={cn(styles.pop, "flex items-center gap-2 font-bold text-red-text")}
        >
          <ErrorBadge />
          {t("wrong", { count: attemptsLeft })}
        </span>
      );
    case "locked":
      return (
        <span className={cn(styles.pop, "flex items-center gap-2 font-bold text-red-text")}>
          <ErrorBadge />
          {t("locked")}
        </span>
      );
    case "ok":
      return (
        <span className={cn(styles.pop, "flex items-center gap-2 font-bold text-text")}>
          <span
            aria-hidden="true"
            className="flex size-5 shrink-0 items-center justify-center rounded-full bg-green text-black"
          >
            <Icon name="check" size={12} strokeWidth={3.4} />
          </span>
          {t("ok")}
        </span>
      );
    case "idle":
      return expired ? (
        <span className="font-semibold text-red-text">{t("expired")}</span>
      ) : (
        <span>{t("hint")}</span>
      );
  }
}

function ErrorBadge() {
  return (
    <span
      aria-hidden="true"
      className={cn(
        styles.badgeError,
        "flex size-5 shrink-0 items-center justify-center rounded-full",
      )}
    >
      <Icon name="close" size={10} strokeWidth={3.6} />
    </span>
  );
}
