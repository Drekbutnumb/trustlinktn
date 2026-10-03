"use client";

/**
 * "Confirmez votre e-mail." for a store born here (drawing `w.isMail`): the envelope opens, the
 * masked address, the six code boxes (sent by themselves at the sixth digit), "Renvoyer le
 * message", and what was already verified at sign-up (the number, the name).
 */
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Mono } from "@/components/ui";
import { cn, focusRing } from "@/lib/utils";

import { SectionLabel, Tick } from "./bits";
import { CodeBoxes } from "./CodeBoxes";
import { ALREADY_VERIFIED } from "./data";
import styles from "./window.module.css";

export interface MailScreenProps {
  emailHint: string | null | undefined;
  name: string;
  code: string;
  onCode: (code: string) => void;
  onComplete: (code: string) => void;
  checking: boolean;
  invalid: boolean;
  resent: boolean;
  resending: boolean;
  onResend: () => void;
  /** The footer line that says what is missing or what went wrong. */
  describedBy: string;
}

export function MailScreen({
  emailHint,
  name,
  code,
  onCode,
  onComplete,
  checking,
  invalid,
  resent,
  resending,
  onResend,
  describedBy,
}: MailScreenProps) {
  const t = useTranslations("setup.window.mail");
  return (
    <div data-screen="mail">
      <div className="flex items-center gap-[18px] pt-[22px] max-sm:flex-col max-sm:items-start">
        <span aria-hidden="true" data-slot="envelope" className={styles.env}>
          <span className={styles.letter} />
        </span>
        <p className="m-0 text-[14.5px] leading-[1.6] text-muted">
          {emailHint
            ? t.rich("text", {
                email: emailHint,
                strong: (chunks: ReactNode) => (
                  <strong className="text-text">
                    <Mono className="font-sans">{chunks}</Mono>
                  </strong>
                ),
              })
            : t("textNoHint")}
        </p>
      </div>
      <div className="mt-[18px]">
        <CodeBoxes
          value={code}
          onChange={onCode}
          onComplete={onComplete}
          readOnly={checking}
          invalid={invalid}
          describedBy={describedBy}
        />
      </div>
      <div className="mt-2.5 flex items-center justify-end gap-2.5">
        <button
          type="button"
          onClick={onResend}
          aria-disabled={resending || undefined}
          className={cn(
            "inline-flex h-[30px] cursor-pointer items-center rounded-sm border border-transparent bg-transparent px-2.5 text-[13px] font-semibold text-muted transition-colors duration-200 hover:border-line hover:bg-panel2 hover:text-text aria-disabled:cursor-progress",
            focusRing,
          )}
        >
          {resent ? t("resent") : t("resend")}
        </button>
      </div>
      <SectionLabel>{t("pre")}</SectionLabel>
      {ALREADY_VERIFIED.map((id) => (
        <div key={id} className="mt-[9px] flex gap-[9px] text-[13px] leading-[1.4]">
          <Tick className="mt-0.5" />
          <span>
            <strong>{t(`preItems.${id}.title`, { name })}</strong>
            <br />
            <span className="text-muted">{t(`preItems.${id}.text`)}</span>
          </span>
        </div>
      ))}
    </div>
  );
}
