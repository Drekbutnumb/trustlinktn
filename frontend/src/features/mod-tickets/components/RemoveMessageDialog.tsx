"use client";

import { useTranslations } from "next-intl";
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

import type { ConversationMessage } from "../api";
import { NOTE, REMOVE_REASONS } from "../data";
import { useErrorText } from "./parts";
import { ReasonField } from "./ReasonField";

/** Confirm the removal of a conversation message, with a written reason (it goes to the audit log). */
export function RemoveMessageDialog({
  message,
  onOpenChange,
  onConfirm,
}: {
  message: ConversationMessage;
  onOpenChange: (open: boolean) => void;
  onConfirm: (reason: string) => Promise<void>;
}) {
  const t = useTranslations("modTickets.removeDialog");
  const tr = useTranslations("modTickets.removeReasons");
  const errorText = useErrorText();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ok = reason.trim().length >= NOTE.min;
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent size="md" closeLabel={t("cancel")} role="alertdialog">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("text")}</DialogDescription>
        </DialogHeader>
        <DialogBody className="flex flex-col gap-3">
          {message.body ? (
            <blockquote
              dir="auto"
              className="m-0 rounded-md border border-line bg-input px-3 py-2 text-[13.5px] leading-normal [overflow-wrap:anywhere] whitespace-pre-wrap text-text"
            >
              {message.body}
            </blockquote>
          ) : null}
          <ReasonField
            label={t("reason")}
            readyLabel={t("reasons")}
            ready={REMOVE_REASONS.map((id) => ({ id, text: tr(id) }))}
            value={reason}
            onChange={setReason}
            placeholder={t("reasonPh")}
            min={NOTE.min}
            max={NOTE.max}
            minNote={t("min", { n: NOTE.min })}
            testId="remove-reason"
          />
          {error ? (
            <p className="m-0 text-[13px] text-red-text" role="alert">
              {error}
            </p>
          ) : null}
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} data-testid="remove-cancel">
            {t("cancel")}
          </Button>
          <Button
            disabled={!ok}
            loading={busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                await onConfirm(reason.trim());
              } catch (e) {
                setError(errorText(e));
              } finally {
                setBusy(false);
              }
            }}
            data-testid="remove-confirm"
          >
            {t("confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
