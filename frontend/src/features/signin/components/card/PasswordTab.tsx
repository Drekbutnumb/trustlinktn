"use client";

/**
 * The "Mot de passe" tab (docs/design/signin-desktop.dc.html): one identifier field that tells
 * a phone number (the +216 box slides in, mono digits) from an e-mail (the envelope pops in),
 * the password with its padlock, eye toggle and Caps Lock warning, "Mot de passe oublié ?",
 * then `POST /auth/login` -> `GET /me`.
 *
 * Errors stay neutral: `invalid_credentials` never says which of the two is wrong. A
 * `rate_limited` answer turns the button into "Réessayer dans m:ss" (its `retryAfterSeconds`).
 * The error box carries `data-card-error`: the card flashes red and shakes while it is shown
 * (signin.module.css, no state to pass up).
 */
import { ArrowBigUp } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";

import { TunisiaFlag } from "@/components/brand";
import { Icon, Spinner } from "@/components/ui";
import { getMe, loginWithPassword, toApiError } from "@/lib/api";
import { cn } from "@/lib/utils";

import {
  COUNTRY_PREFIX,
  identifierForApi,
  identifierKind,
  isIdentifierReady,
  MIN_PASSWORD_LENGTH,
} from "./logic";
import { useSecondsLeft, waitFor, type Wait } from "../../hooks/useSecondsLeft";
import styles from "../../signin.module.css";
import { signinErrorKey } from "../sms/errors";
import { formatClock } from "../sms/time";

export interface PasswordTabProps {
  /** Signed in and `/me` loaded (or tried): the card shows the success view. */
  /** `restored`: this sign-in cancelled a pending account deletion (ACC-7). */
  onSignedIn: (restored?: boolean) => void;
  /** "Mot de passe oublié ?": the reset flow opens in the card. */
  onForgot: () => void;
  /** "connectez-vous par code SMS" in the lock message: opens the SMS tab. */
  onUseSms: () => void;
}

/** Shared look of the two 50px inputs (drawing). */
const INPUT =
  "h-[50px] w-full min-w-0 rounded-md border bg-input text-[16px] text-text placeholder:text-faint";

