"use client";

import { useTranslations } from "next-intl";

import { Icon, Mono } from "@/components/ui";
import { cn } from "@/lib/utils";

import { livePhone, PHONE_FACTS } from "./data";
import styles from "./monitor.module.css";
import { SceneTitle, titleTags } from "./SceneTitle";
import { scramble } from "./scramble";

export interface PhoneSceneProps {
  /** The digits typed so far (without +216). */
  phone: string;
  /** The phone input has the focus: the "Vous tapez" box lights up. */
  focused: boolean;
}

/** Step 1 on the screen: the number as typed, then the (illustrative) scrambled value we keep. */
export function PhoneScene({ phone, focused }: PhoneSceneProps) {
  const t = useTranslations("signup.monitor");
  return (
    <div data-scene="phone" className="flex flex-col gap-3.5">
      <SceneTitle>{t.rich("phone.title", titleTags)}</SceneTitle>

      <div
        data-slot="phone-live"
        data-focus={focused || undefined}
        className={cn(
          "flex tl-up2 flex-col gap-2 rounded-tile border px-4 py-3.5",
          "transition-[background-color,border-color,box-shadow] duration-300",
          focused
            ? cn(styles.phoneFocus, "border-red-hi/55 bg-red/8")
            : "border-white/8 bg-white/4",
        )}
      >
        <span className="text-xs font-semibold text-screen-faint">{t("phone.typing")}</span>
        <Mono className="text-[22px] font-semibold tracking-[.03em]">
          {livePhone(phone)}
          <span
            aria-hidden="true"
            className="ml-[3px] inline-block h-5 w-0.5 tl-caret bg-red-hi align-[-3px]"
          />
        </Mono>
      </div>

      <div aria-hidden="true" className="flex h-[18px] justify-center gap-1.5 text-red-hi">
        <span className={cn(styles.flow, "size-1 rounded-[2px] bg-current")} />
        <span className={cn(styles.flow, styles.flow2, "size-1 rounded-[2px] bg-current")} />
        <span className={cn(styles.flow, styles.flow3, "size-1 rounded-[2px] bg-current")} />
      </div>

      <div className="flex tl-up3 flex-col gap-2 rounded-tile border border-red-hi/35 bg-red/8 px-4 py-3.5">
        <span className="flex items-center justify-between text-xs font-semibold text-screen-faint">
          <span>{t("phone.kept")}</span>
          <span className="flex items-center gap-1.5 text-red-hi">
            <Icon name="lock" size={12} strokeWidth={2.4} />
            {t("phone.encrypted")}
          </span>
        </span>
        <Mono data-slot="scramble" className="block text-base leading-[1.5] break-all">
          {scramble(phone)}
        </Mono>
      </div>

      <dl className="m-0 flex tl-up4 flex-col text-[13.5px]">
        {PHONE_FACTS.map((id, i) => (
          <div
            key={id}
            className={cn(
              "flex justify-between gap-3 py-2",
              i < PHONE_FACTS.length - 1 && "border-b border-white/6",
            )}
          >
            <dt className="text-screen-muted">{t(`phone.facts.${id}.label`)}</dt>
            <dd className="m-0 font-bold">{t(`phone.facts.${id}.value`)}</dd>
          </div>
        ))}
      </dl>

      <p className="m-0 text-[11.5px] leading-[1.5] text-(--m-caption)">{t("phone.caption")}</p>
    </div>
  );
}
