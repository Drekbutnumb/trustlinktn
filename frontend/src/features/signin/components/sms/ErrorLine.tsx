"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Icon } from "@/components/ui";
import { cn } from "@/lib/utils";

import styles from "../sms-forgot.module.css";
import { signinErrorKey } from "./errors";
import { formatClock, secondsUntil, useNow } from "./time";

export interface ErrorLineProps {
  code: string | null;
  retryAt?: number | null;
  id?: string;
  className?: string;
}

export function ErrorLine({ code, retryAt = null, id, className }: ErrorLineProps) {
  if (!code) return null;
  if (code === "rate_limited" && retryAt) {
    return <RetryCountdown retryAt={retryAt} id={id} className={className} />;
  }
  return <MessageLine code={code} id={id} className={className} />;
}

function MessageLine({ code, id, className }: { code: string; id?: string; className?: string }) {
  const t = useTranslations("signin");
  return (
    <ErrorFrame id={id} className={className}>
      {t(`errors.${signinErrorKey(code)}`)}
    </ErrorFrame>
  );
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
  const t = useTranslations("signin.sms");
  const seconds = secondsUntil(retryAt, useNow());
  if (seconds === 0) return null;
  return (
    <ErrorFrame id={id} className={className}>
      {t.rich("retryIn", {
        time: formatClock(seconds),
        clock: (chunks) => <span aria-live="off">{chunks}</span>,
      })}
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
      data-slot="signin-error"
      className={cn(
        "m-0 flex items-center gap-2 text-[13.5px] leading-[1.4] font-bold text-red-text",
        className,
      )}
    >
      <ErrorBadge />
      <span>{children}</span>
    </p>
  );
}

export function ErrorBadge() {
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
