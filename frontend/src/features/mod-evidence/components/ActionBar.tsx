"use client";

import { useTranslations } from "next-intl";

import { Button, Chip } from "@/components/ui";
import { cn } from "@/lib/utils";

import type { Review } from "../api";
import { blockersOf, familyOf, publishStateOf, waitingOf } from "../data";
import { KeyHint } from "./bits";
import { ConfirmDialog } from "./ConfirmDialog";

/** One fact of the bar's line: a 6 px dot and the words (no chip: the head has the two chips). */
function Fact({
  dot,
  children,
  className,
  ...props
}: React.ComponentProps<"span"> & { dot: string }) {
  return (
    <span
      className={cn("inline-flex items-center gap-1.5 whitespace-nowrap", className)}
      {...props}
    >
      <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", dot)} />
      {children}
    </span>
  );
}

/**
 * The bar under an opened file (it stays in view): one line of what the publish button waits for
 * (or that it is ready, or done), the next file, publishing the claim's ready files at once, and
 * publishing this one (P) after a confirmation: the other party then sees the masked copy; the
 * original stays private.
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
  const state = publishStateOf(review);
  return (
    <div
      className="sticky bottom-0 z-10 flex flex-wrap items-center gap-2 rounded-b-xl border-t border-line2 bg-panel px-4 py-3 tl-glass"
      data-testid="evidence-bar"
    >
      <p
        className="m-0 flex min-w-[240px] flex-1 flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] font-semibold text-text"
        data-testid="evidence-publish-state"
        data-state={state}
      >
        {state === "published" ? (
          <Fact dot="bg-green">{t("isPublished")}</Fact>
        ) : state === "blocked" ? (
          blockers.map((b) => (
            <Fact key={b} dot="bg-warn-text" data-testid={`blocker-${b}`}>
              {b === "processing"
                ? t("blockers.processing")
                : b === "boxes"
                  ? t("blockers.boxes", { n: waitingOf(review).boxes })
                  : t("blockers.masks", { n: waitingOf(review).masks })}
            </Fact>
          ))
        ) : (
          <Fact dot="bg-text" data-testid="publish-ready">
            {t("ready")}
          </Fact>
        )}
        {faces ? (
          <Fact dot="bg-faint" className="font-normal text-muted">
            {t("faces", { n: faces })}
          </Fact>
        ) : null}
      </p>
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
