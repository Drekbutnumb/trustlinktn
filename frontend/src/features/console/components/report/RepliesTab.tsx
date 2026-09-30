"use client";

/**
 * "Réponses": the store's response record on the reviewed reports, as the API gives it
 * (`StoreFactsOut.answered` / `settled`, `SideOut.by_status` / `by_outcome`).
 *
 * The drawing shows one case ("0 réponse sur 3", every claim closed as not answered). The
 * other cases say what is true for them:
 * - nothing reviewed yet: no "0 réponse sur 0", a neutral line instead;
 * - claims settled by agreement are named next to the replies;
 * - "La boutique peut encore répondre…" only while a claim is closed as not answered (the
 *   only status a late reply reopens);
 * - the reply window is the one of the reviewed claim types (`GET /reference`), a range when
 *   they differ, nothing when the reference has not answered.
 */
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import type { Reference } from "@/lib/api";

import { useCodeLabels } from "../../labels";
import type { ReportView } from "../../types";
import { lateReplyCount, responseWindow } from "../../view";
import { Panel } from "../parts";

function CodeList({
  title,
  entries,
  label,
}: {
  title: string;
  entries: ReportView["byStatus"];
  label: (code: string) => string;
}) {
  const t = useTranslations("console");
  if (!entries.length) return null;
  return (
    <div className="flex flex-col gap-1 text-[12.5px]">
      <span className="text-[11px] font-bold tracking-[0.06em] text-faint uppercase">{title}</span>
      {entries.map((entry) => (
        <span key={entry.code} className="text-muted">
          {t("report.replies.item", { count: entry.count, label: label(entry.code) })}
        </span>
      ))}
    </div>
  );
}

export function RepliesTab({ view, reference }: { view: ReportView; reference: Reference | null }) {
  const t = useTranslations("console");
  const labels = useCodeLabels(reference);

  if (view.reviewed === 0) {
    return (
      <Panel
        className="flex min-h-[230px] tl-up flex-col gap-2.5 px-4 py-3.5"
        data-slot="replies"
        data-reviewed="0"
      >
        <span className="font-display text-[26px] leading-[1.2] font-bold">
          {t("report.replies.noReviewed")}
        </span>
        <span className="text-[13.5px] leading-[1.5] text-muted">
          {t("report.replies.noReviewedText")}
        </span>
        <span className="mt-auto text-xs text-faint">{t("report.replies.both")}</span>
      </Panel>
    );
  }

  const replyWindow = responseWindow(view, reference);
  return (
    <Panel
      className="flex min-h-[230px] tl-up flex-col gap-2.5 px-4 py-3.5"
      data-slot="replies"
      data-reviewed={view.reviewed}
    >
      <span className="font-display text-[26px] font-bold">
        {t("report.replies.count", { answered: view.answered, total: view.reviewed })}
      </span>
      {view.settled > 0 ? (
        <span className="text-[13.5px] leading-[1.5] font-semibold" data-slot="replies-settled">
          {t("report.replies.settled", { count: view.settled })}
        </span>
      ) : null}
      {replyWindow ? (
        <span className="text-[13.5px] leading-[1.5] text-muted">
          {replyWindow.min === replyWindow.max
            ? t("report.replies.window", { days: replyWindow.min })
            : t("report.replies.windowRange", { min: replyWindow.min, max: replyWindow.max })}
        </span>
      ) : null}
      {lateReplyCount(view) > 0 ? (
        <span className="text-[13.5px] leading-[1.5]" data-slot="late-reply">
          {t.rich("report.replies.lateReply", {
            b: (chunks: ReactNode) => <b className="font-bold">{chunks}</b>,
          })}
        </span>
      ) : null}
      <CodeList
        title={t("report.replies.statuses")}
        entries={view.byStatus}
        label={labels.status}
      />
      <CodeList
        title={t("report.replies.outcomes")}
        entries={view.byOutcome}
        label={labels.outcome}
      />
      <span className="mt-auto text-xs text-faint">{t("report.replies.both")}</span>
    </Panel>
  );
}
