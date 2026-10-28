"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useState, type FormEvent, type KeyboardEvent } from "react";

import { Button, Icon } from "@/components/ui";
import { cn } from "@/lib/utils";

import {
  canSubmitCredentials,
  formatClock,
  secondsLeft,
  type SignInState,
} from "../../signin-logic";
import { ErrorLine, Field, INPUT, PasswordInput } from "../fields";

export function useNow(enabled: boolean, everyMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    const id = window.setInterval(() => setNow(Date.now()), everyMs);
    return () => window.clearInterval(id);
  }, [enabled, everyMs]);
  return now;
}

export function CredentialsStep({
  state,
  onSubmit,
  onEdit,
}: {
  state: SignInState;
  onSubmit: (email: string, password: string) => void;
  onEdit?: () => void;
}) {
  const t = useTranslations("staffConsole.signin");
  const emailId = useId();
  const passwordId = useId();
  const errorId = useId();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [caps, setCaps] = useState(false);
  const [seenError, setSeenError] = useState(state.error);
  const now = useNow(state.lockedUntil !== null);
  const locked = secondsLeft(state.lockedUntil, now);
  const ready = canSubmitCredentials(email, password, state, now);
  const error = state.error === "rate_limited" && locked > 0 ? null : state.error;

  if (state.error !== seenError) {
    setSeenError(state.error);
    if (state.error === "invalid_credentials") setPassword("");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (ready) onSubmit(email.trim(), password);
  }

  function readCaps(event: KeyboardEvent<HTMLInputElement>) {
    setCaps(event.getModifierState("CapsLock"));
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4" data-testid="console-credentials">
      <Field id={emailId} label={t("email")}>
        <div className="relative">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute start-3.5 top-0 flex h-11 items-center text-faint"
          >
            <Icon name="mail" size={16} />
          </span>
          <input
            id={emailId}
            name="username"
            type="email"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            autoFocus
            placeholder={t("emailPlaceholder")}
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              onEdit?.();
            }}
            aria-invalid={error === "invalid_credentials" || undefined}
            aria-describedby={error ? errorId : undefined}
            className={cn(INPUT, "ps-10", error === "invalid_credentials" ? "border-red-line" : "border-line")}
            data-testid="console-email"
          />
        </div>
      </Field>
      <Field
        id={passwordId}
        label={t("password")}
        hint={caps ? <span className="font-bold text-warn-text">{t("caps")}</span> : undefined}
      >
        <div onKeyDown={readCaps} onKeyUp={readCaps}>
          <PasswordInput
            id={passwordId}
            value={password}
            onChange={(v) => {
              setPassword(v);
              onEdit?.();
            }}
            autoComplete="current-password"
            invalid={error === "invalid_credentials"}
            describedBy={error ? errorId : undefined}
            testId="console-password"
          />
        </div>
      </Field>
      {error ? (
        <ErrorLine id={errorId} code={error} testId="console-signin-error">
          {t(`errors.${error}`)}
        </ErrorLine>
      ) : null}
      <Button
        type="submit"
        size="lg"
        disabled={!ready}
        loading={state.busy}
        className="mt-1 w-full justify-center font-display text-[15px]"
        data-testid="console-submit"
      >
        {state.busy ? t("checking") : locked > 0 ? t("locked", { time: formatClock(locked) }) : t("submit")}
        {!state.busy && locked === 0 ? (
          <Icon name="arrowRight" size={15} strokeWidth={2.4} className="rtl:-scale-x-100" />
        ) : null}
      </Button>
    </form>
  );
}
