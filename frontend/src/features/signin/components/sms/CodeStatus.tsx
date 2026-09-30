"use client";

/**
 * The line under the code boxes: the hint ("Collez ou tapez le code…"), then what happened to
 * the code: checking (spinner), wrong ("Code incorrect · 4 essais restants"), locked ("Trop
 * d'essais : demandez un nouveau code"), expired, accepted. A new code can be asked for when
 * the old one is locked or expired ("Recevoir un nouveau code"). The status is a polite live
 * region; the button stays outside it.
 */
import { useTranslations } from "next-intl";

import { Icon, Spinner } from "@/components/ui";
import { cn } from "@/lib/utils";

import styles from "../sms-forgot.module.css";
import { ErrorBadge } from "./ErrorLine";
import { formatClock } from "./time";
import type { CodeState } from "./types";

export interface CodeStatusProps {
  id: string;
  codeState: CodeState;
  attemptsLeft: number;
  expired: boolean;
  /** Text of the idle line (the "Code SMS" tab has one, "Mot de passe oublié" none). */
  hint: string | null;
  checkingLabel: string;
  /** An error line is shown below: the idle hint steps aside. */
  hasError: boolean;
  onResend: () => void;
  sending: boolean;
  /** A rate limit is running: the resend button waits. */
  waiting: boolean;
  /**
   * Seconds before a new code can be asked for. Given, the resend button is always there
   * ("Nouveau code dans 0:42", then "Recevoir un nouveau code"), not only for a spent code.
   */
  resendIn?: number;
}

export function CodeStatus({
  id,
  codeState,
  attemptsLeft,
  expired,
  hint,
  checkingLabel,
  hasError,
  onResend,
  sending,
  waiting,
  resendIn,
}: CodeStatusProps) {
  const t = useTranslations("signin.sms");
  const needsNewCode = codeState === "locked" || (codeState === "idle" && expired);
  const alwaysResend = resendIn !== undefined && (codeState === "idle" || codeState === "wrong");
  const coolingDown = !needsNewCode && (resendIn ?? 0) > 0;
  const canResend = !sending && !waiting && !coolingDown;
  const visible = codeState !== "idle" || expired || alwaysResend || Boolean(hint && !hasError);
  return (
    <div
      className={
        visible
          ? "flex min-h-[22px] flex-wrap items-center justify-between gap-x-3 gap-y-2"
          : // Nothing to say (no hint on this screen): out of the flow, so the boxes end the
            // step as drawn, but still in the page so the live region announces what comes.
            "absolute"
      }
    >
      <div
        id={id}
        aria-live="polite"
        data-slot="code-status"
        data-state={codeState}
        className="flex min-w-0 items-center gap-2 text-[13px] text-muted"
      >
        <StatusText
          codeState={codeState}
          attemptsLeft={attemptsLeft}
          expired={expired}
          hint={hasError ? null : hint}
          checkingLabel={checkingLabel}
        />
      </div>
      {needsNewCode || alwaysResend ? (
        <button
          type="button"
          onClick={() => {
            if (canResend) onResend();
          }}
          aria-disabled={canResend ? undefined : true}
          aria-busy={sending || undefined}
          data-slot="code-resend"
          className={cn(
            "flex h-[38px] shrink-0 items-center gap-2 rounded-pill border border-line-hi bg-transparent px-3.5 text-[13.5px] font-bold text-text",
            !canResend && "opacity-50",
          )}
        >
          {sending ? <Spinner size={14} /> : null}
          {sending
            ? t("resending")
            : coolingDown
              ? t("resendIn", { time: formatClock(resendIn ?? 0) })
              : t("resend")}
        </button>
      ) : null}
    </div>
  );
}

function StatusText({
  codeState,
  attemptsLeft,
  expired,
  hint,
  checkingLabel,
}: {
  codeState: CodeState;
  attemptsLeft: number;
  expired: boolean;
  hint: string | null;
  checkingLabel: string;
}) {
  const t = useTranslations("signin.sms");
  switch (codeState) {
    case "checking":
      return (
        <span className="flex items-center gap-2 font-semibold text-text">
          <Spinner size={15} />
          {checkingLabel}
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
      if (expired) return <span className="font-semibold text-red-text">{t("expired")}</span>;
      return hint ? <span>{hint}</span> : null;
  }
}
