"use client";

import { useTranslations } from "next-intl";

import { Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { useLookupWords } from "@/lib/lookups";
import { disputeHref, moderationHref } from "@/lib/routes";

import type { QueueItem, Review } from "../api";
import { FAMILY_ICON, familyOf, PROCESSING_DOT, shortId } from "../data";
import { CopyId, Since, StatusChip, useSize } from "./bits";

/**
 * The head of an opened file: what it is, its id, where it stands in two outline chips (its
 * processing state, and whether the masked copy is published), then its facts in one line (type,
 * size, sent, who filed it, seen by the other party, seen elsewhere), the claim it belongs to with
 * the claim's status in words, and the other files of that claim still waiting.
 */
export function CaseHead({
  review,
  item,
  siblings,
  onOpen,
  onBack,
}: {
  review: Review;
  item: QueueItem | undefined;
  siblings: QueueItem[];
  onOpen: (id: string) => void;
  onBack: () => void;
}) {
  const t = useTranslations("modEvidence");
  const lookups = useLookupWords();
  const size = useSize();
  const ev = review.evidence;
  const family = familyOf(ev.mime);
  return (
    <header
      className="flex flex-col gap-2.5 border-b border-line2 px-4 py-3.5"
      data-testid="evidence-head"
    >
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex h-8 items-center gap-1 rounded-md border border-line bg-transparent px-2 text-[12.5px] font-bold text-text min-[901px]:hidden"
          data-testid="evidence-back"
        >
          <Icon name="arrowLeft" size={13} className="rtl:-scale-x-100" />
          {t("head.back")}
        </button>
        <span className="grid size-9 place-items-center rounded-tile border border-line bg-panel2 text-muted">
          <Icon name={FAMILY_ICON[family]} size={17} />
        </span>
        <h2 className="m-0 font-display text-[20px] leading-tight font-bold tracking-[-0.01em]">
          {lookups.kind(ev.kind) ?? ev.kind}
        </h2>
        <CopyId id={ev.id} />
        <span className="flex-1" />
        <span className="flex flex-wrap gap-1">
          <StatusChip
            tone={PROCESSING_DOT[review.processing_status] ?? "idle"}
            data-testid="evidence-state"
            data-state={review.processing_status}
          >
            {t(`processing.${review.processing_status}` as "processing.pending")}
          </StatusChip>
          <StatusChip
            tone={review.published ? "done" : "idle"}
            data-testid="evidence-publication"
            data-published={review.published ? "true" : "false"}
          >
            {review.published ? t("head.published") : t("head.notPublished")}
          </StatusChip>
        </span>
      </div>
      <p className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-muted">
        <span className="inline-flex flex-wrap items-center gap-x-2 font-mono text-[11.5px]">
          <bdi dir="ltr">{ev.mime}</bdi>
          <span aria-hidden>·</span>
          <span>{size(ev.size_bytes)}</span>
          {review.width && review.height ? (
            <>
              <span aria-hidden>·</span>
              <bdi dir="ltr">
                {review.width}×{review.height}
              </bdi>
            </>
          ) : null}
          {ev.video?.duration_label ? (
            <>
              <span aria-hidden>·</span>
              <bdi dir="ltr">{ev.video.duration_label}</bdi>
            </>
          ) : null}
        </span>
        <span aria-hidden>·</span>
        <span className="inline-flex items-center gap-1">
          {t("head.uploaded")} <Since at={ev.uploaded_at} aged />
        </span>
        {review.entry_role ? (
          <>
            <span aria-hidden>·</span>
            <span>
              {t(`roles.${review.entry_role}` as "roles.claimant")}
              {item ? ` · ${t(`entryTypes.${item.entry_type}` as "entryTypes.opening")}` : ""}
            </span>
          </>
        ) : null}
        {ev.shared_with_other_party ? (
          <>
            <span aria-hidden>·</span>
            <span className="inline-flex items-center gap-1 text-text">
              <Icon name="eye" size={12} className="text-muted" />
              {t("head.shared")}
            </span>
          </>
        ) : null}
        {ev.reused_elsewhere ? (
          <>
            <span aria-hidden>·</span>
            <span className="inline-flex items-center gap-1 font-bold text-text">
              <Icon name="copy" size={12} className="text-warn-text" />
              {t("queue.reused")}
            </span>
          </>
        ) : null}
      </p>
      {review.claim_id ? (
        <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
          <Link
            href={moderationHref("claims", review.claim_id)}
            className="inline-flex items-center gap-1.5 rounded-md border border-line px-2 py-1 font-bold text-text no-underline hover:border-line-hi"
            data-testid="evidence-claim-link"
          >
            <Icon name="claims" size={13} className="text-muted" />
            {t("head.claim")}
            <span dir="ltr" className="font-mono text-[11px] font-medium text-muted">
              {shortId(review.claim_id)}
            </span>
          </Link>
          <Link
            href={disputeHref(review.claim_id)}
            className="inline-flex items-center gap-1.5 rounded-md border border-line px-2 py-1 font-bold text-text no-underline hover:border-line-hi"
          >
            <Icon name="chat" size={13} className="text-muted" />
            {t("head.thread")}
          </Link>
          {item ? (
            <span className="text-muted" data-testid="evidence-claim-status">
              {t(`claimStatus.${item.claim_status}` as "claimStatus.submitted")}
            </span>
          ) : null}
          {siblings.length ? (
            <span className="inline-flex flex-wrap items-center gap-1 text-muted">
              {t("head.siblings", { n: siblings.length })}
              {siblings.map((s) => (
                <button
                  key={s.evidence.id}
                  type="button"
                  onClick={() => onOpen(s.evidence.id)}
                  className="rounded-xs border border-line bg-panel2 px-1.5 py-0.5 font-mono text-[11px] text-text hover:border-line-hi"
                  dir="ltr"
                  data-testid="evidence-sibling"
                >
                  {shortId(s.evidence.id)}
                </button>
              ))}
            </span>
          ) : null}
        </div>
      ) : null}
    </header>
  );
}
