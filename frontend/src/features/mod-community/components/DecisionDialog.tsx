"use client";

import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";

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
} from "@/components/ui";
import { cn } from "@/lib/utils";

import { REASON_MAX, REASON_MIN } from "../data";

export interface ReadyReason {
  code: string;
  text: string;
}

/**
 * The confirmation before a decision: what will happen (facts), the ready reasons (a click fills
 * the text, which stays editable), the written reason (required when the API asks for one), any
 * extra field of the decision, and the confirm button. Nothing is sent before "Confirmer".
 */
export function DecisionDialog({
  open,
  onOpenChange,
  title,
  effect,
  ready,
  needsReason,
  optionalReason = true,
  heavy,
  confirmLabel,
  extra,
  busy,
  error,
  onConfirm,
  testId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** What changes, said as facts (who is told, what is closed). */
  effect: ReactNode;
  ready: readonly ReadyReason[];
  needsReason: boolean;
  /** Show the reason box even when it is not required (it is kept with the decision). */
  optionalReason?: boolean;
  heavy: boolean;
  confirmLabel: string;
  extra?: ReactNode;
  busy: boolean;
  error: string | null;
  onConfirm: (reason: string) => void;
  testId: string;
}) {
  const t = useTranslations("modCommunity.dialog");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        size="md"
        closeLabel={t("close")}
        role={heavy ? "alertdialog" : "dialog"}
        dismissible={!busy}
        data-testid={testId}
      >
        {open ? (
          <Form
            title={title}
            effect={effect}
            ready={ready}
            needsReason={needsReason}
            showReason={needsReason || optionalReason}
            heavy={heavy}
            confirmLabel={confirmLabel}
            extra={extra}
            busy={busy}
            error={error}
            onConfirm={onConfirm}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function Form({
  title,
  effect,
  ready,
  needsReason,
  showReason,
  heavy,
  confirmLabel,
  extra,
  busy,
  error,
  onConfirm,
}: {
  title: string;
  effect: ReactNode;
  ready: readonly ReadyReason[];
  needsReason: boolean;
  showReason: boolean;
  heavy: boolean;
  confirmLabel: string;
  extra?: ReactNode;
  busy: boolean;
  error: string | null;
  onConfirm: (reason: string) => void;
}) {
  const t = useTranslations("modCommunity.dialog");
  const [reason, setReason] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const short = needsReason && reason.trim().length < REASON_MIN;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!short && !busy) onConfirm(reason.trim());
      }}
      className="contents"
    >
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{effect}</DialogDescription>
      </DialogHeader>
      <DialogBody className="flex flex-col gap-4">
        {extra}
        {showReason ? (
          <div className="flex flex-col gap-2">
            {ready.length ? (
              <div className="flex flex-col gap-1.5">
                <span className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
                  {t("ready")}
                </span>
                <div className="flex flex-wrap gap-1.5" data-testid="modc-ready">
                  {ready.map((r) => (
                    <button
                      key={r.code}
                      type="button"
                      aria-pressed={picked === r.code}
                      onClick={() => {
                        setPicked(r.code);
                        setReason(r.text);
                      }}
                      className={cn(
                        "max-w-full rounded-sm border px-2.5 py-1.5 text-start text-[12.5px] leading-snug",
                        picked === r.code
                          ? "border-text bg-panel2 text-text"
                          : "border-line bg-transparent text-muted hover:border-line-hi hover:text-text",
                      )}
                      data-testid={`modc-ready-${r.code}`}
                    >
                      {r.text}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            <label className="flex flex-col gap-1.5">
              <span className="flex items-baseline gap-2 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
                {needsReason ? t("reasonRequired") : t("reasonOptional")}
                <span className="flex-1" />
                <span className={cn("tracking-normal", short && reason ? "text-warn-text" : "")}>
                  {reason.trim().length}/{REASON_MAX}
                </span>
              </span>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value.slice(0, REASON_MAX))}
                rows={4}
                data-autofocus={needsReason ? true : undefined}
                placeholder={t("reasonPh")}
                className="w-full resize-y rounded-md border border-line bg-input px-3 py-2 text-[13.5px] leading-normal text-text outline-none focus:border-line-hi"
                data-testid="modc-reason"
              />
              <span className="text-[11.5px] text-faint">
                {needsReason ? t("toldMin", { n: REASON_MIN }) : t("kept")}
              </span>
            </label>
          </div>
        ) : null}
        {error ? (
          <p role="alert" className="m-0 text-[13px] text-red-text" data-testid="modc-dialog-error">
            {error}
          </p>
        ) : null}
      </DialogBody>
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="outline" disabled={busy}>
            {t("cancel")}
          </Button>
        </DialogClose>
        <Button
          type="submit"
          variant={heavy ? "primary" : "secondary"}
          loading={busy}
          disabled={short || busy}
          data-autofocus={needsReason ? undefined : true}
          data-testid="modc-confirm"
        >
          {confirmLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}
