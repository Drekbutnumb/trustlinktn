"use client";

/**
 * "Mot de passe oublié" (docs/design/signin-desktop.dc.html, screen "forgot"), drawn inside
 * the sign-in card in place of the tabs: "← Retour à la connexion" and three progress bars,
 * then three steps under the eyebrow "MOT DE PASSE OUBLIÉ · ÉTAPE n/3":
 *   1. the number (`POST /auth/password/reset/start`, Tunisian numbers only);
 *   2. the SMS code (`…/reset/verify` -> a single-use reset token), same boxes as the
 *      "Code SMS" tab: wrong code, too many tries, a number without an account; "changer"
 *      goes back to the number, a new code can be asked for a minute after the last one;
 *   3. the new password (`POST /auth/password/reset`): signed in right after, every other
 *      device signed out. An expired reset token goes back to step 1 ("Session expirée").
 */
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";

import { Icon, Mono, Spinner } from "@/components/ui";
import {
  getMe,
  passwordReset,
  passwordResetStart,
  passwordResetVerify,
  toApiError,
} from "@/lib/api";
import { cn } from "@/lib/utils";

import { NewPasswordStep } from "./NewPasswordStep";
import { PASSWORD_MIN } from "./password";
import { CodeBoxes } from "../sms/CodeBoxes";
import { CodeStatus } from "../sms/CodeStatus";
import { ErrorLine } from "../sms/ErrorLine";
import { NoAccount } from "../sms/NoAccount";
import { formatFullPhone } from "../sms/phone";
import { PhoneRow } from "../sms/PhoneRow";
import { secondsUntil, useNow } from "../sms/time";
import type { OnDemoTarget } from "../sms/types";
import { useCodeChallenge, type CodeChallenge } from "../sms/useCodeChallenge";
import { useDemoTarget } from "../sms/useDemoTarget";
import styles from "../sms-forgot.module.css";

export interface ForgotFlowProps {
  onSignedIn: () => void;
  /** "Retour à la connexion". */
  onBack: () => void;
  onDemoTarget: OnDemoTarget;
}

type ForgotStep = "phone" | "code" | "new";

const STEPS: readonly ForgotStep[] = ["phone", "code", "new"];
/** "Code confirmé" before the new password step opens (the sign-up page's pause). */
const CODE_OK_MS = 700;
/** The code lifetime when the API did not say it (backend: 300 s). */
const DEFAULT_TTL_SECONDS = 300;
/** A new code can be asked for a minute after the last one (the sign-up page's wait). */
const RESEND_SECONDS = 60;

export function ForgotFlow({ onSignedIn, onBack, onDemoTarget }: ForgotFlowProps) {
  const t = useTranslations("signin.forgot");
  const tsms = useTranslations("signin.sms");
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  /** `reset_token_invalid`: back at step 1 with "Session expirée, recommencez". */
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveRetryAt, setSaveRetryAt] = useState<number | null>(null);

  const signedIn = useRef(onSignedIn);
  useEffect(() => {
    signedIn.current = onSignedIn;
  });
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (openTimer.current) clearTimeout(openTimer.current);
    };
  }, []);

  const challenge = useCodeChallenge({
    send: (phone) => passwordResetStart(phone),
    verify: async (phone, code) => {
      const res = await passwordResetVerify(phone, code);
      setResetToken(res.reset_token);
      openTimer.current = setTimeout(() => setNewOpen(true), CODE_OK_MS);
    },
  });
  const { state: s, changeNumber, setCode } = challenge;
  const step: ForgotStep = newOpen && resetToken ? "new" : s.step;
  const index = STEPS.indexOf(step);

  const canFill =
    step === "code" &&
    (s.codeState === "idle" || s.codeState === "wrong") &&
    s.codeError !== "no_account";
  useDemoTarget(onDemoTarget, challenge.e164, canFill ? setCode : null);

  const restart = useCallback(
    (reason: string | null) => {
      if (openTimer.current) clearTimeout(openTimer.current);
      setResetToken(null);
      setNewOpen(false);
      setSaveError(null);
      setNotice(reason);
      changeNumber();
    },
    [changeNumber],
  );

  async function save(password: string) {
    if (!resetToken || saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      await passwordReset(resetToken, password);
    } catch (error) {
      if (!alive.current) return;
      const e = toApiError(error);
      setSaving(false);
      if (e.code === "reset_token_invalid") {
        restart(e.code);
        return;
      }
      setSaveError(e.code);
      setSaveRetryAt(e.retryAfterSeconds ? Date.now() + e.retryAfterSeconds * 1000 : null);
      return;
    }
    try {
      await getMe();
    } catch {
      // Signed in (the token is stored): the profile loads again with the next screen.
    }
    if (alive.current) setSaving(false);
    signedIn.current();
  }

  return (
    <div data-slot="forgot-flow" data-step={step} className={cn(styles.in, "flex flex-col gap-5")}>
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="flex h-[34px] items-center gap-1.5 rounded-sm border-0 bg-transparent ps-1.5 pe-2.5 text-[13.5px] font-bold text-muted"
        >
          <Icon name="arrowLeft" size={15} strokeWidth={2.4} className="rtl:-scale-x-100" />
          {t("back")}
        </button>
        <span aria-hidden="true" data-slot="forgot-progress" className="flex gap-[5px]">
          {STEPS.map((id, i) => (
            <span
              key={id}
              data-state={i < index ? "done" : i === index ? "current" : "next"}
              className={cn(
                "h-[3px] w-5 rounded-[2px] transition-colors duration-300 ease-[ease]",
                i < index ? "bg-green" : i === index ? "bg-red" : "bg-line",
              )}
            />
          ))}
        </span>
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="font-mono text-[11.5px] font-semibold tracking-[.12em] text-red-text uppercase rtl:tracking-normal">
          {t("eyebrow", { n: index + 1, total: STEPS.length })}
        </span>
        <h1 className="m-0 font-display text-[28px] leading-[1.1] font-bold tracking-[-0.02em]">
          {t(`steps.${step}.title`)}
        </h1>
        <p className="m-0 text-[14px] leading-[1.5] text-muted">
          {step === "code"
            ? t.rich("steps.code.sub", {
                phone: formatFullPhone(s.digits),
                minutes: Math.max(1, Math.round((s.ttlSeconds ?? DEFAULT_TTL_SECONDS) / 60)),
                num: (chunks) => <Mono>{chunks}</Mono>,
                // The same "changer" as the "Code SMS" tab: back to the number.
                change: (chunks) => (
                  <button
                    type="button"
                    onClick={changeNumber}
                    aria-label={tsms("changeLabel")}
                    className="border-0 bg-transparent p-0 font-bold text-text underline decoration-red decoration-2 underline-offset-4 hover:text-red-text"
                  >
                    {chunks}
                  </button>
                ),
              })
            : step === "new"
              ? t("steps.new.sub", { min: PASSWORD_MIN })
              : t("steps.phone.sub")}
        </p>
      </div>

      {step === "phone" ? (
        <PhoneStep challenge={challenge} notice={notice} onSend={() => setNotice(null)} />
      ) : step === "code" ? (
        <CodeStep challenge={challenge} />
      ) : (
        <NewPasswordStep
          phone={s.digits}
          e164={challenge.e164 ?? ""}
          saving={saving}
          error={saveError}
          retryAt={saveRetryAt}
          onSubmit={(password) => void save(password)}
          onEdit={() => setSaveError(null)}
        />
      )}
    </div>
  );
}

