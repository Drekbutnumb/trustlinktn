"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { Icon, Mono, Spinner, VisuallyHidden } from "@/components/ui";
import { Link, useRouter } from "@/i18n/navigation";
import type { SignupChallenge } from "@/lib/api";
import { ROUTES } from "@/lib/routes";
import { isDetectedPlatform } from "@/lib/scan";
import { cn } from "@/lib/utils";

import { isProfileErrorCode, useErrorText } from "./errors";
import styles from "./profile.module.css";
import { ShotImport } from "./ShotImport";
import { StoreReceipt } from "./StoreReceipt";
import { useNow } from "../../hooks/useNow";
import type { StoreShot, StoreVerification } from "../../types";

export const COPIED_MS = 1600;
const HOUR_MS = 3_600_000;

const CTA_CLASS =
  "tl-cta relative flex h-[58px] grow items-center justify-center gap-2.5 overflow-hidden rounded-md border-0 bg-red px-5 font-display text-[18px] font-bold text-on-red";
const SECONDARY_CLASS =
  "flex h-[58px] shrink-0 items-center rounded-md border border-line-hi px-[22px] text-[16px] font-bold";

export interface StoreEndingProps {
  challenge: SignupChallenge;
  fallbackHandle?: string | null;
  verification: StoreVerification;
  onVerify: () => void;
  onWithdraw: () => Promise<void>;
  shot: StoreShot;
  onChooseShot: (file: File) => void;
  onRemoveShot: () => void;
  onSubmitShot: () => Promise<boolean>;
}

