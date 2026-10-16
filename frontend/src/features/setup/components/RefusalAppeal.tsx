"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";

import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";

import { APPEAL_MIN_CHARS, useRefusalAppeal } from "../appeal";
import styles from "../setup.module.css";

const APPEAL_STATES = ["open", "upheld", "overturned"] as const;

/**
 * "Faire appel" next to "Contacter un modérateur" on a refusal by a moderator (the hero of the
 * locked page, the window's refused screen): a short text (20 characters at least) that another
 * moderator reads; afterwards, the appeal's state and the answer. Nothing shows for a refusal that
 * cannot be appealed (a page verified by someone else, the window passed).
 */
export function RefusalAppeal({
  challengeId,
  place,
}: {
  challengeId: string | null;
  /** `hero`: in the hero's row of buttons; `window`: under the window's refusal box. */
  place: "hero" | "window";
}) {
  const t = useTranslations("setup.appeal");
  const errors = useTranslations("errors.codes");
  const format = useFormatter();
  const state = useRefusalAppeal(challengeId);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!challengeId || !state.ready) return null;

  if (state.appeal) {
    const status = (APPEAL_STATES as readonly string[]).includes(state.appeal.status)
      ? (state.appeal.status as (typeof APPEAL_STATES)[number])
      : "open";
    return (
      <p
        className={cn(
          "m-0 basis-full text-[13px] leading-normal",
          place === "window" && "mt-3",
          status === "overturned" ? "text-green" : "text-muted",
        )}
        role="status"
        data-testid="refusal-appeal-state"
      >
        <strong className="text-text">
          {t(`state.${status}`, {
            date: format.dateTime(new Date(state.appeal.created_at), {
              day: "numeric",
              month: "long",
            }),
          })}
        </strong>
        {state.appeal.decision_reason ? (
          <> {t("answer", { reason: state.appeal.decision_reason })}</>
        ) : null}
      </p>
    );
  }
  if (!state.appealable) return null;

  const n = text.trim().length;
  const ok = n >= APPEAL_MIN_CHARS;
  return (
    <>
      {open ? null : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={cn(
            styles.ghost,
            place === "hero"
              ? "h-12 rounded-[13px] px-4 text-[14px]"
              : "mt-3 h-10 rounded-[11px] px-4 text-[13.5px]",
          )}
          data-testid="refusal-appeal-open"
        >
          {t("go")}
        </button>
      )}
      {open ? (
        <form
          className={cn(
            "flex basis-full flex-col gap-2 rounded-strip border border-line-hi bg-input p-3",
            place === "window" && "mt-3",
          )}
          onSubmit={async (e) => {
            e.preventDefault();
            if (!ok || busy) return;
            setBusy(true);
            setError(null);
            try {
              await state.file(text.trim());
              setOpen(false);
            } catch (er) {
              setError(
                er instanceof ApiError && errors.has(er.code as never)
                  ? errors(er.code as never)
                  : t("failed"),
              );
            } finally {
              setBusy(false);
            }
          }}
          data-testid="refusal-appeal-form"
        >
          <label className="flex flex-col gap-1 text-[12.5px] font-bold">
            {t("label")}
            <textarea
              value={text}
              rows={3}
              maxLength={3000}
              onChange={(e) => setText(e.target.value)}
              placeholder={t("ph")}
              className="min-h-20 resize-y rounded-md border border-line bg-panel px-3 py-2 text-[13.5px] leading-normal font-normal text-text outline-none focus:border-line-hi"
            />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              aria-disabled={!ok || busy}
              className={cn(styles.go, "h-10 rounded-[11px] px-4 text-[13.5px]")}
            >
              {t("send")}
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className={cn(styles.ghost, "h-10 rounded-[11px] px-3 text-[13px]")}
            >
              {t("cancel")}
            </button>
            <span className={cn("font-mono text-[11px]", ok ? "text-green" : "text-muted")}>
              {ok ? t("enough") : t("count", { n, min: APPEAL_MIN_CHARS })}
            </span>
          </div>
          <p className="m-0 text-[11.5px] text-muted">{t("who")}</p>
          {error ? (
            <p role="alert" className="m-0 text-[12.5px] text-warn-text">
              {error}
            </p>
          ) : null}
        </form>
      ) : null}
    </>
  );
}
