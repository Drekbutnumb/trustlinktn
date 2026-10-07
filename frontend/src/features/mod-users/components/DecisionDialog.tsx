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
  Icon,
  Kbd,
  type IconName,
} from "@/components/ui";
import { cn } from "@/lib/utils";

import { useErrorText } from "../hooks";

/**
 * The frame of every decision on an account: a title, the facts of what will change, the form,
 * Cancel / Confirm (Ctrl + Entrée confirms). The API's refusal shows inside, in its own words; the
 * dialog closes only once the API said yes.
 */
export function DecisionDialog({
  title,
  description,
  children,
  confirmLabel,
  canConfirm,
  onConfirm,
  onClose,
  irreversible = false,
  testId,
}: {
  title: string;
  description?: React.ReactNode;
  children?: React.ReactNode;
  confirmLabel: string;
  canConfirm: boolean;
  onConfirm: () => Promise<void>;
  onClose: () => void;
  irreversible?: boolean;
  testId: string;
}) {
  const t = useTranslations("modUsers.dialog");
  const close = useTranslations("common.actions");
  const errorText = useErrorText();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async () => {
    if (!canConfirm || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
      onClose();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => (!o && !busy ? onClose() : undefined)}>
      <DialogContent
        closeLabel={close("close")}
        size="md"
        role={irreversible ? "alertdialog" : "dialog"}
        data-testid={testId}
        onKeyDown={(e: React.KeyboardEvent) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            void run();
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
          {irreversible ? (
            <p className="m-0 mt-1 inline-flex items-center gap-1.5 text-[12.5px] font-bold text-warn-text">
              <Icon name="alert" size={14} />
              {t("irreversible")}
            </p>
          ) : null}
        </DialogHeader>
        <DialogBody className="flex flex-col gap-4">
          {children}
          {error ? (
            <p
              role="alert"
              className="m-0 rounded-md border border-red-line bg-red-bg px-3 py-2 text-[13px] text-red-text"
              data-testid="decision-error"
            >
              {error}
            </p>
          ) : null}
        </DialogBody>
        <DialogFooter className="items-center">
          <span className="me-auto hidden items-center gap-1 text-[11.5px] text-muted sm:inline-flex">
            <Kbd>Ctrl</Kbd>+<Kbd>↵</Kbd>
          </span>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            {t("cancel")}
          </Button>
          <Button
            onClick={() => void run()}
            disabled={!canConfirm}
            loading={busy}
            data-testid={`${testId}-confirm`}
          >
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** One choice of a list of choices (a kind of sanction, a role), as a radio card. */
export function Choice({
  name,
  checked,
  onChange,
  icon,
  title,
  text,
  disabled,
  badge,
  testId,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  icon?: IconName;
  title: string;
  text?: string;
  disabled?: boolean;
  badge?: React.ReactNode;
  testId?: string;
}) {
  return (
    <label
      className={cn(
        "flex cursor-pointer items-start gap-3 rounded-tile border px-3 py-2.5",
        checked ? "border-text bg-panel2" : "border-line hover:border-line-hi",
        disabled && "cursor-not-allowed opacity-50",
      )}
      data-testid={testId}
    >
      <input
        type="radio"
        name={name}
        checked={checked}
        onChange={onChange}
        disabled={disabled}
        className="mt-1 accent-(--red)"
      />
      {icon ? <Icon name={icon} size={16} className="mt-0.5 shrink-0 text-muted" /> : null}
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2 text-[13.5px] font-bold text-text">
          {title}
          {badge}
        </span>
        {text ? <span className="block text-[12.5px] text-muted">{text}</span> : null}
      </span>
    </label>
  );
}
