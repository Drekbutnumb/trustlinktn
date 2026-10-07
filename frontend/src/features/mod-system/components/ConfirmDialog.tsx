"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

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

import { ErrorLine } from "./common";

/**
 * Before anything that changes the platform at once and cannot be taken back by a click (back to
 * default, a representative removed, every score recomputed): what will change, then the button.
 * It stays open while the call runs and shows the API's error in place.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  text,
  confirmLabel,
  onConfirm,
  busy,
  error,
  children,
  testId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  text?: ReactNode;
  confirmLabel: ReactNode;
  onConfirm: () => void;
  busy?: boolean;
  error?: unknown;
  children?: ReactNode;
  testId?: string;
}) {
  const t = useTranslations("modSystem.common");
  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent
        role="alertdialog"
        size="md"
        closeLabel={t("close")}
        dismissible={!busy}
        data-testid={testId}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {text ? <DialogDescription>{text}</DialogDescription> : null}
        </DialogHeader>
        {children || error ? (
          <DialogBody className="flex flex-col gap-3">
            {children}
            {error ? <ErrorLine error={error} /> : null}
          </DialogBody>
        ) : null}
        <DialogFooter>
          <Button variant="outline" size="sm" disabled={busy} onClick={() => onOpenChange(false)}>
            {t("cancel")}
          </Button>
          <Button
            size="sm"
            loading={busy}
            disabled={busy}
            onClick={onConfirm}
            data-autofocus
            data-testid={testId ? `${testId}-confirm` : undefined}
          >
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
