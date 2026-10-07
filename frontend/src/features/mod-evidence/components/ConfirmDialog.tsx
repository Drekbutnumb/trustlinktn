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

/**
 * The window before a decision that cannot be taken back (publish, the reporter's zones,
 * processing again): what will change, then the decision. The window stays open while the API
 * answers and shows its refusal in its own words.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  text,
  confirm,
  onConfirm,
  errorText,
  children,
  testId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  text: string;
  confirm: string;
  /** Resolves when done (the window closes), throws to show the API's refusal. */
  onConfirm: () => Promise<void>;
  errorText: (e: unknown) => string;
  children?: React.ReactNode;
  testId?: string;
}) {
  const t = useTranslations("modEvidence.common");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = (next: boolean) => {
    if (busy) return;
    if (!next) setError(null);
    onOpenChange(next);
  };
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent size="sm" role="alertdialog" closeLabel={t("close")} data-testid={testId}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{text}</DialogDescription>
        </DialogHeader>
        {children || error ? (
          <DialogBody className="flex flex-col gap-2">
            {children}
            {error ? (
              <p className="m-0 text-[13px] text-red-text" role="alert">
                {error}
              </p>
            ) : null}
          </DialogBody>
        ) : null}
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={() => close(false)}>
            {t("cancel")}
          </Button>
          <Button
            data-autofocus
            loading={busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                await onConfirm();
                setBusy(false);
                onOpenChange(false);
              } catch (e) {
                setBusy(false);
                setError(errorText(e));
              }
            }}
            data-testid={testId ? `${testId}-confirm` : undefined}
          >
            {confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
