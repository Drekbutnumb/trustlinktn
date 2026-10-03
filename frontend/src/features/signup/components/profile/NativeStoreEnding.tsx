"use client";

/**
 * The ending of a store born here (drawing: signup-desktop, "Confirmez votre e-mail"): its
 * verification is the account's e-mail, so the card shows where the link went (masked address,
 * "Renvoyer"), "J'ai ouvert le lien" reads the account again, and once the e-mail is confirmed
 * the store is verified on TrustLinkTN. "Plus tard" and "Continuer vers ma boutique" go to the
 * set-up page.
 */
import { useTranslations } from "next-intl";
import { useEffect, useState, type ReactNode } from "react";

import { Icon, Mono, Spinner, VisuallyHidden } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { maskEmail } from "./BuyerEnding";
import { isProfileErrorCode, useErrorText } from "./errors";
import styles from "./profile.module.css";
import { useEmailResend } from "./useEmailResend";
import { getNativeStoreLimits, type NativeStoreLimits } from "../../api";
import type { EmailCheck } from "../../types";

const CTA_CLASS =
  "tl-cta relative flex h-[58px] grow items-center justify-center gap-2.5 overflow-hidden rounded-md border-0 bg-red px-5 font-display text-[18px] font-bold text-on-red";
const SECONDARY_CLASS =
  "flex h-[58px] shrink-0 items-center rounded-md border border-line-hi px-[22px] text-[16px] font-bold";

export interface NativeStoreEndingProps {
  /** The store's name, as the API created it. */
  name: string;
  /** The account's e-mail (shown masked only). */
  email: string;
  /** A confirmation link left with the sign-up. */
  emailSent: boolean;
  check: EmailCheck;
  /** "J'ai ouvert le lien". */
  onCheck: () => void;
}

export function NativeStoreEnding({
  name,
  email,
  emailSent,
  check,
  onCheck,
}: NativeStoreEndingProps) {
  const t = useTranslations("signup.done.native");
  const errorText = useErrorText();
  const { status: resendStatus, error: resendError, resend } = useEmailResend();
  const limits = useNativeStoreLimits();
  const verified = check.status === "verified";
  const checking = check.status === "checking";
  const bold = (chunks: ReactNode) => (
    <bdi dir="auto" className="font-bold text-text">
      {chunks}
    </bdi>
  );

  // A new link was just sent (or is on its way): no second one from this screen.
  const resendBusy = resendStatus === "sending" || resendStatus === "sent";

  let notice: ReactNode = null;
  if (check.status === "not_yet" || check.status === "failed") {
    const text =
      check.status === "failed" && check.error && isProfileErrorCode(check.error)
        ? errorText(check.error)
        : t("notYet");
    notice = (
      <div
        role="alert"
        data-slot="native-not-yet"
        className="flex tl-up items-start gap-2.5 rounded-md bg-warn-bg px-3.5 py-3 text-[14px] leading-[1.45] font-semibold text-warn-text"
      >
        <Icon name="alert" size={16} strokeWidth={2.2} className="mt-0.5 shrink-0" />
        {text}
      </div>
    );
  }

  let actions: ReactNode;
  if (verified) {
    actions = (
      <div data-slot="native-verified" className="flex tl-up flex-col gap-3.5">
        <p
          role="status"
          className="m-0 flex items-center gap-2.5 rounded-md border border-mint/35 bg-mint/12 px-3.5 py-3 text-[14.5px] font-bold text-green"
        >
          <Icon name="check" size={16} strokeWidth={3} className="shrink-0" />
          <span>{t.rich("verified", { name, b: bold })}</span>
        </p>
        <Link href={ROUTES.setup} className={CTA_CLASS}>
          <span aria-hidden="true" className="tl-shine" />
          {t("continue")}
        </Link>
      </div>
    );
  } else {
    actions = (
      <>
        {notice}
        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => {
              if (!checking) onCheck();
            }}
            aria-disabled={checking ? true : undefined}
            data-slot="native-check"
            className={CTA_CLASS}
          >
            <span aria-hidden="true" className="tl-shine" />
            {checking ? <Spinner size={18} /> : null}
            {checking ? t("checking") : t("check")}
          </button>
          <Link href={ROUTES.setup} className={SECONDARY_CLASS}>
            {t("later")}
          </Link>
        </div>
      </>
    );
  }

  const cardNote =
    resendStatus === "failed" && resendError ? (
      <span role="alert" className="text-[13px] font-semibold text-red-text">
        {errorText(resendError)}
      </span>
    ) : resendStatus === "idle" && !emailSent ? (
      <span data-slot="native-not-sent" className="text-[13px] text-muted">
        {t("notSent")}
      </span>
    ) : null;

  return (
    <div data-slot="native-ending" data-status={check.status} className="flex flex-col gap-[18px]">
      <p className="m-0 text-[16px] leading-[1.5] text-muted">
        {t.rich("text", { name, b: bold })}
      </p>
      <div className="flex flex-col gap-2">
        <div
          data-slot="native-email"
          data-verified={verified}
          className={cn(
            styles.codeCard,
            "flex items-center gap-3.5 rounded-tile bg-input px-[18px] py-4",
          )}
        >
          <Icon
            name="mail"
            size={26}
            strokeWidth={1.8}
            className={cn(
              "shrink-0 transition-colors duration-300 ease-[ease]",
              verified ? "text-green" : "text-text",
            )}
          />
          <span className="min-w-0 grow">
            <VisuallyHidden>{t("emailLabel")} </VisuallyHidden>
            <Mono
              className={cn(
                "block truncate text-[20px] font-semibold transition-colors duration-300 ease-[ease]",
                verified ? "text-green" : "text-text",
              )}
            >
              {maskEmail(email)}
            </Mono>
          </span>
          <button
            type="button"
            onClick={() => {
              if (!resendBusy) void resend();
            }}
            aria-disabled={resendBusy ? true : undefined}
            data-slot="native-resend"
            className={cn(
              "flex h-[42px] shrink-0 items-center gap-2 rounded-md border border-line-hi bg-transparent px-3.5 font-sans text-[14px] font-bold text-text",
              resendStatus === "sent" && "opacity-60",
            )}
          >
            {resendStatus === "sending" ? <Spinner size={14} /> : null}
            <span aria-live="polite">{resendStatus === "sent" ? t("resent") : t("resend")}</span>
          </button>
        </div>
        {cardNote}
      </div>
      <div aria-live="polite" className="flex flex-col gap-[18px]">
        {actions}
      </div>
      {limits ? <span className="text-[13px] text-muted">{t("note", { ...limits })}</span> : null}
    </div>
  );
}

/** The order cap from the server's settings (read once; no note until it answers). */
function useNativeStoreLimits(): NativeStoreLimits | null {
  const [limits, setLimits] = useState<NativeStoreLimits | null>(null);
  useEffect(() => {
    let live = true;
    getNativeStoreLimits()
      .then((value) => {
        if (live) setLimits(value);
      })
      .catch(() => {
        /* the note is left out */
      });
    return () => {
      live = false;
    };
  }, []);
  return limits;
}
