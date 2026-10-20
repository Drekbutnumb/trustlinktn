"use client";

import { ExternalLink } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui";

import { rawFileUrl, type Review } from "../api";
import { CITE_COLOR, citedIds, citeMarks, familyOf } from "../data";
import { useErrorText } from "../hooks";
import { CitedLines } from "./CitedLines";
import { ConfirmDialog } from "./ConfirmDialog";

const pct = (n: number) => `${(n * 100).toFixed(3)}%`;

export function DocumentView({
  review,
  linked = [],
}: {
  review: Review;
  linked?: readonly string[];
}) {
  const t = useTranslations("modEvidence.document");
  const errorText = useErrorText();
  const pdf = familyOf(review.evidence.mime) === "pdf";
  const pages = review.pdf_pages ?? [];
  const asPages = pdf && (pages.length > 0 || !review.preview_url);
  const [ask, setAsk] = useState(false);
  const [shown, setShown] = useState<ReadonlySet<string>>(
    () => new Set(linked.length ? linked : citedIds(review.cited ?? [])),
  );
  const marksOf = useMemo(
    () => (index: number, width: number, height: number) =>
      citeMarks(review.ocr_words ?? [], shown, width, height, index),
    [review.ocr_words, shown],
  );
  const toggle = (ids: readonly string[], on: boolean) =>
    setShown((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });

  const openRaw = async () => {
    const w = window.open("", "_blank");
    try {
      const url = await rawFileUrl(review.evidence.id);
      if (w) {
        w.opener = null;
        w.location.href = url;
      }
    } catch (e) {
      w?.close();
      throw e;
    }
  };

  return (
    <div className="flex flex-col gap-3" data-testid="document-view">
      <p className="m-0 rounded-lg border border-line bg-warn-bg px-3 py-2 text-[13px] text-warn-text">
        {asPages ? t("pdfNote") : t("note")}
      </p>
      {asPages && pages.length ? (
        <>
          <CitedLines cited={review.cited ?? []} linked={linked} shown={shown} onToggle={toggle} />
          <ol className="m-0 flex list-none flex-col gap-4 p-0" data-testid="pdf-pages">
            {pages.map((p) => (
              <li key={p.index} className="flex flex-col gap-1.5">
                <span className="font-mono text-[11px] text-muted">
                  {t("page", {
                    n: p.index + 1,
                    total: review.evidence.pages_total ?? pages.length,
                  })}
                </span>
                <div
                  dir="ltr"
                  className="relative mx-auto w-full max-w-[720px] overflow-hidden rounded-xl border border-line bg-panel2"
                  style={{ aspectRatio: `${p.width} / ${p.height}` }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={p.url}
                    alt={t("pageAlt", { n: p.index + 1 })}
                    className="absolute inset-0 size-full"
                    data-testid="pdf-page"
                  />
                  {marksOf(p.index, p.width, p.height).map((m) => (
                    <span
                      key={m.id}
                      title={m.text}
                      className="pointer-events-none absolute rounded-bar border-2 border-solid"
                      style={{
                        left: pct(m.frac.x),
                        top: pct(m.frac.y),
                        width: pct(m.frac.w),
                        height: pct(m.frac.h),
                        borderColor: CITE_COLOR,
                      }}
                      data-testid="cite-box"
                    />
                  ))}
                </div>
              </li>
            ))}
          </ol>
          {(review.evidence.pages_total ?? 0) > pages.length ? (
            <p className="m-0 text-[12px] text-faint">
              {t("more", { n: (review.evidence.pages_total ?? 0) - pages.length })}
            </p>
          ) : null}
        </>
      ) : asPages ? (
        <p className="m-0 text-[13px] text-muted" data-testid="pdf-no-pages">
          {review.processing_status === "pending" ? t("rendering") : t("noPages")}
        </p>
      ) : null}
      {asPages ? (
        <>
          <Button
            size="sm"
            variant="outline"
            className="self-start"
            onClick={() => setAsk(true)}
            data-testid="pdf-raw"
          >
            <ExternalLink size={14} aria-hidden />
            {t("raw")}
          </Button>
          <ConfirmDialog
            open={ask}
            onOpenChange={setAsk}
            title={t("rawTitle")}
            text={t("rawText")}
            confirm={t("rawConfirm")}
            onConfirm={openRaw}
            errorText={errorText}
            testId="pdf-raw-confirm"
          />
        </>
      ) : (
        <>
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
        </>
      )}
    </div>
  );
}
