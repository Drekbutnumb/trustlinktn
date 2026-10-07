"use client";

import { ExternalLink } from "lucide-react";
import { useTranslations } from "next-intl";

import type { Review } from "../api";
import { familyOf } from "../data";

/**
 * A PDF (or another file the browser may not show): the original to read in full, then published
 * as it is (nothing is masked in it). The link is the API's short-lived staff link (logged).
 */
export function DocumentView({ review }: { review: Review }) {
  const t = useTranslations("modEvidence.document");
  const pdf = familyOf(review.evidence.mime) === "pdf";
  return (
    <div className="flex flex-col gap-3" data-testid="document-view">
      <p className="m-0 rounded-lg border border-line bg-warn-bg px-3 py-2 text-[13px] text-warn-text">
        {t("note")}
      </p>
      {pdf ? (
        <iframe
          src={review.preview_url}
          title={t("frame")}
          className="h-[70vh] w-full rounded-xl border border-line bg-panel2"
        />
      ) : null}
      <a
        href={review.preview_url}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 self-start text-[13px] font-bold text-text underline-offset-2 hover:underline"
      >
        <ExternalLink size={14} aria-hidden />
        {t("open")}
      </a>
    </div>
  );
}
