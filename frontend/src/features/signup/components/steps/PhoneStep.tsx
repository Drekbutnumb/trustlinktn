"use client";

/**
 * Step 1, the number (drawing: "Votre numéro"). The +216 box with the flag, the number typed as
 * `22 123 456`, "Numéro complet" once it has 8 digits, the red CTA looking disabled until then.
 * Enter sends too (a real form). Errors come from `POST /auth/signup/start`
 * (`phone_not_tunisian`, `invalid_identifier`, `rate_limited` with its countdown).
 */
import { useTranslations } from "next-intl";
import { useId, type ChangeEvent, type FormEvent } from "react";

import { TunisiaFlag } from "@/components/brand";
import { Icon, Spinner } from "@/components/ui";
import { cn } from "@/lib/utils";

import { secondsUntil, useNow } from "../../hooks/useNow";
import { useSignupFlow } from "../../hooks/useSignupFlow";
import { COUNTRY_PREFIX, cleanPhone, formatPhone } from "../../rules";
import styles from "../signup.module.css";
import { StepError } from "./StepError";

/**
 * The digits after an edit of the formatted field. Deleting one of the spaces leaves the same
 * digits (the field would look stuck), so it removes the digit before the caret instead.
 */
export function editedPhone(previous: string, raw: string, caret: number | null): string {
  const digits = cleanPhone(raw);
  if (digits !== previous || raw.length >= formatPhone(previous).length) return digits;
  const before = raw.slice(0, caret ?? raw.length).replace(/\D/g, "").length;
  if (before === 0) return digits;
  return previous.slice(0, before - 1) + previous.slice(before);
}

export interface PhoneStepProps {
  /** Focus the field when the card opens again ("Modifier", "Ce n'est pas mon numéro"). */
  autoFocus?: boolean;
}

export function PhoneStep({ autoFocus = false }: PhoneStepProps) {
  const t = useTranslations("signup.phone");
  const { state, derived, actions } = useSignupFlow();
  const now = useNow();
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();

  const waiting =
    state.phoneError === "rate_limited" && secondsUntil(state.rateLimitedUntil, now) > 0;
  const ready = derived.phoneValid && !state.sending && !waiting;

  function onChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    actions.setPhone(editedPhone(state.phone, input.value, input.selectionStart));
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (ready) void actions.sendCode();
  }

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-5">
      <p className="m-0 text-[16px] leading-[1.5] text-muted">{t("intro")}</p>
      <div className="flex flex-col gap-2.5">
        <label htmlFor={inputId} className="text-[14px] font-bold">
          {t("label")}
        </label>
        {/* A phone number reads left to right in every language: +216 box first. */}
        <div dir="ltr" className="flex gap-2.5">
          <div
            aria-hidden="true"
            className="flex h-[60px] shrink-0 items-center gap-2.5 rounded-md border border-line bg-panel2 px-4 font-mono text-[16px] font-semibold"
          >
            <TunisiaFlag width={24} decorative />
            {COUNTRY_PREFIX}
          </div>
          <input
            id={inputId}
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            autoFocus={autoFocus}
            placeholder={t("placeholder")}
            value={formatPhone(state.phone)}
            onChange={onChange}
            onFocus={() => actions.setFocus("phone")}
            onBlur={() => actions.setFocus(null)}
            aria-invalid={state.phoneError ? true : undefined}
            aria-describedby={state.phoneError ? `${hintId} ${errorId}` : hintId}
            className="h-[60px] min-w-0 grow rounded-md border border-line bg-input px-[18px] font-mono text-[18px] tracking-[.04em] text-text"
          />
        </div>
        <div className="flex justify-between gap-4 text-[13px] text-muted">
          <span id={hintId}>{t("hint")}</span>
          {derived.phoneValid ? (
            <span
              data-slot="phone-complete"
              className={cn(styles.pop, "flex shrink-0 items-center gap-1.5 font-bold text-text")}
            >
              <span aria-hidden="true" className="size-1.5 rounded-full bg-green" />
              {t("complete")}
            </span>
          ) : null}
        </div>
        <StepError code={state.phoneError} retryAt={state.rateLimitedUntil} id={errorId} />
      </div>
      <button
        type="submit"
        aria-disabled={ready ? undefined : true}
        aria-busy={state.sending || undefined}
        data-ready={ready}
        className={cn(
          "relative flex h-[58px] items-center justify-center gap-2.5 overflow-hidden rounded-md border-0 bg-red font-display text-[18px] font-bold text-on-red tl-cta",
          !ready && "opacity-50",
        )}
      >
        <span aria-hidden="true" className="tl-shine" />
        {state.sending ? <Spinner size={18} /> : null}
        {state.sending ? t("sending") : t("submit")}
        {state.sending ? null : (
          <Icon name="arrowRight" size={20} strokeWidth={2.4} className="rtl:-scale-x-100" />
        )}
      </button>
    </form>
  );
}
