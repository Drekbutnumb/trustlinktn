"use client";

/**
 * Step 3 of "Mot de passe oublié" (drawing: "Un nouveau mot de passe"): the new password with
 * its padlock and eye toggle, the strength bar, the three rules and "Enregistrer et me connecter"
 * (`POST /auth/password/reset`). A password the server refuses shows its reason under the
 * field; the CTA looks disabled until every local rule passes.
 */
import { useTranslations } from "next-intl";
import { useId, useMemo, useState, type FormEvent } from "react";

import { Icon, Spinner } from "@/components/ui";
import { cn } from "@/lib/utils";

import { checkNewPassword } from "./password";
import { PasswordRules } from "./PasswordRules";
import { ErrorLine } from "../sms/ErrorLine";
import styles from "../sms-forgot.module.css";

export interface NewPasswordStepProps {
  /** National digits of the account's number (rules; the password manager's username). */
  phone: string;
  /** E.164 of the same number. */
  e164: string;
  saving: boolean;
  error: string | null;
  retryAt: number | null;
  onSubmit: (password: string) => void;
  onEdit: () => void;
}

export function NewPasswordStep({
  phone,
  e164,
  saving,
  error,
  retryAt,
  onSubmit,
  onEdit,
}: NewPasswordStepProps) {
  const t = useTranslations("signin.forgot");
  const inputId = useId();
  const rulesId = useId();
  const errorId = useId();
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const tp = useTranslations("signin.password");
  const check = useMemo(() => checkNewPassword(password, phone), [password, phone]);
  const ready = check.allOk && !saving;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (ready) onSubmit(password);
  }

  const frame = !password ? "border-line" : check.allOk ? "border-green" : "border-red/70";

  return (
    <form noValidate onSubmit={submit} className="flex tl-up flex-col gap-3">
      {/* The account's number, for the password manager that saves the new password. */}
      <input
        type="text"
        autoComplete="username"
        value={e164}
        readOnly
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
      />
      <div className="relative">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute start-3.5 top-0 flex h-[50px] items-center text-faint"
        >
          <Icon name="lock" size={16} strokeWidth={2.1} />
        </span>
        <label htmlFor={inputId} className="sr-only">
          {t("passwordLabel")}
        </label>
        <input
          id={inputId}
          type={showPassword ? "text" : "password"}
          autoComplete="new-password"
          // Arrives right after the code was accepted: ready to type.
          autoFocus
          placeholder={t("passwordPlaceholder")}
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            onEdit();
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${rulesId} ${errorId}` : rulesId}
          className={cn(
            "h-[50px] w-full rounded-md border bg-input ps-[42px] pe-[50px] font-mono text-[16px] text-text",
            "transition-[border-color] duration-200 ease-[ease]",
            frame,
          )}
        />
        <button
          type="button"
          aria-label={showPassword ? tp("hide") : tp("show")}
          aria-pressed={showPassword}
          data-slot="password-toggle"
          // Keep the caret in the field when the eye is clicked.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setShowPassword((shown) => !shown)}
          className="absolute end-[3px] top-[3px] flex size-11 items-center justify-center rounded-sm border-0 bg-transparent text-muted"
        >
          <Icon name="eye" size={18} strokeWidth={2.2} />
        </button>
      </div>
      <ErrorLine code={error} retryAt={retryAt} id={errorId} />
      <div aria-hidden="true" className="relative h-1.5 overflow-hidden rounded-bar bg-line2">
        <span
          data-slot="password-strength"
          data-ok={check.allOk}
          className={cn(styles.strength, "absolute start-0 top-0 bottom-0 rounded-bar")}
          style={{ width: `${check.score}%` }}
        />
      </div>
      <PasswordRules id={rulesId} rules={check.rules} />
      <button
        type="submit"
        aria-disabled={ready ? undefined : true}
        aria-busy={saving || undefined}
        data-ready={ready}
        className={cn(
          "relative flex h-[54px] items-center justify-center gap-2.5 overflow-hidden rounded-md border-0 bg-red font-display text-[17px] font-bold text-on-red tl-cta",
          !ready && "opacity-50",
        )}
      >
        <span aria-hidden="true" className="tl-shine" />
        {saving ? <Spinner size={17} /> : null}
        {saving ? t("saving") : t("save")}
      </button>
    </form>
  );
}