export function PasswordTab({ onSignedIn, onForgot, onUseSms }: PasswordTabProps) {
  const t = useTranslations("signin");
  const identId = useId();
  const passwordId = useId();
  const errorId = useId();
  const capsId = useId();
  const passwordRef = useRef<HTMLInputElement>(null);

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [caps, setCaps] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState<Wait | null>(null);

  const secondsLeft = useSecondsLeft(wait);
  const locked = secondsLeft > 0;
  const kind = identifierKind(identifier);
  const ready =
    isIdentifierReady(identifier) && password.length >= MIN_PASSWORD_LENGTH && !busy && !locked;
  // A countdown that ran out says nothing more: the box goes with it.
  const shownError = error === "rate_limited" && wait && !locked ? null : error;

  function onIdentifier(value: string) {
    setIdentifier(value);
    setError(null);
    // The lock belongs to the identifier the server counted failures for.
    setWait(null);
  }

  function onPassword(value: string) {
    setPassword(value);
    if (!locked) setError(null);
  }

  function readCaps(event: KeyboardEvent<HTMLInputElement>) {
    setCaps(event.getModifierState("CapsLock"));
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError(null);
    let restored = false;
    try {
      const tokens = await loginWithPassword(identifierForApi(identifier), password);
      restored = tokens.deletion_cancelled === true;
    } catch (failure) {
      const { code, retryAfterSeconds } = toApiError(failure);
      setBusy(false);
      setError(code);
      if (code === "rate_limited" && retryAfterSeconds) setWait(waitFor(retryAfterSeconds));
      if (code === "invalid_credentials") {
        setPassword("");
        passwordRef.current?.focus();
      }
      return;
    }
    try {
      await getMe();
    } catch {
      // The session exists (the token is stored): the welcome simply has no name.
    }
    onSignedIn(restored);
  }

  const invalid = shownError !== null;
  const describedBy = (...ids: Array<string | false>) => ids.filter(Boolean).join(" ") || undefined;

  return (
    <form noValidate onSubmit={onSubmit} className={cn(styles.up, "flex flex-col gap-4")}>
      {/* Identifier */}
      <div className="flex flex-col gap-2">
        <span className="flex items-center justify-between gap-3">
          <label htmlFor={identId} className="text-[14px] font-bold">
            {t("password.identifier.label")}
          </label>
          {kind !== "none" ? (
            <span
              key={kind}
              data-slot="ident-kind"
              data-kind={kind}
              className={cn(
                styles.pop,
                "inline-flex h-[22px] items-center gap-[5px] rounded-full border border-line bg-panel2 px-[9px] text-[11.5px] font-bold text-muted",
              )}
            >
              <span aria-hidden="true" className="size-1.5 rounded-full bg-green" />
              {t(`password.identifier.${kind}`)}
            </span>
          ) : null}
        </span>
        {/* A number or an address reads left to right in every language. */}
        <div dir="ltr" className="relative">
          {kind === "phone" ? (
            <span
              aria-hidden="true"
              data-slot="country-box"
              className={cn(
                styles.slide,
                "pointer-events-none absolute start-2.5 top-[9px] flex h-8 items-center gap-1.5 rounded-[7px] bg-panel2 px-2 font-mono text-[13.5px] font-semibold",
              )}
            >
              <TunisiaFlag width={18} decorative />
              {COUNTRY_PREFIX}
            </span>
          ) : (
            <span
              key={kind}
              aria-hidden="true"
              className={cn(
                kind === "email" && styles.pop,
                "pointer-events-none absolute start-3.5 top-0 flex h-[50px] items-center text-faint",
              )}
            >
              <Icon name={kind === "email" ? "mail" : "user"} size={17} strokeWidth={2} />
            </span>
          )}
          <input
            id={identId}
            name="username"
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            placeholder={t("password.identifier.placeholder")}
            value={identifier}
            onChange={(event) => onIdentifier(event.target.value)}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy(invalid && errorId)}
            className={cn(
              INPUT,
              styles.ident,
              "pe-3.5",
              kind === "phone" ? "ps-[92px] font-mono" : "ps-[42px] font-sans",
              invalid ? "border-red/70" : "border-line",
            )}
          />
        </div>
      </div>

      {/* Password */}
      <div className="flex flex-col gap-2">
        <span className="flex items-center justify-between gap-3">
          <label htmlFor={passwordId} className="text-[14px] font-bold">
            {t("password.label")}
          </label>
          <button
            type="button"
            onClick={onForgot}
            data-slot="forgot"
            className={cn(
              styles.link,
              "border-0 bg-transparent p-0 font-sans text-[13px] font-bold text-text",
            )}
          >
            {t("password.forgot")}
          </button>
        </span>
        <div className="relative">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute start-3.5 top-0 flex h-[50px] items-center text-faint"
          >
            <Icon name="lock" size={16} strokeWidth={2.1} />
          </span>
          <input
            ref={passwordRef}
            id={passwordId}
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            value={password}
            onChange={(event) => onPassword(event.target.value)}
            onKeyDown={readCaps}
            onKeyUp={readCaps}
            onBlur={() => setCaps(false)}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy(caps && capsId, invalid && errorId)}
            className={cn(
              INPUT,
              "ps-[42px] pe-[50px] font-mono",
              invalid ? "border-red/70" : "border-line",
            )}
          />
          <button
            type="button"
            aria-label={showPassword ? t("password.hide") : t("password.show")}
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
      </div>

      {caps ? (
        <span
          id={capsId}
          data-slot="caps"
          className={cn(
            styles.pop,
            "-mt-2 flex items-center gap-[7px] text-[12.5px] font-bold text-warn-text",
          )}
        >
          <ArrowBigUp size={14} strokeWidth={2.4} aria-hidden="true" />
          {t("password.caps")}
        </span>
      ) : null}

      {shownError ? (
        <ErrorBox id={errorId} code={shownError} locked={locked} onUseSms={onUseSms} />
      ) : null}

      <button
        type="submit"
        aria-disabled={ready ? undefined : true}
        aria-busy={busy || undefined}
        data-ready={ready}
        className={cn(
          "relative flex h-[54px] items-center justify-center gap-2.5 overflow-hidden rounded-md border-0 bg-red font-display text-[17px] font-bold text-on-red tl-cta",
          !ready && "opacity-50",
        )}
      >
        <span aria-hidden="true" className="tl-shine" />
        {busy ? <Spinner size={17} /> : null}
        {locked ? (
          // The clock changes every second: announced with the error box, not at every tick.
          <span aria-live="off">{t("password.retryIn", { time: formatClock(secondsLeft) })}</span>
        ) : (
          t("password.submit")
        )}
        <Icon name="arrowRight" size={18} strokeWidth={2.4} className="rtl:-scale-x-100" />
      </button>
    </form>
  );
}

/** The red box of a refused sign-in: neutral for wrong credentials, the wait for a lock. */
function ErrorBox({
  id,
  code,
  locked,
  onUseSms,
}: {
  id: string;
  code: string;
  locked: boolean;
  onUseSms: () => void;
}) {
  const t = useTranslations("signin");
  let title: string;
  let text: ReactNode = null;
  if (code === "invalid_credentials") {
    title = t("errors.invalid_credentials");
    text = t("password.neutral");
  } else if (code === "rate_limited" && locked) {
    title = t("password.locked.title");
    // The way out of a lock is one click away: the words open the SMS tab.
    text = t.rich("password.locked.text", {
      sms: (chunks) => (
        <button
          type="button"
          onClick={onUseSms}
          data-slot="use-sms"
          className={cn(styles.link, "border-0 bg-transparent p-0 font-sans font-bold text-text")}
        >
          {chunks}
        </button>
      ),
    });
  } else {
    title = t(`errors.${signinErrorKey(code)}`);
  }
  return (
    <div
      id={id}
      role="alert"
      data-slot="signin-error"
      data-card-error=""
      data-code={code}
      className={cn(styles.pop, styles.errorBox, "flex items-start gap-2.5 rounded-md px-3.5 py-3")}
    >
      <span
        aria-hidden="true"
        className={cn(
          styles.errorBadge,
          "flex size-5 shrink-0 items-center justify-center rounded-full text-red-text",
        )}
      >
        <Icon name="close" size={10} strokeWidth={3.6} />
      </span>
      <span className="flex flex-col gap-0.5">
        <span className="text-[14px] font-bold text-red-text">{title}</span>
        {text ? <span className="text-[12.5px] leading-[1.45] text-muted">{text}</span> : null}
      </span>
    </div>
  );
}
