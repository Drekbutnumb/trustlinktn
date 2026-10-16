"use client";

import { useTranslations } from "next-intl";
import { useId, useState } from "react";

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
} from "@/components/ui";

import {
  approveClaim,
  classifyClaim,
  confirmTopTier,
  finalReview,
  hideEntry,
  publishClaimEvidence,
  recordOutcome,
  requestEvidence,
  type CaseEntry,
  type ClaimCase,
  type PublishResult,
  type TargetScore,
} from "../api";
import {
  moderatorOutcomes,
  outcomeAllowed,
  scoreSide,
  textValid,
  typesFor,
  type DecisionId,
  type TextKind,
} from "../data";
import { useErrorText } from "../hooks";
import { ErrorLine, useLabels } from "./bits";
import {
  ApproveFields,
  ClassifyFields,
  ConfirmTierFields,
  HideFields,
  OutcomeFields,
  PublishResultView,
} from "./DialogFields";
import { ReasonField } from "./ReasonField";

/** Every window of a decision (the bar's, plus hiding an entry and confirming a top tier). */
export type DialogKind = Exclude<DecisionId, "note" | "ai_checks"> | "hide" | "confirm_tier";

export interface DialogRequest {
  kind: DialogKind;
  entry?: CaseEntry;
  presetType?: string;
  score?: TargetScore;
}

/** The written text of each window (null = none): its limits are the API's. */
const TEXT_OF: Record<DialogKind, TextKind | null> = {
  approve: "approve",
  final_confirm: "final_confirm",
  pull_back: "pull_back",
  request_evidence: "request_evidence",
  outcome: "outcome",
  hide: "hide",
  classify: null,
  publish: null,
  confirm_tier: null,
};

/** These cannot be undone from this page (a change goes through an appeal): the window says so. */
const FINAL = new Set<DialogKind>([
  "approve",
  "final_confirm",
  "pull_back",
  "outcome",
  "hide",
  "confirm_tier",
]);

/** They take the claim out of the queue it was in: the next case opens after them. */
const LEAVES = new Set<DialogKind>([
  "approve",
  "final_confirm",
  "pull_back",
  "request_evidence",
  "outcome",
]);

/**
 * The window of one decision: what changes and who sees it, the fields the API needs (a written
 * reason picked from ready ones then edited, the outcome, the type, the target confirmation),
 * then one confirm button. Errors come from the API's envelope. The target confirmation is the
 * case's own (the decision bar's box): unticking it here unticks it there.
 */
