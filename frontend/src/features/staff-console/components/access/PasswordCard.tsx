"use client";

import { useTranslations } from "next-intl";
import { useId, useState, type FormEvent } from "react";

import { Button, Icon } from "@/components/ui";

import { accessErrorKey, canChangePassword, passwordMismatch } from "../../access-logic";
import { ErrorLine, Field, PasswordInput } from "../fields";

export interface PasswordChangeState {
  busy: boolean;
  error: string | null;
  done: boolean;
}

export function PasswordCard({
  state,
  onSubmit,
}: {
  state: PasswordChangeState;
  onSubmit: (current: string, next: string) => void;
}) {
  const t = useTranslations("staffConsole.access.password");
  const te = useTranslations("staffConsole.access.errors");
  const currentId = useId();
  const nextId = useId();
  const confirmId = useId();
  const errorId = useId();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [seenDone, setSeenDone] = useState(state.done);
  const mismatch = passwordMismatch(current, next, confirm);
  const ready = canChangePassword(current, next, confirm) && !state.busy;
  const errorKey = state.error ? accessErrorKey(state.error) : null;

  if (state.done !== seenDone) {
    setSeenDone(state.done);
    if (state.done) {
      setCurrent("");
      setNext("");
      setConfirm("");
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (ready) onSubmit(current, next);
  }

  return (
    <section
      aria-labelledby="access-password-title"
      className="flex flex-col gap-4 rounded-xl border border-line bg-panel p-5"
      data-testid="access-password"
    >
      <div className="flex items-center gap-3">
        <Icon name="padlock" size={16} className="text-muted" />
        <h2 id="access-password-title" className="m-0 font-display text-[18px] font-bold tracking-[-0.01em]">
          {t("title")}
        </h2>
      </div>
      <form onSubmit={submit} className="grid max-w-[720px] grid-cols-2 gap-x-4 gap-y-3 max-[720px]:grid-cols-1">
        <Field id={currentId} label={t("current")} className="col-span-2 max-[720px]:col-span-1">
          <div className="max-w-[340px]">
            <PasswordInput
              id={currentId}
              value={current}
              onChange={setCurrent}
              autoComplete="current-password"
              disabled={state.busy}
              testId="access-password-current"
            />
          </div>
        </Field>
        <Field id={nextId} label={t("next")} hint={t("rules")}>
          <PasswordInput
            id={nextId}
            value={next}
            onChange={setNext}
            autoComplete="new-password"
            invalid={mismatch === "short" || mismatch === "same"}
            disabled={state.busy}
            testId="access-password-next"
          />
        </Field>
        <Field id={confirmId} label={t("confirm")}>
          <PasswordInput
            id={confirmId}
            value={confirm}
            onChange={setConfirm}
            autoComplete="new-password"
            invalid={mismatch === "different"}
            disabled={state.busy}
            testId="access-password-confirm"
          />
        </Field>
        <div className="col-span-2 flex flex-wrap items-center gap-3 max-[720px]:col-span-1">
          <Button type="submit" disabled={!ready} loading={state.busy} data-testid="access-password-submit">
            {t("submit")}
          </Button>
          {mismatch !== "none" ? (
            <span className="text-[12.5px] font-semibold text-warn-text" data-testid="access-password-hint">
              {t(`mismatch.${mismatch}`)}
            </span>
          ) : state.done ? (
            <span className="flex items-center gap-1.5 text-[12.5px] font-semibold text-green" role="status">
              <Icon name="check" size={13} strokeWidth={2.6} />
              {t("done")}
            </span>
          ) : (
            <span className="text-[12.5px] text-muted">{t("others")}</span>
          )}
        </div>
        {errorKey ? (
          <div className="col-span-2 max-[720px]:col-span-1">
            <ErrorLine id={errorId} code={state.error} testId="access-password-error">
              {te(errorKey)}
            </ErrorLine>
          </div>
        ) : null}
      </form>
    </section>
  );
}
