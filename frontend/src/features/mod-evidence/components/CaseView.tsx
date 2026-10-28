"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button, EmptyState, Icon, Skeleton, toast } from "@/components/ui";
import { refreshModCounts } from "@/features/staff-console";
import { Link } from "@/i18n";
import { ApiError } from "@/lib/api";
import { moderationHref } from "@/lib/routes";

import {
  publishClaimEvidence,
  publishEvidence,
  type ClaimPublish,
  type QueueItem,
  type Review,
} from "../api";
import { blockersOf, familyOf, type Part } from "../data";
import { useErrorText, useKeys } from "../hooks";
import { ActionBar } from "./ActionBar";
import { Refused } from "./bits";
import { CaseHead } from "./CaseHead";
import { DocumentView } from "./DocumentView";
import { FilePanel } from "./FilePanel";
import { MaskTool } from "./MaskTool";
import { ReadingPanel } from "./ReadingPanel";
import { SignsPanel } from "./SignsPanel";
import { SimilarPanel } from "./SimilarPanel";
import { VideoReview } from "./VideoReview";

export function CaseView({
  review,
  error,
  loading,
  update,
  reload,
  item,
  siblings,
  part,
  onPart,
  isAdmin,
  nextId,
  onOpen,
  onBack,
  onChanged,
  onLeft,
  linked = [],
}: {
  review: Review | null;
  error: unknown;
  loading: boolean;
  update: (change: (r: Review) => Review) => void;
  reload: () => void;
  item: QueueItem | undefined;
  siblings: QueueItem[];
  part: Part;
  onPart: (p: Part) => void;
  isAdmin: boolean;
  nextId: string | null;
  onOpen: (id: string) => void;
  onBack: () => void;
  onChanged: () => void;
  onLeft: () => void;
  linked?: readonly string[];
}) {
  const t = useTranslations("modEvidence");
  const errorText = useErrorText();
  const [ask, setAsk] = useState(false);
  const [askClaim, setAskClaim] = useState(false);

  useKeys(
    {
      publish: () => {
        if (review && !review.published && blockersOf(review).length === 0) setAsk(true);
      },
    },
    { enabled: !!review, onPart },
  );

  if (loading || (!review && !error))
    return (
      <article
        className="flex flex-col gap-3 rounded-xl border border-line bg-panel p-4"
        data-testid="evidence-case-loading"
      >
        <Skeleton className="h-7 w-1/2" />
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-[420px] w-full rounded-xl" />
      </article>
    );

  if (!review) {
    const code = error instanceof ApiError ? error.code : null;
    return (
      <article
        className="flex flex-col gap-3 rounded-xl border border-line bg-panel p-4"
        data-testid="evidence-case-error"
      >
        <Button
          size="sm"
          variant="ghost"
          className="self-start min-[901px]:hidden"
          onClick={onBack}
        >
          <Icon name="arrowLeft" size={13} className="rtl:-scale-x-100" />
          {t("head.back")}
        </Button>
        {code === "original_reason_required" && error instanceof ApiError ? (
          <EmptyState
            icon={<Icon name="lock" />}
            title={t("case.reasonTitle")}
            text={t("case.reasonText")}
            data-testid="evidence-reason-required"
            action={
              typeof error.details.claim_id === "string" ? (
                <Button size="sm" variant="outline" asChild>
                  <Link href={moderationHref("claims", error.details.claim_id)}>
                    {t("case.reasonOpen")}
                  </Link>
                </Button>
              ) : undefined
            }
          />
        ) : code === "conflict_of_interest" || code === "forbidden" ? (
          <Refused text={errorText(error)} />
        ) : (
          <EmptyState
            icon={<Icon name="alert" />}
            title={code === "not_found" ? t("case.notFound") : t("case.error")}
            text={errorText(error)}
            action={
              <Button size="sm" variant="outline" onClick={reload}>
                {t("case.retry")}
              </Button>
            }
          />
        )}
      </article>
    );
  }

  const family = familyOf(review.evidence.mime);
  const changed = () => onChanged();

  const publish = async () => {
    await publishEvidence(review.evidence.id);
    toast.success(t("publish.done"), { description: t("publish.doneText") });
    refreshModCounts();
    onLeft();
  };

  const publishClaim = async () => {
    if (!review.claim_id) return;
    const res: ClaimPublish = await publishClaimEvidence(review.claim_id);
    toast.success(t("publish.claimDone", { n: res.published.length }), {
      description: t("publish.claimPending", { n: res.needs_review.length }),
    });
    refreshModCounts();
    if (res.published.includes(review.evidence.id)) onLeft();
    else onChanged();
  };

  return (
    <article
      className="flex min-w-0 flex-col rounded-xl border border-line bg-panel"
      data-testid="evidence-case"
      data-id={review.evidence.id}
    >
      <CaseHead review={review} item={item} siblings={siblings} onOpen={onOpen} onBack={onBack} />
      <div className="p-4" data-testid={`evidence-part-${part}`}>
        {part === "mask" ? (
          family === "image" ? (
            <MaskTool
              review={review}
              update={update}
              onChanged={changed}
              onReload={reload}
              linked={linked}
            />
          ) : family === "video" ? (
            <VideoReview review={review} update={update} onChanged={changed} />
          ) : (
            <DocumentView review={review} linked={linked} />
          )
        ) : part === "reading" ? (
          <ReadingPanel review={review} />
        ) : part === "similar" ? (
          <SimilarPanel review={review} onOpen={onOpen} />
        ) : part === "signs" ? (
          <SignsPanel review={review} />
        ) : (
          <FilePanel
            review={review}
            isAdmin={isAdmin}
            onReprocessed={(status) => {
              update((r) => ({
                ...r,
                processing_status: status,
                evidence: { ...r.evidence, processing_status: status },
              }));
              onChanged();
            }}
          />
        )}
      </div>
      <ActionBar
        review={review}
        ask={ask}
        onAsk={setAsk}
        onPublish={publish}
        askClaim={askClaim}
        onAskClaim={setAskClaim}
        onPublishClaim={publishClaim}
        claimFiles={siblings.length + (item ? 1 : 0)}
        nextId={nextId}
        onNext={() => nextId && onOpen(nextId)}
        errorText={errorText}
      />
    </article>
  );
}
