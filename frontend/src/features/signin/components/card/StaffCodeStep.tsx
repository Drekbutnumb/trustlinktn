"use client";

import { useTranslations } from "next-intl";
import { useId, useState } from "react";

import { Icon, Spinner } from "@/components/ui";
import { getMe, toApiError, verifyStaffCode } from "@/lib/api";
import { cn } from "@/lib/utils";

import { staffCodeState, type StaffChallenge } from "./staff";
import { useSecondsLeft } from "../../hooks/useSecondsLeft";
import styles from "../../signin.module.css";
import { CodeBoxes } from "../sms/CodeBoxes";
import { signinErrorKey } from "../sms/errors";
import { CODE_LENGTH } from "../sms/phone";
import { formatClock } from "../sms/time";

export interface StaffCodeStepProps {
  challenge: StaffChallenge;
  onSignedIn: () => void;
  onBack: () => void;
}

export function StaffCodeStep({ challenge, onSignedIn, onBack }: StaffCodeStepProps) {
  const t = useTranslations("signin");
  const codeId = useId();
  const errorId = useId();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const secondsLeft = useSecondsLeft(challenge.wait);

  async function submit(value: string) {
    setBusy(true);
    setError(null);
    try {
      await verifyStaffCode(challenge.token, value);
    } catch (failure) {
      setBusy(false);
      setError(toApiError(failure).code);
      setCode("");
      return;
    }
    try {
      await getMe();
    } catch {}
    onSignedIn();
  }

  function onChange(raw: string) {
    const digits = raw.replace(/\D/g, "").slice(0, CODE_LENGTH);
    setCode(digits);
    if (error) setError(null);
    if (digits.length === CODE_LENGTH && !busy) void submit(digits);
  }

  const state = staffCodeState(error, busy);
  return (
    <div className={cn(styles.up, "flex flex-col gap-4")} data-slot="staff-code-step">
      <div className="flex flex-col gap-1.5">
        <span className="inline-flex items-center gap-1.5 font-mono text-[11.5px] font-bold tracking-[0.08em] text-muted uppercase">
          <Icon name="shield" size={13} strokeWidth={2.2} />
          {t("staff.eyebrow")}
        </span>
        <strong className="font-display text-[20px] font-bold">{t("staff.title")}</strong>
        <p className="m-0 text-[13.5px] leading-[1.5] text-muted">{t("staff.text")}</p>
      </div>
      <CodeBoxes
        id={codeId}
        label={t("staff.codeLabel")}
        code={code}
        codeState={state}
        onChange={onChange}
        readOnly={busy || state === "locked"}
        describedBy={error ? errorId : undefined}
      />
      <span className="flex min-h-5 items-center gap-2 text-[12.5px] text-muted" aria-live="polite">
        {busy ? (
          <>
            <Spinner size={13} />
            {t("staff.checking")}
          </>
        ) : secondsLeft > 0 ? (
          t("staff.expires", { time: formatClock(secondsLeft) })
        ) : null}
      </span>
      {error ? (
        <p
          id={errorId}
          role="alert"
          data-slot="staff-code-error"
          data-code={error}
          className="m-0 text-[13px] font-bold text-red-text"
        >
          {t(`errors.${signinErrorKey(error)}`)}
        </p>
      ) : null}
      <p className="m-0 text-[12px] text-faint">{t("staff.session")}</p>
      <button
        type="button"
        onClick={onBack}
        data-slot="staff-back"
        className={cn(
          styles.link,
          "self-start border-0 bg-transparent p-0 font-sans text-[13px] font-bold text-text",
        )}
      >
        {t("staff.back")}
      </button>
    </div>
  );
}
