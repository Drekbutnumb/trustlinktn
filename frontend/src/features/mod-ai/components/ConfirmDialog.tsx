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

import { ErrorLine } from "./bits";

/**
 * Before anything that changes what the platform does (activate a version, retrain, close an
 * alert): what will change, in words, then the button. The dialog stays open while the call runs
 * and shows the API's error in place.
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
  disabled,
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
  disabled?: boolean;
  children?: ReactNode;
  testId?: string;
}) {
  const t = useTranslations("modAi.common");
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
            disabled={busy || disabled}
            onClick={onConfirm}
            data-testid={testId ? `${testId}-confirm` : undefined}
          >
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