export function StoreEnding({
  challenge,
  fallbackHandle = null,
  verification,
  onVerify,
  onWithdraw,
  shot,
  onChooseShot,
  onRemoveShot,
  onSubmitShot,
}: StoreEndingProps) {
  const t = useTranslations("signup.done.store");
  const router = useRouter();
  const tKinds = useTranslations("scanner.detected.kinds");
  const tCommon = useTranslations("common");
  const errorText = useErrorText();
  const now = useNow(60_000);
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
    },
    [],
  );

  const status = verification.status;
  const verified = status === "verified";
  const withdrawn = status === "withdrawn";
  const checking = status === "checking";
  const handle = (challenge.handle ?? fallbackHandle ?? "").replace(/^@/, "");
  const platform = isDetectedPlatform(challenge.platform)
    ? tKinds(challenge.platform)
    : challenge.platform;
  const left = Date.parse(challenge.expires_at) - now;
  const hours = Number.isFinite(left) ? Math.max(1, Math.round(left / HOUR_MS)) : null;
  const ltr = (chunks: ReactNode) => <bdi dir="ltr">{chunks}</bdi>;
  const bold = (chunks: ReactNode) => <span className="font-bold text-text">{chunks}</span>;

  async function copy() {
    if (!navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(challenge.code);
    } catch {
      return;
    }
    setCopied(true);
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => setCopied(false), COPIED_MS);
  }

  async function continueWithShot() {
    if (await onSubmitShot()) router.push(ROUTES.setup);
  }

  const failedText =
    verification.message && isProfileErrorCode(verification.message)
      ? errorText(verification.message)
      : t("failed");

  let actions: ReactNode;
  if (withdrawn) {
    actions = (
      <div data-slot="store-withdrawn" className="flex tl-up flex-col gap-3.5">
        <p
          role="status"
          className="m-0 flex items-center gap-2.5 rounded-md bg-panel2 px-3.5 py-3 text-[14.5px] font-bold"
        >
          <Icon name="info" size={16} strokeWidth={2.2} className="shrink-0" />
          {t("receipt.withdrawn")}
        </p>
        <Link href={ROUTES.home} className={CTA_CLASS}>
          <span aria-hidden="true" className="tl-shine" />
          {t("continueHome")}
        </Link>
      </div>
    );
  } else if (verified) {
    actions = (
      <div data-slot="store-verified" className="flex tl-up flex-col gap-3.5">
        <p
          role="status"
          className="m-0 flex items-center gap-2.5 rounded-md border border-mint/35 bg-mint/12 px-3.5 py-3 text-[14.5px] font-bold text-green"
        >
          <Icon name="check" size={16} strokeWidth={3} className="shrink-0" />
          <span>{handle ? t.rich("verified", { handle, ltr }) : t("verifiedNoHandle")}</span>
        </p>
        <StoreReceipt challengeId={challenge.challenge_id} onWithdraw={onWithdraw} />
        <Link href={ROUTES.setup} className={CTA_CLASS}>
          <span aria-hidden="true" className="tl-shine" />
          {t("continue")}
        </Link>
      </div>
    );
  } else if (status === "pending_review") {
    actions = (
      <div data-slot="store-pending" className="flex tl-up flex-col gap-3.5">
        <p
          role="status"
          className="m-0 flex items-center gap-2.5 rounded-md bg-panel2 px-3.5 py-3 text-[14.5px] font-bold"
        >
          <Icon name="clock" size={16} strokeWidth={2.2} className="shrink-0" />
          {t("pendingReview")}
        </p>
        <Link href={ROUTES.setup} className={CTA_CLASS}>
          <span aria-hidden="true" className="tl-shine" />
          {t("continueHome")}
        </Link>
      </div>
    );
  } else {
    actions = (
      <>
        {status === "failed" ? (
          <div
            role="alert"
            data-slot="store-failed"
            className="flex tl-up flex-col gap-2 rounded-md bg-warn-bg px-3.5 py-3 text-[14px] leading-[1.45] font-semibold text-warn-text"
          >
            <span className="flex items-start gap-2.5">
              <Icon name="alert" size={16} strokeWidth={2.2} className="mt-0.5 shrink-0" />
              {failedText}
            </span>
          </div>
        ) : null}
        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => {
              if (!checking) onVerify();
            }}
            aria-disabled={checking ? true : undefined}
            data-slot="store-verify"
            className={CTA_CLASS}
          >
            <span aria-hidden="true" className="tl-shine" />
            {checking ? <Spinner size={18} /> : null}
            {checking
              ? t("checking")
              : status === "failed"
                ? tCommon("actions.retry")
                : t("verify")}
          </button>
          <Link href={ROUTES.setup} className={SECONDARY_CLASS}>
            {t("later")}
          </Link>
        </div>
      </>
    );
  }

  return (
    <div data-slot="store-ending" data-status={status} className="flex flex-col gap-[18px]">
      <p className="m-0 text-[16px] leading-[1.5] text-muted">
        {handle
          ? t.rich("text", { platform, handle, b: bold, ltr })
          : t.rich("textNoHandle", { platform, b: bold })}
      </p>
      <div
        data-slot="store-code"
        data-verified={verified}
        className={cn(
          styles.codeCard,
          "flex items-center justify-between gap-4 rounded-tile bg-input px-[18px] py-4",
        )}
      >
        <span>
          <VisuallyHidden>{t("codeLabel")} </VisuallyHidden>
          <Mono
            className={cn(
              "text-[38px] font-semibold tracking-[0.08em] transition-colors duration-300 ease-[ease]",
              verified ? "text-green" : "text-text",
            )}
          >
            {challenge.code}
          </Mono>
        </span>
        <button
          type="button"
          onClick={() => void copy()}
          data-slot="store-copy"
          className="flex h-[42px] shrink-0 items-center gap-2 rounded-md border border-line-hi bg-transparent px-3.5 font-sans text-[14px] font-bold text-text"
        >
          <Icon name="copy" size={16} strokeWidth={2.2} />
          <span aria-live="polite">{copied ? t("copied") : t("copy")}</span>
        </button>
      </div>
      <div aria-live="polite" className="flex flex-col gap-[18px]">
        {actions}
      </div>
      {verified || withdrawn || status === "pending_review" ? null : (
        <ShotImport
          shot={shot}
          onChoose={onChooseShot}
          onRemove={onRemoveShot}
          onContinue={() => void continueWithShot()}
        />
      )}
      {hours !== null ? (
        <span className="text-[13px] text-muted">{t("footer", { hours })}</span>
      ) : null}
    </div>
  );
}
