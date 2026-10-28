"use client";

import { useTranslations } from "next-intl";
import { useId, useState, type FormEvent } from "react";

import { Led } from "@/components/brand";
import { Button, Icon, Spinner } from "@/components/ui";
import { useFormatter } from "@/i18n";
import { cn } from "@/lib/utils";

import { type CodeFlow, flowBusy } from "../../access-logic";
import type { StaffAccess } from "../../console-data";
import { CODE_LENGTH, digitsOnly, formatClock, secondsLeft } from "../../signin-logic";
import { CodeBoxes, type CodeTone } from "../CodeBoxes";
import { ErrorLine, Field, PasswordInput } from "../fields";
import { useNow } from "../signin/CredentialsStep";

export interface EmailCodeCardProps {
  access: StaffAccess;
  flow: CodeFlow;
  onStart: () => void;
  onConfirm: (code: string) => void;
  onTurnOff: () => void;
  onSubmitTurnOff: (password: string) => void;
  onCancel: () => void;
}

export function EmailCodeCard({
  access,
  flow,
  onStart,
  onConfirm,
  onTurnOff,
  onSubmitTurnOff,
  onCancel,
}: EmailCodeCardProps) {
  const t = useTranslations("staffConsole.access.code");
  const format = useFormatter();
  const on = access.email_code_on;
  return (
    <section
      aria-labelledby="access-code-title"
      className="flex flex-col gap-4 rounded-xl border border-line bg-panel p-5"
      data-testid="access-code"
      data-on={on || undefined}
      data-stage={flow.stage}
    >
      <div className="flex flex-wrap items-center gap-3">
        <Led on={on} size={9} />
        <h2 id="access-code-title" className="m-0 font-display text-[18px] font-bold tracking-[-0.01em]">
          {t("title")}
        </h2>
        <span
          className={cn(
            "inline-flex h-6 items-center rounded-full border px-2.5 font-mono text-[10.5px] font-bold tracking-[0.1em] uppercase rtl:tracking-normal",
            on ? "border-ok-line text-green" : "border-line-hi text-muted",
          )}
          data-testid="access-code-state"
        >
          {on ? t("on") : t("off")}
        </span>
        <span className="flex-1" />
        {flow.stage === "idle" ? (
          on ? (
            <Button variant="outline" size="sm" onClick={onTurnOff} data-testid="access-code-off">
              {t("turnOff")}
            </Button>
          ) : (
            <Button size="sm" onClick={onStart} data-testid="access-code-on">
              {t("turnOn")}
            </Button>
          )
        ) : null}
      </div>
      <p className="m-0 text-[13.5px] leading-normal text-muted">
        {on
          ? access.email_code_on_at
            ? `${t("onText")} ${t("onSince", { when: format.relativeTime(new Date(access.email_code_on_at), new Date()) })}`
            : t("onText")
          : t("offText")}
      </p>
      {flow.stage === "sending" ? (
        <span className="flex items-center gap-2 text-[13px] text-muted" aria-live="polite">
          <Spinner size={14} />
          {t("sending")}
        </span>
      ) : null}
      {flow.stage === "sent" ? (
        <SentStep flow={flow} onConfirm={onConfirm} onCancel={onCancel} />
      ) : null}
      {flow.stage === "askPassword" ? (
        <AskPassword flow={flow} onSubmit={onSubmitTurnOff} onCancel={onCancel} />
      ) : null}
    </section>
  );
}

function SentStep({
  flow,
  onConfirm,
  onCancel,
}: {
  flow: Extract<CodeFlow, { stage: "sent" }>;
  onConfirm: (code: string) => void;
  onCancel: () => void;
}) {
  const t = useTranslations("staffConsole.access.code");
  const te = useTranslations("staffConsole.access.errors");
  const codeId = useId();
  const errorId = useId();
  const [code, setCode] = useState("");
  const [seenError, setSeenError] = useState(flow.error);
  const now = useNow(true);
  const left = secondsLeft(flow.challenge.until, now);
  if (flow.error !== seenError) {
    setSeenError(flow.error);
    if (flow.error) setCode("");
  }
  function onChange(raw: string) {
    const digits = digitsOnly(raw);
    setCode(digits);
    if (digits.length === CODE_LENGTH && !flow.busy) onConfirm(digits);
  }
  const tone: CodeTone = flow.busy ? "checking" : flow.error ? "wrong" : "idle";
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-line2 bg-input p-4 tl-up" data-testid="access-code-sent">
      <p className="m-0 flex items-center gap-2 text-[13.5px] font-semibold">
        <Icon name="mail" size={14} className="text-muted" />
        {t("sentTo", { sentTo: flow.challenge.sentTo || "—" })}
      </p>
      <div className="max-w-[360px]">
        <CodeBoxes
          id={codeId}
          label={t("label")}
          code={code}
          tone={tone}
          onChange={onChange}
          readOnly={flow.busy}
          describedBy={flow.error ? errorId : undefined}
        />
      </div>
      <span className="flex min-h-5 items-center gap-2 text-[12.5px] text-muted" aria-live="polite">
        {flow.busy ? (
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
      {flow.error ? (
        <ErrorLine id={errorId} code={flow.error} testId="access-code-error">
          {te(flow.error)}
          {flow.error === "code_invalid" && flow.attemptsLeft !== null
            ? ` ${t("attemptsLeft", { n: flow.attemptsLeft })}`
            : null}
        </ErrorLine>
      ) : null}
      <Button variant="subtle" size="sm" onClick={onCancel} className="self-start">
        {t("cancel")}
      </Button>
    </div>
  );
}

function AskPassword({
  flow,
  onSubmit,
  onCancel,
}: {
  flow: Extract<CodeFlow, { stage: "askPassword" }>;
  onSubmit: (password: string) => void;
  onCancel: () => void;
}) {
  const t = useTranslations("staffConsole.access.code");
  const te = useTranslations("staffConsole.access.errors");
  const id = useId();
  const errorId = useId();
  const [password, setPassword] = useState("");
  function submit(e: FormEvent) {
    e.preventDefault();
    if (password && !flowBusy(flow)) onSubmit(password);
  }
  return (
    <form
      onSubmit={submit}
      className="flex flex-col gap-3 rounded-lg border border-line2 bg-input p-4 tl-up"
      data-testid="access-code-ask"
    >
      <p className="m-0 text-[13.5px] font-semibold">{t("askTitle")}</p>
      <p className="m-0 text-[12.5px] text-muted">{t("askText")}</p>
      <Field id={id} label={t("passwordLabel")} className="max-w-[360px]">
        <PasswordInput
          id={id}
          value={password}
          onChange={setPassword}
          autoComplete="current-password"
          invalid={!!flow.error}
          describedBy={flow.error ? errorId : undefined}
          disabled={flow.busy}
          testId="access-off-password"
        />
      </Field>
      {flow.error ? (
        <ErrorLine id={errorId} code={flow.error} testId="access-off-error">
          {te(flow.error)}
        </ErrorLine>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={!password} loading={flow.busy} data-testid="access-off-confirm">
          {t("confirmOff")}
        </Button>
        <Button variant="subtle" size="sm" onClick={onCancel}>
          {t("cancel")}
        </Button>
      </div>
    </form>
  );
}
