"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/ui";
import { cn } from "@/lib/utils";

import { fileAppeal } from "../api";
import { APPEAL_MAX_CHARS, APPEAL_MIN_CHARS } from "../data";
import { useErrorText } from "./parts";

/**
 * "Faire appel" (POST /appeals): why the decision is wrong, in her words (20 characters at least).
 * Once per decision; another moderator than the one who decided reads it.
 */
export function AppealForm({
  target,
  id,
  onDone,
  onCancel,
}: {
  target: "sanction" | "ownership_rejection";
  id: string;
  onDone: () => void;
  onCancel: () => void;
}) {
  const t = useTranslations("settings.appeal");
  const errorText = useErrorText(t("failed"));
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const n = text.trim().length;
  const ok = n >= APPEAL_MIN_CHARS;
  return (
    <form
      className="mt-2.5 flex flex-col gap-2 rounded-md border border-line-hi bg-input p-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!ok || busy) return;
        setBusy(true);
        setError(null);
        try {
          await fileAppeal(target, id, text.trim());
          onDone();
        } catch (er) {
          setError(errorText(er));
        } finally {
          setBusy(false);
        }
      }}
      data-testid="appeal-form"
    >
      <label className="flex flex-col gap-1 text-[12.5px] font-bold">
        {t("label")}
        <textarea
          value={text}
          maxLength={APPEAL_MAX_CHARS}
          rows={4}
          onChange={(e) => setText(e.target.value)}
          placeholder={t("ph")}
          className="min-h-24 resize-y rounded-md border border-line bg-panel px-3 py-2 text-[13.5px] leading-normal font-normal text-text outline-none focus:border-line-hi"
          data-testid="appeal-text"
        />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={!ok || busy} data-testid="appeal-send">
          {t("send")}
        </Button>
        <Button type="button" size="sm" variant="secondary" onClick={onCancel}>
          {t("cancel")}
        </Button>
        <span
          className={cn("font-mono text-[11px]", ok ? "text-green" : "text-muted")}
          aria-live="polite"
        >
          {ok ? t("enough") : t("count", { n, min: APPEAL_MIN_CHARS })}
        </span>
      </div>
      <p className="m-0 text-[11.5px] leading-normal text-muted">{t("who")}</p>
      {error ? (
        <p role="alert" className="m-0 text-[12.5px] text-warn-text">
          {error}
        </p>
      ) : null}
    </form>
  );
}
