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
  Icon,
} from "@/components/ui";
import { cn } from "@/lib/utils";

import { READY_REASONS, REASON_MAX, reasonOk, type DecisionDef } from "../data";
import { useErrorWords } from "./bits";

/**
 * The confirmation before a final decision: what will change (facts), a ready reason to pick and
 * edit (required when the API requires one), an optional box to tick when the photo asks for a
 * careful look. The decision runs only on "Confirmer"; an API error stays in the dialog.
 */
export function DecisionDialog({
  def,
  onClose,
  onConfirm,
  facts,
  subject,
  careLabel,
}: {
  /** the decision asked; null = closed */
  def: DecisionDef | null;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void>;
  /** what changes once confirmed (one line each) */
  facts: string[];
  /** what is decided on (store, order) */
  subject?: ReactNode;
  /** a box the moderator must tick first (e.g. zones were found on the photo) */
  careLabel?: string | null;
}) {
  return (
    <Dialog open={def !== null} onOpenChange={(o) => (o ? undefined : onClose())}>
      {def ? (
        <Body
          key={def.id}
          def={def}
          onClose={onClose}
          onConfirm={onConfirm}
          facts={facts}
          subject={subject}
          careLabel={careLabel}
        />
      ) : null}
    </Dialog>
  );
}

function Body({
  def,
  onClose,
  onConfirm,
  facts,
  subject,
  careLabel,
}: {
  def: DecisionDef;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void>;
  facts: string[];
  subject?: ReactNode;
  careLabel?: string | null;
}) {
  const t = useTranslations("modReviews");
  const words = useErrorWords();
  const [reason, setReason] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [care, setCare] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = READY_REASONS[def.id];
  const ok = reasonOk(reason, def.reasonRequired) && (!careLabel || care);

  const submit = async () => {
    if (!ok || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onConfirm(reason.trim());
      onClose();
    } catch (e) {
      setError(words(e));
      setBusy(false);
    }
  };

  return (
    <DialogContent
      closeLabel={t("close")}
      size="md"
      role="alertdialog"
      data-testid="decision-dialog"
      data-decision={def.id}
    >
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Icon name={def.icon} size={18} className="text-(--tint)" />
          {t(`decide.${def.id}.title` as "decide.show.title")}
        </DialogTitle>
        <DialogDescription>{t(`decide.${def.id}.lead` as "decide.show.lead")}</DialogDescription>
      </DialogHeader>
      <DialogBody className="flex flex-col gap-4">
        {subject ? (
          <div className="rounded-tile border border-line bg-panel2 px-3.5 py-2.5 text-[13px]">
            {subject}
          </div>
        ) : null}
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0" data-testid="decision-facts">
          {facts.map((f) => (
            <li key={f} className="flex items-start gap-2 text-[13px] leading-snug">
              <Icon
                name="arrowRight"
                size={13}
                className="mt-[3px] shrink-0 text-muted rtl:-scale-x-100"
              />
              <span>{f}</span>
            </li>
          ))}
        </ul>
        <div className="flex flex-col gap-2">
          <p className="m-0 font-mono text-[10.5px] font-semibold tracking-[0.12em] text-faint uppercase">
            {def.reasonRequired ? t("reason.required") : t("reason.optional")}
          </p>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("reason.readyAria")}>
            {ready.map((id) => {
              const text = t(`reasons.${def.id}.${id}` as "reasons.hide.phone");
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={picked === id}
                  onClick={() => {
                    setPicked(id);
                    setReason(text);
                    setError(null);
                  }}
                  className={cn(
                    "inline-flex min-h-[30px] items-center rounded-full border px-3 py-1 text-start text-[12.5px] font-semibold",
                    picked === id
                      ? "border-text bg-text text-bg"
                      : "border-line bg-transparent text-text hover:border-line-hi",
                  )}
                  data-testid="ready-reason"
                >
                  {text}
                </button>
              );
            })}
          </div>
          <textarea
            data-autofocus
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setPicked(null);
              setError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                void submit();
              }
            }}
            maxLength={REASON_MAX}
            rows={3}
            aria-label={t("reason.label")}
            placeholder={t("reason.placeholder")}
            className="w-full resize-y rounded-md border border-line bg-input px-3 py-2.5 text-[13.5px] leading-normal text-text outline-none placeholder:text-muted focus:border-line-hi"
            data-testid="decision-reason"
          />
          <p className="m-0 flex items-center gap-2 text-[11.5px] text-muted">
            <span className="flex-1">{t("reason.hint")}</span>
            <span className="font-mono">
              {reason.trim().length}/{REASON_MAX}
            </span>
          </p>
        </div>
        {careLabel ? (
          <label className="flex items-start gap-2.5 rounded-tile border border-warn-text/40 bg-warn-bg px-3.5 py-2.5 text-[13px] text-text">
            <input
              type="checkbox"
              checked={care}
              onChange={(e) => setCare(e.target.checked)}
              className="mt-0.5 size-4 accent-(--red)"
              data-testid="decision-care"
            />
            <span>{careLabel}</span>
          </label>
        ) : null}
        {error ? (
          <p
            role="alert"
            className="m-0 rounded-md bg-red-bg px-3 py-2 text-[13px] text-red-text"
            data-testid="decision-error"
          >
            {error}
          </p>
        ) : null}
      </DialogBody>
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="outline" disabled={busy}>
            {t("cancel")}
          </Button>
        </DialogClose>
        <Button
          variant="primary"
          onClick={submit}
          disabled={!ok}
          loading={busy}
          data-testid="decision-confirm"
        >
          {t(`decide.${def.id}.confirm` as "decide.show.confirm")}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
