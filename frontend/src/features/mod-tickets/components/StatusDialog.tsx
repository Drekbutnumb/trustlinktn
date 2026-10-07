"use client";

import { useLocale, useTranslations } from "next-intl";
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
} from "@/components/ui";
import { cn } from "@/lib/utils";

import type { StatusRef, Ticket } from "../api";
import { nameIn, NOTE, STATUS_NOTES } from "../data";
import { LABEL, useErrorText } from "./parts";
import { ReasonField } from "./ReasonField";

/**
 * Change the status, with a written note (kept in the staff history; the author is told the new
 * status, never the note). With `answer`, the answer is sent first ("Envoyer et marquer traité").
 * The dialog is the confirmation: it says what changes and who is told.
 */
export function StatusDialog({
  ticket,
  statuses,
  initial,
  answer,
  onOpenChange,
  onConfirm,
}: {
  ticket: Ticket;
  statuses: readonly StatusRef[];
  initial: string | null;
  answer?: string | null;
  onOpenChange: (open: boolean) => void;
  onConfirm: (status: string, note: string) => Promise<void>;
}) {
  const t = useTranslations("modTickets.statusDialog");
  const tn = useTranslations("modTickets.statusNotes");
  const locale = useLocale();
  const errorText = useErrorText();
  const [picked, setPicked] = useState<string>(
    () => initial ?? statuses.find((s) => s.code !== ticket.status)?.code ?? ticket.status,
  );
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const from = statuses.find((s) => s.code === ticket.status);
  const to = statuses.find((s) => s.code === picked);
  const same = picked === ticket.status;
  const ok = !same && note.trim().length >= NOTE.min;
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent size="md" closeLabel={t("cancel")} role="alertdialog">
        <DialogHeader>
          <DialogTitle>{t("title", { number: ticket.number })}</DialogTitle>
          <DialogDescription>{t("text")}</DialogDescription>
        </DialogHeader>
        <DialogBody className="flex flex-col gap-4">
          {answer ? (
            <div className="flex flex-col gap-1.5">
              <p className={LABEL}>{t("withAnswer")}</p>
              <blockquote
                dir="auto"
                className="m-0 max-h-[120px] overflow-y-auto rounded-md border border-line bg-input px-3 py-2 text-[13px] leading-normal [overflow-wrap:anywhere] whitespace-pre-wrap text-text"
              >
                {answer}
              </blockquote>
            </div>
          ) : null}
          <div className="flex flex-col gap-1.5" role="radiogroup" aria-label={t("to")}>
            <p className={LABEL}>{t("to")}</p>
            {statuses.map((s) => (
              <label
                key={s.code}
                className={cn(
                  "flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2.5",
                  picked === s.code ? "border-text bg-panel2" : "border-line hover:border-line-hi",
                )}
                data-testid={`status-option-${s.code}`}
              >
                <input
                  type="radio"
                  name="ticket-status"
                  value={s.code}
                  checked={picked === s.code}
                  onChange={() => setPicked(s.code)}
                  className="accent-red"
                />
                <span className="flex-1 text-[13.5px] font-bold">{nameIn(s.name, locale)}</span>
                <span className="text-[11.5px] text-muted">
                  {s.code === ticket.status ? t("current") : s.open ? t("stays") : t("closes")}
                </span>
              </label>
            ))}
          </div>
          <ReasonField
            label={t("note")}
            readyLabel={t("notes")}
            ready={STATUS_NOTES.map((id) => ({ id, text: tn(id) }))}
            value={note}
            onChange={setNote}
            placeholder={t("notePh")}
            min={NOTE.min}
            max={NOTE.max}
            minNote={t("noteMin", { n: NOTE.min })}
            testId="status-note"
          />
          <p className="m-0 rounded-md border border-line2 bg-input px-3 py-2 text-[13px]">
            {same ? (
              <span className="text-muted">{t("same")}</span>
            ) : (
              <>
                <strong>
                  {t("summary", {
                    from: from ? nameIn(from.name, locale) : ticket.status,
                    to: to ? nameIn(to.name, locale) : picked,
                  })}
                </strong>{" "}
                <span className="text-muted">
                  {t("told", { nickname: ticket.author.nickname })}
                </span>
              </>
            )}
          </p>
          {error ? (
            <p className="m-0 text-[13px] text-red-text" role="alert">
              {error}
            </p>
          ) : null}
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} data-testid="status-cancel">
            {t("cancel")}
          </Button>
          <Button
            disabled={!ok}
            loading={busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                await onConfirm(picked, note.trim());
              } catch (e) {
                setError(errorText(e));
              } finally {
                setBusy(false);
              }
            }}
            data-testid="status-confirm"
          >
            {answer ? t("confirmWithAnswer") : t("confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
