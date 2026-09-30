"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Button, Icon, Mono } from "@/components/ui";
import { Link } from "@/i18n/navigation";

import { CONSOLE_ROUTES } from "../data";
import { useCountdown, waitOf } from "../hooks/useCountdown";
import type { ScanError } from "../types";

export interface ConsoleErrorProps {
  input: string;
  error: ScanError;
  /** `Date.now()` when the scan failed (the rate-limit countdown starts there). */
  errorAt: number | null;
  onRetry: () => void;
}

function ErrorTitle({ children }: { children: ReactNode }) {
  return (
    <span className="flex items-center gap-2.5 font-display text-[19px] font-bold">
      <Icon name="alert" size={20} strokeWidth={2.4} className="shrink-0 text-red-text" />
      {children}
    </span>
  );
}

/**
 * The error states, designed like the other console screens:
 * rate limited (countdown), backend unreachable / starting, link not matched to
 * a store (`blocked`: paste the store address or send a screenshot), and a
 * generic fallback showing the code.
 */
export function ConsoleError({ input, error, errorAt, onRetry }: ConsoleErrorProps) {
  const t = useTranslations("console");
  const retryAt =
    error.kind === "rate_limited" && error.retryAfterSeconds !== null && errorAt !== null
      ? errorAt + error.retryAfterSeconds * 1000
      : null;
  const secondsLeft = useCountdown(retryAt);
  const waiting = secondsLeft > 0;
  // A one-hour window can leave "3412 s": a long wait is said in minutes.
  const wait = waitOf(secondsLeft);

  let title: string;
  let text: string;
  let detail: string | null = null;
  switch (error.kind) {
    case "rate_limited":
      title = t("errors.rateLimited.title");
      if (!waiting) text = t("errors.rateLimited.textNoDelay");
      else if (wait.unit === "minutes")
        text = t("errors.rateLimited.textMinutes", { minutes: wait.value });
      else text = t("errors.rateLimited.text", { seconds: wait.value });
      detail = t("errors.rateLimited.detail");
      break;
    case "unreachable":
      title = t("errors.unreachable.title");
      text = error.starting ? t("errors.unreachable.starting") : t("errors.unreachable.text");
      break;
    case "blocked":
      title = t("errors.blocked.title");
      text = t("errors.blocked.text");
      break;
    default:
      title = t("errors.generic.title");
      text = t("errors.generic.text");
      detail = t("errors.code", { code: error.code });
  }

  return (
    <div className="flex tl-up flex-col gap-3 px-6 pt-3.5 pb-5" data-error={error.kind}>
      <Mono className="text-[15px] font-semibold break-all">{input}</Mono>
      <div className="flex flex-col gap-2 rounded-tile border border-line bg-input p-4">
        <ErrorTitle>{title}</ErrorTitle>
        <span className="text-[13.5px] leading-[1.5] text-muted" aria-live="polite">
          {text}
        </span>
        {detail ? <span className="font-mono text-[11px] text-faint">{detail}</span> : null}
      </div>
      <div className="flex gap-2">
        {error.kind === "blocked" ? (
          <Button asChild variant="primary" size="lg" className="grow tl-cta">
            <Link href={CONSOLE_ROUTES.fileClaim}>{t("errors.blocked.sendScreenshot")}</Link>
          </Button>
        ) : null}
        <Button
          variant={error.kind === "blocked" ? "outline" : "primary"}
          size="lg"
          className="grow"
          disabled={waiting}
          onClick={onRetry}
        >
          {!waiting
            ? t("errors.retry")
            : wait.unit === "minutes"
              ? t("errors.retryInMinutes", { minutes: wait.value })
              : t("errors.retryIn", { seconds: wait.value })}
        </Button>
      </div>
    </div>
  );
}
