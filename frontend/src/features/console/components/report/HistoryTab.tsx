"use client";

/**
 * "Historique": what the API dates (first seen, owner verified), then the undated facts
 * (renames, report counts). Drawing: a 74 px mono month column ("Mai 2026", "Juil. 2026"),
 * the text in Plex Sans; in "Renommée : old → new" only the handles and the arrow are mono.
 */
import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Mono } from "@/components/ui";
import { useFormatter } from "@/i18n";
import { cn } from "@/lib/utils";

import type { ReportView } from "../../types";
import { capitalizeFirst, historyRows, type HistoryRow } from "../../view";
import { Panel } from "../parts";

export function HistoryTab({ view }: { view: ReportView }) {
  const t = useTranslations("console");
  // The drawing's row reads "niveau Corroborés": the tier's short name (`tiers.<code>.label`,
  // shared with the level map), not the chip's.
  const tTiers = useTranslations("tiers");
  const format = useFormatter();
  const locale = useLocale();
  const rows = historyRows(view);
  const month = (iso: string) =>
    capitalizeFirst(format.dateTime(new Date(iso), { month: "short", year: "numeric" }), locale);
  const text = (row: HistoryRow): ReactNode => {
    const v = row.values ?? {};
    switch (row.kind) {
      case "firstSeen":
        return t("report.history.firstSeen");
      case "verified":
        return t("report.history.verified");
      case "renamed":
        // Each handle is its own left-to-right isolate (`Mono`): the sentence then follows the
        // page direction. In Arabic the old name sits on the right, "←" in the middle, the new
        // name on the left; as one Latin run the pair would read new -> old.
        return t.rich("report.history.renamed", {
          from: String(v.from ?? ""),
          to: String(v.to ?? ""),
          mono: (chunks: ReactNode) => <span className="font-mono">{chunks}</span>,
          handle: (chunks: ReactNode) => (
            <Mono className="max-w-full [overflow-wrap:anywhere]">{chunks}</Mono>
          ),
        });
      case "reviewed":
        return t.rich("report.history.reviewed", {
          count: Number(v.count ?? 0),
          tier: tTiers(`${view.tier}.label`),
          b: (chunks: ReactNode) => <b className="font-bold">{chunks}</b>,
        });
      case "underReview":
        return t("report.history.underReview", { count: Number(v.count ?? 0) });
    }
  };
  return (
    <Panel className="flex min-h-[230px] tl-up flex-col px-4 py-1.5 text-[13.5px]">
      {rows.length === 0 ? (
        <span className="py-[11px] text-muted">{t("report.history.empty")}</span>
      ) : null}
      {rows.map((row, i) => (
        <div
          key={`${row.kind}-${i}`}
          data-history={row.kind}
          className={cn("flex gap-3 py-[11px]", i < rows.length - 1 && "border-b border-line2")}
        >
          <span className="w-[74px] shrink-0 font-mono text-muted">
            {row.date ? month(row.date) : t("report.history.undated")}
          </span>
          <span className="min-w-0">{text(row)}</span>
        </div>
      ))}
    </Panel>
  );
}
