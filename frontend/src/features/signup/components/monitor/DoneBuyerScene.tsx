"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Mono } from "@/components/ui";
import { cn } from "@/lib/utils";

import styles from "./monitor.module.css";
import { SceneTitle, titleTags } from "./SceneTitle";

export interface DoneBuyerSceneProps {
  nickname: string;
  /** The API said a confirmation link is on its way (`email_verification_sent`). */
  emailSent: boolean;
}

/** The end, buyer side: the member ticket prints itself (facts only: phone confirmed, e-mail state). */
export function DoneBuyerScene({ nickname, emailSent }: DoneBuyerSceneProps) {
  const t = useTranslations("signup.monitor");
  return (
    <div data-scene="done-buyer" className="flex flex-col gap-[18px]">
      <SceneTitle>{t.rich("doneBuyer.title", titleTags)}</SceneTitle>

      <div
        data-slot="ticket"
        className={cn(styles.ticket, "relative flex flex-col gap-3.5 rounded-strip px-[22px] py-5")}
      >
        <span
          aria-hidden="true"
          className="absolute top-1/2 -left-[9px] size-[18px] rounded-full bg-screen"
        />
        <span
          aria-hidden="true"
          className="absolute top-1/2 -right-[9px] size-[18px] rounded-full bg-screen"
        />
        <span className="flex items-center justify-between">
          <span className="font-display text-base font-bold">
            {t.rich("doneBuyer.brand", {
              tn: (chunks: ReactNode) => <span className="text-red-hi">{chunks}</span>,
            })}
          </span>
          <span className="font-mono text-[11px] text-screen-faint rtl:font-sans">
            {t("doneBuyer.member")}
          </span>
        </span>
        <Mono data-slot="nickname" className="truncate text-[26px] font-semibold">
          @{nickname}
        </Mono>
        <span aria-hidden="true" className="border-t border-dashed border-white/18" />
        <span className="flex justify-between gap-3 font-mono text-xs text-screen-muted rtl:font-sans">
          <span>{t("doneBuyer.phoneConfirmed")}</span>
          <span data-slot="email-state">
            {emailSent ? t("doneBuyer.emailPending") : t("doneBuyer.emailNotSent")}
          </span>
        </span>
      </div>

      <p className="m-0 tl-up3 text-[13.5px] leading-[1.5] text-screen-muted">
        {t("doneBuyer.next")}
      </p>
    </div>
  );
}