export function DecisionDialog({
  dialog,
  c,
  targetOk,
  onTargetOk,
  onClose,
  onDone,
}: {
  dialog: DialogRequest;
  c: ClaimCase;
  /** The moderator confirms the reported number / store appears in the evidence. */
  targetOk: boolean;
  onTargetOk: (ok: boolean) => void;
  onClose: () => void;
  onDone: (
    fact: string,
    description: string | undefined,
    leftQueue: boolean,
    kind: DialogKind,
  ) => void;
}) {
  const t = useTranslations("modClaims");
  const labels = useLabels();
  const codes = useTranslations("modClaims.codes");
  const errorText = useErrorText();
  const formId = useId();
  const { kind } = dialog;
  const k = c.claim;
  const [text, setText] = useState("");
  const [type, setType] = useState(dialog.presetType ?? k.type ?? "");
  const [outcome, setOutcome] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [published, setPublished] = useState<PublishResult | null>(null);

  const types = typesFor(labels.ref, k.direction);
  const outcomes = moderatorOutcomes(labels.ref, k.direction);
  const chosen = outcomes.find((o) => o.code === outcome) ?? null;
  const textKind = TEXT_OF[kind];
  const valid =
    (!textKind || textValid(textKind, text)) &&
    (kind !== "approve" || targetOk) &&
    (kind !== "classify" || (!!type && type !== k.type)) &&
    (kind !== "outcome" || (!!chosen && outcomeAllowed(chosen, k))) &&
    (kind !== "hide" || !!dialog.entry) &&
    (kind !== "confirm_tier" || (!!dialog.score && !!scoreSide(dialog.score.side)));

  const fact = (key: DialogKind, values?: Record<string, string | number>) =>
    t(`facts.${key}` as "facts.approve", values);

  const submit = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    const why = text.trim();
    try {
      switch (kind) {
        case "approve": {
          const out = await approveClaim(k.id, {
            target_confirmed: targetOk,
            type: type && type !== k.type ? type : null,
            note: why || null,
          });
          onDone(fact(kind), statusLine(out.status), true, kind);
          break;
        }
        case "final_confirm":
          await finalReview(k.id, "confirm", why || null);
          onDone(fact(kind), undefined, true, kind);
          break;
        case "pull_back":
          await finalReview(k.id, "pull_back", why);
          onDone(fact(kind), undefined, true, kind);
          break;
        case "request_evidence":
          await requestEvidence(k.id, why);
          onDone(fact(kind), undefined, true, kind);
          break;
        case "outcome": {
          const out = await recordOutcome(k.id, outcome, why);
          onDone(
            fact(kind, { outcome: labels.outcome(outcome) ?? outcome }),
            statusLine(out.status),
            true,
            kind,
          );
          break;
        }
        case "classify":
          await classifyClaim(k.id, type);
          onDone(fact(kind, { type: labels.type(type) ?? type }), undefined, false, kind);
          break;
        case "hide":
          await hideEntry(dialog.entry!.id, why);
          onDone(fact(kind), undefined, false, kind);
          break;
        case "confirm_tier": {
          const s = dialog.score!;
          await confirmTopTier(s.cluster_id, scoreSide(s.side)!);
          onDone(fact(kind), undefined, false, kind);
          break;
        }
        case "publish":
          setPublished(await publishClaimEvidence(k.id));
          break;
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  function statusLine(status: string): string | undefined {
    return codes.has(`statuses.${status}` as never)
      ? t("facts.status", { status: codes(`statuses.${status}` as "statuses.submitted") })
      : undefined;
  }

  const closePublished = () =>
    onDone(
      fact("publish", {
        n: published?.published.length ?? 0,
      }),
      published?.needs_review.length
        ? t("dialogs.publish.needsReview", { n: published.needs_review.length })
        : undefined,
      false,
      "publish",
    );

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) (published ? closePublished : onClose)();
      }}
    >
      <DialogContent
        size="md"
        closeLabel={t("common.close")}
        role={FINAL.has(kind) ? "alertdialog" : "dialog"}
        data-testid="mod-claim-dialog"
        data-kind={kind}
      >
        <DialogHeader>
          <DialogTitle>{t(`dialogs.${kind}.title` as "dialogs.approve.title")}</DialogTitle>
          <DialogDescription>
            {t(`dialogs.${kind}.text` as "dialogs.approve.text")}
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          {published ? (
            <PublishResultView result={published} />
          ) : (
            <form
              id={formId}
              onSubmit={(e) => {
                e.preventDefault();
                void submit();
              }}
              className="flex flex-col gap-4"
            >
              {kind === "approve" ? (
                <ApproveFields
                  c={c}
                  targetOk={targetOk}
                  onTargetOk={onTargetOk}
                  types={types}
                  type={type}
                  onType={setType}
                />
              ) : null}
              {kind === "classify" ? (
                <ClassifyFields types={types} current={k.type} type={type} onType={setType} />
              ) : null}
              {kind === "outcome" ? (
                <OutcomeFields
                  claim={k}
                  outcomes={outcomes}
                  value={outcome}
                  onChange={setOutcome}
                />
              ) : null}
              {kind === "hide" && dialog.entry ? <HideFields entry={dialog.entry} /> : null}
              {kind === "confirm_tier" && dialog.score ? (
                <ConfirmTierFields score={dialog.score} />
              ) : null}
              {textKind ? (
                <ReasonField
                  form={kind === "outcome" ? (chosen?.category ?? null) : kind}
                  kind={textKind}
                  value={text}
                  onChange={setText}
                  label={t(`dialogs.${kind}.reason` as "dialogs.approve.reason")}
                  hint={t(`dialogs.${kind}.who` as "dialogs.approve.who")}
                  onSubmit={() => void submit()}
                />
              ) : null}
              <p className="m-0 flex items-start gap-2 rounded-lg border border-line2 bg-panel2 px-3 py-2.5 text-[12.5px]">
                <Icon name="info" size={13} className="mt-0.5 shrink-0 text-muted" />
                <span>
                  <strong>{t("dialogs.changes")}</strong>{" "}
                  {t(`dialogs.${kind}.effect` as "dialogs.approve.effect")}
                  {FINAL.has(kind) ? (
                    <span className="mt-1 block text-warn-text">{t("dialogs.final")}</span>
                  ) : null}
                  {LEAVES.has(kind) ? (
                    <span className="mt-1 block text-muted">{t("dialogs.next")}</span>
                  ) : null}
                </span>
              </p>
              {error ? <ErrorLine text={error} /> : null}
            </form>
          )}
        </DialogBody>
        <DialogFooter>
          {published ? (
            <Button onClick={closePublished} data-testid="mod-claim-dialog-close">
              {t("common.close")}
            </Button>
          ) : (
            <>
              <Button variant="outline" onClick={onClose} disabled={busy}>
                {t("common.cancel")}
              </Button>
              <Button
                type="submit"
                form={formId}
                disabled={!valid}
                loading={busy}
                data-testid="mod-claim-dialog-confirm"
              >
                {t(`dialogs.${kind}.confirm` as "dialogs.approve.confirm")}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
