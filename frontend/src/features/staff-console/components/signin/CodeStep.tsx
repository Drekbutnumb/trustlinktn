"use client";

import { useTranslations } from "next-intl";
import { useId, useState } from "react";

import { Icon, Spinner } from "@/components/ui";
import { cn, focusRing } from "@/lib/utils";

import {
  CODE_LENGTH,
  digitsOnly,
  formatClock,
  secondsLeft,
  type SignInState,
} from "../../signin-logic";
import { CodeBoxes, type CodeTone } from "../CodeBoxes";
import { ErrorLine, Eyebrow } from "../fields";
import { useNow } from "./CredentialsStep";

export function CodeStep({
  state,
  onSubmit,
  onBack,
}: {
  state: SignInState;
  onSubmit: (code: string) => void;
  onBack: () => void;
}) {
  const t = useTranslations("staffConsole.signin.code");
  const te = useTranslations("staffConsole.signin.errors");
  const codeId = useId();
  const errorId = useId();
  const [code, setCode] = useState("");
  const [seenError, setSeenError] = useState(state.error);
  const now = useNow(true);
  const left = secondsLeft(state.challenge?.until ?? null, now);

  if (state.error !== seenError) {
    setSeenError(state.error);
    if (state.error) setCode("");
  }

  function onChange(raw: string) {
    const digits = digitsOnly(raw);
    setCode(digits);
    if (digits.length === CODE_LENGTH && !state.busy) onSubmit(digits);
  }

  const tone: CodeTone = state.busy ? "checking" : state.error ? "wrong" : "idle";
  return (
    <div className="flex flex-col gap-4 tl-up" data-testid="console-code-step">
      <div className="flex flex-col gap-1.5">
        <Eyebrow tone="muted">
          <Icon name="mail" size={13} strokeWidth={2.2} />
          {t("eyebrow")}
        </Eyebrow>
        <strong className="font-display text-[20px] font-bold">{t("title")}</strong>
        <p className="m-0 text-[13.5px] leading-[1.5] text-muted">
          {t("text", { sentTo: state.challenge?.sentTo || "—" })}
        </p>
      </div>
      <CodeBoxes
        id={codeId}
        label={t("label")}
        code={code}
        tone={tone}
        onChange={onChange}
        readOnly={state.busy}
        describedBy={state.error ? errorId : undefined}
      />
      <span className="flex min-h-5 items-center gap-2 text-[12.5px] text-muted" aria-live="polite">
        {state.busy ? (
          <>
            <Spinner size={13} />
            {t("checking")}
          </>
        ) : left > 0 ? (
          t("expires", { time: formatClock(left) })
        ) : (
          t("expired")
        )}
      </span>
      {state.error ? (
        <ErrorLine id={errorId} code={state.error} testId="console-code-error">
          {te(state.error)}
          {state.error === "code_invalid" && state.attemptsLeft !== null
            ? ` ${t("attemptsLeft", { n: state.attemptsLeft })}`
            : null}
        </ErrorLine>
      ) : null}
      <button
        type="button"
        onClick={onBack}
        className={cn(
          "self-start rounded-sm border-0 bg-transparent p-0 font-sans text-[13px] font-bold text-text underline-offset-4 hover:underline",
          focusRing,
        )}
        data-testid="console-code-back"
      >
        {t("back")}
      </button>
    </div>
  );
}
