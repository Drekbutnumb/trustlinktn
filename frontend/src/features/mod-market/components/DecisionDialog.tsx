"use client";

import { useTranslations } from "next-intl";
import { useId, useRef, useState, type KeyboardEvent } from "react";

import {
  Button,
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Icon,
  Kbd,
} from "@/components/ui";
import { cn } from "@/lib/utils";

import { DIALOG_KEYS, READY_REASONS, reasonProblem, type DecisionDef } from "../data";

/**
 * The decision window: what the decision does, the ready reasons (pick one with a click or its
 * number, then edit the words), the written reason (required when the author or the store reads
 * it), a confirmation for what cannot be undone. Ctrl+Enter sends. `onSubmit` throws an error the
 * window shows (the API's words).
 */
export function DecisionDialog({
  def,
  subject,
  onClose,
  onSubmit,
  errorText,
}: {
  def: DecisionDef | null;
  subject: string;
  onClose: () => void;
  onSubmit: (def: DecisionDef, reason: string) => Promise<void>;
  errorText: (e: unknown) => string;
}) {
  return (
    <Dialog open={def !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      {def ? (
        <Inner key={def.id} def={def} subject={subject} onSubmit={onSubmit} errorText={errorText} />
      ) : null}
    </Dialog>
  );
}

function Inner({
  def,
  subject,
  onSubmit,
  errorText,
}: {
  def: DecisionDef;
  subject: string;
  onSubmit: (def: DecisionDef, reason: string) => Promise<void>;
  errorText: (e: unknown) => string;
}) {
  const t = useTranslations("modMarket");
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const fieldId = useId();
  const ready = READY_REASONS[def.id];
  const problem = reasonProblem(def, text);
  const readyText = (code: string) =>
    t(`ready.${def.id}.${code}` as "ready.dismiss.no_rule_broken");

  const pick = (code: string) => {
    setPicked(code);
    setText(readyText(code));
    setError(null);
    window.requestAnimationFrame(() => {
      const el = area.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    });
  };

  const send = async () => {
    if (busy || problem) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit(def, text.trim());
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      void send();
      return;
    }
    const inText = (e.target as HTMLElement).tagName === "TEXTAREA";
    const n = Number(e.key);
    if (!inText && !e.ctrlKey && !e.metaKey && !e.altKey && n >= 1 && n <= ready.length) {
      e.preventDefault();
      pick(ready[n - 1]!);
    }
  };

  return (
    <DialogContent
      size="md"
      closeLabel={t("close")}
      role={def.irreversible ? "alertdialog" : "dialog"}
      onKeyDown={onKeyDown}
      data-testid="decision-dialog"
    >
      <DialogHeader>
        <DialogTitle>{t(`decisions.${def.id}.title`)}</DialogTitle>
        <DialogDescription>
          <span className="block font-bold text-text">{subject}</span>
          {t(`decisions.${def.id}.text`)}
        </DialogDescription>
      </DialogHeader>
      <DialogBody className="flex flex-col gap-3.5">
        {def.irreversible ? (
          <p className="m-0 flex items-start gap-2 rounded-md border border-acc-line bg-acc-bg px-3 py-2 text-[13px] text-red-text">
            <Icon name="alert" size={14} className="mt-0.5 shrink-0" />
            {t("dialog.irreversible")}
          </p>
        ) : null}
        <div>
          <p className="m-0 mb-1.5 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
            {t("dialog.ready")}
          </p>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0" data-testid="ready-reasons">
            {ready.map((code, i) => (
              <li key={code}>
                <button
                  type="button"
                  onClick={() => pick(code)}
                  aria-pressed={picked === code}
                  data-autofocus={i === 0 ? true : undefined}
                  className={cn(
                    "flex w-full items-start gap-2.5 rounded-md border px-3 py-2 text-start text-[13px] leading-snug",
                    picked === code
                      ? "border-text bg-panel2 text-text"
                      : "border-line bg-transparent text-text-soft hover:border-line-hi hover:text-text",
                  )}
                  data-testid="ready-reason"
                >
                  <Kbd className="mt-px shrink-0 px-1 py-0 text-[10px]">{i + 1}</Kbd>
                  <span>{readyText(code)}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="m-0 mt-2 hidden flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-muted sm:flex">
            {DIALOG_KEYS.map((k) => (
              <span key={k.id} className="inline-flex items-center gap-1 whitespace-nowrap">
                {k.labels.map((l) => (
                  <Kbd key={l} className="px-1 py-0 text-[10px]">
                    {l}
                  </Kbd>
                ))}
                {t(`dialog.keys.${k.id}`)}
              </span>
            ))}
          </p>
        </div>
        <div>
          <label
            htmlFor={fieldId}
            className="mb-1.5 flex items-baseline justify-between gap-2 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase"
          >
            <span>
              {def.reason === "required" ? t("dialog.reasonRequired") : t("dialog.reasonOptional")}
            </span>
            <span className={cn("normal-case", problem === "long" && "text-red-text")}>
              {text.trim().length} / {def.maxReason}
            </span>
          </label>
          <textarea
            id={fieldId}
            ref={area}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setError(null);
            }}
            rows={4}
            maxLength={def.maxReason + 200}
            aria-invalid={problem === "long" || undefined}
            className="w-full resize-y rounded-md border border-line-hi bg-input px-3 py-2 text-[14px] leading-relaxed text-text outline-none placeholder:text-muted focus:border-text"
            placeholder={t(`decisions.${def.id}.placeholder`)}
            data-testid="decision-reason"
          />
          <p className="m-0 mt-1 text-[12px] text-muted">
            {problem === "short"
              ? t("dialog.short", { n: def.minReason })
              : def.reason === "required"
                ? t("dialog.whoReads")
                : t("dialog.optionalNote")}
          </p>
        </div>
        {error ? (
          <p
            role="alert"
            className="m-0 rounded-md border border-acc-line bg-acc-bg px-3 py-2 text-[13px] text-red-text"
            data-testid="decision-error"
          >
            {error}
          </p>
        ) : null}
      </DialogBody>
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="outline" size="sm">
            {t("cancel")}
          </Button>
        </DialogClose>
        <Button
          variant={def.irreversible || def.variant === "primary" ? "primary" : "secondary"}
          size="sm"
          onClick={() => void send()}
          disabled={!!problem}
          loading={busy}
          data-testid="decision-confirm"
        >
          {t(`decisions.${def.id}.confirm`)}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
