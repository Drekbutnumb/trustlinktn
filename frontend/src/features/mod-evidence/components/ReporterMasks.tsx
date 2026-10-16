"use client";

import { useTranslations } from "next-intl";

import { Button } from "@/components/ui";

import type { MasksDecision, ReporterMask } from "../api";
import { REPORTER_COLOR } from "../data";
import { Eyebrow, KeyHint, StatusChip } from "./bits";
import { ConfirmDialog } from "./ConfirmDialog";

/**
 * The zones the reporter hid on their own screenshot before sending: a proposal only. Adopt them
 * (each becomes a confirmed zone of yours, still open to "left visible") or dismiss them; the file
 * is not published before one of the two.
 */
export function ReporterMasks({
  masks,
  ask,
  onAsk,
  onDecide,
  errorText,
}: {
  masks: ReporterMask[];
  ask: MasksDecision | null;
  onAsk: (d: MasksDecision | null) => void;
  onDecide: (d: MasksDecision) => Promise<void>;
  errorText: (e: unknown) => string;
}) {
  const t = useTranslations("modEvidence.masks");
  if (!masks.length) return null;
  const waiting = masks.filter((m) => m.decision === null).length;
  const adopted = masks.filter((m) => m.decision === "adopted").length;
  const dismissed = masks.filter((m) => m.decision === "dismissed").length;
  return (
    <section
      aria-labelledby="ev-masks"
      className="flex flex-col gap-2 rounded-lg border border-line px-3 py-2.5"
      data-testid="reporter-masks"
    >
      <Eyebrow id="ev-masks" dot={false}>
        <span
          aria-hidden
          className="me-1.5 inline-block h-2.5 w-3.5 rounded-bar border-2 border-dashed align-middle"
          style={{ borderColor: REPORTER_COLOR }}
        />
        {t("title", { n: masks.length })}
      </Eyebrow>
      <p className="m-0 text-[12.5px] leading-normal text-muted">{t("text")}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        {waiting ? <StatusChip tone="todo">{t("waiting", { n: waiting })}</StatusChip> : null}
        {adopted ? <StatusChip tone="done">{t("adopted", { n: adopted })}</StatusChip> : null}
        {dismissed ? <StatusChip>{t("dismissed", { n: dismissed })}</StatusChip> : null}
        <span className="flex-1" />
        {waiting ? (
          <div className="flex flex-wrap gap-1.5">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => onAsk("adopt")}
              data-testid="masks-adopt"
            >
              {t("adopt")} <KeyHint action="adopt" />
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => onAsk("dismiss")}
              data-testid="masks-dismiss"
            >
              {t("dismiss")} <KeyHint action="dismiss" />
            </Button>
          </div>
        ) : null}
      </div>
      <ConfirmDialog
        open={ask !== null}
        onOpenChange={(open) => (open ? undefined : onAsk(null))}
        title={ask === "dismiss" ? t("confirmDismiss.title") : t("confirmAdopt.title")}
        text={
          ask === "dismiss"
            ? t("confirmDismiss.text", { n: waiting })
            : t("confirmAdopt.text", { n: waiting })
        }
        confirm={ask === "dismiss" ? t("dismiss") : t("adopt")}
        onConfirm={() => onDecide(ask ?? "adopt")}
        errorText={errorText}
        testId="masks-dialog"
      />
    </section>
  );
}
