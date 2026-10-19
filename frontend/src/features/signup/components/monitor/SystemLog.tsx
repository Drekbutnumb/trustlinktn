"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState, type ReactNode } from "react";

import { Mono } from "@/components/ui";
import { cn } from "@/lib/utils";

import { LOG_MS } from "./data";
import styles from "./monitor.module.css";
import { maskPhone } from "../../rules";
import type { SignupStep, Transition } from "../../types";

export function useSystemLog(transition: Transition | null, step: SignupStep): boolean {
  const at = transition?.at ?? null;
  const [endedAt, setEndedAt] = useState<number | null>(null);
  useEffect(() => {
    if (at === null) return;
    const left = Math.max(0, LOG_MS - (Date.now() - at));
    const timer = setTimeout(() => setEndedAt(at), left);
    return () => clearTimeout(timer);
  }, [at]);
  return transition !== null && transition.key === step && endedAt !== transition.at;
}

export interface SystemLogProps {
  transitionKey: Transition["key"];
  phone: string;
  emailSent: boolean;
  storeCode: boolean;
  nativeStore?: boolean;
}

export function SystemLog({
  transitionKey,
  phone,
  emailSent,
  storeCode,
  nativeStore = false,
}: SystemLogProps) {
  const t = useTranslations("signup.monitor");
  const mono = (chunks: ReactNode) => <Mono>{chunks}</Mono>;

  let lines: [ReactNode, ReactNode, ReactNode];
  if (transitionKey === "code") {
    lines = [
      t.rich("log.code.received", { phone: maskPhone(phone), mono }),
      t("log.code.sent"),
      t("log.code.waiting"),
    ];
  } else if (transitionKey === "profile") {
    lines = [t("log.profile.verified"), t("log.profile.confirmed"), t("log.profile.fill")];
  } else {
    lines = [
      t("log.done.saved"),
      emailSent ? t("log.done.emailSent") : t("log.done.emailNotSent"),
      nativeStore
        ? t("log.done.nativeStore")
        : storeCode
          ? t("log.done.storeCode")
          : t("log.done.ready"),
    ];
  }

  const prompt = (tone: string) => (
    <span aria-hidden="true" className={cn("inline-block rtl:-scale-x-100", tone)}>
      ›
    </span>
  );

  return (
    <div
      data-slot="system-log"
      data-log={transitionKey}
      className="absolute inset-x-0 top-[44px] bottom-0 z-4 flex flex-col gap-3 bg-screen px-[26px] py-[30px] font-mono text-[15px] rtl:font-sans"
    >
      <span aria-hidden="true" className={cn(styles.sweep, "absolute inset-x-0 h-[90px]")} />
      <span className={cn(styles.l1, "flex gap-2 text-screen-muted")}>
        {prompt("text-red-hi")}
        <span>{lines[0]}</span>
      </span>
      <span className={cn(styles.l2, "flex gap-2 text-screen-muted")}>
        {prompt("text-red-hi")}
        <span>{lines[1]}</span>
      </span>
      <span className={cn(styles.l3, "flex items-center gap-2 text-screen-text")}>
        {prompt("text-mint")}
        <span className="flex items-center gap-1.5">
          {lines[2]}
          <span aria-hidden="true" className="h-4 w-2 tl-caret bg-mint" />
        </span>
      </span>
    </div>
  );
}
