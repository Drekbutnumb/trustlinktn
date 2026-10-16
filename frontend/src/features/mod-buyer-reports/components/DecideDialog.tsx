"use client";

import { useTranslations } from "next-intl";

import { DecisionDialog } from "@/features/mod-stores";

import { READY_REASONS, REASON_LIMITS, type Decision } from "../data";
import { useErrorText } from "./parts";

/** The words a decision's sentences need (the store, the numbers, the code). */
export type DecisionValues = { store: string; checks: number; orders: number; code: string };

/**
 * The written decision of this page: revoke an account's buyer reports (red: the main action),
 * clear a flag, give the reports back. Ready reasons fill the text, which stays editable; the
 * revocation's reason is shown to the store. Give it a new `key` each time it opens.
 */
export function DecideDialog({
  kind,
  open,
  onOpenChange,
  values,
  onConfirm,
}: {
  kind: Decision;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  values: DecisionValues;
  onConfirm: (reason: string) => Promise<void>;
}) {
  const t = useTranslations("modBuyerReports");
  const errorText = useErrorText();
  return (
    <DecisionDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t(`dialog.${kind}.title`, values)}
      effect={t(`dialog.${kind}.effect`, values)}
      confirmLabel={t(`decisions.${kind}`)}
      tone={kind === "revoke" ? "primary" : "neutral"}
      reason={{
        ready: READY_REASONS[kind].map((id) => ({
          id,
          text: t(`reasons.${kind}.${id}` as "reasons.revoke.leaked", values),
        })),
        limits: REASON_LIMITS,
        labels: {
          ready: t("reason.ready"),
          field: t("reason.field"),
          placeholder: t("reason.placeholder"),
          count: (n, max) => t("reason.count", { n, max }),
          tooShort: (min) => t("reason.tooShort", { min }),
          shownTo: t(`reason.shownTo.${kind}`),
        },
      }}
      cancelLabel={t("cancel")}
      closeLabel={t("close")}
      sendHint={t("reason.sendHint")}
      onConfirm={onConfirm}
      errorText={errorText}
      testId={`buyer-reports-${kind}-dialog`}
    />
  );
}
