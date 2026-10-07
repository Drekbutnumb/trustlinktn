"use client";

import { useState } from "react";

import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Kbd,
} from "@/components/ui";
import { cn } from "@/lib/utils";

import { reasonValid } from "./logic";
import { ErrorLine } from "./parts";

export interface ReasonSpec {
  /** Ready reasons: one click fills the text, which stays editable. */
  ready: readonly { id: string; text: string }[];
  limits: { min: number; max: number };
  labels: {
    ready: string;
    field: string;
    placeholder: string;
    /** "12 / 1000" style counter. */
    count: (n: number, max: number) => string;
    tooShort: (min: number) => string;
    /** Who reads the reason ("shown to the requester"). */
    shownTo?: string;
  };
}

export interface DecisionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: React.ReactNode;
  /** What changes once confirmed, said as a fact. */
  effect?: React.ReactNode;
  tone?: "primary" | "neutral";
  reason?: ReasonSpec;
  /** A box the moderator must tick first (e.g. "the code is on the page"). */
  check?: string;
  confirmLabel: string;
  cancelLabel: string;
  closeLabel: string;
  /** Runs the decision; a thrown error is shown in the dialog. */
  onConfirm: (reason: string) => Promise<void>;
  errorText: (e: unknown) => string;
  /** "Ctrl + Enter" hint words. */
  sendHint?: string;
  testId?: string;
}

/**
 * The confirmation before anything that cannot be undone from here: what will change, the written
 * reason (ready reasons, then edited), an optional box to tick, the API's refusal in words.
 * Give it a new `key` each time it opens, so the text starts empty.
 */
export function DecisionDialog(props: DecisionDialogProps) {
  const { open, onOpenChange, title, closeLabel, testId } = props;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md" closeLabel={closeLabel} data-testid={testId}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {props.description ? <DialogDescription>{props.description}</DialogDescription> : null}
        </DialogHeader>
        <Inside {...props} />
      </DialogContent>
    </Dialog>
  );
}

function Inside({
  onOpenChange,
  effect,
  tone = "primary",
  reason,
  check,
  confirmLabel,
  cancelLabel,
  onConfirm,
  errorText,
  sendHint,
}: DecisionDialogProps) {
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [ticked, setTicked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const textOk = !reason || reasonValid(text, reason.limits);
  const ready = textOk && (!check || ticked) && !busy;
  const n = text.trim().length;

  const submit = async () => {
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      await onConfirm(text.trim());
      onOpenChange(false);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };

  return (
    <>
      <DialogBody className="flex flex-col gap-4">
        {effect ? (
          <div
            className="rounded-tile border border-line bg-panel2 px-3.5 py-2.5 text-[13.5px] leading-snug text-text-soft"
            data-testid="decision-effect"
          >
            {effect}
          </div>
        ) : null}
        {reason ? (
          <div className="flex flex-col gap-2">
            {reason.ready.length ? (
              <>
                <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
                  {reason.labels.ready}
                </p>
                <div className="flex flex-col gap-1.5" data-testid="ready-reasons">
                  {reason.ready.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      aria-pressed={picked === r.id}
                      onClick={() => {
                        setPicked(r.id);
                        setText(r.text);
                      }}
                      className={cn(
                        "rounded-md border px-3 py-2 text-start text-[13px] leading-snug",
                        picked === r.id
                          ? "border-text bg-panel2 text-text"
                          : "border-line bg-transparent text-text-soft hover:border-line-hi hover:text-text",
                      )}
                      data-testid={`ready-reason-${r.id}`}
                    >
                      {r.text}
                    </button>
                  ))}
                </div>
              </>
            ) : null}
            <label className="mt-1 flex flex-col gap-1.5">
              <span className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
                {reason.labels.field}
              </span>
              <textarea
                rows={4}
                value={text}
                maxLength={reason.limits.max}
                onChange={(e) => {
                  setText(e.target.value);
                  setError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                    e.preventDefault();
                    void submit();
                  }
                }}
                placeholder={reason.labels.placeholder}
                data-autofocus
                className="w-full resize-y rounded-md border border-line bg-input px-3 py-2 text-[13.5px] leading-normal text-text outline-none placeholder:text-muted focus:border-text"
                data-testid="decision-reason"
              />
            </label>
            <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-faint">
              {reason.labels.shownTo ? <span>{reason.labels.shownTo}</span> : null}
              <span className="flex-1" />
              {n > 0 && n < reason.limits.min ? (
                <span className="text-warn-text">{reason.labels.tooShort(reason.limits.min)}</span>
              ) : null}
              <span className="font-mono">{reason.labels.count(n, reason.limits.max)}</span>
            </div>
          </div>
        ) : null}
        {check ? (
          <label className="flex items-start gap-2.5 text-[13.5px] leading-snug text-text">
            <input
              type="checkbox"
              checked={ticked}
              onChange={(e) => setTicked(e.target.checked)}
              className="mt-0.5 size-4 shrink-0 accent-(--red)"
              data-testid="decision-check"
            />
            <span>{check}</span>
          </label>
        ) : null}
        <ErrorLine>{error}</ErrorLine>
      </DialogBody>
      <DialogFooter className="items-center">
        {sendHint && reason ? (
          <span className="me-auto hidden items-center gap-1 text-[11.5px] text-faint sm:inline-flex">
            <Kbd>Ctrl</Kbd>
            <Kbd>↵</Kbd>
            {sendHint}
          </span>
        ) : null}
        <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
          {cancelLabel}
        </Button>
        <Button
          variant={tone === "primary" ? "primary" : "secondary"}
          disabled={!ready}
          loading={busy}
          onClick={() => void submit()}
          data-testid="decision-confirm"
        >
          {confirmLabel}
        </Button>
      </DialogFooter>
    </>
  );
}
