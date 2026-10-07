"use client";

/**
 * The "Code SMS" tab of the sign-in card (docs/design/signin-desktop.dc.html, screen "sms"):
 * the `+216` box and the number typed as `22 123 456`, "Recevoir le code"
 * (`POST /auth/otp/request`), then "Code envoyé au +216 … · changer" and the six boxes, sent by
 * themselves at the 6th digit (`POST /auth/otp/verify`). A wrong code turns the boxes red with
 * the attempts left, too many tries ask for a new code, a number without an account is
 * offered the sign-up. Signed in: the profile is loaded (`GET /me`), then `onSignedIn()`.
 *
 * The root is the drawing's `tl-up` block of the tab (a column, 16px apart): the card draws
 * nothing around it.
 */
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, type FormEvent } from "react";

import { Mono, Spinner } from "@/components/ui";
import { getMe, requestOtp, verifyOtp } from "@/lib/api";
import { cn } from "@/lib/utils";

import styles from "../sms-forgot.module.css";
import { CodeBoxes } from "./CodeBoxes";
import { CodeStatus } from "./CodeStatus";
import { ErrorLine } from "./ErrorLine";
import { NoAccount } from "./NoAccount";
import { formatFullPhone } from "./phone";
import { PhoneRow } from "./PhoneRow";
import { secondsUntil, useNow } from "./time";
import type { OnDemoTarget } from "./types";
import { useCodeChallenge, type CodeChallenge } from "./useCodeChallenge";
import { useDemoTarget } from "./useDemoTarget";

export interface SmsTabProps {
  /** `restored`: this sign-in cancelled a pending account deletion (ACC-7). */
  onSignedIn: (restored?: boolean) => void;
  onDemoTarget: OnDemoTarget;
}

export function SmsTab({ onSignedIn, onDemoTarget }: SmsTabProps) {
  const signedIn = useRef(onSignedIn);
  useEffect(() => {
    signedIn.current = onSignedIn;
  });

  const challenge = useCodeChallenge({
    send: (phone) => requestOtp(phone),
    verify: async (phone, code) => {
      const tokens = await verifyOtp(phone, code);
      try {
        await getMe();
      } catch {
        // Signed in (the token is stored): the profile loads again with the next screen.
      }
      signedIn.current(tokens?.deletion_cancelled === true);
    },
  });
  const { state: s, setCode } = challenge;

  const canFill =
    s.step === "code" &&
    (s.codeState === "idle" || s.codeState === "wrong") &&
    s.codeError !== "no_account";
  useDemoTarget(onDemoTarget, challenge.e164, canFill ? setCode : null);

  return (
    <div data-slot="sms-tab" data-step={s.step} className="flex tl-up flex-col gap-4">
      {s.step === "phone" ? (
        <PhoneStep challenge={challenge} />
      ) : (
        <CodeStep challenge={challenge} />
      )}
    </div>
  );
}

function PhoneStep({ challenge }: { challenge: CodeChallenge }) {
  const t = useTranslations("signin.sms");
  const now = useNow();
  const inputId = useId();
  const errorId = useId();
  const { state: s } = challenge;
  const waiting = s.phoneError === "rate_limited" && secondsUntil(s.rateLimitedUntil, now) > 0;
  const ready = challenge.phoneValid && !s.sending && !waiting;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (ready) void challenge.send();
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <label htmlFor={inputId} className="text-[14px] font-bold">
          {t("label")}
        </label>
        <PhoneRow
          id={inputId}
          digits={s.digits}
          onChange={challenge.setPhone}
          placeholder={t("placeholder")}
          flag
          focus={s.phoneFocus}
          invalid={Boolean(s.phoneError)}
          describedBy={s.phoneError ? errorId : undefined}
        />
        <ErrorLine code={s.phoneError} retryAt={s.rateLimitedUntil} id={errorId} />
      </div>
      <button
        type="submit"
        aria-disabled={ready ? undefined : true}
        aria-busy={s.sending || undefined}
        data-ready={ready}
        className={cn(
          "relative flex h-[54px] items-center justify-center gap-2.5 overflow-hidden rounded-md border-0 bg-red font-display text-[17px] font-bold text-on-red tl-cta",
          !ready && "opacity-50",
        )}
      >
        <span aria-hidden="true" className="tl-shine" />
        {s.sending ? <Spinner size={17} /> : null}
        {s.sending ? t("sending") : t("submit")}
      </button>
    </form>
  );
}

function CodeStep({ challenge }: { challenge: CodeChallenge }) {
  const t = useTranslations("signin.sms");
  const now = useNow();
  const inputId = useId();
  const statusId = useId();
  const { state: s } = challenge;
  const noAccount = s.codeError === "no_account";
  const expired = s.expiresAt !== null && secondsUntil(s.expiresAt, now) === 0;
  const waiting = s.codeError === "rate_limited" && secondsUntil(s.rateLimitedUntil, now) > 0;
  const readOnly =
    s.codeState === "checking" || s.codeState === "ok" || s.codeState === "locked" || noAccount;

  return (
    <div className={cn(styles.in, "flex flex-col gap-3.5")}>
      <p className="m-0 text-[14px] text-muted">
        {t.rich("sentTo", {
          phone: formatFullPhone(s.digits),
          num: (chunks) => <Mono className="font-semibold text-text">{chunks}</Mono>,
          change: (chunks) => (
            <button
              type="button"
              onClick={challenge.changeNumber}
              aria-label={t("changeLabel")}
              className="border-0 bg-transparent p-0 font-bold text-text underline decoration-red decoration-2 underline-offset-4 hover:text-red-text"
            >
              {chunks}
            </button>
          ),
        })}
      </p>
      <CodeBoxes
        id={inputId}
        label={t("codeLabel")}
        code={s.code}
        codeState={s.codeState}
        onChange={challenge.setCode}
        readOnly={readOnly}
        describedBy={statusId}
      />
      {noAccount ? (
        <NoAccount onChangeNumber={challenge.changeNumber} />
      ) : (
        <>
          <CodeStatus
            id={statusId}
            codeState={s.codeState}
            attemptsLeft={s.attemptsLeft}
            expired={expired}
            hint={t("hint")}
            checkingLabel={t("checking")}
            hasError={Boolean(s.codeError)}
            onResend={() => void challenge.resend()}
            sending={s.sending}
            waiting={waiting}
          />
          <ErrorLine code={s.codeError} retryAt={s.rateLimitedUntil} />
        </>
      )}
    </div>
  );
}