function PhoneStep({
  challenge,
  notice,
  onSend,
}: {
  challenge: CodeChallenge;
  notice: string | null;
  onSend: () => void;
}) {
  const t = useTranslations("signin.forgot");
  const now = useNow();
  const inputId = useId();
  const errorId = useId();
  const { state: s } = challenge;
  const waiting = s.phoneError === "rate_limited" && secondsUntil(s.rateLimitedUntil, now) > 0;
  const ready = challenge.phoneValid && !s.sending && !waiting;
  const error = s.phoneError ?? notice;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready) return;
    onSend();
    void challenge.send();
  }

  return (
    <form noValidate onSubmit={submit} className="flex tl-up flex-col gap-3.5">
      <label htmlFor={inputId} className="sr-only">
        {t("phoneLabel")}
      </label>
      <PhoneRow
        id={inputId}
        digits={s.digits}
        onChange={challenge.setPhone}
        placeholder={t("phonePlaceholder")}
        // Opening "Mot de passe oublié" moves the focus here (the link that opened it is gone).
        focus
        invalid={Boolean(error)}
        describedBy={error ? errorId : undefined}
      />
      <ErrorLine code={error} retryAt={s.rateLimitedUntil} id={errorId} />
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
  const t = useTranslations("signin.forgot");
  const now = useNow();
  const inputId = useId();
  const statusId = useId();
  const { state: s } = challenge;
  const noAccount = s.codeError === "no_account";
  const expired = s.expiresAt !== null && secondsUntil(s.expiresAt, now) === 0;
  const waiting = s.codeError === "rate_limited" && secondsUntil(s.rateLimitedUntil, now) > 0;
  const readOnly =
    s.codeState === "checking" || s.codeState === "ok" || s.codeState === "locked" || noAccount;
  // Sent at `expiresAt - lifetime`: the resend button works a minute after that.
  const sentAt =
    s.expiresAt === null ? null : s.expiresAt - (s.ttlSeconds ?? DEFAULT_TTL_SECONDS) * 1000;
  const resendIn = sentAt === null ? 0 : secondsUntil(sentAt + RESEND_SECONDS * 1000, now);

  return (
    <div className="flex tl-up flex-col gap-3">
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
            hint={null}
            checkingLabel={t("checking")}
            hasError={Boolean(s.codeError)}
            onResend={() => void challenge.resend()}
            sending={s.sending}
            waiting={waiting}
            resendIn={resendIn}
          />
          <ErrorLine code={s.codeError} retryAt={s.rateLimitedUntil} />
        </>
      )}
    </div>
  );
}
