"use client";

import { useTranslations } from "next-intl";

import { Button, Chip } from "@/components/ui";

import type { Review } from "../api";
import { blockersOf, familyOf, waitingOf } from "../data";
import { KeyHint } from "./bits";
import { ConfirmDialog } from "./ConfirmDialog";

/**
 * The bar under an opened file (it stays in view): what still waits before publishing, the
 * next file, publishing the claim's ready files at once, and publishing this one (P) after a
 * confirmation: the other party then sees the masked copy; the original stays private.
 */
export function ActionBar({
  review,
  ask,
  onAsk,
  onPublish,
  askClaim,
  onAskClaim,
  onPublishClaim,
  claimFiles,
  nextId,
  onNext,
  errorText,
}: {
  review: Review;
  ask: boolean;
  onAsk: (open: boolean) => void;
  onPublish: () => Promise<void>;
  askClaim: boolean;
  onAskClaim: (open: boolean) => void;
  onPublishClaim: () => Promise<void>;
  /** Files of the same claim in the queue, this one included. */
  claimFiles: number;
  nextId: string | null;
  onNext: () => void;
  errorText: (e: unknown) => string;
}) {
  const t = useTranslations("modEvidence.publish");
  const blockers = blockersOf(review);
  const image = familyOf(review.evidence.mime) === "image";
  const confirmed = review.redactions.filter((b) => b.status === "confirmed").length;
  const visible = review.redactions.filter((b) => b.status === "rejected").length;
  const faces = waitingOf(review).faces;
  return (
    <div
      className="sticky bottom-0 z-10 flex flex-wrap items-center gap-2 rounded-b-xl border-t border-line2 bg-panel px-4 py-3 tl-glass"
      data-testid="evidence-bar"
    >
      <div className="flex min-w-[240px] flex-1 flex-wrap items-center gap-1.5">
        {review.published ? (
          <Chip variant="green" dot>
            {t("isPublished")}
          </Chip>
        ) : blockers.length ? (
          blockers.map((b) => (
            <Chip key={b} variant="warn" dot data-testid={`blocker-${b}`}>
              {b === "processing"
                ? t("blockers.processing")
                : b === "boxes"
                  ? t("blockers.boxes", { n: waitingOf(review).boxes })
                  : t("blockers.masks", { n: waitingOf(review).masks })}
            </Chip>
          ))
        ) : (
          <Chip variant="green" dot data-testid="publish-ready">
            {t("ready")}
          </Chip>
        )}
        {faces ? <Chip variant="neutral">{t("faces", { n: faces })}</Chip> : null}
      </div>
      <span className="ms-auto flex flex-wrap items-center justify-end gap-2">
        {claimFiles > 1 ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onAskClaim(true)}
            data-testid="publish-claim"
          >
            {t("claimAll", { n: claimFiles })}
          </Button>
        ) : null}
        <Button
          size="sm"
          variant="outline"
          disabled={!nextId}
          onClick={onNext}
          data-testid="evidence-next"
        >
          {t("next")}
        </Button>
        {!review.published ? (
          <Button
            size="sm"
            disabled={blockers.length > 0}
            title={blockers.length ? t("blocked") : undefined}
            onClick={() => onAsk(true)}
            data-testid="evidence-publish"
          >
            {image ? t("action") : t("actionAsIs")}
            <KeyHint action="publish" className="border-current text-current" />
          </Button>
        ) : null}
      </span>
      <ConfirmDialog
        open={ask}
        onOpenChange={onAsk}
        title={t("title")}
        text={image ? t("text") : t("textAsIs")}
        confirm={image ? t("action") : t("actionAsIs")}
        onConfirm={onPublish}
        errorText={errorText}
        testId="publish-dialog"
      >
        {image ? (
          <div className="flex flex-wrap gap-1.5">
            <Chip variant="strong">{t("masked", { n: confirmed })}</Chip>
            <Chip variant="neutral">{t("leftVisible", { n: visible })}</Chip>
          </div>
        ) : null}
      </ConfirmDialog>
      <ConfirmDialog
        open={askClaim}
        onOpenChange={onAskClaim}
        title={t("claimTitle")}
        text={t("claimText")}
        confirm={t("claimConfirm")}
        onConfirm={onPublishClaim}
        errorText={errorText}
        testId="publish-claim-dialog"
      />
    </div>
  );
}
