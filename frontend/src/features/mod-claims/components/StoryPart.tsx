"use client";

import { useTranslations } from "next-intl";

import { Icon, Mono } from "@/components/ui";
import { useFormatter } from "@/i18n";

import type { ClaimCase } from "../api";
import { DateText, Label, Panel, Section, useLabels, When } from "./bits";

/**
 * What the API says about the filing as a whole: the outcome once there is one (with its written
 * reason), the storyline, label words, requests, fast-track.
 */
export function StoryPart({ c }: { c: ClaimCase }) {
  const t = useTranslations("modClaims");
  const format = useFormatter();
  const labels = useLabels();
  const k = c.claim;
  const timeline = (c.timeline ?? [])
    .map((e) => ({ at: String(e.at ?? ""), event: String(e.event ?? "") }))
    .filter((e) => e.event);
  const ft = c.fast_track;
  return (
    <Section id="story" icon="clipboard" title={t("parts.story")}>
      <div className="flex flex-col gap-3">
        {k.outcome ? (
          <Panel className="px-4 py-3" data-testid="mod-claim-outcome">
            <Label>{t("case.facts.outcome")}</Label>
            <p className="m-0 mt-1 text-[13.5px] font-bold">{labels.outcome(k.outcome)}</p>
            {c.outcome_reason ? (
              <>
                <Label className="mt-2.5">{t("case.outcomeReason")}</Label>
                <p className="m-0 mt-1 text-[13px] [overflow-wrap:anywhere] whitespace-pre-wrap">
                  {c.outcome_reason}
                </p>
              </>
            ) : null}
          </Panel>
        ) : null}
        {c.more_evidence_requested_at ? (
          <Panel
            className="border-warn-text/40 bg-warn-bg/40 px-4 py-3"
            data-testid="mod-claim-more-evidence"
          >
            <p className="m-0 flex flex-wrap items-center gap-2 text-[13px] font-bold text-warn-text">
              <Icon name="image" size={14} />
              {t("story.moreEvidence")}
              <When at={c.more_evidence_requested_at} className="text-warn-text" />
            </p>
            {c.more_evidence_note ? (
              <p className="m-0 mt-1.5 text-[13px] text-text">{c.more_evidence_note}</p>
            ) : null}
          </Panel>
        ) : null}

        {c.label_words_found.length ? (
          <p
            className="m-0 flex items-start gap-2 rounded-lg border border-line2 bg-panel2 px-3.5 py-2.5 text-[13px]"
            data-testid="mod-claim-label-words"
          >
            <Icon name="alert" size={14} className="mt-0.5 shrink-0 text-warn-text" />
            <span>
              <strong>{t("story.labelWords", { n: c.label_words_found.length })}</strong>{" "}
              <span className="text-muted">{t("story.labelWordsText")}</span>
            </span>
          </p>
        ) : null}

        {ft.fast_tracked_at || ft.final_review_pending ? (
          <p className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-line2 bg-panel2 px-3.5 py-2.5 text-[13px]">
            <Icon name="sparkles" size={14} className="text-muted" />
            <strong>
              {ft.final_review_pending ? t("case.finalReviewPending") : t("case.fastTracked")}
            </strong>
            {ft.fast_tracked_at ? <DateText at={ft.fast_tracked_at} /> : null}
            {ft.ai_confidence != null ? (
              <span className="text-muted">
                {t("story.confidence", {
                  pct: format.number(ft.ai_confidence, { style: "percent" }),
                })}
              </span>
            ) : null}
            <span className="basis-full text-[12px] text-muted">{t("story.fastTrackRule")}</span>
          </p>
        ) : null}

        <Panel className="px-4 py-3.5">
          <Label>{t("story.timeline")}</Label>
          {timeline.length ? (
            <ol
              className="m-0 mt-2 flex list-none flex-col gap-0 p-0"
              data-testid="mod-claim-timeline"
            >
              {timeline.map((e, i) => (
                <li key={i} className="relative flex gap-3 ps-4 pb-2.5 last:pb-0">
                  <span
                    aria-hidden
                    className="absolute start-0 top-1.5 size-[7px] rounded-full bg-line-hi"
                  />
                  {i < timeline.length - 1 ? (
                    <span
                      aria-hidden
                      className="absolute start-[3px] top-3.5 bottom-0 w-px bg-line2"
                    />
                  ) : null}
                  <Mono className="w-[132px] shrink-0 text-[11.5px] text-muted">
                    {e.at
                      ? format.dateTime(new Date(e.at), { dateStyle: "medium", timeStyle: "short" })
                      : "—"}
                  </Mono>
                  <span className="min-w-0 text-[13px]">{e.event}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="m-0 mt-1.5 text-[13px] text-muted">{t("story.noTimeline")}</p>
          )}
        </Panel>
      </div>
    </Section>
  );
}
