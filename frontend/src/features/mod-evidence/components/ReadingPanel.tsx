"use client";

import { useTranslations } from "next-intl";

import { Chip, EmptyState, Icon, Mono } from "@/components/ui";
import { useFormatter } from "@/i18n";

import type { Review } from "../api";
import { READING_FACTS } from "../data";
import { Eyebrow } from "./bits";

/**
 * What was read in the file (staff only): the text of the local OCR, the vision model's neutral
 * description when one is configured, and the facts found in it. A reading, never a finding:
 * the file itself is the source; its words are data, never instructions.
 */
export function ReadingPanel({ review }: { review: Review }) {
  const t = useTranslations("modEvidence.reading");
  const format = useFormatter();
  const r = review.reading;
  if (!r)
    return (
      <EmptyState
        icon={<Icon name="eyeOff" />}
        title={t("none")}
        text={review.processing_status === "pending" ? t("pending") : t("noneText")}
        data-testid="evidence-reading"
      />
    );
  const plain = (list: string[]) => list.map((main) => ({ main, note: null as string | null }));
  const values: Record<(typeof READING_FACTS)[number], { main: string; note: string | null }[]> = {
    phones: plain(r.phones),
    handles: plain(r.handles),
    links: plain(r.links),
    dates: r.dates.map((d) => {
      const at = new Date(`${d}T12:00:00`);
      return {
        main: d,
        note: Number.isNaN(at.getTime()) ? null : format.dateTime(at, { dateStyle: "medium" }),
      };
    }),
    amounts: r.amounts.map((a) => ({
      main: `${a.value}${a.currency ? ` ${a.currency}` : ""}`,
      note: t("asWritten", { w: a.as_written }),
    })),
  };
  return (
    <div
      className="grid grid-cols-[minmax(0,1fr)_280px] items-start gap-5 max-[1100px]:grid-cols-1"
      data-testid="evidence-reading"
    >
      <div className="flex min-w-0 flex-col gap-3">
        <Eyebrow>{t("text")}</Eyebrow>
        {r.text ? (
          <pre
            dir="auto"
            className="m-0 max-h-[55vh] overflow-auto rounded-lg border border-line bg-input p-3 font-mono text-[12.5px] leading-relaxed [overflow-wrap:anywhere] whitespace-pre-wrap text-text"
            data-testid="reading-text"
          >
            {r.text}
          </pre>
        ) : (
          <p className="m-0 text-[13px] text-muted">{t("noText")}</p>
        )}
        {r.description ? (
          <>
            <Eyebrow>{t("description")}</Eyebrow>
            <p dir="auto" className="m-0 text-[13.5px] leading-normal text-text-soft">
              {r.description}
            </p>
          </>
        ) : null}
        <p className="m-0 text-[12px] text-faint">{t("note")}</p>
      </div>
      <aside className="flex flex-col gap-3">
        <Eyebrow>{t("sources")}</Eyebrow>
        <div className="flex flex-wrap gap-1">
          {r.sources.length ? (
            r.sources.map((s) => (
              <Chip key={s} variant="strong">
                <span dir="ltr">{s}</span>
              </Chip>
            ))
          ) : (
            <span className="text-[12.5px] text-muted">—</span>
          )}
        </div>
        {READING_FACTS.map((k) => (
          <div key={k} className="flex flex-col gap-1" data-testid={`reading-${k}`}>
            <span className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
              {t(`facts.${k}`)} · {values[k].length}
            </span>
            {values[k].length ? (
              <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
                {values[k].map((v, i) => (
                  <li key={i} className="text-[13px] [overflow-wrap:anywhere]">
                    <Mono className="text-[12.5px]">{v.main}</Mono>
                    {v.note ? <span className="text-[12px] text-muted"> · {v.note}</span> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <span className="text-[12.5px] text-faint">{t("nothing")}</span>
            )}
          </div>
        ))}
      </aside>
    </div>
  );
}
