"use client";

/**
 * An error line of the sign-up steps: red cross badge + the `signup.errors.<code>` text. A
 * `rate_limited` answer that said when to retry counts down ("Réessayez dans 0:42") and goes
 * away when the wait is over.
 */
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Icon } from "@/components/ui";
import { cn } from "@/lib/utils";

import { formatClock, secondsUntil, useNow } from "../../hooks/useNow";
import styles from "../signup.module.css";
import { stepErrorKey } from "./errors";

export interface StepErrorProps {
  code: string | null;
  /** `rateLimitedUntil` of the flow (ms epoch) for a `rate_limited` code. */
  retryAt?: number | null;
  id?: string;
  className?: string;
}

export function StepError({ code, retryAt = null, id, className }: StepErrorProps) {
  if (!code) return null;
  if (code === "rate_limited" && retryAt) {
    return <RetryCountdown retryAt={retryAt} id={id} className={className} />;
  }
  return <ErrorLine code={code} id={id} className={className} />;
}

function RetryCountdown({
  retryAt,
  id,
  className,
}: {
  retryAt: number;
  id?: string;
  className?: string;
}) {
  const t = useTranslations("signup.stack");
  const seconds = secondsUntil(retryAt, useNow());
  if (seconds === 0) return null;
  return (
    <ErrorFrame id={id} className={className}>
      {t.rich("retryIn", {
        time: formatClock(seconds),
        // The clock changes every second: announced once with the line, not at every tick.
        clock: (chunks) => <span aria-live="off">{chunks}</span>,
      })}
    </ErrorFrame>
  );
}

function ErrorLine({ code, id, className }: { code: string; id?: string; className?: string }) {
  const t = useTranslations("signup");
  return (
    <ErrorFrame id={id} className={className}>
      {t(`errors.${stepErrorKey(code)}`)}
    </ErrorFrame>
  );
}

function ErrorFrame({
  id,
  className,
  children,
}: {
  id?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <p
      id={id}
      role="alert"
      data-slot="step-error"
      className={cn(
        "m-0 flex items-center gap-2 text-[13.5px] leading-[1.4] font-bold text-red-text",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          styles.badgeError,
          "flex size-5 shrink-0 items-center justify-center rounded-full",
        )}
      >
        <Icon name="close" size={10} strokeWidth={3.6} />
      </span>
      {children}
    </p>
  );
}
